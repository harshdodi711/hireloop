from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import OverviewOut
from app.core.db import get_session
from app.services import insight

router = APIRouter(prefix="/overview", tags=["overview"])


@router.get("", response_model=OverviewOut)
async def overview(session: AsyncSession = Depends(get_session)) -> OverviewOut:
    """Cross-job numbers for the dashboard: totals, stages, what is waiting on you, cost."""
    return OverviewOut.model_validate(await insight.overview(session))
