"""Graph nodes: plain async functions, state in, partial state out.

Interrupt nodes re-run from the top when resumed, so nothing with side effects runs before
`interrupt()` in them.
"""

import asyncio
import json
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from langgraph.graph import END
from langgraph.types import Send, interrupt
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from tenacity import AsyncRetrying, retry_if_exception, stop_after_attempt, wait_exponential

from app.agents.critic import evidence_issues, judge_support
from app.agents.scoring import (
    Issue,
    apply_critic_caps,
    dropped_evidence,
    normalise_screening,
    rank_candidates,
)
from app.agents.state import SCORE_MAX, PipelineState, RubricDraft, ScreeningResult
from app.config import get_settings
from app.core import llm
from app.core import models as m
from app.core.db import session_scope
from app.core.errors import CriticRejectedError, NotFoundError, PermanentError
from app.core.llm import load_prompt
from app.core.logging import log
from app.rag.retrieve import search
from app.services import jobs as jobs_svc
from app.tools.github import get_github_profile, profile_text

CHUNKS_PER_CRITERION = 3
SCREEN_ATTEMPTS = 3
# Tests replace this with wait_none().
screen_wait = wait_exponential(multiplier=1, max=10)


_limiter: tuple[asyncio.AbstractEventLoop, asyncio.Semaphore] | None = None


def _screening_slot() -> asyncio.Semaphore:
    """Bound parallel screening so a big batch cannot trip provider rate limits."""
    global _limiter
    loop = asyncio.get_running_loop()
    if _limiter is None or _limiter[0] is not loop:
        _limiter = (loop, asyncio.Semaphore(get_settings().screening_concurrency))
    return _limiter[1]


def _audit(actor: str, action: str, target: str, **detail: Any) -> m.AuditLog:
    return m.AuditLog(actor=actor, action=action, target=target, detail=detail)


# ---------- rubric ----------


async def _locked_rubric(s: AsyncSession, job_id: uuid.UUID) -> m.Rubric | None:
    return await s.scalar(
        select(m.Rubric)
        .where(
            m.Rubric.job_id == job_id,
            m.Rubric.spec.is_not(None),
            m.Rubric.approved_at.is_not(None),
        )
        .order_by(m.Rubric.created_at.desc())
        .limit(1)
    )


async def draft_rubric(state: PipelineState) -> dict[str, Any]:
    job_id = uuid.UUID(state["job_id"])
    async with session_scope() as s:
        locked = await _locked_rubric(s, job_id)
        if locked is not None:
            # HR built and locked this rubric at intake: score against it exactly as saved.
            return {
                "rubric_id": str(locked.id),
                "rubric": locked.criteria,
                "approved": True,
                "locked": True,
                "controls": dict((locked.spec or {}).get("controls") or {}),
            }
        job = await jobs_svc.get_job(s, job_id)
        draft = await llm.structured_call(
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
    if state.get("locked"):
        return await _start_screening(uuid.UUID(state["job_id"]), state["rubric"])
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
            .order_by(m.Candidate.created_at, m.Candidate.id)
        )
        return {
            "approved": True,
            "rubric": criteria,
            "candidate_ids": [str(i) for i in ids.all()],
            "feedback": "",
        }


async def _start_screening(job_id: uuid.UUID, criteria: list[dict[str, Any]]) -> dict[str, Any]:
    """A locked rubric needs no approval: mark the job running and fan out screening."""
    async with session_scope() as s:
        job = await jobs_svc.get_job(s, job_id)
        job.status = m.JobStatus.RUNNING
        ids = await s.scalars(
            select(m.Candidate.id)
            .where(m.Candidate.job_id == job_id)
            .order_by(m.Candidate.created_at, m.Candidate.id)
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


@dataclass(frozen=True)
class Source:
    """Text the model may cite: a resume chunk or the candidate's public GitHub profile."""

    label: str
    text: str


def _format_sources(sources: dict[str, Source]) -> str:
    return "\n\n".join(f"[{sid}] ({src.label})\n{src.text}" for sid, src in sources.items())


async def _gather_sources(
    session: AsyncSession,
    job_id: uuid.UUID,
    candidate: m.Candidate,
    criteria: list[dict[str, Any]],
) -> dict[str, Source]:
    sources: dict[str, Source] = {}
    for c in criteria:
        hits = await search(
            session,
            f"{c['name']} {c['description']}",
            job_id=job_id,
            candidate_id=candidate.id,
            k=CHUNKS_PER_CRITERION,
        )
        for h in hits:
            sources.setdefault(str(h.chunk_id), Source(f"{h.section}, page {h.page}", h.text))
    if not sources:
        raise PermanentError("no resume text to screen")

    if get_settings().github_enabled and candidate.github_username:
        result = await get_github_profile(candidate.github_username)
        if result.ok and result.data.get("found"):
            sid = f"github:{result.data['username']}"
            sources[sid] = Source("GitHub public profile", profile_text(result.data))
        elif not result.ok:
            log.info("github_unavailable", candidate_id=str(candidate.id), error=result.error)
    return sources


async def _screen_once(
    job_id: uuid.UUID, candidate_id: uuid.UUID, criteria: list[dict[str, Any]]
) -> int:
    """Screen, let the critic check it, re-screen with feedback, then save.

    Nothing is written until the critic passes the scores. If it still objects after
    `critic_max_retries` re-screens, the candidate goes to needs_review.
    """
    settings = get_settings()
    async with session_scope() as s:
        job = await jobs_svc.get_job(s, job_id)
        candidate = await s.get(m.Candidate, candidate_id)
        if candidate is None:
            raise NotFoundError(f"candidate {candidate_id} not found")
        sources = await _gather_sources(s, job_id, candidate, criteria)
        texts = {sid: src.text for sid, src in sources.items()}

        feedback = "none"
        issues: list[Issue] = []
        lowered = 0
        rows: list[dict[str, Any]] = []
        attempt = 0
        for attempt in range(1, settings.critic_max_retries + 2):
            result = await llm.structured_call(
                ScreeningResult,
                "screen",
                tier="fast",
                session=s,
                node="screen_candidate",
                job_id=job_id,
                candidate_id=candidate_id,
                job_title=job.title,
                rubric=json.dumps(criteria, indent=2),
                resume_chunks=_format_sources(sources),
                feedback=feedback,
            )
            rows = normalise_screening(result, criteria, texts)
            issues = evidence_issues(rows)
            if not issues and settings.critic_llm_judge:
                issues = await judge_support(
                    s, job_id=job_id, candidate_id=candidate_id, criteria=criteria, rows=rows
                )
            if not issues:
                break
            log.info(
                "critic_rejected",
                candidate_id=str(candidate_id),
                attempt=attempt,
                issues=[str(i) for i in issues],
                dropped=dropped_evidence(result, texts),
                sources=len(texts),
            )
            feedback = " | ".join(str(i) for i in issues)
        else:
            # The screener never satisfied the critic. If nothing it cited can be verified the
            # output is unusable; otherwise the critic's verdict wins and lowers the scores.
            if not any(r["evidence"] for r in rows):
                raise CriticRejectedError("no cited quote could be verified against the resume")
            rows, lowered = apply_critic_caps(rows, issues)

        model_name = settings.model_fast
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
        candidate.stage = m.CandidateStage.SCREENING
        flags = [f for f in candidate.flags if f != "critic_adjusted"]
        candidate.flags = [*flags, "critic_adjusted"] if lowered else flags
        s.add(
            _audit(
                "agent:screen_candidate",
                "screened",
                f"candidate:{candidate_id}",
                criteria=len(rows),
                critic_attempts=attempt,
                critic_lowered=lowered,
                github=any(sid.startswith("github:") for sid in sources),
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

    The critic loop runs inside this node so a candidate is saved only once its scores pass.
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


# ---------- ranking and shortlist proposal ----------


async def rank(state: PipelineState) -> dict[str, Any]:
    """Rank in code, then queue the shortlist for the recruiter's approval."""
    job_id = uuid.UUID(state["job_id"])
    controls = state.get("controls") or {}
    size = int(controls.get("shortlist_size") or get_settings().shortlist_size)
    # Intake's minimum score is a percentage of the 0-5 scale.
    min_score = float(controls.get("min_score") or 0) / 100 * SCORE_MAX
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
        ranking = rank_candidates(state["rubric"], scores)
        s.add(_audit("agent:rank", "ranked", f"job:{job_id}", candidates=len(ranking)))
        if not ranking:
            job.status = m.JobStatus.DONE  # nothing to shortlist
            return {"ranking": [], "shortlist": []}

        names = {
            c.id: c.display_name
            for c in (
                await s.scalars(select(m.Candidate).where(m.Candidate.id.in_(screened)))
            ).all()
        }
        top = [
            {**r, "display_name": names[uuid.UUID(r["candidate_id"])]}
            for r in ranking[: max(size * 2, 10)]
        ]
        suggested = [
            r["candidate_id"]
            for r in ranking
            if not r["must_have_gaps"] and float(r["score"]) >= min_score
        ][:size]
        payload = {"candidates": top, "suggested": suggested}

        # Idempotent: a re-run after a crash refreshes the open proposal instead of adding one.
        approval = await s.scalar(
            select(m.Approval).where(
                m.Approval.job_id == job_id,
                m.Approval.kind == m.ApprovalKind.SHORTLIST,
                m.Approval.status == m.ApprovalStatus.PENDING,
            )
        )
        if approval is None:
            approval = m.Approval(job_id=job_id, kind=m.ApprovalKind.SHORTLIST, payload=payload)
            s.add(approval)
        else:
            approval.payload = payload
        await s.flush()
        job.status = m.JobStatus.WAITING_APPROVAL
        return {
            "ranking": ranking,
            "shortlist_approval_id": str(approval.id),
            "shortlist_payload": payload,
        }


def route_after_rank(state: PipelineState) -> str:
    return "approve_shortlist" if state.get("ranking") else END
