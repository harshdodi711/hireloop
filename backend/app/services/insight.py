"""Read-only views for the UI: job counts, candidate detail and the live pipeline snapshot."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from langgraph.graph.state import CompiledStateGraph
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core import models as m
from app.core.errors import NotFoundError
from app.core.pricing import cost_usd, has_price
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
    candidate = await jobs_svc.get_candidate(session, job_id, candidate_id)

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

    outreach = await session.scalars(
        select(m.Approval).where(
            m.Approval.job_id == job_id, m.Approval.kind == m.ApprovalKind.OUTREACH
        )
    )
    questions: list[dict[str, Any]] = []
    for a in outreach.all():
        if a.payload.get("candidate_id") == str(candidate_id):
            questions = a.payload.get("questions", [])

    doc = (
        await session.execute(
            select(m.Document.filename, m.Document.file_data.is_not(None))
            .where(m.Document.candidate_id == candidate_id)
            .order_by(m.Document.created_at.desc())
            .limit(1)
        )
    ).first()

    return {
        "id": candidate.id,
        "display_name": candidate.display_name,
        "filename": doc[0] if doc else None,
        "has_file": bool(doc and doc[1]),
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
        "github": None,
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


async def _interview_progress(session: AsyncSession, job_id: uuid.UUID) -> dict[str, str]:
    rows = await session.execute(
        select(
            m.Interview.candidate_id,
            m.Interview.status,
            func.count(m.InterviewMessage.id),
            m.Interview.report.is_not(None),
            m.Interview.report_error.is_not(None),
        )
        .outerjoin(m.InterviewMessage, m.InterviewMessage.interview_id == m.Interview.id)
        .where(m.Interview.job_id == job_id)
        .group_by(m.Interview.id)
        .order_by(m.Interview.candidate_id)
    )
    return {
        str(cid): f"{status}:{n}:{'scored' if done else 'failed' if failed else 'open'}"
        for cid, status, n, done, failed in rows.all()
    }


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
            if a.action == "round_started":  # these steps are happening again
                for done in ("ranked", "shortlist_decided", "interview_ready"):
                    milestones.pop(done, None)
            milestones[a.action] = a.detail
    names = {f"candidate:{c.id}": c.display_name for c in candidates}
    return {
        "job_id": str(job_id),
        "status": status["status"],
        "phase": _phase(status["status"], status["next_steps"], pending_kind),
        "pending_kind": pending_kind,
        "candidates_total": status["candidates_total"],
        "candidates_scored": status["candidates_scored"],
        "candidates_needs_review": status["candidates_needs_review"],
        "candidates_new": status["candidates_new"],
        "candidates_undecided": status["candidates_undecided"],
        "round": status["round"],
        "stages": {str(c.id): c.stage.value for c in candidates},
        "milestones": milestones,
        # Changes with every interview answer, so the open page follows along.
        "interviews": await _interview_progress(session, job_id),
        # Critic: how many times it sent a score back for another try.
        "critic_retries": sum(
            max(0, int(a.detail.get("critic_attempts", 1)) - 1) for a in screened
        ),
        "github_checked": 0,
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


async def usage_summary(session: AsyncSession, job_id: uuid.UUID) -> dict[str, Any]:
    """Tokens and estimated cost for a job, by agent step and by candidate.

    Cost is computed from token counts and list prices (`core/pricing.py`). A model without a
    known price contributes tokens but no cost, and is listed in `unpriced_models`.
    """
    await jobs_svc.get_job(session, job_id)
    rows = await session.execute(
        select(
            m.LlmUsage.node,
            m.LlmUsage.model,
            m.LlmUsage.candidate_id,
            func.count(),
            func.coalesce(func.sum(m.LlmUsage.input_tokens), 0),
            func.coalesce(func.sum(m.LlmUsage.output_tokens), 0),
        )
        .where(m.LlmUsage.job_id == job_id)
        .group_by(m.LlmUsage.node, m.LlmUsage.model, m.LlmUsage.candidate_id)
    )

    by_node: dict[str, dict[str, Any]] = {}
    by_candidate: dict[uuid.UUID, dict[str, Any]] = {}
    unpriced: set[str] = set()
    total = {"calls": 0, "input_tokens": 0, "output_tokens": 0, "cost_usd": 0.0}

    for node, model, candidate_id, calls, tokens_in, tokens_out in rows.all():
        cost = cost_usd(model, int(tokens_in), int(tokens_out))
        if cost is None:
            unpriced.add(model)
        buckets = [
            by_node.setdefault(
                node,
                {"node": node, "calls": 0, "input_tokens": 0, "output_tokens": 0, "cost_usd": 0.0},
            )
        ]
        if candidate_id is not None:
            buckets.append(
                by_candidate.setdefault(
                    candidate_id,
                    {
                        "candidate_id": candidate_id,
                        "calls": 0,
                        "input_tokens": 0,
                        "output_tokens": 0,
                        "cost_usd": 0.0,
                    },
                )
            )
        for bucket in [*buckets, total]:
            bucket["calls"] += calls
            bucket["input_tokens"] += int(tokens_in)
            bucket["output_tokens"] += int(tokens_out)
            bucket["cost_usd"] += cost or 0.0

    per_candidate_cost = [c["cost_usd"] for c in by_candidate.values()]
    return {
        "total": total,
        "by_node": sorted(by_node.values(), key=lambda b: b["cost_usd"], reverse=True),
        "by_candidate": sorted(by_candidate.values(), key=lambda b: b["cost_usd"], reverse=True),
        "avg_cost_per_candidate": (sum(per_candidate_cost) / len(per_candidate_cost))
        if per_candidate_cost
        else None,
        "unpriced_models": sorted(unpriced),
        "langfuse_enabled": get_settings().langfuse_enabled,
    }


async def waiting_on(
    session: AsyncSession, job_ids: list[uuid.UUID]
) -> dict[uuid.UUID, m.ApprovalKind]:
    """The approval each job is waiting on, if any (the oldest open one)."""
    if not job_ids:
        return {}
    rows = await session.execute(
        select(m.Approval.job_id, m.Approval.kind)
        .where(m.Approval.job_id.in_(job_ids), m.Approval.status == m.ApprovalStatus.PENDING)
        .order_by(m.Approval.created_at.desc())
    )
    out: dict[uuid.UUID, m.ApprovalKind] = {}
    for job_id, kind in rows.all():
        out[job_id] = kind  # later rows are older, so the oldest open approval wins
    return out


async def overview(session: AsyncSession) -> dict[str, Any]:
    """Everything the dashboard and analytics pages need, across all jobs."""
    jobs = await jobs_svc.list_jobs(session)
    ids = [j.id for j in jobs]
    title = {j.id: j.title for j in jobs}
    created = {j.id: j.created_at for j in jobs}
    counts = await job_counts(session, ids)

    stage_rows = await session.execute(
        select(m.Candidate.stage, func.count()).group_by(m.Candidate.stage)
    )
    stages = {s.value: 0 for s in m.CandidateStage}
    for stage, n in stage_rows.all():
        stages[stage.value] = n

    pending = await session.execute(
        select(m.Approval)
        .where(m.Approval.status == m.ApprovalStatus.PENDING)
        .order_by(m.Approval.created_at)
    )
    waiting = [
        {
            "approval_id": a.id,
            "kind": a.kind,
            "job_id": a.job_id,
            "job_title": title.get(a.job_id, "Deleted job"),
            "created_at": a.created_at,
        }
        for a in pending.scalars().all()
        if a.job_id in title
    ]

    usage = await session.execute(
        select(
            m.LlmUsage.job_id,
            m.LlmUsage.model,
            func.count(),
            func.coalesce(func.sum(m.LlmUsage.input_tokens), 0),
            func.coalesce(func.sum(m.LlmUsage.output_tokens), 0),
        )
        .where(m.LlmUsage.job_id.in_(ids))
        .group_by(m.LlmUsage.job_id, m.LlmUsage.model)
    )
    by_job: dict[uuid.UUID, dict[str, Any]] = {}
    unpriced: set[str] = set()
    for job_id, model, calls, tin, tout in usage.all():
        if job_id is None:
            continue
        cost = cost_usd(model, int(tin), int(tout))
        if cost is None:
            unpriced.add(model)
        row = by_job.setdefault(
            job_id,
            {
                "job_id": job_id,
                "job_title": title[job_id],
                "created_at": created[job_id],
                "calls": 0,
                "tokens": 0,
                "cost_usd": 0.0,
            },
        )
        row["calls"] += calls
        row["tokens"] += int(tin) + int(tout)
        row["cost_usd"] += cost or 0.0

    scored = sum(c["scored"] for c in counts.values())
    total_cost = sum(r["cost_usd"] for r in by_job.values())
    return {
        "totals": {
            "jobs": len(jobs),
            "active_jobs": sum(
                1 for j in jobs if j.status in (m.JobStatus.RUNNING, m.JobStatus.WAITING_APPROVAL)
            ),
            "candidates": sum(c["total"] for c in counts.values()),
            "scored": scored,
            "needs_review": sum(c["needs_review"] for c in counts.values()),
        },
        "stages": stages,
        "waiting_on_you": waiting,
        "cost": {
            "total_usd": total_cost,
            "per_scored_candidate_usd": (total_cost / scored) if scored else None,
            "by_job": sorted(by_job.values(), key=lambda r: r["cost_usd"], reverse=True),
            "unpriced_models": sorted(unpriced),
        },
    }


async def usage_report(session: AsyncSession, days: int) -> dict[str, Any]:
    """AI use over the last `days` days (UTC): per day, per agent step and per model."""
    today = datetime.now(UTC).date()
    first = today - timedelta(days=days - 1)
    day = func.date(func.timezone("UTC", m.LlmUsage.created_at))
    rows = await session.execute(
        select(
            day,
            m.LlmUsage.node,
            m.LlmUsage.model,
            func.count(),
            func.coalesce(func.sum(m.LlmUsage.input_tokens), 0),
            func.coalesce(func.sum(m.LlmUsage.output_tokens), 0),
        )
        .where(day >= first)
        .group_by(day, m.LlmUsage.node, m.LlmUsage.model)
    )

    def bucket(name: str) -> dict[str, Any]:
        return {"name": name, "calls": 0, "tokens": 0, "cost_usd": 0.0}

    # Every day is present, so a quiet day shows as zero instead of disappearing.
    by_day = {d: bucket(d) for d in ((first + timedelta(days=i)).isoformat() for i in range(days))}
    by_step: dict[str, dict[str, Any]] = {}
    by_model: dict[str, dict[str, Any]] = {}
    for on, node, model, calls, tokens_in, tokens_out in rows.all():
        for b in (
            by_day[on.isoformat()],
            by_step.setdefault(node, bucket(node)),
            by_model.setdefault(model, bucket(model)),
        ):
            b["calls"] += calls
            b["tokens"] += int(tokens_in) + int(tokens_out)
            b["cost_usd"] += cost_usd(model, int(tokens_in), int(tokens_out)) or 0.0

    def biggest_first(groups: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
        return sorted(groups.values(), key=lambda b: b["tokens"], reverse=True)

    return {
        "by_day": list(by_day.values()),
        "by_step": biggest_first(by_step),
        "by_model": biggest_first(by_model),
        "unpriced_models": sorted(name for name in by_model if not has_price(name)),
    }
