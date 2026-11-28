"""Hybrid retrieval: pgvector (meaning) + Postgres full-text (exact terms), fused with RRF.

Keyword search matters for resumes: "Kafka", "K8s" or "gRPC" are exact matches that
embeddings tend to blur. Used by screening, the critic and the copilot.
"""

import asyncio
import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import Select, func, literal_column, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.db import get_sessionmaker
from app.core.llm import get_embeddings
from app.core.models import Chunk


@dataclass(frozen=True)
class SearchHit:
    chunk_id: uuid.UUID
    candidate_id: uuid.UUID
    section: str
    page: int
    text: str
    score: float  # fused RRF score
    vector_rank: int | None
    keyword_rank: int | None


def reciprocal_rank_fusion(
    rankings: Sequence[Sequence[uuid.UUID]], k: int = 60
) -> list[tuple[uuid.UUID, float]]:
    """score(d) = Σ 1 / (k + rank(d)), rank starting at 1. Higher is better."""
    scores: dict[uuid.UUID, float] = {}
    for ranking in rankings:
        for rank, doc_id in enumerate(ranking, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank)
    return sorted(scores.items(), key=lambda item: item[1], reverse=True)


def _filtered(stmt: Select, job_id: uuid.UUID | None, candidate_id: uuid.UUID | None) -> Select:
    if job_id:
        stmt = stmt.where(Chunk.job_id == job_id)
    if candidate_id:
        stmt = stmt.where(Chunk.candidate_id == candidate_id)
    return stmt


async def _vector_ids(
    query_vec: list[float], job_id: uuid.UUID | None, candidate_id: uuid.UUID | None, n: int
) -> list[uuid.UUID]:
    stmt = _filtered(select(Chunk.id), job_id, candidate_id)
    stmt = stmt.order_by(Chunk.embedding.cosine_distance(query_vec)).limit(n)
    async with get_sessionmaker()() as s:
        return list((await s.scalars(stmt)).all())


async def _keyword_ids(
    query: str, job_id: uuid.UUID | None, candidate_id: uuid.UUID | None, n: int
) -> list[uuid.UUID]:
    # OR the terms so "kafka production" also finds chunks that only mention kafka.
    terms = " OR ".join(query.split())
    tsq = func.websearch_to_tsquery(literal_column("'english'"), terms)
    stmt = _filtered(select(Chunk.id).where(Chunk.tsv.op("@@")(tsq)), job_id, candidate_id)
    stmt = stmt.order_by(func.ts_rank_cd(Chunk.tsv, tsq).desc()).limit(n)
    async with get_sessionmaker()() as s:
        return list((await s.scalars(stmt)).all())


async def search(
    session: AsyncSession,
    query: str,
    *,
    job_id: uuid.UUID | None = None,
    candidate_id: uuid.UUID | None = None,
    k: int = 8,
) -> list[SearchHit]:
    settings = get_settings()
    query_vec = await get_embeddings().aembed_query(query)
    vector_ids, keyword_ids = await asyncio.gather(
        _vector_ids(query_vec, job_id, candidate_id, settings.candidate_pool),
        _keyword_ids(query, job_id, candidate_id, settings.candidate_pool),
    )
    fused = reciprocal_rank_fusion([vector_ids, keyword_ids], k=settings.rrf_k)[:k]
    if not fused:
        return []

    rows = {
        c.id: c
        for c in (
            await session.scalars(select(Chunk).where(Chunk.id.in_([cid for cid, _ in fused])))
        ).all()
    }
    v_rank = {cid: i for i, cid in enumerate(vector_ids, start=1)}
    kw_rank = {cid: i for i, cid in enumerate(keyword_ids, start=1)}
    return [
        SearchHit(
            chunk_id=cid,
            candidate_id=rows[cid].candidate_id,
            section=rows[cid].section,
            page=rows[cid].page,
            text=rows[cid].text,
            score=round(score, 5),
            vector_rank=v_rank.get(cid),
            keyword_rank=kw_rank.get(cid),
        )
        for cid, score in fused
        if cid in rows
    ]
