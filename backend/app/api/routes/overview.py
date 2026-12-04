from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import OverviewOut
from app.config import get_settings
from app.core import models as m
from app.core.db import get_session
from app.core.pricing import has_price
from app.core.quota import latest_limits
from app.services import insight

router = APIRouter(prefix="/overview", tags=["overview"])


@router.get("", response_model=OverviewOut)
async def overview(session: AsyncSession = Depends(get_session)) -> OverviewOut:
    """Cross-job numbers for the dashboard: totals, stages, what is waiting on you, cost."""
    return OverviewOut.model_validate(await insight.overview(session))


class ModelLimits(BaseModel):
    model: str
    limit_tokens: int | None
    remaining_tokens: int | None
    reset_tokens: str | None
    limit_requests: int | None
    remaining_requests: int | None
    reset_requests: str | None
    updated_at: datetime | None


class ActiveModels(BaseModel):
    """What the app is configured to call, as `.env` sets it, so the UI can show it."""

    fast: str  # "provider:model" or a bare OpenRouter name
    strong: str
    embeddings: str  # "provider:model", or "fake" for offline keyword vectors
    # True when both chat models have list prices (paid OpenRouter models): the UI shows dollars.
    # Otherwise (free tiers, local) it shows token usage instead of a misleading $0.
    priced: bool


def active_models() -> ActiveModels:
    s = get_settings()
    emb = (
        "fake"
        if s.embeddings_provider == "fake"
        else f"{s.embeddings_provider}:{s.embedding_model}"
    )
    priced = has_price(s.model_fast) and has_price(s.model_strong)
    return ActiveModels(fast=s.model_fast, strong=s.model_strong, embeddings=emb, priced=priced)


class QuotaOut(BaseModel):
    models: ActiveModels
    tokens_today: int
    calls_today: int
    daily_budget: int | None  # None when LLM_DAILY_TOKEN_BUDGET is not set
    limits: list[ModelLimits]  # latest provider rate-limit headers, empty until a call is made


@router.get("/quota", response_model=QuotaOut)
async def quota(session: AsyncSession = Depends(get_session)) -> QuotaOut:
    """Tokens used today (counted by the app) and what the provider says is left, if it says."""
    midnight = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    row = (
        await session.execute(
            select(
                func.count(),
                func.coalesce(func.sum(m.LlmUsage.input_tokens + m.LlmUsage.output_tokens), 0),
            ).where(m.LlmUsage.created_at >= midnight)
        )
    ).one()
    return QuotaOut(
        models=active_models(),
        calls_today=int(row[0]),
        tokens_today=int(row[1]),
        daily_budget=get_settings().llm_daily_token_budget or None,
        limits=[ModelLimits.model_validate(x) for x in latest_limits()],
    )
