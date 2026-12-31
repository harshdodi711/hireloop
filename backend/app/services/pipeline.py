"""Start, resume and inspect a job's pipeline run.

Runs execute as background tasks so an HTTP request never waits on dozens of LLM calls.
The state lives in the Postgres checkpoint, so a run can be picked up again after a crash.
"""

import asyncio
import uuid
from collections.abc import Coroutine
from typing import Any

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import Command
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.scoring import rank_candidates
from app.core import models as m
from app.core.db import session_scope
from app.core.errors import ConflictError, NotFoundError
from app.core.logging import log
from app.services import jobs as jobs_svc

TOP_N_SHORTLIST = 5


class RunManager:
    """Keeps references to in-flight runs so they are not garbage collected."""

    def __init__(self) -> None:
        self._tasks: dict[uuid.UUID, asyncio.Task[None]] = {}

    def is_running(self, job_id: uuid.UUID) -> bool:
        task = self._tasks.get(job_id)
        return task is not None and not task.done()

    def launch(self, job_id: uuid.UUID, coro: Coroutine[Any, Any, None]) -> None:
        task = asyncio.create_task(coro, name=f"pipeline-{job_id}")
        self._tasks[job_id] = task
        task.add_done_callback(lambda t: self._tasks.get(job_id) is t and self._tasks.pop(job_id))

    async def cancel(self, job_id: uuid.UUID) -> None:
        task = self._tasks.get(job_id)
        if task is not None:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    async def wait(self) -> None:
        """Wait for all in-flight runs (used by tests)."""
        while self._tasks:
            await asyncio.gather(*list(self._tasks.values()), return_exceptions=True)
            await asyncio.sleep(0)

    async def cancel_all(self) -> None:
        tasks = list(self._tasks.values())
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


def _config(thread_id: str) -> Any:
    return {"configurable": {"thread_id": thread_id}}


def _thread_id(job_id: uuid.UUID, round_no: int) -> str:
    return f"job-{job_id}" if round_no == 1 else f"job-{job_id}-r{round_no}"


def _round(job: m.Job) -> int:
    """Which scoring round the job is in, read back from its thread id. 0 before the first."""
    if job.thread_id is None:
        return 0
    _, _, number = job.thread_id.partition("-r")
    return int(number) if number else 1


def _first_input(job: m.Job) -> dict[str, Any]:
    return {"job_id": str(job.id), "round": _round(job)}


async def _forget_rounds(graph: CompiledStateGraph, job: m.Job) -> None:
    """Delete the job's saved workflow state."""
    saver = graph.checkpointer
    assert isinstance(saver, BaseCheckpointSaver)
    for n in range(1, _round(job) + 1):
        await saver.adelete_thread(_thread_id(job.id, n))


def _pending_interrupt(snapshot: Any) -> dict[str, Any] | None:
    for task in snapshot.tasks:
        for itr in task.interrupts:
            return dict(itr.value)
    return None


async def _drive(
    graph: CompiledStateGraph, job_id: uuid.UUID, thread_id: str, graph_input: Any
) -> None:
    try:
        await graph.ainvoke(graph_input, _config(thread_id))
    except Exception as exc:  # cancellation is a BaseException and passes through
        log.exception("pipeline_failed", job_id=str(job_id), error=str(exc))
        async with session_scope() as s:
            job = await s.get(m.Job, job_id)
            if job is not None:
                job.status = m.JobStatus.FAILED


async def start(
    session: AsyncSession, graph: CompiledStateGraph, runs: RunManager, job_id: uuid.UUID
) -> None:
    """Start a run, or continue one that was cut off by a crash."""
    job = await jobs_svc.get_job(session, job_id)
    if runs.is_running(job_id):
        raise ConflictError("pipeline is already running")
    if not await session.scalar(
        select(func.count()).select_from(m.Candidate).where(m.Candidate.job_id == job_id)
    ):
        raise ConflictError("upload resumes before starting the pipeline")

    if job.status == m.JobStatus.DONE:
        raise ConflictError("pipeline already finished")
    if job.thread_id is None:
        job.thread_id = _thread_id(job.id, 1)
    snapshot = await graph.aget_state(_config(job.thread_id))
    if _pending_interrupt(snapshot):
        raise ConflictError("pipeline is waiting for your approval")
    if not snapshot.values:
        graph_input: Any = _first_input(job)
    elif snapshot.next:
        graph_input = None  # continue from the last checkpoint
    else:
        raise ConflictError("pipeline already finished")

    job.status = m.JobStatus.RUNNING
    await session.commit()  # the background task reads this row
    runs.launch(job_id, _drive(graph, job_id, job.thread_id, graph_input))


async def next_round(
    session: AsyncSession, graph: CompiledStateGraph, runs: RunManager, job_id: uuid.UUID
) -> None:
    """Score the people who applied after screening, then propose a shortlist again.

    Also reopens the shortlist of a finished job, to invite someone who was not picked. Nobody
    is scored twice, and earlier decisions stay as they are.
    """
    job = await session.get(m.Job, job_id, with_for_update=True)  # two clicks start one round
    if job is None:
        raise NotFoundError(f"job {job_id} not found")
    if runs.is_running(job_id) or job.status == m.JobStatus.RUNNING:
        raise ConflictError("pipeline is already running")
    if await jobs_svc.approved_rubric(session, job_id) is None:
        raise ConflictError("the criteria are not approved yet, so nobody can be scored")
    if job.status == m.JobStatus.FAILED:
        raise ConflictError("the last run stopped on an error; retry it first")

    stages = [c.stage for c in await jobs_svc.list_candidates(session, job_id)]
    new = stages.count(m.CandidateStage.NEW)
    if job.status == m.JobStatus.WAITING_APPROVAL and not new:
        raise ConflictError("no new applicants; the shortlist is waiting for you")
    if not new and m.CandidateStage.SCREENING not in stages:
        raise ConflictError("everyone has been scored and decided")

    # The old state is finished or replaced: its open question is asked again by the new round.
    await _forget_rounds(graph, job)
    number = _round(job) + 1
    job.thread_id = _thread_id(job.id, number)
    job.status = m.JobStatus.RUNNING
    session.add(
        m.AuditLog(
            actor="user",
            action="round_started",
            target=f"job:{job_id}",
            detail={"round": number, "new": new},
        )
    )
    await session.commit()  # the background task reads this row
    runs.launch(job_id, _drive(graph, job_id, job.thread_id, _first_input(job)))


async def delete_job(
    session: AsyncSession, graph: CompiledStateGraph, runs: RunManager, job_id: uuid.UUID
) -> None:
    """Delete a job with all its candidates. A run in progress is stopped first."""
    job = await jobs_svc.get_job(session, job_id)
    await runs.cancel(job_id)
    await _forget_rounds(graph, job)
    await jobs_svc.delete_job_rows(session, job)


async def delete_candidate(
    session: AsyncSession,
    graph: CompiledStateGraph,
    runs: RunManager,
    job_id: uuid.UUID,
    candidate_id: uuid.UUID,
) -> None:
    job = await jobs_svc.get_job(session, job_id)
    candidate = await jobs_svc.get_candidate(session, job_id, candidate_id)
    if runs.is_running(job_id) or candidate_id in _rescoring:
        raise ConflictError("scoring is running; delete this candidate when it has finished")
    if job.status == m.JobStatus.DONE:
        await _forget_rounds(graph, job)  # nothing will resume from it
    await jobs_svc.delete_candidate_rows(session, candidate)


async def decide(
    session: AsyncSession,
    graph: CompiledStateGraph,
    runs: RunManager,
    job_id: uuid.UUID,
    decision: dict[str, Any],
) -> None:
    """Resume a run that is paused at an approval."""
    job = await jobs_svc.get_job(session, job_id)
    if job.thread_id is None or runs.is_running(job_id):
        raise ConflictError("nothing is waiting for approval")
    snapshot = await graph.aget_state(_config(job.thread_id))
    if _pending_interrupt(snapshot) is None:
        raise ConflictError("nothing is waiting for approval")
    runs.launch(job_id, _drive(graph, job_id, job.thread_id, Command(resume=decision)))


async def resume_interrupted(graph: CompiledStateGraph, runs: RunManager) -> int:
    """On startup, continue every run that was in flight when the server stopped."""
    async with session_scope() as s:
        jobs = (
            await s.scalars(
                select(m.Job).where(
                    m.Job.status == m.JobStatus.RUNNING, m.Job.thread_id.is_not(None)
                )
            )
        ).all()
    resumed = 0
    for job in jobs:
        assert job.thread_id is not None
        snapshot = await graph.aget_state(_config(job.thread_id))
        # No saved state at all: the server stopped before the run's first step.
        fresh = not snapshot.values
        if fresh or (snapshot.next and _pending_interrupt(snapshot) is None):
            log.info("pipeline_resuming", job_id=str(job.id), next=list(snapshot.next))
            graph_input = _first_input(job) if fresh else None
            runs.launch(job.id, _drive(graph, job.id, job.thread_id, graph_input))
            resumed += 1
    return resumed


async def _with_names(
    session: AsyncSession, job_id: uuid.UUID, payload: dict[str, Any]
) -> dict[str, Any]:
    """Add names to a shortlist proposal, and leave out anyone deleted since it was made."""
    names = {str(c.id): c.display_name for c in await jobs_svc.list_candidates(session, job_id)}
    out = {
        **payload,
        "candidates": [
            {**c, "display_name": names[c["candidate_id"]]}
            for c in payload["candidates"]
            if c["candidate_id"] in names
        ],
    }
    for key in ("suggested", "chosen"):
        if key in payload:
            out[key] = [cid for cid in payload[key] if cid in names]
    return out


async def get_status(
    session: AsyncSession, graph: CompiledStateGraph, job_id: uuid.UUID
) -> dict[str, Any]:
    job = await jobs_svc.get_job(session, job_id)
    snapshot = await graph.aget_state(_config(job.thread_id)) if job.thread_id else None
    total = await session.scalar(
        select(func.count()).select_from(m.Candidate).where(m.Candidate.job_id == job_id)
    )
    scored = await session.scalar(
        select(func.count(func.distinct(m.Evaluation.candidate_id)))
        .join(m.Candidate, m.Candidate.id == m.Evaluation.candidate_id)
        .where(m.Candidate.job_id == job_id)
    )
    stage_counts = await session.execute(
        select(m.Candidate.stage, func.count())
        .where(m.Candidate.job_id == job_id)
        .group_by(m.Candidate.stage)
    )
    by_stage: dict[m.CandidateStage, int] = {stage: n for stage, n in stage_counts.all()}
    pending = _pending_interrupt(snapshot) if snapshot else None
    if pending and "candidates" in pending:
        pending = await _with_names(session, job_id, pending)
    return {
        "job_id": job_id,
        "status": job.status,
        "next_steps": list(snapshot.next) if snapshot else [],
        "pending_approval": pending,
        "round": _round(job),
        "candidates_total": total or 0,
        "candidates_scored": scored or 0,
        "candidates_needs_review": by_stage.get(m.CandidateStage.NEEDS_REVIEW, 0),
        "candidates_new": by_stage.get(m.CandidateStage.NEW, 0),
        "candidates_undecided": by_stage.get(m.CandidateStage.SCREENING, 0),
    }


async def list_approvals(session: AsyncSession, job_id: uuid.UUID) -> list[dict[str, Any]]:
    await jobs_svc.get_job(session, job_id)
    stmt = select(m.Approval).where(m.Approval.job_id == job_id).order_by(m.Approval.created_at)
    return [
        {
            "id": a.id,
            "kind": a.kind,
            "status": a.status,
            "payload": await _with_names(session, job_id, a.payload)
            if a.kind == m.ApprovalKind.SHORTLIST
            else a.payload,
            "created_at": a.created_at,
            "decided_at": a.decided_at,
        }
        for a in (await session.scalars(stmt)).all()
    ]


async def get_ranking(session: AsyncSession, job_id: uuid.UUID) -> dict[str, Any]:
    """Ranked candidates with per-criterion scores and cited evidence (recruiter view)."""
    await jobs_svc.get_job(session, job_id)
    rubric = await jobs_svc.approved_rubric(session, job_id)
    if rubric is None:
        raise NotFoundError("no approved rubric yet")

    candidates = {c.id: c for c in await jobs_svc.list_candidates(session, job_id)}
    evals = (
        await session.scalars(
            select(m.Evaluation).where(m.Evaluation.candidate_id.in_(list(candidates)))
        )
    ).all()
    by_candidate: dict[uuid.UUID, list[m.Evaluation]] = {}
    for e in evals:
        by_candidate.setdefault(e.candidate_id, []).append(e)

    # Only criteria in the approved rubric count; stale rows from older rubrics are ignored.
    names = {c["name"] for c in rubric.criteria}
    scores = {
        str(cid): {e.criterion: e.score for e in rows if e.criterion in names}
        for cid, rows in by_candidate.items()
    }
    ranked = rank_candidates(rubric.criteria, scores)
    out = []
    for row in ranked:
        cid = uuid.UUID(row["candidate_id"])
        out.append(
            {
                **row,
                "candidate_id": cid,
                "display_name": candidates[cid].display_name,
                "stage": candidates[cid].stage,
                "evaluations": [
                    {
                        "criterion": e.criterion,
                        "score": e.score,
                        "rationale": e.rationale,
                        "evidence": e.evidence,
                    }
                    for e in by_candidate[cid]
                    if e.criterion in names
                ],
            }
        )
    needs_review = [
        {"candidate_id": c.id, "display_name": c.display_name}
        for c in candidates.values()
        if c.stage == m.CandidateStage.NEEDS_REVIEW
    ]
    return {"criteria": rubric.criteria, "ranking": out, "needs_review": needs_review}


_rescoring: set[uuid.UUID] = set()
_rescore_tasks: set["asyncio.Task[None]"] = set()


async def rescore_candidate(
    session: AsyncSession, job_id: uuid.UUID, candidate_id: uuid.UUID
) -> None:
    """Score one candidate again against the approved rubric, in the background.

    Used for a resume the AI could not score. It does not touch the shortlist or any approval:
    the candidate simply gets scores (or goes back to needs_review) and the ranking follows.
    """
    from app.agents import nodes  # local import: nodes imports the job services

    await jobs_svc.get_candidate(session, job_id, candidate_id)
    rubric = await jobs_svc.approved_rubric(session, job_id)
    if rubric is None:
        raise ConflictError(
            "the criteria are not approved yet, so there is nothing to score against"
        )
    if candidate_id in _rescoring:
        raise ConflictError("this candidate is already being scored")

    _rescoring.add(candidate_id)
    payload = {"job_id": str(job_id), "candidate_id": str(candidate_id), "rubric": rubric.criteria}

    async def run() -> None:
        try:
            await nodes.screen_candidate(payload)
        except Exception:
            log.exception("rescore_failed", candidate_id=str(candidate_id))
        finally:
            _rescoring.discard(candidate_id)

    task = asyncio.create_task(run(), name=f"rescore-{candidate_id}")
    _rescore_tasks.add(task)
    task.add_done_callback(_rescore_tasks.discard)
