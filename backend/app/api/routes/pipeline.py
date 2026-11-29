import uuid

from fastapi import APIRouter, Depends, status
from langgraph.graph.state import CompiledStateGraph
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_graph, get_runs
from app.api.schemas import ApprovalOut, DecisionIn, PipelineStatus, RankingOut
from app.core.db import get_session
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
    """Answer the pending approval: the rubric, the shortlist or the outreach emails."""
    await svc.decide(session, graph, runs, job_id, body.model_dump(mode="json"))
    return PipelineStatus.model_validate(await svc.get_status(session, graph, job_id))


@router.get("/ranking", response_model=RankingOut)
async def ranking(job_id: uuid.UUID, session: AsyncSession = Depends(get_session)) -> RankingOut:
    return RankingOut.model_validate(await svc.get_ranking(session, job_id))


@router.get("/approvals", response_model=list[ApprovalOut])
async def approvals(
    job_id: uuid.UUID, session: AsyncSession = Depends(get_session)
) -> list[ApprovalOut]:
    """The approvals inbox: every rubric, shortlist and email draft for this job."""
    return [ApprovalOut.model_validate(a) for a in await svc.list_approvals(session, job_id)]
