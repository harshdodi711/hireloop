from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import OverviewOut
from app.config import get_settings
from app.core import models as m
from app.core.db import get_session
from app.core.pricing import RETIRED, has_price
from app.services import insight

router = APIRouter(prefix="/overview", tags=["overview"])


@router.get("", response_model=OverviewOut)
async def overview(session: AsyncSession = Depends(get_session)) -> OverviewOut:
    """Cross-job numbers for the dashboard: totals, stages, what is waiting on you, cost."""
    return OverviewOut.model_validate(await insight.overview(session))


class ActiveModels(BaseModel):
    """What the app is configured to call, as `.env` sets it, so the UI can show it."""

    fast: str  # "google_genai:<model>"
    strong: str
    embeddings: str  # "provider:model", or "fake" for offline keyword vectors
    # True when both chat models have list prices (core/pricing.py): the UI shows dollars.
    # Otherwise (free tiers, local) it shows token usage instead of a misleading $0.
    priced: bool
    warnings: list[str]  # e.g. a configured model the provider has retired


def active_models() -> ActiveModels:
    s = get_settings()
    priced = has_price(s.model_fast) and has_price(s.model_strong)
    return ActiveModels(
        fast=s.model_fast,
        strong=s.model_strong,
        embeddings=s.embeddings_name,
        priced=priced,
        warnings=[
            RETIRED[m_] for m_ in dict.fromkeys((s.model_fast, s.model_strong)) if m_ in RETIRED
        ],
    )


class UsageGroup(BaseModel):
    name: str  # a date, an agent step or a model
    calls: int
    tokens: int
    cost_usd: float


class UsageReport(BaseModel):
    by_day: list[UsageGroup]  # oldest first, every day present
    by_step: list[UsageGroup]
    by_model: list[UsageGroup]
    unpriced_models: list[str]


@router.get("/usage", response_model=UsageReport)
async def usage(
    days: int = Query(default=30, ge=1, le=365), session: AsyncSession = Depends(get_session)
) -> UsageReport:
    """AI use over time, and which steps and models it went to."""
    return UsageReport.model_validate(await insight.usage_report(session, days))


class QuotaOut(BaseModel):
    models: ActiveModels
    tokens_today: int
    calls_today: int
    daily_budget: int | None  # None when LLM_DAILY_TOKEN_BUDGET is not set


@router.get("/quota", response_model=QuotaOut)
async def quota(session: AsyncSession = Depends(get_session)) -> QuotaOut:
    """Tokens used today (counted by the app) ."""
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
    )
