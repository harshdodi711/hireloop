"""Step 1 of a job: the intake copilot drafts a structured rubric, HR refines it, then locks it.

Turns are stateless: the browser sends the current rubric and the recent conversation, and gets
the updated rubric back. Nothing is stored until HR deploys, which saves an immutable `v1.0`.
"""

import re
import uuid
from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import llm
from app.core import models as m
from app.core.errors import ConflictError, NotFoundError, PermanentError
from app.core.pricing import cost_usd
from app.services import credits
from app.services import rubric_spec as spec
from app.services.rubric_spec import Issue, JobRequisitionRubric

HISTORY_TURNS = 6  # fewer past turns = a smaller prompt; the rubric itself carries the state
SOURCE_CHARS = 8000  # job description text sent to the model; the rest adds cost, not signal
MIN_USEFUL_TOKENS = 1200  # below this a full rubric cannot be written at all
# The whole rubric (~2k tokens) comes back every turn; the cheap model can afford it.
INTAKE_MAX_TOKENS = 4000


class IntakeReply(BaseModel):
    """What the model returns each turn."""

    message: str
    questions: list[str]
    quick_replies: list[str]
    rubric: JobRequisitionRubric


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class TurnResult(BaseModel):
    message: str
    questions: list[str]
    quick_replies: list[str]
    rubric: JobRequisitionRubric
    changed: list[str] = Field(description="Top-level rubric sections this turn changed")
    cost_usd: float | None = Field(description="Estimated AI cost of this turn")
    issues: list[Issue] = Field(description="Pre-flight problems that would block deploy")


class RubricValidationError(ConflictError):
    def __init__(self, issues: list[Issue]) -> None:
        super().__init__("; ".join(i.message for i in issues))
        self.issues = issues


def _history_text(history: list[ChatMessage]) -> str:
    recent = history[-HISTORY_TURNS:]
    if not recent:
        return "(none)"
    return "\n".join(f"{'HR' if h.role == 'user' else 'Copilot'}: {h.content}" for h in recent)


async def turn(
    session: AsyncSession,
    *,
    message: str,
    rubric: JobRequisitionRubric | None,
    history: list[ChatMessage],
    source: str | None,
) -> TurnResult:
    try:
        reply = await _ask_model(session, message, rubric, history, source)
    except PermanentError:
        raise
    except Exception as exc:  # provider errors: show HR something readable, not a 500
        detail = str(exc).split(" To increase", 1)[0][:300]
        raise PermanentError(f"The AI model call failed: {detail}") from exc
    finally:
        credits.invalidate()  # the counter should show what this turn spent
    drafted = reply.rubric
    if rubric is None:
        # First draft: weights and execution controls are defaults by definition, whatever the
        # model claims, so HR sees them as suggestions to confirm.
        drafted = drafted.model_copy(
            update={"suggested": sorted({*drafted.suggested, *spec.FIRST_DRAFT_DEFAULTS})}
        )
    updated = spec.normalise(drafted, previous=rubric)
    return TurnResult(
        message=reply.message.strip(),
        questions=[q.strip() for q in reply.questions if q.strip()][:5],
        quick_replies=[q.strip() for q in reply.quick_replies if q.strip()][:3],
        rubric=updated,
        changed=spec.changed_sections(rubric, updated),
        issues=spec.validate(updated),
        cost_usd=_turn_cost(session),
    )


def _turn_cost(session: AsyncSession) -> float | None:
    """Cost of the model calls this turn added to the session (not yet flushed)."""
    rows = [o for o in session.new if isinstance(o, m.LlmUsage) and o.node == "intake_turn"]
    costs = [cost_usd(r.model, r.input_tokens, r.output_tokens) for r in rows]
    if not costs or any(c is None for c in costs):
        return None
    return round(sum(c for c in costs if c is not None), 5)


async def _ask_model(
    session: AsyncSession,
    message: str,
    rubric: JobRequisitionRubric | None,
    history: list[ChatMessage],
    source: str | None,
) -> IntakeReply:
    async def call(max_tokens: int) -> IntakeReply:
        return await llm.structured_call(
            IntakeReply,
            "intake",
            tier="fast",  # cheap model: the copilot runs on every message
            session=session,
            node="intake_turn",
            max_tokens=max_tokens,
            rubric=rubric.model_dump_json() if rubric else "none",  # compact: fewer prompt tokens
            source=(source or "").strip()[:SOURCE_CHARS] or "none",
            history=_history_text(history),
            message=message.strip()[:4000],
        )

    try:
        return await call(INTAKE_MAX_TOKENS)
    except Exception as exc:
        # OpenRouter refuses a call whose maximum output the key cannot pay for, and says what it
        # can afford. Retry once within that budget instead of failing the recruiter's turn.
        found = re.search(r"can only afford (\d+)", str(exc))
        if not found:
            raise
        affordable = int(found.group(1)) - 50
        if affordable < MIN_USEFUL_TOKENS:
            raise PermanentError(
                "The AI credit on this key is too low to draft a rubric. Add credit at "
                "openrouter.ai/credits and try again."
            ) from exc
        return await call(min(affordable, INTAKE_MAX_TOKENS))


async def deploy(
    session: AsyncSession, *, rubric: JobRequisitionRubric, source: str | None
) -> tuple[m.Job, m.Rubric]:
    """Run the pre-flight checks, then create the job with its rubric locked as v1.0."""
    issues = spec.validate(rubric)
    if issues:
        raise RubricValidationError(issues)
    description = (source or "").strip()
    if len(description) < 20:
        description = spec.to_markdown(rubric)
    job = m.Job(
        title=rubric.role.title.strip()[:200],
        description=description,
        blind_names=rubric.controls.blind_redaction,
    )
    session.add(job)
    await session.flush()
    criteria = spec.compile_criteria(rubric)
    now = datetime.now(UTC)
    locked = m.Rubric(
        job_id=job.id,
        criteria=criteria,
        approved_at=now,
        spec=rubric.model_dump(mode="json"),
        version=spec.VERSION,
    )
    session.add(locked)
    await session.flush()
    target = f"job:{job.id}"
    session.add_all(
        [
            m.AuditLog(
                actor="user",
                action="rubric_drafted",
                target=target,
                detail={"criteria": len(criteria), "source": "intake"},
            ),
            m.AuditLog(
                actor="user",
                action="rubric_approved",
                target=target,
                detail={"version": spec.VERSION, "rubric_id": str(locked.id)},
            ),
        ]
    )
    return job, locked


async def locked_rubric(session: AsyncSession, job_id: uuid.UUID) -> m.Rubric | None:
    return await session.scalar(
        select(m.Rubric)
        .where(m.Rubric.job_id == job_id, m.Rubric.spec.is_not(None))
        .order_by(m.Rubric.created_at.desc())
        .limit(1)
    )


async def templates(session: AsyncSession) -> list[dict[str, Any]]:
    """Past jobs whose rubric can be cloned: locked intake rubrics and approved legacy ones."""
    rows = (
        await session.execute(
            select(m.Rubric, m.Job.title, m.Job.created_at)
            .join(m.Job, m.Job.id == m.Rubric.job_id)
            .where(m.Rubric.approved_at.is_not(None))
            .order_by(m.Rubric.approved_at.desc())
        )
    ).all()
    out: list[dict[str, Any]] = []
    seen: set[uuid.UUID] = set()
    for rubric, title, created_at in rows:
        if rubric.job_id in seen:
            continue  # newest approved rubric per job
        seen.add(rubric.job_id)
        structured = (
            JobRequisitionRubric.model_validate(rubric.spec)
            if rubric.spec
            else spec.from_legacy(title, rubric.criteria)
        )
        out.append(
            {
                "job_id": rubric.job_id,
                "title": title,
                "created_at": created_at,
                "version": rubric.version,
                "structured": rubric.spec is not None,
                "rubric": structured,
            }
        )
    return out


async def job_rubric(session: AsyncSession, job_id: uuid.UUID) -> dict[str, Any]:
    """What a job is screened against, for its details page.

    Jobs made through intake have a structured rubric. Older jobs only have flat criteria, which
    are converted the same way cloning does (`structured` is then false).
    """
    job = await session.get(m.Job, job_id)
    if job is None:
        raise NotFoundError("job not found")
    rubric = await locked_rubric(session, job_id) or await session.scalar(
        select(m.Rubric)
        .where(m.Rubric.job_id == job_id)
        .order_by(m.Rubric.created_at.desc())
        .limit(1)
    )
    if rubric is None:
        raise NotFoundError("this job has no rubric yet")
    return {
        "rubric_id": rubric.id,
        "version": rubric.version or spec.VERSION,
        "locked_at": rubric.approved_at,
        "structured": rubric.spec is not None,
        "description": job.description,
        "rubric": (
            JobRequisitionRubric.model_validate(rubric.spec)
            if rubric.spec
            else spec.from_legacy(job.title, rubric.criteria)
        ),
        "criteria": rubric.criteria,
    }
