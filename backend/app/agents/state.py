"""Graph state and the Pydantic schemas the LLM must produce.

Models the LLM fills in have no defaults and only simple constraints, so providers'
strict structured-output modes accept them. Graph state uses plain dicts and strings so the
Postgres checkpointer can serialise it.
"""

import operator
from typing import Annotated, Any, Literal, TypedDict

from pydantic import BaseModel, Field

SCORE_MAX = 5.0
MUST_HAVE_MIN_SCORE = 2.0  # a must-have criterion scoring below this is a gap


class CriterionSpec(BaseModel):
    name: str
    description: str
    weight: float = Field(ge=0, le=10, description="Relative importance, 0-10")
    must_have: bool


class RubricDraft(BaseModel):
    criteria: list[CriterionSpec]


class EvidenceItem(BaseModel):
    chunk_id: str = Field(description="The id in square brackets before the chunk")
    quote: str = Field(description="A short verbatim excerpt from that chunk")


class ScoredCriterion(BaseModel):
    criterion: str = Field(description="Exact criterion name from the rubric")
    score: float = Field(ge=0, le=SCORE_MAX)
    rationale: str
    evidence: list[EvidenceItem]


class ScreeningResult(BaseModel):
    scores: list[ScoredCriterion]


class Verdict(BaseModel):
    criterion: str = Field(description="Exact criterion name from the rubric")
    supported: bool
    max_score: float = Field(
        ge=0, le=SCORE_MAX, description="The highest score these quotes justify"
    )
    reason: str


class CriticReport(BaseModel):
    verdicts: list[Verdict]


class InterviewQuestion(BaseModel):
    criterion: str
    question: str
    why: str


class InterviewKit(BaseModel):
    questions: list[InterviewQuestion]


class InterviewTurn(BaseModel):
    action: Literal["follow_up", "clarify", "move_on"]
    message: str


class PipelineState(TypedDict, total=False):
    """Holds ids and scores, never names: checkpoints outlive a deleted candidate."""

    job_id: str
    round: int  # 1 is the first run; later rounds score late applicants
    rubric_id: str
    rubric: list[dict[str, Any]]  # approved or pending criteria
    feedback: str  # recruiter notes when a rubric is rejected
    locked: bool  # the rubric was locked at intake: no draft, no approval pause
    controls: dict[str, Any]  # intake execution controls (shortlist size, min score)
    approved: bool
    candidate_ids: list[str]
    # Parallel screening branches append here; the reducer merges them.
    screened: Annotated[list[str], operator.add]
    needs_review: Annotated[list[str], operator.add]
    ranking: list[dict[str, Any]]
    shortlist_approval_id: str
    shortlist_payload: dict[str, Any]
    shortlist: list[str]  # candidate ids the recruiter approved
    interview_kit_ids: list[str]  # prepared AI interview handoff records for the shortlist
