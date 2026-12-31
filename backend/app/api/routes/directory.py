"""Lists that span every job: candidates, interview kits and the audit log."""

import uuid
from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import InterviewQuestionOut
from app.core.db import get_session
from app.core.models import CandidateStage, InterviewStatus
from app.services import directory

router = APIRouter(tags=["directory"])


class PoolCandidate(BaseModel):
    id: uuid.UUID
    job_id: uuid.UUID
    job_title: str
    label: str  # the name, or "Candidate 01" when the job hides names
    stage: CandidateStage
    flags: list[str]
    created_at: datetime
    score: float | None
    rank: int | None
    must_have_gaps: list[str]
    strengths: list[str]


class InterviewKitOut(BaseModel):
    candidate_id: uuid.UUID
    job_id: uuid.UUID
    job_title: str
    label: str
    score: float | None
    rank: int | None
    created_at: datetime
    questions: list[InterviewQuestionOut]
    status: InterviewStatus | None  # null: no interview link was made yet
    finished_at: datetime | None
    interview_score: float | None


class AuditItem(BaseModel):
    id: uuid.UUID
    at: datetime
    actor: str
    action: str
    target: str
    who: str | None
    job_id: uuid.UUID | None
    job_title: str | None
    detail: dict[str, Any]


class AuditPage(BaseModel):
    items: list[AuditItem]
    next_cursor: str | None


@router.get("/candidates", response_model=list[PoolCandidate])
async def all_candidates(session: AsyncSession = Depends(get_session)) -> list[PoolCandidate]:
    """Every candidate across all jobs, with score and rank within their job."""
    return [PoolCandidate.model_validate(c) for c in await directory.list_all_candidates(session)]


@router.get("/interviews", response_model=list[InterviewKitOut])
async def interviews(session: AsyncSession = Depends(get_session)) -> list[InterviewKitOut]:
    """Prepared interview questions for shortlisted candidates."""
    return [InterviewKitOut.model_validate(k) for k in await directory.list_interviews(session)]


@router.get("/activity", response_model=AuditPage)
async def activity(
    limit: int = Query(default=50, ge=1, le=200),
    cursor: str | None = None,
    job_id: uuid.UUID | None = None,
    by: Literal["person", "ai"] | None = None,
    session: AsyncSession = Depends(get_session),
) -> AuditPage:
    """The audit log, newest first: all of it, one job's, or only what people or the AI did."""
    return AuditPage.model_validate(
        await directory.list_activity(session, limit=limit, cursor=cursor, job_id=job_id, by=by)
    )
