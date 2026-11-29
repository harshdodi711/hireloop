"""The pipeline against real Postgres + checkpointer, with a scripted fake LLM (no API calls)."""

import asyncio
import re
from collections.abc import AsyncIterator
from typing import Any

import pytest
from sqlalchemy import func, select
from tenacity import wait_none

from app.agents import nodes
from app.agents.runtime import open_graph
from app.agents.state import (
    CriterionSpec,
    EvidenceItem,
    RubricDraft,
    ScoredCriterion,
    ScreeningResult,
)
from app.core import models as m
from app.core.errors import ConflictError
from app.services import jobs as jobs_svc
from app.services import pipeline as svc
from tests.conftest import resume_bytes

pytestmark = pytest.mark.integration

SLUGS = ["01_strong_kafka", "03_mid_python", "04_frontend"]
JD = "We need a backend engineer with Kafka and Python experience for payments. " * 2

CRITERIA = [
    CriterionSpec(name="Kafka", description="event streaming Kafka", weight=8, must_have=True),
    CriterionSpec(name="Python", description="Python backend services", weight=2, must_have=False),
]


class FakeLLM:
    """Scripted stand-in for `structured_call`."""

    def __init__(self) -> None:
        self.rubric_feedback: list[str] = []
        self.fail_for: set[str] = set()
        self.gate: asyncio.Event | None = None
        self.screen_started = asyncio.Event()

    async def __call__(self, schema: type, prompt_name: str, **kw: Any) -> Any:
        if schema is RubricDraft:
            self.rubric_feedback.append(kw["feedback"])
            return RubricDraft(criteria=CRITERIA)
        assert schema is ScreeningResult
        self.screen_started.set()
        if self.gate is not None:
            await self.gate.wait()
        if str(kw["candidate_id"]) in self.fail_for:
            raise RuntimeError("model unavailable")
        text: str = kw["resume_chunks"]
        first = re.search(r"\[([0-9a-f-]{36})\] \([^)]*\)\n(.{20})", text)
        assert first, "prompt must carry chunk ids"
        cited = EvidenceItem(chunk_id=first.group(1), quote=first.group(2))
        kafka = min(5.0, float(text.lower().count("kafka")))
        return ScreeningResult(
            scores=[
                ScoredCriterion(criterion="Kafka", score=kafka, rationale="r", evidence=[cited]),
                ScoredCriterion(criterion="Python", score=3.0, rationale="r", evidence=[cited]),
            ]
        )


@pytest.fixture
def llm(monkeypatch: pytest.MonkeyPatch) -> FakeLLM:
    fake = FakeLLM()
    monkeypatch.setattr(nodes, "structured_call", fake)
    monkeypatch.setattr(nodes, "screen_wait", wait_none())
    return fake


@pytest.fixture
async def graph() -> AsyncIterator[Any]:
    async with open_graph() as g:
        yield g


async def _status(session, graph, job_id) -> dict[str, Any]:
    session.expire_all()  # the pipeline writes through its own sessions
    return await svc.get_status(session, graph, job_id)


async def _ranking(session, job_id) -> dict[str, Any]:
    session.expire_all()
    return await svc.get_ranking(session, job_id)


async def _job_with_resumes(session) -> m.Job:
    job = await jobs_svc.create_job(session, title="Backend Engineer", description=JD)
    await jobs_svc.ingest_files(session, job.id, [(f"{s}.pdf", resume_bytes(s)) for s in SLUGS])
    await session.commit()
    return job


async def test_full_run_with_rubric_approval(session, graph, llm) -> None:
    runs = svc.RunManager()
    job = await _job_with_resumes(session)

    await svc.start(session, graph, runs, job.id)
    await runs.wait()

    status = await _status(session, graph, job.id)
    assert status["status"] == m.JobStatus.WAITING_APPROVAL
    assert status["pending_approval"]["kind"] == "rubric"
    assert status["candidates_scored"] == 0  # nothing is screened before approval
    with pytest.raises(ConflictError):
        await svc.start(session, graph, runs, job.id)  # still waiting on the recruiter

    edited = [
        {"name": "Kafka", "description": "event streaming", "weight": 9, "must_have": True},
        {"name": "Python", "description": "Python services", "weight": 1, "must_have": False},
    ]
    await svc.decide(session, graph, runs, job.id, {"approved": True, "criteria": edited})
    await runs.wait()

    status = await _status(session, graph, job.id)
    assert status["status"] == m.JobStatus.DONE
    assert status["candidates_scored"] == 3 and status["candidates_needs_review"] == 0

    result = await _ranking(session, job.id)
    assert [c["weight"] for c in result["criteria"]] == [9, 1]  # the edited rubric was used
    ranking = result["ranking"]
    assert [r["rank"] for r in ranking] == [1, 2, 3]
    assert ranking[0]["display_name"] == "Ananya Iyer" or ranking[0]["score"] >= ranking[1]["score"]
    for row in ranking:
        for ev in row["evaluations"]:
            assert ev["evidence"], "every score carries a verified quote"

    approval = await session.scalar(select(m.Approval).where(m.Approval.job_id == job.id))
    assert approval.status == m.ApprovalStatus.APPROVED and approval.decided_at is not None
    assert await session.scalar(select(func.count()).select_from(m.Evaluation)) == 6  # 3 x 2


async def test_rejected_rubric_is_redrafted_with_feedback(session, graph, llm) -> None:
    runs = svc.RunManager()
    job = await _job_with_resumes(session)
    await svc.start(session, graph, runs, job.id)
    await runs.wait()

    await svc.decide(
        session, graph, runs, job.id, {"approved": False, "feedback": "add system design"}
    )
    await runs.wait()

    assert llm.rubric_feedback == ["none", "add system design"]
    status = await _status(session, graph, job.id)
    assert status["pending_approval"] is not None  # a fresh draft awaits approval
    approvals = (await session.scalars(select(m.Approval).order_by(m.Approval.created_at))).all()
    assert [a.status for a in approvals] == [m.ApprovalStatus.REJECTED, m.ApprovalStatus.PENDING]


async def test_checkpoint_survives_a_restart(session, llm) -> None:
    """A brand-new graph and run manager (as after a server restart) picks up the paused run."""
    job = await _job_with_resumes(session)
    async with open_graph() as before:
        runs = svc.RunManager()
        await svc.start(session, before, runs, job.id)
        await runs.wait()

    async with open_graph() as after:  # new connection pool, nothing in memory
        runs = svc.RunManager()
        status = await _status(session, after, job.id)
        assert status["pending_approval"]["kind"] == "rubric"
        await svc.decide(session, after, runs, job.id, {"approved": True})
        await runs.wait()
        assert (await _status(session, after, job.id))["status"] == m.JobStatus.DONE


async def test_interrupted_run_resumes_on_startup(session, graph, llm) -> None:
    """Kill a run mid-screening; `resume_interrupted` finishes it from the checkpoint."""
    job = await _job_with_resumes(session)
    runs = svc.RunManager()
    await svc.start(session, graph, runs, job.id)
    await runs.wait()

    llm.gate = asyncio.Event()  # screening blocks, like a slow model call
    await svc.decide(session, graph, runs, job.id, {"approved": True})
    await llm.screen_started.wait()
    await runs.cancel_all()  # "the server was killed"
    llm.gate = None

    status = await _status(session, graph, job.id)
    assert status["status"] == m.JobStatus.RUNNING
    assert status["candidates_scored"] == 0 and "screen_candidate" in status["next_steps"]

    assert await svc.resume_interrupted(graph, runs) == 1
    await runs.wait()
    status = await _status(session, graph, job.id)
    assert status["status"] == m.JobStatus.DONE and status["candidates_scored"] == 3


async def test_failing_candidate_goes_to_needs_review_and_job_continues(
    session, graph, llm
) -> None:
    runs = svc.RunManager()
    job = await _job_with_resumes(session)
    candidates = await jobs_svc.list_candidates(session, job.id)
    llm.fail_for = {str(candidates[0].id)}

    await svc.start(session, graph, runs, job.id)
    await runs.wait()
    await svc.decide(session, graph, runs, job.id, {"approved": True})
    await runs.wait()

    status = await _status(session, graph, job.id)
    assert status["status"] == m.JobStatus.DONE
    assert status["candidates_scored"] == 2 and status["candidates_needs_review"] == 1
    result = await _ranking(session, job.id)
    assert len(result["ranking"]) == 2
    assert result["needs_review"][0]["candidate_id"] == candidates[0].id


async def test_start_requires_resumes(session, graph, llm) -> None:
    job = await jobs_svc.create_job(session, title="Empty", description=JD)
    await session.commit()
    with pytest.raises(ConflictError):
        await svc.start(session, graph, svc.RunManager(), job.id)
