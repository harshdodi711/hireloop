import re
import uuid
from dataclasses import asdict

from fastapi import APIRouter, Depends, File, Response, UploadFile, status
from langgraph.graph.state import CompiledStateGraph
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_graph, get_runs
from app.api.schemas import (
    CandidateDetail,
    CandidateOut,
    IngestResponse,
    JobCreate,
    JobOut,
    JobSettingsIn,
    JobSummary,
    UsageOut,
)
from app.core.db import get_session
from app.core.errors import NotFoundError
from app.core.models import Document
from app.services import insight
from app.services import jobs as svc
from app.services import pipeline as pipeline_svc
from app.services.pipeline import RunManager

router = APIRouter(prefix="/jobs", tags=["jobs"])

MAX_UPLOAD_BYTES = 5 * 1024 * 1024


@router.post("", response_model=JobOut, status_code=status.HTTP_201_CREATED)
async def create_job(body: JobCreate, session: AsyncSession = Depends(get_session)) -> JobOut:
    job = await svc.create_job(session, title=body.title, description=body.description)
    await session.refresh(job)
    return JobOut.model_validate(job)


@router.get("", response_model=list[JobSummary])
async def list_jobs(session: AsyncSession = Depends(get_session)) -> list[JobSummary]:
    jobs = await svc.list_jobs(session)
    counts = await insight.job_counts(session, [j.id for j in jobs])
    waiting = await insight.waiting_on(session, [j.id for j in jobs])
    return [
        JobSummary.model_validate(
            {
                **JobOut.model_validate(j).model_dump(),
                "candidates_total": counts[j.id]["total"],
                "candidates_scored": counts[j.id]["scored"],
                "candidates_needs_review": counts[j.id]["needs_review"],
                "waiting_on": waiting.get(j.id),
            }
        )
        for j in jobs
    ]


@router.get("/{job_id}", response_model=JobOut)
async def get_job(job_id: uuid.UUID, session: AsyncSession = Depends(get_session)) -> JobOut:
    return JobOut.model_validate(await svc.get_job(session, job_id))


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_job(
    job_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    graph: CompiledStateGraph = Depends(get_graph),
    runs: RunManager = Depends(get_runs),
) -> None:
    """Delete a job with its candidates, resumes, scores and approvals. Cannot be undone."""
    await pipeline_svc.delete_job(session, graph, runs, job_id)


@router.delete("/{job_id}/candidates/{candidate_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_candidate(
    job_id: uuid.UUID,
    candidate_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    graph: CompiledStateGraph = Depends(get_graph),
    runs: RunManager = Depends(get_runs),
) -> None:
    """Delete one person: resume, text, scores and interview questions. Cannot be undone."""
    await pipeline_svc.delete_candidate(session, graph, runs, job_id, candidate_id)


@router.patch("/{job_id}/settings", response_model=JobOut)
async def update_settings(
    job_id: uuid.UUID, body: JobSettingsIn, session: AsyncSession = Depends(get_session)
) -> JobOut:
    """Per-job display settings. Does not touch the locked rubric or any score."""
    job = await svc.get_job(session, job_id)
    job.blind_names = body.blind_names
    await session.flush()
    await session.refresh(job)
    return JobOut.model_validate(job)


@router.post("/{job_id}/resumes", response_model=IngestResponse)
async def upload_resumes(
    job_id: uuid.UUID,
    files: list[UploadFile] = File(...),
    session: AsyncSession = Depends(get_session),
) -> IngestResponse:
    payload: list[tuple[str, bytes]] = []
    too_big: list[dict[str, str]] = []
    for f in files:
        data = await f.read()
        name = f.filename or "resume.pdf"
        if len(data) > MAX_UPLOAD_BYTES:
            too_big.append({"filename": name, "error": "file larger than 5 MB"})
        else:
            payload.append((name, data))
    results, errors = await svc.ingest_files(session, job_id, payload)
    return IngestResponse.model_validate(
        {"ingested": [asdict(r) for r in results], "errors": errors + too_big}
    )


@router.get("/{job_id}/candidates", response_model=list[CandidateOut])
async def list_candidates(
    job_id: uuid.UUID, session: AsyncSession = Depends(get_session)
) -> list[CandidateOut]:
    await svc.get_job(session, job_id)
    return [CandidateOut.model_validate(c) for c in await svc.list_candidates(session, job_id)]


@router.get("/{job_id}/candidates/{candidate_id}", response_model=CandidateDetail)
async def candidate_detail(
    job_id: uuid.UUID, candidate_id: uuid.UUID, session: AsyncSession = Depends(get_session)
) -> CandidateDetail:
    """Scores with quotes, the redacted resume, GitHub profile and interview questions."""
    await svc.get_job(session, job_id)
    return CandidateDetail.model_validate(
        await insight.candidate_detail(session, job_id, candidate_id)
    )


@router.post("/{job_id}/candidates/{candidate_id}/rescore", status_code=status.HTTP_202_ACCEPTED)
async def rescore_candidate(
    job_id: uuid.UUID, candidate_id: uuid.UUID, session: AsyncSession = Depends(get_session)
) -> dict[str, str]:
    """Try scoring one candidate again (for a resume the AI could not score the first time)."""
    await pipeline_svc.rescore_candidate(session, job_id, candidate_id)
    return {"status": "scoring"}


@router.get(
    "/{job_id}/candidates/{candidate_id}/resume",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}},
)
async def candidate_resume_file(
    job_id: uuid.UUID, candidate_id: uuid.UUID, session: AsyncSession = Depends(get_session)
) -> Response:
    """The original resume file, shown inline. It has the candidate's name and contacts."""
    row = (
        await session.execute(
            select(Document.filename, Document.file_data, Document.content_type)
            .where(Document.job_id == job_id, Document.candidate_id == candidate_id)
            .order_by(Document.created_at.desc())
            .limit(1)
        )
    ).first()
    if row is None or row.file_data is None:
        raise NotFoundError("the original file was not kept for this resume")
    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", row.filename) or "resume.pdf"
    return Response(
        content=row.file_data,
        media_type=row.content_type or "application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{safe}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/{job_id}/usage", response_model=UsageOut)
async def usage(job_id: uuid.UUID, session: AsyncSession = Depends(get_session)) -> UsageOut:
    """Tokens and estimated cost by agent step and by candidate."""
    return UsageOut.model_validate(await insight.usage_summary(session, job_id))
