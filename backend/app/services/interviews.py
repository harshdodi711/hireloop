"""The AI interview: a private link, a short written conversation, and a report with quotes.

The code runs the interview: it asks the prepared questions in order, and limits how often the
model may ask a follow-up. The model only words the next message. So an interview always ends,
costs a known number of calls, and carries on even when the model is unavailable.

The conversation is plain rows in Postgres, one request per turn. It does not need the pipeline's
graph: nothing runs between two answers, so there is nothing to checkpoint.
"""

import asyncio
import json
import secrets
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.critic import checked_scores
from app.agents.scoring import weighted_score
from app.agents.state import InterviewTurn, ScreeningResult
from app.config import get_settings
from app.core import llm
from app.core import models as m
from app.core.db import session_scope
from app.core.errors import ConflictError, HireLoopError, NotFoundError
from app.core.llm import load_prompt
from app.core.logging import log
from app.rag.redact import redact_message
from app.services import jobs as jobs_svc

LINK_DAYS = 7
MAX_ANSWER_CHARS = 4000
MAX_FOLLOW_UPS = 1  # per question
MAX_CLARIFICATIONS = 2  # per question
MAX_MESSAGE_CHARS = 600  # a longer model message is not one short question
TURN_TIMEOUT = 25  # seconds; someone is waiting, so go on without a follow-up after this


def _now() -> datetime:
    return datetime.now(UTC)


def _audit(actor: str, action: str, candidate_id: uuid.UUID, **detail: Any) -> m.AuditLog:
    return m.AuditLog(actor=actor, action=action, target=f"candidate:{candidate_id}", detail=detail)


# ---------- the recruiter's side ----------


async def _kit_questions(
    session: AsyncSession, job_id: uuid.UUID, candidate_id: uuid.UUID
) -> list[dict[str, Any]]:
    kit = await session.scalar(
        select(m.Approval)
        .where(
            m.Approval.job_id == job_id,
            m.Approval.kind == m.ApprovalKind.OUTREACH,
            m.Approval.payload["candidate_id"].astext == str(candidate_id),
        )
        .order_by(m.Approval.created_at.desc())
        .limit(1)
    )
    return list((kit.payload.get("questions") if kit else None) or [])


async def find(session: AsyncSession, candidate_id: uuid.UUID) -> m.Interview | None:
    return await session.scalar(select(m.Interview).where(m.Interview.candidate_id == candidate_id))


async def create_link(
    session: AsyncSession, job_id: uuid.UUID, candidate_id: uuid.UUID
) -> m.Interview:
    """Make the candidate's interview link, or replace it. The old link stops working at once;
    answers already given are kept."""
    await jobs_svc.get_candidate(session, job_id, candidate_id)
    interview = await find(session, candidate_id)
    if interview is None:
        questions = await _kit_questions(session, job_id, candidate_id)
        if not questions:
            raise ConflictError("shortlist this candidate first, so that questions are prepared")
        interview = m.Interview(job_id=job_id, candidate_id=candidate_id, questions=questions)
        session.add(interview)
    elif interview.status == m.InterviewStatus.FINISHED:
        raise ConflictError("this interview is already finished")
    interview.token = secrets.token_urlsafe(32)
    interview.expires_at = _now() + timedelta(days=LINK_DAYS)
    session.add(_audit("user", "interview_link_created", candidate_id))
    await session.flush()
    return interview


async def messages(session: AsyncSession, interview: m.Interview) -> list[m.InterviewMessage]:
    stmt = (
        select(m.InterviewMessage)
        .where(m.InterviewMessage.interview_id == interview.id)
        .order_by(m.InterviewMessage.ordinal)
    )
    return list((await session.scalars(stmt)).all())


async def recruiter_view(session: AsyncSession, interview: m.Interview) -> dict[str, Any]:
    """Everything the recruiter may see. A job that hides names also hides them in the answers."""
    job = await jobs_svc.get_job(session, interview.job_id)
    candidate = await jobs_svc.get_candidate(session, interview.job_id, interview.candidate_id)
    rows = await messages(session, interview)
    return {
        "status": interview.status,
        "token": interview.token if interview.status != m.InterviewStatus.FINISHED else None,
        "expired": _expired(interview),
        "created_at": interview.created_at,
        "expires_at": interview.expires_at,
        "started_at": interview.started_at,
        "finished_at": interview.finished_at,
        "total_questions": len(interview.questions),
        "answered_questions": len({r.question for r in rows if r.kind == "answer"}),
        "messages": [
            {
                "id": str(r.id),
                "kind": r.kind,
                "question": r.question,
                "text": redact_message(r.text, candidate.display_name)
                if job.blind_names and r.kind == "answer"
                else r.text,
                "created_at": r.created_at,
            }
            for r in rows
        ],
        "report": interview.report,
        "report_error": interview.report_error,
    }


# ---------- the candidate's side ----------


def _expired(interview: m.Interview) -> bool:
    return interview.status != m.InterviewStatus.FINISHED and interview.expires_at < _now()


async def by_token(session: AsyncSession, token: str, *, lock: bool = False) -> m.Interview:
    stmt = select(m.Interview).where(m.Interview.token == token)
    if lock:  # two tabs, or a double click, must not both write the next message
        stmt = stmt.with_for_update()
    interview = await session.scalar(stmt)
    if interview is None:
        raise NotFoundError("this interview link does not work; ask for a new one")
    return interview


def _require_open(interview: m.Interview) -> None:
    if interview.status == m.InterviewStatus.FINISHED:
        raise ConflictError("this interview is finished")
    if _expired(interview):
        raise ConflictError("this interview link has expired; ask for a new one")


async def candidate_view(session: AsyncSession, interview: m.Interview) -> dict[str, Any]:
    """What the person with the link sees: never the criteria, the purpose of a question, a score
    or their own name (a forwarded link must not say who it was for)."""
    job = await jobs_svc.get_job(session, interview.job_id)
    rows = await messages(session, interview)
    return {
        "job_title": job.title,
        "status": interview.status,
        "expired": _expired(interview),
        "expires_at": interview.expires_at,
        "total_questions": len(interview.questions),
        "question": rows[-1].question if rows else 0,
        "turn": len(rows),
        "max_answer_chars": MAX_ANSWER_CHARS,
        "messages": [
            {"kind": r.kind, "question": r.question, "lead": r.lead, "text": r.text} for r in rows
        ],
    }


def _say(
    session: AsyncSession,
    interview: m.Interview,
    rows: list[m.InterviewMessage],
    *,
    kind: str,
    question: int,
    text: str,
    lead: str | None = None,
) -> None:
    row = m.InterviewMessage(
        interview_id=interview.id,
        ordinal=len(rows),
        question=question,
        kind=kind,
        lead=lead,
        text=text,
    )
    session.add(row)
    rows.append(row)


async def start(session: AsyncSession, token: str) -> m.Interview:
    interview = await by_token(session, token, lock=True)
    _require_open(interview)
    if interview.status == m.InterviewStatus.READY:
        interview.status = m.InterviewStatus.IN_PROGRESS
        interview.started_at = _now()
        _say(
            session,
            interview,
            [],
            kind="question",
            question=0,
            text=interview.questions[0]["question"],
        )
        session.add(_audit("candidate", "interview_started", interview.candidate_id))
        await session.flush()
    return interview


async def answer(session: AsyncSession, token: str, *, text: str, turn: int) -> m.Interview:
    """Save an answer and write the next message.

    `turn` is how many messages the page had when the person answered. If the interview has moved
    on since (a retry after a lost response, a second tab), nothing is saved twice.
    """
    interview = await by_token(session, token, lock=True)
    _require_open(interview)
    if interview.status != m.InterviewStatus.IN_PROGRESS:
        raise ConflictError("start the interview first")
    rows = await messages(session, interview)
    if turn != len(rows):
        return interview
    current = rows[-1].question
    _say(session, interview, rows, kind="answer", question=current, text=text.strip())

    move = await _next_move(session, interview, rows)
    if move is not None and move.action != "move_on":
        _say(session, interview, rows, kind=move.action, question=current, text=move.message)
    elif current + 1 < len(interview.questions):
        _say(
            session,
            interview,
            rows,
            kind="question",
            question=current + 1,
            text=interview.questions[current + 1]["question"],
            lead=move.message if move else None,
        )
    else:
        _finish(session, interview, rows)
    await session.flush()
    return interview


async def finish(session: AsyncSession, token: str) -> m.Interview:
    """The candidate ends early. What they answered still counts."""
    interview = await by_token(session, token, lock=True)
    if interview.status == m.InterviewStatus.FINISHED:
        return interview
    _require_open(interview)
    rows = await messages(session, interview)
    if not any(r.kind == "answer" for r in rows):
        raise ConflictError("answer at least one question before finishing")
    _finish(session, interview, rows)
    await session.flush()
    return interview


def _finish(
    session: AsyncSession, interview: m.Interview, rows: Sequence[m.InterviewMessage]
) -> None:
    interview.status = m.InterviewStatus.FINISHED
    interview.finished_at = _now()
    answered = len({r.question for r in rows if r.kind == "answer"})
    session.add(
        _audit(
            "candidate",
            "interview_finished",
            interview.candidate_id,
            answered=answered,
            questions=len(interview.questions),
        )
    )


async def _next_move(
    session: AsyncSession, interview: m.Interview, rows: Sequence[m.InterviewMessage]
) -> InterviewTurn | None:
    """Ask the model how to react to the last answer. None means: just go on.

    A model problem must not stop someone in the middle of their interview, so any error here
    only costs the follow-up.
    """
    current = rows[-1].question
    here = [r for r in rows if r.question == current]
    used = [r.kind for r in here]
    allowed = ["move_on"]
    if used.count("follow_up") < MAX_FOLLOW_UPS:
        allowed.append("follow_up")
    if used.count("clarify") < MAX_CLARIFICATIONS:
        allowed.append("clarify")

    job = await jobs_svc.get_job(session, interview.job_id)
    candidate = await jobs_svc.get_candidate(session, interview.job_id, interview.candidate_id)
    prepared = interview.questions[current]
    try:
        async with asyncio.timeout(TURN_TIMEOUT), session.begin_nested():
            move = await llm.structured_call(
                InterviewTurn,
                "interview_turn",
                tier="fast",
                session=session,
                node="interview_turn",
                job_id=interview.job_id,
                candidate_id=interview.candidate_id,
                job_title=job.title,
                question=prepared["question"],
                purpose=prepared["why"],
                allowed=", ".join(allowed),
                conversation=_transcript(here, candidate.display_name),
            )
    except Exception as exc:
        log.warning("interview_turn_failed", interview_id=str(interview.id), error=str(exc))
        return None
    message = move.message.strip()
    if move.action not in allowed or not message or len(message) > MAX_MESSAGE_CHARS:
        return None
    return InterviewTurn(action=move.action, message=message)


def _transcript(rows: Sequence[m.InterviewMessage], name: str, *, ids: bool = False) -> str:
    """The conversation as the model sees it: without the person's name or contact details."""
    out = []
    for r in rows:
        if r.kind == "answer":
            tag = f"[{r.id}] " if ids else ""
            out.append(f"{tag}Candidate: {redact_message(r.text, name)}")
        else:
            out.append(f"Interviewer: {r.text}")
    return "\n\n".join(out)


# ---------- the report ----------

_tasks: dict[uuid.UUID, "asyncio.Task[None]"] = {}


def launch_report(interview_id: uuid.UUID) -> None:
    """Write the report in the background, so the candidate's last answer returns at once."""
    if interview_id in _tasks:
        return
    task = asyncio.create_task(_write_report(interview_id), name=f"report-{interview_id}")
    _tasks[interview_id] = task
    task.add_done_callback(lambda _: _tasks.pop(interview_id, None))


async def wait_reports() -> None:
    """Wait for reports being written (used by tests)."""
    await asyncio.gather(*list(_tasks.values()), return_exceptions=True)


async def resume_reports() -> int:
    """On startup, write the reports that were cut off when the server stopped."""
    async with session_scope() as s:
        ids = (
            await s.scalars(
                select(m.Interview.id).where(
                    m.Interview.status == m.InterviewStatus.FINISHED,
                    m.Interview.report.is_(None),
                    m.Interview.report_error.is_(None),
                )
            )
        ).all()
    for interview_id in ids:
        launch_report(interview_id)
    return len(ids)


async def retry_report(session: AsyncSession, job_id: uuid.UUID, candidate_id: uuid.UUID) -> None:
    await jobs_svc.get_candidate(session, job_id, candidate_id)
    interview = await find(session, candidate_id)
    if interview is None or interview.status != m.InterviewStatus.FINISHED:
        raise ConflictError("there is no finished interview to report on")
    if interview.report is not None:
        raise ConflictError("the report is already there")
    interview.report_error = None
    await session.commit()  # the background task reads this row
    launch_report(interview.id)


async def _write_report(interview_id: uuid.UUID) -> None:
    try:
        async with session_scope() as s:
            interview = await s.get(m.Interview, interview_id)
            if interview is None or interview.report is not None:
                return
            interview.report = await _score(s, interview)
            interview.report_error = None
            s.add(
                _audit(
                    "agent:interview_report",
                    "interview_scored",
                    interview.candidate_id,
                    criteria=len(interview.report["scores"]),
                )
            )
    except Exception as exc:
        log.warning("interview_report_failed", interview_id=str(interview_id), error=str(exc))
        # Only our own errors are written for people; anything else would show internals.
        reason = str(exc) if isinstance(exc, HireLoopError) else "The AI could not be reached."
        async with session_scope() as s:
            interview = await s.get(m.Interview, interview_id)
            if interview is not None:
                interview.report_error = reason


async def _score(session: AsyncSession, interview: m.Interview) -> dict[str, Any]:
    """Score the answers on the criteria the questions were about, with verified quotes."""
    job = await jobs_svc.get_job(session, interview.job_id)
    candidate = await jobs_svc.get_candidate(session, interview.job_id, interview.candidate_id)
    rubric = await jobs_svc.approved_rubric(session, interview.job_id)
    known = {c["name"]: c for c in (rubric.criteria if rubric else [])}
    rows = await messages(session, interview)
    answered = {r.question for r in rows if r.kind == "answer"}

    def criteria_of(indexes: set[int]) -> list[str]:
        asked = [q["criterion"] for i, q in enumerate(interview.questions) if i in indexes]
        return list(dict.fromkeys(asked))

    names = criteria_of(answered)
    criteria = [
        {
            "name": n,
            "description": known.get(n, {}).get("description", ""),
            "weight": known.get(n, {}).get("weight", 1),
            "questions": [
                q["question"]
                for i, q in enumerate(interview.questions)
                if q["criterion"] == n and i in answered
            ],
        }
        for n in names
    ]

    async def ask(feedback: str) -> ScreeningResult:
        return await llm.structured_call(
            ScreeningResult,
            "interview_report",
            tier="strong",
            session=session,
            node="interview_report",
            job_id=interview.job_id,
            candidate_id=interview.candidate_id,
            job_title=job.title,
            criteria=json.dumps(criteria, indent=2),
            feedback=feedback,
            interview=_transcript(rows, candidate.display_name, ids=True),
        )

    checked = await checked_scores(
        session,
        ask,
        criteria=criteria,
        sources={
            str(r.id): redact_message(r.text, candidate.display_name)
            for r in rows
            if r.kind == "answer"
        },
        job_id=interview.job_id,
        candidate_id=interview.candidate_id,
    )
    overall, _ = weighted_score(criteria, {r["criterion"]: r["score"] for r in checked.rows})
    everything = criteria_of(set(range(len(interview.questions))))
    return {
        "overall": overall,
        "scores": checked.rows,
        "not_asked": [n for n in everything if n not in names],
        "model": get_settings().model_strong,
        "prompt_version": load_prompt("interview_report")[2],
    }
