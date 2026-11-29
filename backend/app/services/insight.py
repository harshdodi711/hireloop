"""Read-only views for the UI: job counts, candidate detail and the live pipeline snapshot."""

import uuid
from typing import Any

from langgraph.graph.state import CompiledStateGraph
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import models as m
from app.core.errors import NotFoundError
from app.services import jobs as jobs_svc
from app.services import pipeline as pipeline_svc

ACTIVITY_LIMIT = 30

# Which graph node is running -> the phase the UI shows.
_PHASE_BY_NODE = {
    "draft_rubric": "rubric_draft",
    "approve_rubric": "rubric_approval",
    "screen_candidate": "screening",
    "rank": "screening",
    "approve_shortlist": "shortlist_approval",
    "interview_kit": "interview_kit",
    "approve_outreach": "outreach_approval",
    "send_outreach": "sending",
}


async def job_counts(
    session: AsyncSession, job_ids: list[uuid.UUID]
) -> dict[uuid.UUID, dict[str, int]]:
    counts = {j: {"total": 0, "scored": 0, "needs_review": 0} for j in job_ids}
    if not job_ids:
        return counts
    total = await session.execute(
        select(m.Candidate.job_id, func.count())
        .where(m.Candidate.job_id.in_(job_ids))
        .group_by(m.Candidate.job_id)
    )
    for job_id, n in total.all():
        counts[job_id]["total"] = n
    scored = await session.execute(
        select(m.Candidate.job_id, func.count(func.distinct(m.Evaluation.candidate_id)))
        .join(m.Candidate, m.Candidate.id == m.Evaluation.candidate_id)
        .where(m.Candidate.job_id.in_(job_ids))
        .group_by(m.Candidate.job_id)
    )
    for job_id, n in scored.all():
        counts[job_id]["scored"] = n
    review = await session.execute(
        select(m.Candidate.job_id, func.count())
        .where(m.Candidate.job_id.in_(job_ids), m.Candidate.stage == m.CandidateStage.NEEDS_REVIEW)
        .group_by(m.Candidate.job_id)
    )
    for job_id, n in review.all():
        counts[job_id]["needs_review"] = n
    return counts


async def candidate_detail(
    session: AsyncSession, job_id: uuid.UUID, candidate_id: uuid.UUID
) -> dict[str, Any]:
    """Everything the evidence drawer needs for one candidate.

    `chunks` is the redacted resume text, in order, so the UI can highlight each cited quote
    in place. It is the same text the models saw; the original is never exposed here.
    """
    candidate = await session.get(m.Candidate, candidate_id)
    if candidate is None or candidate.job_id != job_id:
        raise NotFoundError(f"candidate {candidate_id} not found")

    chunks = (
        await session.scalars(
            select(m.Chunk).where(m.Chunk.candidate_id == candidate_id).order_by(m.Chunk.ordinal)
        )
    ).all()
    evals = (
        await session.scalars(
            select(m.Evaluation)
            .where(m.Evaluation.candidate_id == candidate_id)
            .order_by(m.Evaluation.created_at)
        )
    ).all()

    rank: dict[str, Any] | None = None
    criteria: list[dict[str, Any]] = []
    try:
        ranking = await pipeline_svc.get_ranking(session, job_id)
        criteria = ranking["criteria"]
        total = len(ranking["ranking"])
        for row in ranking["ranking"]:
            if row["candidate_id"] == candidate_id:
                rank = {
                    "rank": row["rank"],
                    "of": total,
                    "score": row["score"],
                    "must_have_gaps": row["must_have_gaps"],
                }
    except NotFoundError:
        pass  # the rubric is not approved yet, so there is nothing to rank against

    weight = {c["name"]: c["weight"] for c in criteria}
    must = {c["name"]: bool(c.get("must_have")) for c in criteria}
    github = None
    if candidate.github_username:
        row = await session.get(m.GithubProfile, candidate.github_username.lower())
        github = row.data if row is not None and row.found else None

    outreach = await session.scalars(
        select(m.Approval).where(
            m.Approval.job_id == job_id, m.Approval.kind == m.ApprovalKind.OUTREACH
        )
    )
    questions: list[dict[str, Any]] = []
    for a in outreach.all():
        if a.payload.get("candidate_id") == str(candidate_id):
            questions = a.payload.get("questions", [])

    return {
        "id": candidate.id,
        "display_name": candidate.display_name,
        "stage": candidate.stage,
        "github_username": candidate.github_username,
        "flags": candidate.flags,
        "rank": rank,
        "evaluations": [
            {
                "criterion": e.criterion,
                "score": e.score,
                "rationale": e.rationale,
                "evidence": e.evidence,
                "weight": weight.get(e.criterion),
                "must_have": must.get(e.criterion, False),
            }
            for e in evals
        ],
        "chunks": [
            {"id": c.id, "section": c.section, "page": c.page, "text": c.text} for c in chunks
        ],
        "github": github,
        "interview_questions": questions,
    }


def _phase(status: m.JobStatus, next_steps: list[str], pending_kind: str | None) -> str:
    if status == m.JobStatus.FAILED:
        return "failed"
    if pending_kind:
        return f"{pending_kind}_approval"
    for node in next_steps:
        if node in _PHASE_BY_NODE:
            return _PHASE_BY_NODE[node]
    return "done" if status == m.JobStatus.DONE else "idle"


async def snapshot(
    session: AsyncSession, graph: CompiledStateGraph, job_id: uuid.UUID
) -> dict[str, Any]:
    """A small, comparable picture of the run. The UI refetches whenever it changes."""
    status = await pipeline_svc.get_status(session, graph, job_id)
    pending = status["pending_approval"]
    pending_kind = pending["kind"] if pending else None

    candidates = await jobs_svc.list_candidates(session, job_id)
    ids = [c.id for c in candidates]
    targets = [f"job:{job_id}", *[f"candidate:{i}" for i in ids]]
    audit = (
        await session.scalars(
            select(m.AuditLog)
            .where(m.AuditLog.target.in_(targets))
            .order_by(m.AuditLog.created_at.desc())
        )
    ).all()

    screened = [a for a in audit if a.action == "screened"]
    # What has happened so far (job-level events, latest detail wins), so the UI can show
    # which stages are done without depending on how much activity is shown.
    milestones: dict[str, dict[str, Any]] = {}
    for a in reversed(audit):  # oldest first, so the latest overwrites
        if a.target == f"job:{job_id}":
            milestones[a.action] = a.detail
    if any(a.action == "sent" for a in audit):
        milestones["sent"] = {}
    names = {f"candidate:{c.id}": c.display_name for c in candidates}
    return {
        "job_id": str(job_id),
        "status": status["status"],
        "phase": _phase(status["status"], status["next_steps"], pending_kind),
        "pending_kind": pending_kind,
        "candidates_total": status["candidates_total"],
        "candidates_scored": status["candidates_scored"],
        "candidates_needs_review": status["candidates_needs_review"],
        "stages": {str(c.id): c.stage.value for c in candidates},
        "milestones": milestones,
        # Critic: how many times it sent a score back for another try.
        "critic_retries": sum(
            max(0, int(a.detail.get("critic_attempts", 1)) - 1) for a in screened
        ),
        "github_checked": sum(1 for a in screened if a.detail.get("github")),
        "activity": [
            {
                "at": a.created_at.isoformat(),
                "actor": a.actor,
                "action": a.action,
                "target": a.target,
                "who": names.get(a.target),
                "detail": a.detail,
            }
            for a in audit[:ACTIVITY_LIMIT]
        ],
    }
