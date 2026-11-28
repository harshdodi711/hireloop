import uuid
from dataclasses import asdict

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import SearchHitOut
from app.core.db import get_session
from app.rag.retrieve import search

router = APIRouter(prefix="/search", tags=["search"])


@router.get("", response_model=list[SearchHitOut])
async def search_chunks(
    q: str = Query(min_length=2),
    job_id: uuid.UUID | None = None,
    candidate_id: uuid.UUID | None = None,
    k: int = Query(default=8, ge=1, le=50),
    session: AsyncSession = Depends(get_session),
) -> list[SearchHitOut]:
    hits = await search(session, q, job_id=job_id, candidate_id=candidate_id, k=k)
    return [SearchHitOut.model_validate(asdict(h)) for h in hits]
