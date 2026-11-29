"""Graph nodes: plain async functions, state in, partial state out.

Interrupt nodes re-run from the top when resumed, so nothing with side effects runs before
`interrupt()` in them.
"""

import asyncio
import json
import uuid
from datetime import UTC, datetime
from typing import Any

from langgraph.types import Send, interrupt
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from tenacity import AsyncRetrying, retry_if_exception, stop_after_attempt, wait_exponential

from app.agents.scoring import normalise_screening, rank_candidates
from app.agents.state import PipelineState, RubricDraft, ScreeningResult
from app.config import get_settings
from app.core import models as m
from app.core.db import session_scope
from app.core.errors import NotFoundError, PermanentError
from app.core.llm import load_prompt, structured_call
from app.core.logging import log
from app.rag.retrieve import SearchHit, search
from app.services import jobs as jobs_svc

CHUNKS_PER_CRITERION = 3
SCREEN_ATTEMPTS = 3
# Tests replace this with wait_none().
screen_wait = wait_exponential(multiplier=1, max=10)


_limiter: tuple[asyncio.AbstractEventLoop, asyncio.Semaphore] | None = None


def _screening_slot() -> asyncio.Semaphore:
    """Bound parallel screening so a big batch cannot trip provider rate or credit limits."""
    global _limiter
    loop = asyncio.get_running_loop()
    if _limiter is None or _limiter[0] is not loop:
        _limiter = (loop, asyncio.Semaphore(get_settings().screening_concurrency))
    return _limiter[1]


def _audit(actor: str, action: str, target: str, **detail: Any) -> m.AuditLog:
    return m.AuditLog(actor=actor, action=action, target=target, detail=detail)


# ---------- rubric ----------


async def draft_rubric(state: PipelineState) -> dict[str, Any]:
    job_id = uuid.UUID(state["job_id"])
    async with session_scope() as s:
        job = await jobs_svc.get_job(s, job_id)
        draft = await structured_call(
            RubricDraft,
            "rubric",
            tier="strong",
            session=s,
            node="draft_rubric",
            job_id=job_id,
            job_title=job.title,
            job_description=job.description,
            feedback=state.get("feedback") or "none",
        )
        criteria = [c.model_dump() for c in draft.criteria]
        rubric = m.Rubric(job_id=job_id, criteria=criteria)
        s.add(rubric)
        await s.flush()
        s.add(
            m.Approval(
                job_id=job_id,
                kind=m.ApprovalKind.RUBRIC,
                payload={"rubric_id": str(rubric.id), "criteria": criteria},
            )
        )
        job.status = m.JobStatus.WAITING_APPROVAL
        s.add(
            _audit("agent:draft_rubric", "rubric_drafted", f"job:{job_id}", criteria=len(criteria))
        )
    return {"rubric_id": str(rubric.id), "rubric": criteria, "approved": False}


async def approve_rubric(state: PipelineState) -> dict[str, Any]:
    """Pause until the recruiter approves, edits or rejects the rubric."""
    decision: dict[str, Any] = interrupt(
        {
            "kind": "rubric",
            "job_id": state["job_id"],
            "rubric_id": state["rubric_id"],
            "criteria": state["rubric"],
        }
    )
    approved = bool(decision.get("approved"))
    criteria = decision.get("criteria") or state["rubric"]
    job_id = uuid.UUID(state["job_id"])
    now = datetime.now(UTC)

    async with session_scope() as s:
        rubric = await s.get(m.Rubric, uuid.UUID(state["rubric_id"]))
        approval = await s.scalar(
            select(m.Approval).where(
                m.Approval.job_id == job_id,
                m.Approval.kind == m.ApprovalKind.RUBRIC,
                m.Approval.payload["rubric_id"].astext == state["rubric_id"],
            )
        )
        if rubric is None or approval is None:
            raise NotFoundError(f"rubric {state['rubric_id']} not found")
        approval.status = m.ApprovalStatus.APPROVED if approved else m.ApprovalStatus.REJECTED
        approval.decided_at = now
        s.add(_audit("user", "rubric_approved" if approved else "rubric_rejected", f"job:{job_id}"))
        if not approved:
            return {"approved": False, "feedback": decision.get("feedback") or ""}

        rubric.criteria = criteria
        rubric.approved_at = now
        job = await jobs_svc.get_job(s, job_id)
        job.status = m.JobStatus.RUNNING
        ids = await s.scalars(
            select(m.Candidate.id)
            .where(m.Candidate.job_id == job_id)
            .order_by(m.Candidate.created_at)
        )
        return {
            "approved": True,
            "rubric": criteria,
            "candidate_ids": [str(i) for i in ids.all()],
            "feedback": "",
        }


def route_after_approval(state: PipelineState) -> list[Send] | str:
    if not state.get("approved"):
        return "draft_rubric"  # rejected: redraft using the recruiter's feedback
    candidate_ids = state.get("candidate_ids") or []
    if not candidate_ids:
        return "rank"
    return [
        Send(
            "screen_candidate",
            {"job_id": state["job_id"], "candidate_id": cid, "rubric": state["rubric"]},
        )
        for cid in candidate_ids
    ]


# ---------- screening ----------


def _format_chunks(chunks: dict[str, SearchHit]) -> str:
    return "\n\n".join(
        f"[{cid}] ({h.section}, page {h.page})\n{h.text}" for cid, h in chunks.items()
    )


async def _screen_once(
    job_id: uuid.UUID, candidate_id: uuid.UUID, criteria: list[dict[str, Any]]
) -> int:
    async with session_scope() as s:
        job = await jobs_svc.get_job(s, job_id)
        chunks: dict[str, SearchHit] = {}
        for c in criteria:
            hits = await search(
                s,
                f"{c['name']} {c['description']}",
                job_id=job_id,
                candidate_id=candidate_id,
                k=CHUNKS_PER_CRITERION,
            )
            for h in hits:
                chunks.setdefault(str(h.chunk_id), h)
        if not chunks:
            raise PermanentError("no resume text to screen")

        result = await structured_call(
            ScreeningResult,
            "screen",
            tier="fast",
            session=s,
            node="screen_candidate",
            job_id=job_id,
            candidate_id=candidate_id,
            job_title=job.title,
            rubric=json.dumps(criteria, indent=2),
            resume_chunks=_format_chunks(chunks),
        )
        rows = normalise_screening(result, criteria, {cid: h.text for cid, h in chunks.items()})
        model_name = get_settings().model_fast
        version = load_prompt("screen")[2]
        stmt = insert(m.Evaluation).values(
            [
                {**r, "candidate_id": candidate_id, "model": model_name, "prompt_version": version}
                for r in rows
            ]
        )
        # Idempotent: re-running a node overwrites, never duplicates.
        await s.execute(
            stmt.on_conflict_do_update(
                constraint="uq_evaluations_candidate_criterion",
                set_={
                    "score": stmt.excluded.score,
                    "rationale": stmt.excluded.rationale,
                    "evidence": stmt.excluded.evidence,
                    "model": stmt.excluded.model,
                    "prompt_version": stmt.excluded.prompt_version,
                },
            )
        )
        candidate = await s.get(m.Candidate, candidate_id)
        if candidate is not None:
            candidate.stage = m.CandidateStage.SCREENING
        s.add(
            _audit(
                "agent:screen_candidate",
                "screened",
                f"candidate:{candidate_id}",
                criteria=len(rows),
            )
        )
        return len(rows)


async def _mark_needs_review(candidate_id: uuid.UUID, reason: str) -> None:
    async with session_scope() as s:
        candidate = await s.get(m.Candidate, candidate_id)
        if candidate is not None:
            candidate.stage = m.CandidateStage.NEEDS_REVIEW
        s.add(
            _audit(
                "agent:screen_candidate", "needs_review", f"candidate:{candidate_id}", reason=reason
            )
        )


async def screen_candidate(payload: dict[str, Any]) -> dict[str, Any]:
    """Score one candidate. Runs once per candidate in parallel via `Send`.

    After the retries run out the candidate goes to `needs_review` and the job carries on.
    """
    job_id = uuid.UUID(payload["job_id"])
    cid = payload["candidate_id"]
    candidate_id = uuid.UUID(cid)
    try:
        async for attempt in AsyncRetrying(
            stop=stop_after_attempt(SCREEN_ATTEMPTS),
            wait=screen_wait,
            # Never retry a permanent error, and never swallow task cancellation (shutdown).
            retry=retry_if_exception(
                lambda e: isinstance(e, Exception) and not isinstance(e, PermanentError)
            ),
            reraise=True,
        ):
            with attempt:
                async with _screening_slot():
                    await _screen_once(job_id, candidate_id, payload["rubric"])
    except Exception as exc:
        log.warning("screening_failed", candidate_id=cid, error=str(exc))
        await _mark_needs_review(candidate_id, str(exc))
        return {"needs_review": [cid]}
    return {"screened": [cid]}


# ---------- ranking ----------


async def rank(state: PipelineState) -> dict[str, Any]:
    job_id = uuid.UUID(state["job_id"])
    screened = [uuid.UUID(c) for c in state.get("screened", [])]
    scores: dict[str, dict[str, float]] = {}
    async with session_scope() as s:
        if screened:
            rows = await s.execute(
                select(m.Evaluation.candidate_id, m.Evaluation.criterion, m.Evaluation.score).where(
                    m.Evaluation.candidate_id.in_(screened)
                )
            )
            for candidate_id, criterion, score in rows.all():
                scores.setdefault(str(candidate_id), {})[criterion] = score
        job = await jobs_svc.get_job(s, job_id)
        job.status = m.JobStatus.DONE
        s.add(_audit("agent:rank", "ranked", f"job:{job_id}", candidates=len(scores)))
    return {"ranking": rank_candidates(state["rubric"], scores)}
