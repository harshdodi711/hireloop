"""AI interviews: the recruiter's controls, and the public page behind a private link."""

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import EvaluationOut
from app.core.db import get_session
from app.core.models import InterviewStatus
from app.services import interviews as svc

router = APIRouter(prefix="/jobs/{job_id}/candidates/{candidate_id}/interview", tags=["interviews"])
# No login: the token in the address is the permission, for one interview only.
public = APIRouter(prefix="/interview/{token}", tags=["interviews"])


class InterviewMessageOut(BaseModel):
    id: str
    kind: str = Field(description="question, follow_up, clarify or answer")
    question: int = Field(description="Index of the prepared question it belongs to")
    text: str
    created_at: datetime


class InterviewReport(BaseModel):
    overall: float
    scores: list[EvaluationOut]
    not_asked: list[str]
    model: str
    prompt_version: str


class InterviewOut(BaseModel):
    status: InterviewStatus
    token: str | None
    expired: bool
    created_at: datetime
    expires_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    total_questions: int
    answered_questions: int
    messages: list[InterviewMessageOut]
    report: InterviewReport | None
    report_error: str | None


class PublicMessage(BaseModel):
    kind: str
    question: int
    lead: str | None
    text: str


class PublicInterview(BaseModel):
    job_title: str
    status: InterviewStatus
    expired: bool
    expires_at: datetime
    total_questions: int
    question: int
    turn: int
    max_answer_chars: int
    messages: list[PublicMessage]


class AnswerIn(BaseModel):
    text: str = Field(min_length=1, max_length=svc.MAX_ANSWER_CHARS, pattern=r"\S")
    turn: int = Field(ge=0, description="How many messages the page showed when this was written")


@router.get("", response_model=InterviewOut | None)
async def get_interview(
    job_id: uuid.UUID, candidate_id: uuid.UUID, session: AsyncSession = Depends(get_session)
) -> InterviewOut | None:
    """The interview with its transcript and report, or null when no link was made yet."""
    interview = await svc.find(session, candidate_id)
    if interview is None or interview.job_id != job_id:
        return None
    return InterviewOut.model_validate(await svc.recruiter_view(session, interview))


@router.post("", response_model=InterviewOut)
async def create_link(
    job_id: uuid.UUID, candidate_id: uuid.UUID, session: AsyncSession = Depends(get_session)
) -> InterviewOut:
    """Make the interview link, or replace it: the previous link stops working."""
    interview = await svc.create_link(session, job_id, candidate_id)
    return InterviewOut.model_validate(await svc.recruiter_view(session, interview))


@router.post("/report", status_code=status.HTTP_202_ACCEPTED)
async def retry_report(
    job_id: uuid.UUID, candidate_id: uuid.UUID, session: AsyncSession = Depends(get_session)
) -> dict[str, str]:
    """Write the report again after it failed."""
    await svc.retry_report(session, job_id, candidate_id)
    return {"status": "writing"}


@public.get("", response_model=PublicInterview)
async def open_interview(
    token: str, session: AsyncSession = Depends(get_session)
) -> PublicInterview:
    interview = await svc.by_token(session, token)
    return PublicInterview.model_validate(await svc.candidate_view(session, interview))


@public.post("/start", response_model=PublicInterview)
async def start_interview(
    token: str, session: AsyncSession = Depends(get_session)
) -> PublicInterview:
    interview = await svc.start(session, token)
    return PublicInterview.model_validate(await svc.candidate_view(session, interview))


@public.post("/answer", response_model=PublicInterview)
async def answer_question(
    token: str, body: AnswerIn, session: AsyncSession = Depends(get_session)
) -> PublicInterview:
    """Save an answer. The response holds the next question, or says the interview is finished."""
    interview = await svc.answer(session, token, text=body.text, turn=body.turn)
    return await _reply(session, interview)


@public.post("/finish", response_model=PublicInterview)
async def finish_interview(
    token: str, session: AsyncSession = Depends(get_session)
) -> PublicInterview:
    """End early. The answers so far are kept and scored."""
    return await _reply(session, await svc.finish(session, token))


async def _reply(session: AsyncSession, interview: svc.m.Interview) -> PublicInterview:
    view = PublicInterview.model_validate(await svc.candidate_view(session, interview))
    if interview.status == InterviewStatus.FINISHED and interview.report is None:
        await session.commit()  # the report is written by a task that reads these rows
        svc.launch_report(interview.id)
    return view
