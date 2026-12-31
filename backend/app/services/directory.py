"""Read-only lists across all jobs: every candidate, every interview kit, and the audit log."""

import uuid
from datetime import datetime
from typing import Any, Literal

from sqlalchemy import select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import models as m
from app.core.errors import InvalidDocumentError, NotFoundError
from app.services import jobs as jobs_svc
from app.services import pipeline as pipeline_svc

STRONG_SCORE = 4.0  # a criterion scoring at least this is listed as a strength


def _labels(job: m.Job, candidates: list[m.Candidate]) -> dict[uuid.UUID, str]:
    """How each candidate may be shown. A job that hides names shows "Candidate 01", in the same
    order as the job's own page, so a cross-job list never reveals a name the job hides."""
    if not job.blind_names:
        return {c.id: c.display_name for c in candidates}
    return {c.id: f"Candidate {i:02d}" for i, c in enumerate(candidates, start=1)}


async def list_all_candidates(session: AsyncSession) -> list[dict[str, Any]]:
    """Every candidate in every job, with their score and rank within that job."""
    out: list[dict[str, Any]] = []
    for job in await jobs_svc.list_jobs(session):
        candidates = await jobs_svc.list_candidates(session, job.id)
        labels = _labels(job, candidates)
        try:
            ranking = (await pipeline_svc.get_ranking(session, job.id))["ranking"]
        except NotFoundError:  # no approved criteria yet, so nobody has a score
            ranking = []
        ranked = {row["candidate_id"]: row for row in ranking}
        for c in candidates:
            row = ranked.get(c.id)
            out.append(
                {
                    "id": c.id,
                    "job_id": job.id,
                    "job_title": job.title,
                    "label": labels[c.id],
                    "stage": c.stage,
                    "flags": c.flags,
                    "created_at": c.created_at,
                    "score": row["score"] if row else None,
                    "rank": row["rank"] if row else None,
                    "must_have_gaps": row["must_have_gaps"] if row else [],
                    "strengths": [
                        e["criterion"]
                        for e in sorted(row["evaluations"], key=lambda e: -e["score"])
                        if e["score"] >= STRONG_SCORE
                    ]
                    if row
                    else [],
                }
            )
    return out


async def list_interviews(session: AsyncSession) -> list[dict[str, Any]]:
    """Prepared question sets for shortlisted candidates, newest first."""
    people = {c["id"]: c for c in await list_all_candidates(session)}
    kits = await session.scalars(
        select(m.Approval)
        .where(m.Approval.kind == m.ApprovalKind.OUTREACH)
        .order_by(m.Approval.created_at.desc())
    )
    made = {i.candidate_id: i for i in (await session.scalars(select(m.Interview))).all()}
    out = []
    for kit in kits.all():
        person = people.get(uuid.UUID(kit.payload["candidate_id"]))
        questions = kit.payload.get("questions")
        if person is None or not questions:  # older kits held an email instead of questions
            continue
        out.append(
            {
                "candidate_id": person["id"],
                "job_id": person["job_id"],
                "job_title": person["job_title"],
                "label": person["label"],
                "score": person["score"],
                "rank": person["rank"],
                "created_at": kit.created_at,
                "questions": questions,
                "status": made[person["id"]].status if person["id"] in made else None,
                "finished_at": made[person["id"]].finished_at if person["id"] in made else None,
                "interview_score": (made[person["id"]].report or {}).get("overall")
                if person["id"] in made
                else None,
            }
        )
    return out


def _parse_cursor(cursor: str) -> tuple[datetime, uuid.UUID]:
    try:
        at, _, id_ = cursor.partition("|")
        return datetime.fromisoformat(at), uuid.UUID(id_)
    except ValueError as exc:
        raise InvalidDocumentError("not a valid page cursor") from exc


async def list_activity(
    session: AsyncSession,
    *,
    limit: int,
    cursor: str | None = None,
    job_id: uuid.UUID | None = None,
    by: Literal["person", "ai"] | None = None,
) -> dict[str, Any]:
    """The audit log, newest first, one page at a time.

    Rows written in one transaction share a timestamp, so the cursor is the time and the id:
    time alone would skip rows at a page boundary.
    """
    position = tuple_(m.AuditLog.created_at, m.AuditLog.id)
    stmt = select(m.AuditLog).order_by(m.AuditLog.created_at.desc(), m.AuditLog.id.desc())
    if by is not None:
        # Candidates act too (they answer interviews): that is neither "you" nor the AI.
        stmt = stmt.where(
            m.AuditLog.actor == "user" if by == "person" else m.AuditLog.actor.like("agent:%")
        )
    if job_id is not None:
        ids = await session.scalars(select(m.Candidate.id).where(m.Candidate.job_id == job_id))
        targets = [f"job:{job_id}", *(f"candidate:{i}" for i in ids)]
        stmt = stmt.where(m.AuditLog.target.in_(targets))
    if cursor:
        stmt = stmt.where(position < tuple_(*_parse_cursor(cursor)))
    rows = list((await session.scalars(stmt.limit(limit + 1))).all())
    page = rows[:limit]

    jobs = {f"job:{j.id}": j for j in await jobs_svc.list_jobs(session)}
    owner: dict[str, tuple[m.Job, str]] = {}
    for job in jobs.values():
        candidates = await jobs_svc.list_candidates(session, job.id)
        for cid, label in _labels(job, candidates).items():
            owner[f"candidate:{cid}"] = (job, label)

    items = []
    for a in page:
        on, who = owner.get(a.target, (jobs.get(a.target), None))
        items.append(
            {
                "id": a.id,
                "at": a.created_at,
                "actor": a.actor,
                "action": a.action,
                "target": a.target,
                "who": who,
                "job_id": on.id if on else None,
                "job_title": on.title if on else None,
                "detail": a.detail,
            }
        )
    return {
        "items": items,
        "next_cursor": f"{page[-1].created_at.isoformat()}|{page[-1].id}"
        if len(rows) > limit
        else None,
    }
