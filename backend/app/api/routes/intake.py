"""Step 1: intake copilot and rubric lock. See app/services/intake.py."""

import uuid
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, File, UploadFile, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import JobOut
from app.core.db import get_session
from app.core.errors import InvalidDocumentError
from app.rag import jd
from app.services import intake as svc
from app.services import rubric_spec as spec
from app.services.intake import ChatMessage, RubricValidationError, TurnResult
from app.services.rubric_spec import Issue, JobRequisitionRubric

router = APIRouter(prefix="/intake", tags=["intake"])

MAX_JD_BYTES = 5 * 1024 * 1024


class TurnIn(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    rubric: JobRequisitionRubric | None = Field(
        default=None, description="The rubric as it stands now; omit on the first turn"
    )
    history: list[ChatMessage] = Field(default_factory=list)
    source: str | None = Field(
        default=None, max_length=20000, description="JD markdown or pasted notes"
    )


class ParsedJD(BaseModel):
    filename: str
    markdown: str


class ValidateOut(BaseModel):
    issues: list[Issue]
    total_weight: int
    criteria: list[dict[str, Any]] = Field(description="What screening will score on")


class DeployIn(BaseModel):
    rubric: JobRequisitionRubric
    source: str | None = Field(default=None, max_length=20000)


class DeployOut(BaseModel):
    job: JobOut
    rubric_id: uuid.UUID
    version: str
    criteria: list[dict[str, Any]]


class DeployRejected(BaseModel):
    error: str
    detail: str
    issues: list[Issue]


class Template(BaseModel):
    job_id: uuid.UUID
    title: str
    created_at: datetime
    version: str | None
    structured: bool = Field(description="False for older jobs converted from flat criteria")
    rubric: JobRequisitionRubric


class LockedRubric(BaseModel):
    rubric_id: uuid.UUID
    version: str
    locked_at: datetime | None
    structured: bool = Field(description="False for older jobs whose flat criteria were converted")
    description: str = Field(description="The job description or notes the rubric was built from")
    rubric: JobRequisitionRubric
    criteria: list[dict[str, Any]]


@router.post("/parse-jd", response_model=ParsedJD)
async def parse_jd(file: UploadFile = File(...)) -> ParsedJD:
    """A .pdf / .docx / .md / .txt job description, as clean Markdown."""
    data = await file.read()
    if len(data) > MAX_JD_BYTES:
        raise InvalidDocumentError("file larger than 5 MB")
    name = file.filename or "job.pdf"
    return ParsedJD(filename=name, markdown=jd.to_markdown(name, data))


@router.post("/turn", response_model=TurnResult)
async def intake_turn(body: TurnIn, session: AsyncSession = Depends(get_session)) -> TurnResult:
    """One copilot turn: returns the full updated rubric, a reply, questions and quick replies."""
    return await svc.turn(
        session,
        message=body.message,
        rubric=body.rubric,
        history=body.history,
        source=body.source,
    )


@router.post("/validate", response_model=ValidateOut)
async def validate(rubric: JobRequisitionRubric) -> ValidateOut:
    """Pre-flight checks and the compiled criteria, without saving anything."""
    return ValidateOut(
        issues=spec.validate(rubric),
        total_weight=spec.total_weight(rubric),
        criteria=spec.compile_criteria(rubric),
    )


@router.post(
    "/deploy",
    response_model=DeployOut,
    status_code=status.HTTP_201_CREATED,
    responses={422: {"model": DeployRejected}},
)
async def deploy(
    body: DeployIn, session: AsyncSession = Depends(get_session)
) -> DeployOut | JSONResponse:
    """Validate, then create the job with its rubric locked as an immutable v1.0."""
    try:
        job, rubric = await svc.deploy(session, rubric=body.rubric, source=body.source)
    except RubricValidationError as exc:
        return JSONResponse(
            status_code=422,
            content=DeployRejected(
                error="RubricValidationError", detail=str(exc), issues=exc.issues
            ).model_dump(),
        )
    await session.refresh(job)
    return DeployOut(
        job=JobOut.model_validate(job),
        rubric_id=rubric.id,
        version=rubric.version or spec.VERSION,
        criteria=rubric.criteria,
    )


@router.get("/templates", response_model=list[Template])
async def templates(session: AsyncSession = Depends(get_session)) -> list[Template]:
    """Past rubrics that can be cloned into a new job."""
    return [Template.model_validate(t) for t in await svc.templates(session)]


@router.get("/jobs/{job_id}/rubric", response_model=LockedRubric)
async def job_rubric(
    job_id: uuid.UUID, session: AsyncSession = Depends(get_session)
) -> LockedRubric:
    """The locked intake rubric of a job."""
    return LockedRubric.model_validate(await svc.job_rubric(session, job_id))
