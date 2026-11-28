"""Request/response models. The frontend's TypeScript types are generated from these."""

import uuid
from datetime import datetime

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
