"""A scripted stand-in for `app.core.llm.structured_call`. No API calls, fully deterministic."""

import asyncio
import json
import re
from typing import Any

from app.agents.state import (
    CriterionSpec,
    CriticReport,
    EvidenceItem,
    InterviewKit,
    InterviewQuestion,
    InterviewTurn,
    RubricDraft,
    ScoredCriterion,
    ScreeningResult,
    Verdict,
)
from app.tools.email import EmailDraft

CRITERIA = [
    CriterionSpec(name="Kafka", description="event streaming Kafka", weight=8, must_have=True),
    CriterionSpec(name="Python", description="Python backend services", weight=2, must_have=False),
]
CHUNK_RE = re.compile(r"\[([0-9a-f-]{36})\] \([^)]*\)\n([^\n]+)")


class FakeLLM:
    def __init__(self) -> None:
        self.rubric_feedback: list[str] = []
        self.screen_feedback: dict[str, list[str]] = {}  # candidate id -> feedback per attempt
        self.fail_for: set[str] = set()  # screening raises for these candidates
        self.fabricate: set[str] = set()  # these candidates always get invented quotes
        self.critic_rejections: dict[str, int] = {}  # candidate id -> times the critic objects
        self.moves: list[InterviewTurn | Exception] = []  # the interviewer's next reactions
        self.report_quote: str | None = None  # quote this instead of the candidate's words
        self.report_fails = False
        self.gate: asyncio.Event | None = None
        self.screen_started = asyncio.Event()
        self.prompts: list[str] = []  # everything the "model" was shown

    async def __call__(self, schema: type, prompt_name: str, **kw: Any) -> Any:
        self.prompts.append(" ".join(str(v) for v in kw.values()))
        cid = str(kw.get("candidate_id"))

        if schema is RubricDraft:
            self.rubric_feedback.append(kw["feedback"])
            return RubricDraft(criteria=CRITERIA)

        if schema is InterviewTurn:
            move = self.moves.pop(0) if self.moves else None
            if isinstance(move, Exception):
                raise move
            return move or InterviewTurn(action="move_on", message="Thank you.")

        if prompt_name == "interview_report":
            if self.report_fails:
                raise RuntimeError("secret internal detail")
            answers = re.findall(r"\[([0-9a-f-]{36})\] Candidate: ([^\n]+)", kw["interview"])
            mid, words = answers[0]
            quote = self.report_quote or " ".join(words.split()[:4])
            cited = EvidenceItem(chunk_id=mid, quote=quote)
            return ScreeningResult(
                scores=[
                    ScoredCriterion(criterion=c["name"], score=4, rationale="r", evidence=[cited])
                    for c in json.loads(kw["criteria"])
                ]
            )

        if schema is ScreeningResult:
            self.screen_started.set()
            if self.gate is not None:
                await self.gate.wait()
            if cid in self.fail_for:
                raise RuntimeError("model unavailable")
            self.screen_feedback.setdefault(cid, []).append(kw["feedback"])
            text: str = kw["resume_chunks"]
            # Quote a real sentence (at least 3 words) from the first chunk that has one.
            first = next((m for m in CHUNK_RE.finditer(text) if len(m.group(2).split()) >= 3), None)
            assert first, "prompt must carry a chunk with a quotable line"
            whole_words = " ".join(first.group(2).split()[:5])  # a real model quotes whole words
            quote = "an invented achievement" if cid in self.fabricate else whole_words
            cited = EvidenceItem(chunk_id=first.group(1), quote=quote)
            kafka = min(5.0, float(text.lower().count("kafka")))
            return ScreeningResult(
                scores=[
                    ScoredCriterion(
                        criterion="Kafka", score=kafka, rationale="r", evidence=[cited]
                    ),
                    ScoredCriterion(criterion="Python", score=3.0, rationale="r", evidence=[cited]),
                ]
            )

        if schema is CriticReport:
            reject = self.critic_rejections.get(cid, 0) > 0
            if reject:
                self.critic_rejections[cid] -= 1
            scored = json.loads(kw["screening"])
            return CriticReport(
                verdicts=[
                    Verdict(
                        criterion=item["criterion"],
                        supported=not (reject and i == 0),
                        max_score=1.0 if reject and i == 0 else 5.0,
                        reason="the quote is about something else" if reject and i == 0 else "ok",
                    )
                    for i, item in enumerate(scored)
                ]
            )

        if schema is InterviewKit:
            return InterviewKit(
                questions=[
                    InterviewQuestion(criterion="Kafka", question=f"Question {n}?", why="depth")
                    for n in range(1, 6)
                ]
            )

        if schema is EmailDraft:
            return EmailDraft(
                subject=f"Interview for {kw['job_title']}",
                body="Hi {{name}}, we would like to meet you. Pick a slot and reply.",
            )

        raise AssertionError(f"unscripted call: {schema.__name__}")
