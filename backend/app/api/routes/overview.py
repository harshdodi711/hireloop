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


class CreditsOut(BaseModel):
    available: bool
    remaining_usd: float | None
    limit_usd: float | None
    used_usd: float | None
    key_remaining_usd: float | None = None
    account_remaining_usd: float | None = None
    account_empty: bool = False
    low: bool
    error: str | None = None


@router.get("/credits", response_model=CreditsOut)
async def credits() -> CreditsOut:
    """AI credit left on the OpenRouter key: the copilot and screening spend it."""
    return CreditsOut.model_validate(await credits_svc.balance())
