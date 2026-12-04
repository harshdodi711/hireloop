from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import OverviewOut
from app.core.db import get_session
from app.services import credits as credits_svc
from app.services import insight

router = APIRouter(prefix="/overview", tags=["overview"])


@router.get("", response_model=OverviewOut)
async def overview(session: AsyncSession = Depends(get_session)) -> OverviewOut:
    """Cross-job numbers for the dashboard: totals, stages, what is waiting on you, cost."""
    return OverviewOut.model_validate(await insight.overview(session))


class FeatureSpend(BaseModel):
    feature: str
    label: str
    calls: int
    cost_usd: float


class CreditsOut(BaseModel):
    available: bool
    remaining_usd: float | None
    limit_usd: float | None
    used_usd: float | None
    used_today_usd: float | None = None
    used_week_usd: float | None = None
    used_month_usd: float | None = None
    breakdown: list[FeatureSpend] = []
    tracked_since: datetime | None = None
    key_remaining_usd: float | None = None
    account_remaining_usd: float | None = None
    account_empty: bool = False
    low: bool
    error: str | None = None


@router.get("/credits", response_model=CreditsOut)
async def credits(session: AsyncSession = Depends(get_session)) -> CreditsOut:
    """What the OpenRouter key has spent, where it went, and what is left."""
    spend = await credits_svc.spend_by_feature(session)
    return CreditsOut.model_validate({**await credits_svc.balance(), **spend})
