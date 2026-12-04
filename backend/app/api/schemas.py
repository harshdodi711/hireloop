"""Request/response models. The frontend's TypeScript types are generated from these."""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.core.models import ApprovalKind, ApprovalStatus, CandidateStage, JobStatus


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
    blind_names: bool


class JobSettingsIn(BaseModel):
    blind_names: bool = Field(description="Hide candidate names in this job's screens")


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


class OutreachDecision(BaseModel):
    approval_id: uuid.UUID
    approved: bool
    subject: str | None = Field(default=None, description="Edited subject")
    body: str | None = Field(default=None, description="Edited email body")


class DecisionIn(BaseModel):
    """The recruiter's answer to whatever the pipeline is waiting on.

    Rubric: `approved`, optionally edited `criteria`, or `feedback` when rejecting.
    Shortlist: `approved`, optionally `candidate_ids` to override the suggestion.
    Outreach: `approved` applies to every draft unless `outreach` decides them one by one.
    """

    approved: bool
    criteria: list[CriterionIn] | None = Field(
        default=None, min_length=1, description="Edited rubric; omit to keep the draft as it is"
    )
    feedback: str | None = Field(default=None, description="Why a rubric was rejected")
    candidate_ids: list[uuid.UUID] | None = Field(
        default=None, description="Shortlist override; omit to accept the suggestion"
    )
    outreach: list[OutreachDecision] | None = None


class ApprovalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kind: ApprovalKind
    status: ApprovalStatus
    payload: dict[str, Any]
    created_at: datetime
    decided_at: datetime | None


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


# ---------- UI views ----------


class JobSummary(JobOut):
    candidates_total: int
    candidates_scored: int
    candidates_needs_review: int
    waiting_on: ApprovalKind | None = None  # the approval this job is waiting for you to make


class ChunkOut(BaseModel):
    id: uuid.UUID
    section: str
    page: int
    text: str


class CandidateEvaluation(EvaluationOut):
    weight: float | None
    must_have: bool


class RankInfo(BaseModel):
    rank: int
    of: int
    score: float
    must_have_gaps: list[str]


class InterviewQuestionOut(BaseModel):
    criterion: str
    question: str
    why: str


class CandidateDetail(BaseModel):
    id: uuid.UUID
    display_name: str
    filename: str | None
    has_file: bool = Field(description="The original PDF is stored and can be opened")
    stage: CandidateStage
    github_username: str | None
    flags: list[str]
    rank: RankInfo | None
    evaluations: list[CandidateEvaluation]
    chunks: list[ChunkOut]
    github: dict[str, Any] | None
    interview_questions: list[InterviewQuestionOut]


class UsageBucket(BaseModel):
    calls: int
    input_tokens: int
    output_tokens: int
    cost_usd: float


class NodeUsage(UsageBucket):
    node: str


class CandidateUsage(UsageBucket):
    candidate_id: uuid.UUID


class UsageOut(BaseModel):
    total: UsageBucket
    by_node: list[NodeUsage]
    by_candidate: list[CandidateUsage]
    avg_cost_per_candidate: float | None
    unpriced_models: list[str]
    langfuse_enabled: bool


class OverviewTotals(BaseModel):
    jobs: int
    active_jobs: int
    candidates: int
    scored: int
    needs_review: int


class WaitingItem(BaseModel):
    approval_id: uuid.UUID
    kind: ApprovalKind
    job_id: uuid.UUID
    job_title: str
    created_at: datetime


class JobCost(BaseModel):
    job_id: uuid.UUID
    job_title: str
    created_at: datetime
    calls: int
    tokens: int
    cost_usd: float


class OverviewCost(BaseModel):
    total_usd: float
    per_scored_candidate_usd: float | None
    by_job: list[JobCost]
    unpriced_models: list[str]


class OverviewOut(BaseModel):
    totals: OverviewTotals
    stages: dict[str, int]
    waiting_on_you: list[WaitingItem]
    cost: OverviewCost
