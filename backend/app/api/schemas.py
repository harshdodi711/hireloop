"""Request/response models. The frontend's TypeScript types are generated from these."""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.core.models import CandidateStage, JobStatus


class JobCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(min_length=20)


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: str
    status: JobStatus
    created_at: datetime


class CandidateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    display_name: str
    stage: CandidateStage
    github_username: str | None
    flags: list[str]


class IngestedFile(BaseModel):
    candidate_id: uuid.UUID
    document_id: uuid.UUID
    chunks: int
    created: bool
    flags: list[str]


class IngestError(BaseModel):
    filename: str
    error: str


class IngestResponse(BaseModel):
    ingested: list[IngestedFile]
    errors: list[IngestError]


class SearchHitOut(BaseModel):
    chunk_id: uuid.UUID
    candidate_id: uuid.UUID
    section: str
    page: int
    text: str
    score: float
    vector_rank: int | None
    keyword_rank: int | None


# ---------- pipeline ----------


class CriterionIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    description: str = Field(min_length=1)
    weight: float = Field(ge=0, le=10)
    must_have: bool = False


class DecisionIn(BaseModel):
    """The recruiter's answer to a pending approval."""

    approved: bool
    criteria: list[CriterionIn] | None = Field(
        default=None, min_length=1, description="Edited rubric; omit to keep the draft as it is"
    )
    feedback: str | None = Field(default=None, description="Why a rubric was rejected")


class PipelineStatus(BaseModel):
    job_id: uuid.UUID
    status: JobStatus
    next_steps: list[str]
    pending_approval: dict[str, Any] | None
    candidates_total: int
    candidates_scored: int
    candidates_needs_review: int


class EvidenceOut(BaseModel):
    chunk_id: str
    quote: str


class EvaluationOut(BaseModel):
    criterion: str
    score: float
    rationale: str
    evidence: list[EvidenceOut]


class RankedCandidate(BaseModel):
    rank: int
    candidate_id: uuid.UUID
    display_name: str
    stage: CandidateStage
    score: float
    must_have_gaps: list[str]
    evaluations: list[EvaluationOut]


class NeedsReview(BaseModel):
    candidate_id: uuid.UUID
    display_name: str


class RankingOut(BaseModel):
    criteria: list[dict[str, Any]]
    ranking: list[RankedCandidate]
    needs_review: list[NeedsReview]
