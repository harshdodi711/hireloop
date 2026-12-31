import asyncio
import json
import uuid
from collections.abc import AsyncIterator

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import StreamingResponse
from langgraph.graph.state import CompiledStateGraph
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_graph, get_runs
from app.api.schemas import ApprovalOut, DecisionIn, PipelineStatus, RankingOut
from app.core.db import get_session, session_scope
from app.core.errors import NotFoundError
from app.services import insight
from app.services import jobs as jobs_svc
from app.services import pipeline as svc
from app.services.pipeline import RunManager

router = APIRouter(prefix="/jobs/{job_id}", tags=["pipeline"])


@router.post("/pipeline/start", response_model=PipelineStatus, status_code=status.HTTP_202_ACCEPTED)
async def start_pipeline(
    job_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    graph: CompiledStateGraph = Depends(get_graph),
    runs: RunManager = Depends(get_runs),
) -> PipelineStatus:
    """Draft the rubric and pause for approval. Also continues a run cut off by a crash."""
    await svc.start(session, graph, runs, job_id)
    return PipelineStatus.model_validate(await svc.get_status(session, graph, job_id))


@router.post(
    "/pipeline/next-round", response_model=PipelineStatus, status_code=status.HTTP_202_ACCEPTED
)
async def next_round(
    job_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    graph: CompiledStateGraph = Depends(get_graph),
    runs: RunManager = Depends(get_runs),
) -> PipelineStatus:
    """Score late applicants against the same criteria and propose a shortlist again."""
    await svc.next_round(session, graph, runs, job_id)
    return PipelineStatus.model_validate(await svc.get_status(session, graph, job_id))


@router.get("/pipeline", response_model=PipelineStatus)
async def pipeline_status(
    job_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    graph: CompiledStateGraph = Depends(get_graph),
) -> PipelineStatus:
    return PipelineStatus.model_validate(await svc.get_status(session, graph, job_id))


@router.post(
    "/pipeline/decision", response_model=PipelineStatus, status_code=status.HTTP_202_ACCEPTED
)
async def decide(
    job_id: uuid.UUID,
    body: DecisionIn,
    session: AsyncSession = Depends(get_session),
    graph: CompiledStateGraph = Depends(get_graph),
    runs: RunManager = Depends(get_runs),
) -> PipelineStatus:
    """Answer the pending approval: the rubric or the shortlist."""
    await svc.decide(session, graph, runs, job_id, body.model_dump(mode="json"))
    return PipelineStatus.model_validate(await svc.get_status(session, graph, job_id))


@router.get("/ranking", response_model=RankingOut)
async def ranking(job_id: uuid.UUID, session: AsyncSession = Depends(get_session)) -> RankingOut:
    """Ranked candidates. Empty until a rubric has been approved."""
    await jobs_svc.get_job(session, job_id)  # unknown job: 404
    try:
        return RankingOut.model_validate(await svc.get_ranking(session, job_id))
    except NotFoundError:
        return RankingOut(criteria=[], ranking=[], needs_review=[])


@router.get("/approvals", response_model=list[ApprovalOut])
async def approvals(
    job_id: uuid.UUID, session: AsyncSession = Depends(get_session)
) -> list[ApprovalOut]:
    """The approvals inbox: every rubric, shortlist and email draft for this job."""
    return [ApprovalOut.model_validate(a) for a in await svc.list_approvals(session, job_id)]


@router.get("/events")
async def events(
    job_id: uuid.UUID, request: Request, graph: CompiledStateGraph = Depends(get_graph)
) -> StreamingResponse:
    """Server-sent events: a snapshot whenever the run changes (state, counts, activity)."""
    async with session_scope() as s:
        await jobs_svc.get_job(s, job_id)  # 404 before the stream starts

    async def stream() -> AsyncIterator[str]:
        last, quiet = "", 0
        while not await request.is_disconnected():
            try:
                async with session_scope() as s:
                    payload = json.dumps(await insight.snapshot(s, graph, job_id), default=str)
            except NotFoundError:  # the job was deleted while someone was watching
                return
            if payload != last:
                last, quiet = payload, 0
                yield f"data: {payload}\n\n"
            else:
                quiet += 1
                if quiet % 15 == 0:
                    yield ": keepalive\n\n"
            await asyncio.sleep(1)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
