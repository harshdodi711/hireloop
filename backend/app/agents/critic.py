"""The critic: checks every score against its evidence before it is saved.

Resumes and interview answers go through the same loop (`checked_scores`), so a score means the
same thing in both places: a real quote, judged to support it.

Two layers. A cheap deterministic pass catches a score with no verified quote. Then a stronger
model judges whether the quotes really justify each score. Anything flagged goes back to
screening with the critic's reasons as feedback. If the screener still disagrees after the
allowed retries, the critic's verdict wins and the score is lowered (`scoring.apply_critic_caps`).
"""

import json
import uuid
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.scoring import (
    Issue,
    apply_critic_caps,
    dropped_evidence,
    match_names,
    missing_scores,
    normalise_screening,
)
from app.agents.state import CriticReport, ScreeningResult
from app.config import get_settings
from app.core import llm
from app.core.errors import CriticRejectedError
from app.core.logging import log


def evidence_issues(rows: Sequence[Mapping[str, Any]]) -> list[Issue]:
    """Scores above 0 must carry at least one quote that was verified against its chunk."""
    return [
        Issue(
            criterion=str(r["criterion"]),
            reason=f"scored {r['score']:g} but no verified quote supports it.",
            missing_evidence=True,
        )
        for r in rows
        if r["score"] > 0 and not r["evidence"]
    ]


async def judge_support(
    session: AsyncSession,
    *,
    job_id: uuid.UUID,
    candidate_id: uuid.UUID,
    criteria: Sequence[Mapping[str, Any]],
    rows: Sequence[Mapping[str, Any]],
) -> list[Issue]:
    """Ask a strong model whether each quote supports its score. Returns the problems found."""
    scored = [r for r in rows if r["score"] > 0]
    if not scored:
        return []
    report = await llm.structured_call(
        CriticReport,
        "critic",
        tier="strong",
        session=session,
        node="critic",
        job_id=job_id,
        candidate_id=candidate_id,
        criteria=json.dumps([c["name"] for c in criteria]),
        screening=json.dumps(
            [
                {
                    "criterion": r["criterion"],
                    "score": r["score"],
                    "rationale": r["rationale"],
                    "quotes": [e["quote"] for e in r["evidence"]],
                }
                for r in scored
            ],
            indent=2,
        ),
    )
    scores = {str(r["criterion"]): float(r["score"]) for r in scored}
    matched = match_names([v.criterion for v in report.verdicts], list(scores))
    issues = []
    for i, name in matched.items():
        verdict = report.verdicts[i]
        # "Unsupported" with a ceiling at or above the score is no objection: nothing would change.
        if not verdict.supported and verdict.max_score < scores[name]:
            issues.append(Issue(name, verdict.reason, max_score=verdict.max_score))
    return issues


@dataclass(frozen=True)
class CheckedScores:
    rows: list[dict[str, Any]]
    attempts: int
    lowered: int


async def checked_scores(
    session: AsyncSession,
    ask: Callable[[str], Awaitable[ScreeningResult]],
    *,
    criteria: Sequence[Mapping[str, Any]],
    sources: Mapping[str, str],
    job_id: uuid.UUID,
    candidate_id: uuid.UUID,
) -> CheckedScores:
    """Score, let the critic check it, and score again with its feedback until it passes.

    `ask` calls the scoring model with the critic's feedback ("none" the first time). `sources` is
    the only text that may be quoted, by id. If the critic still objects after
    `critic_max_retries` more tries, its verdict wins and the disputed scores are lowered. Raises
    `CriticRejectedError` when nothing usable came back, so a person decides instead.
    """
    settings = get_settings()
    feedback = "none"
    rows: list[dict[str, Any]] = []
    issues: list[Issue] = []
    attempts = settings.critic_max_retries + 1
    for attempt in range(1, attempts + 1):
        result = await ask(feedback)
        rows = normalise_screening(result, criteria, sources)
        issues = [*missing_scores(rows), *evidence_issues(rows)]
        if not issues and settings.critic_llm_judge:
            issues = await judge_support(
                session, job_id=job_id, candidate_id=candidate_id, criteria=criteria, rows=rows
            )
        if not issues:
            return CheckedScores(rows, attempt, 0)
        log.info(
            "critic_rejected",
            candidate_id=str(candidate_id),
            attempt=attempt,
            issues=[str(i) for i in issues],
            dropped=dropped_evidence(result, sources),
            sources=len(sources),
        )
        feedback = " | ".join(str(i) for i in issues)

    unscored = [i.criterion for i in issues if i.not_scored]
    if unscored:
        raise CriticRejectedError(f"the model gave no score for {', '.join(unscored)}")
    if not any(r["evidence"] for r in rows):
        raise CriticRejectedError("no cited quote could be verified against the text")
    rows, lowered = apply_critic_caps(rows, issues)
    return CheckedScores(rows, attempts, lowered)
