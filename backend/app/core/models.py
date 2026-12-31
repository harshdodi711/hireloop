"""Database schema. One Postgres holds app data, vectors (pgvector) and keyword index (tsvector).

LangGraph's checkpoint tables are created separately by the Postgres checkpointer.
"""

import enum
import uuid
from datetime import datetime
from typing import Any, ClassVar

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Computed,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from app.config import get_settings

EMBEDDING_DIM = get_settings().embedding_dim


class Base(DeclarativeBase):
    type_annotation_map: ClassVar[dict[Any, Any]] = {dict[str, Any]: JSONB, list[Any]: JSONB}


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


def _uuid_pk() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


class JobStatus(enum.StrEnum):
    DRAFT = "draft"
    RUNNING = "running"
    WAITING_APPROVAL = "waiting_approval"
    DONE = "done"
    FAILED = "failed"


class CandidateStage(enum.StrEnum):
    NEW = "new"
    SCREENING = "screening"
    SHORTLISTED = "shortlisted"
    INTERVIEW = "interview"
    REJECTED = "rejected"
    NEEDS_REVIEW = "needs_review"


class ApprovalKind(enum.StrEnum):
    RUBRIC = "rubric"
    SHORTLIST = "shortlist"
    OUTREACH = "outreach"


class ApprovalStatus(enum.StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


def _pg_enum(cls: type[enum.StrEnum]) -> Enum:
    return Enum(cls, name=cls.__name__.lower(), values_callable=lambda e: [m.value for m in e])


class Job(TimestampMixin, Base):
    __tablename__ = "jobs"

    id: Mapped[uuid.UUID] = _uuid_pk()
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text)
    status: Mapped[JobStatus] = mapped_column(_pg_enum(JobStatus), default=JobStatus.DRAFT)
    thread_id: Mapped[str | None] = mapped_column(String(100), unique=True)
    # Show candidates as "Candidate 01…" in this job's screens. Models never see names either way.
    blind_names: Mapped[bool] = mapped_column(default=False, server_default=false())

    candidates: Mapped[list["Candidate"]] = relationship(back_populates="job")


class Rubric(TimestampMixin, Base):
    __tablename__ = "rubrics"

    id: Mapped[uuid.UUID] = _uuid_pk()
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"))
    criteria: Mapped[list[Any]]  # [{name, description, weight, must_have}]
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Set when HR built and locked the rubric at intake (JobRequisitionRubric). A locked
    # rubric is immutable: screening uses it as is and skips the draft/approve steps.
    spec: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    version: Mapped[str | None] = mapped_column(String(20))


class Candidate(TimestampMixin, Base):
    __tablename__ = "candidates"

    id: Mapped[uuid.UUID] = _uuid_pk()
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"))
    display_name: Mapped[str] = mapped_column(String(200))  # shown to recruiter, never to LLM
    stage: Mapped[CandidateStage] = mapped_column(
        _pg_enum(CandidateStage), default=CandidateStage.NEW
    )
    github_username: Mapped[str | None] = mapped_column(String(100))
    flags: Mapped[list[Any]] = mapped_column(default=list)  # e.g. ["hidden_text_removed"]

    job: Mapped[Job] = relationship(back_populates="candidates")
    documents: Mapped[list["Document"]] = relationship(back_populates="candidate")


class Document(TimestampMixin, Base):
    __tablename__ = "documents"
    __table_args__ = (UniqueConstraint("job_id", "file_hash", name="uq_documents_job_hash"),)

    id: Mapped[uuid.UUID] = _uuid_pk()
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"))
    candidate_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"))
    filename: Mapped[str] = mapped_column(String(300))
    file_hash: Mapped[str] = mapped_column(String(64))
    raw_text: Mapped[str] = mapped_column(Text)  # original, for the recruiter UI only
    redacted_text: Mapped[str] = mapped_column(Text)  # what models see
    page_count: Mapped[int] = mapped_column(Integer)
    # The original upload, for the recruiter's "view PDF". Deferred: never loaded unless asked.
    file_data: Mapped[bytes | None] = mapped_column(LargeBinary, deferred=True)
    content_type: Mapped[str | None] = mapped_column(String(100))

    candidate: Mapped[Candidate] = relationship(back_populates="documents")
    chunks: Mapped[list["Chunk"]] = relationship(back_populates="document")


class Chunk(Base):
    __tablename__ = "chunks"
    __table_args__ = (
        Index(
            "ix_chunks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
        Index("ix_chunks_tsv", "tsv", postgresql_using="gin"),
    )

    id: Mapped[uuid.UUID] = _uuid_pk()
    document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"))
    candidate_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("candidates.id", ondelete="CASCADE"), index=True
    )
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), index=True)
    ordinal: Mapped[int] = mapped_column(Integer)  # position within the document
    section: Mapped[str] = mapped_column(String(100))
    page: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(Text)
    embedding: Mapped[list[float]] = mapped_column(Vector(EMBEDDING_DIM))
    tsv: Mapped[str] = mapped_column(
        TSVECTOR, Computed("to_tsvector('english', section || ' ' || text)", persisted=True)
    )

    document: Mapped[Document] = relationship(back_populates="chunks")


class Evaluation(TimestampMixin, Base):
    __tablename__ = "evaluations"
    __table_args__ = (
        UniqueConstraint("candidate_id", "criterion", name="uq_evaluations_candidate_criterion"),
    )

    id: Mapped[uuid.UUID] = _uuid_pk()
    candidate_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"))
    criterion: Mapped[str] = mapped_column(String(200))
    score: Mapped[float] = mapped_column(Float)  # 0-5
    rationale: Mapped[str] = mapped_column(Text)
    evidence: Mapped[list[Any]]  # [{chunk_id, quote}]
    model: Mapped[str] = mapped_column(String(100))
    prompt_version: Mapped[str] = mapped_column(String(50))


class Approval(TimestampMixin, Base):
    __tablename__ = "approvals"

    id: Mapped[uuid.UUID] = _uuid_pk()
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"))
    kind: Mapped[ApprovalKind] = mapped_column(_pg_enum(ApprovalKind))
    payload: Mapped[dict[str, Any]]
    status: Mapped[ApprovalStatus] = mapped_column(
        _pg_enum(ApprovalStatus), default=ApprovalStatus.PENDING
    )
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class InterviewStatus(enum.StrEnum):
    READY = "ready"  # the link exists, the candidate has not started
    IN_PROGRESS = "in_progress"
    FINISHED = "finished"  # answers are in; `report` follows, or `report_error` says why not


class Interview(TimestampMixin, Base):
    """One candidate's written interview with the AI. The link holds the token: whoever has it can
    answer, so it is long, random, expires, and is replaced when a new link is made."""

    __tablename__ = "interviews"

    id: Mapped[uuid.UUID] = _uuid_pk()
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), index=True)
    candidate_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("candidates.id", ondelete="CASCADE"), unique=True
    )
    token: Mapped[str] = mapped_column(String(64), unique=True)
    status: Mapped[InterviewStatus] = mapped_column(String(20), default=InterviewStatus.READY)
    questions: Mapped[list[Any]]  # [{criterion, question, why}], fixed when the link is made
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    report: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    report_error: Mapped[str | None] = mapped_column(Text)


class InterviewMessage(TimestampMixin, Base):
    __tablename__ = "interview_messages"
    __table_args__ = (UniqueConstraint("interview_id", "ordinal", name="uq_interview_ordinal"),)

    id: Mapped[uuid.UUID] = _uuid_pk()
    interview_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("interviews.id", ondelete="CASCADE"))
    ordinal: Mapped[int] = mapped_column(Integer)
    question: Mapped[int] = mapped_column(Integer)  # index into the interview's questions
    kind: Mapped[str] = mapped_column(String(20))  # question | follow_up | clarify | answer
    lead: Mapped[str | None] = mapped_column(Text)  # a short link sentence before a new question
    text: Mapped[str] = mapped_column(Text)


class LlmUsage(TimestampMixin, Base):
    __tablename__ = "llm_usage"

    id: Mapped[uuid.UUID] = _uuid_pk()
    job_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), index=True)
    candidate_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    node: Mapped[str] = mapped_column(String(100))
    model: Mapped[str] = mapped_column(String(100))
    input_tokens: Mapped[int] = mapped_column(Integer)
    output_tokens: Mapped[int] = mapped_column(Integer)


class AuditLog(TimestampMixin, Base):
    __tablename__ = "audit_log"

    id: Mapped[uuid.UUID] = _uuid_pk()
    actor: Mapped[str] = mapped_column(String(100))  # "agent:<node>" or "user"
    action: Mapped[str] = mapped_column(String(100))
    target: Mapped[str] = mapped_column(String(200))
    detail: Mapped[dict[str, Any]] = mapped_column(default=dict)


class GithubProfile(Base):
    """Cache of public GitHub lookups, so reruns and retries do not spend rate limit."""

    __tablename__ = "github_profiles"

    username: Mapped[str] = mapped_column(String(100), primary_key=True)
    found: Mapped[bool]
    data: Mapped[dict[str, Any]] = mapped_column(default=dict)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
