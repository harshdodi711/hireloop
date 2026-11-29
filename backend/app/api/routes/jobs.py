import uuid
from dataclasses import asdict

from fastapi import APIRouter, Depends, File, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import (
    CandidateDetail,
    CandidateOut,
    IngestResponse,
    JobCreate,
    JobOut,
    JobSummary,
    UsageOut,
)
from app.core.db import get_session
from app.services import insight
from app.services import jobs as svc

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


@router.get("/{job_id}/usage", response_model=UsageOut)
async def usage(job_id: uuid.UUID, session: AsyncSession = Depends(get_session)) -> UsageOut:
    """Tokens and estimated cost by agent step and by candidate."""
    return UsageOut.model_validate(await insight.usage_summary(session, job_id))
