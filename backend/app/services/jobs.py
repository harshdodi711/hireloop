"""Job and candidate use cases shared by the API, the CLI and (later) the agents."""

import asyncio
import uuid
from collections.abc import Iterable
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import InvalidDocumentError, NotFoundError
from app.core.logging import log
from app.core.models import Approval, ApprovalKind, AuditLog, Candidate, Job, Rubric
from app.rag.ingest import IngestResult, ingest_resume


async def create_job(session: AsyncSession, *, title: str, description: str) -> Job:
    job = Job(title=title, description=description)
    session.add(job)
    await session.flush()
    return job


async def get_job(session: AsyncSession, job_id: uuid.UUID) -> Job:
    job = await session.get(Job, job_id)
    if job is None:
        raise NotFoundError(f"job {job_id} not found")
    return job


async def list_jobs(session: AsyncSession) -> list[Job]:
    return list((await session.scalars(select(Job).order_by(Job.created_at.desc()))).all())


async def list_candidates(session: AsyncSession, job_id: uuid.UUID) -> list[Candidate]:
    stmt = (
        select(Candidate)
        .where(Candidate.job_id == job_id)
        .order_by(Candidate.created_at, Candidate.id)
    )
    return list((await session.scalars(stmt)).all())


async def approved_rubric(session: AsyncSession, job_id: uuid.UUID) -> Rubric | None:
    """The criteria this job is scored against: the ones approved last."""
    return await session.scalar(
        select(Rubric)
        .where(Rubric.job_id == job_id, Rubric.approved_at.is_not(None))
        .order_by(Rubric.approved_at.desc())
        .limit(1)
    )


async def get_candidate(
    session: AsyncSession, job_id: uuid.UUID, candidate_id: uuid.UUID
) -> Candidate:
    candidate = await session.get(Candidate, candidate_id)
    if candidate is None or candidate.job_id != job_id:
        raise NotFoundError(f"candidate {candidate_id} not found")
    return candidate


async def delete_candidate_rows(session: AsyncSession, candidate: Candidate) -> None:
    """Remove a person: resume file, text, search index, scores and interview questions.

    The database cascades most of it. Interview kits point to the candidate from inside JSON, so
    they are removed here. The audit log keeps what happened, by id only.
    """
    await session.execute(
        delete(Approval).where(
            Approval.kind == ApprovalKind.OUTREACH,
            Approval.payload["candidate_id"].astext == str(candidate.id),
        )
    )
    session.add(
        AuditLog(
            actor="user", action="candidate_deleted", target=f"job:{candidate.job_id}", detail={}
        )
    )
    await session.execute(delete(Candidate).where(Candidate.id == candidate.id))


async def delete_job_rows(session: AsyncSession, job: Job) -> None:
    """Remove a job and everything that hangs off it, by database cascade."""
    session.add(
        AuditLog(
            actor="user", action="job_deleted", target=f"job:{job.id}", detail={"title": job.title}
        )
    )
    await session.execute(delete(Job).where(Job.id == job.id))


async def ingest_files(
    session: AsyncSession, job_id: uuid.UUID, files: Iterable[tuple[str, bytes]]
) -> tuple[list[IngestResult], list[dict[str, str]]]:
    """Ingest many resumes; one bad file never fails the batch."""
    await get_job(session, job_id)
    results: list[IngestResult] = []
    errors: list[dict[str, str]] = []
    for filename, data in files:
        try:
            async with session.begin_nested():  # savepoint per file
                results.append(
                    await ingest_resume(session, job_id=job_id, filename=filename, data=data)
                )
        except InvalidDocumentError as exc:
            log.warning("resume_rejected", filename=filename, error=str(exc))
            errors.append({"filename": filename, "error": str(exc)})
    return results, errors


async def ingest_folder(
    session: AsyncSession, job_id: uuid.UUID, folder: Path
) -> tuple[list[IngestResult], list[dict[str, str]]]:
    def _read() -> list[tuple[str, bytes]]:
        return [(p.name, p.read_bytes()) for p in sorted(folder.glob("*.pdf"))]

    files = await asyncio.to_thread(_read)
    return await ingest_files(session, job_id, files)
