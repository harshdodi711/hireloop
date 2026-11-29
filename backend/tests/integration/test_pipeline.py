"""The whole pipeline against real Postgres + checkpointer, with a scripted fake LLM."""

import asyncio
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import select
from tenacity import wait_none

from app.agents import nodes
from app.agents.runtime import open_graph
from app.config import get_settings
from app.core import llm
from app.core import models as m
from app.core.errors import ConflictError
from app.services import jobs as jobs_svc
from app.services import pipeline as svc
from app.tools import base, github
from tests.conftest import resume_bytes
from tests.fakes import FakeLLM

pytestmark = pytest.mark.integration

SLUGS = ["01_strong_kafka", "03_mid_python", "04_frontend"]
JD = "We need a backend engineer with Kafka and Python experience for payments. " * 2


@pytest.fixture
def fake(monkeypatch: pytest.MonkeyPatch) -> FakeLLM:
    f = FakeLLM()
    monkeypatch.setattr(llm, "structured_call", f)
    monkeypatch.setattr(nodes, "screen_wait", wait_none())
    monkeypatch.setattr(base, "tool_wait", wait_none())
    return f


@pytest.fixture
async def graph() -> AsyncIterator[Any]:
    async with open_graph() as g:
        yield g


@dataclass(frozen=True)
class Person:
    """Plain values: ORM objects expire whenever the helper refreshes the session."""

    id: uuid.UUID
    display_name: str
    stage: m.CandidateStage


class Flow:
    """Drives one job through the API-level service calls, the way the UI would."""

    def __init__(self, session, graph) -> None:
        self.session, self.graph, self.runs = session, graph, svc.RunManager()
        self.job_id: uuid.UUID

    async def setup(self) -> "Flow":
        job = await jobs_svc.create_job(self.session, title="Backend Engineer", description=JD)
        self.job_id = job.id
        files = [(f"{s}.pdf", resume_bytes(s)) for s in SLUGS]
        await jobs_svc.ingest_files(self.session, self.job_id, files)
        await self.session.commit()
        return self

    async def status(self, graph=None) -> dict[str, Any]:
        self.session.expire_all()  # the pipeline writes through its own sessions
        return await svc.get_status(self.session, graph or self.graph, self.job_id)

    async def ranking(self) -> dict[str, Any]:
        self.session.expire_all()
        return await svc.get_ranking(self.session, self.job_id)

    async def start(self) -> None:
        await svc.start(self.session, self.graph, self.runs, self.job_id)
        await self.runs.wait()

    async def decide(self, **decision: Any) -> dict[str, Any]:
        await svc.decide(self.session, self.graph, self.runs, self.job_id, decision)
        await self.runs.wait()
        return await self.status()

    async def to_shortlist(self) -> dict[str, Any]:
        await self.start()
        return await self.decide(approved=True)

    async def candidates(self) -> list[Person]:
        self.session.expire_all()
        rows = await jobs_svc.list_candidates(self.session, self.job_id)
        return [Person(c.id, c.display_name, c.stage) for c in rows]


async def test_rubric_then_shortlist_pause(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    await flow.start()

    status = await flow.status()
    assert status["status"] == m.JobStatus.WAITING_APPROVAL
    assert status["pending_approval"]["kind"] == "rubric"
    assert status["candidates_scored"] == 0  # nothing is screened before approval
    with pytest.raises(ConflictError):
        await svc.start(session, graph, flow.runs, flow.job_id)

    edited = [
        {"name": "Kafka", "description": "event streaming", "weight": 9, "must_have": True},
        {"name": "Python", "description": "Python services", "weight": 1, "must_have": False},
    ]
    status = await flow.decide(approved=True, criteria=edited)

    assert status["candidates_scored"] == 3 and status["candidates_needs_review"] == 0
    pending = status["pending_approval"]
    assert pending["kind"] == "shortlist"
    assert [c["rank"] for c in pending["candidates"]] == [1, 2, 3]
    # The proposal lists only people who meet every must-have, best first.
    top = pending["candidates"][0]
    assert top["candidate_id"] == pending["suggested"][0] and not top["must_have_gaps"]
    assert (await flow.ranking())["criteria"][0]["weight"] == 9  # the edited rubric was used


async def test_models_never_see_candidate_names(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    await flow.to_shortlist()
    shown = " ".join(fake.prompts)
    for c in await flow.candidates():
        assert c.display_name.split()[0] not in shown


async def test_full_run_to_sent_invite(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    status = await flow.to_shortlist()
    people = await flow.candidates()
    ids = [str(c.id) for c in people]

    # Override the suggestion and shortlist two candidates.
    status = await flow.decide(approved=True, candidate_ids=ids[:2])
    drafts = status["pending_approval"]["drafts"]
    assert status["pending_approval"]["kind"] == "outreach" and len(drafts) == 2
    assert len({d["slot"]["start"] for d in drafts}) == 2  # no two candidates share a slot
    for d in drafts:
        assert d["to"] and "{{name}}" not in d["body"] and d["body"].startswith("Hi ")
        assert len(d["questions"]) == 5
    sent_before = (
        await session.scalars(select(m.AuditLog).where(m.AuditLog.action == "send_email"))
    ).all()
    assert sent_before == []  # nothing has left the system yet

    # Approve the first (with an edited subject) and reject the second.
    status = await flow.decide(
        approved=False,
        outreach=[
            {"approval_id": drafts[0]["approval_id"], "approved": True, "subject": "Let's talk"},
            {"approval_id": drafts[1]["approval_id"], "approved": False},
        ],
    )
    assert status["status"] == m.JobStatus.DONE

    session.expire_all()
    first = await session.get(m.Approval, uuid.UUID(drafts[0]["approval_id"]))
    second = await session.get(m.Approval, uuid.UUID(drafts[1]["approval_id"]))
    first_payload, second_payload = dict(first.payload), dict(second.payload)
    second_status = second.status
    assert first_payload["subject"] == "Let's talk"
    assert first_payload["sent"]["provider"] == "log"
    assert "BEGIN:VCALENDAR" in first_payload["executions"]["create_invite"]["data"]
    assert second_status == m.ApprovalStatus.REJECTED and "sent" not in second_payload

    stages = {str(c.id): c.stage for c in await flow.candidates()}
    assert stages[first_payload["candidate_id"]] == m.CandidateStage.INTERVIEW
    assert stages[second_payload["candidate_id"]] == m.CandidateStage.SHORTLISTED
    actions = [a.action for a in (await session.scalars(select(m.AuditLog))).all()]
    assert actions.count("send_email") == 1  # exactly one email, for the approved draft


async def test_rejecting_the_shortlist_ends_the_run(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    await flow.to_shortlist()
    status = await flow.decide(approved=False)
    assert status["status"] == m.JobStatus.DONE and status["pending_approval"] is None
    approvals = (
        await session.scalars(select(m.Approval).where(m.Approval.kind == m.ApprovalKind.OUTREACH))
    ).all()
    assert approvals == []


async def test_rejected_rubric_is_redrafted_with_feedback(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    await flow.start()
    status = await flow.decide(approved=False, feedback="add system design")

    assert fake.rubric_feedback == ["none", "add system design"]
    assert status["pending_approval"]["kind"] == "rubric"  # a fresh draft awaits approval
    approvals = (await session.scalars(select(m.Approval).order_by(m.Approval.created_at))).all()
    assert [a.status for a in approvals] == [m.ApprovalStatus.REJECTED, m.ApprovalStatus.PENDING]


# ---------- critic ----------


async def test_critic_rejection_triggers_a_rescreen_with_feedback(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    target = str((await flow.candidates())[0].id)
    fake.critic_rejections[target] = 1

    status = await flow.to_shortlist()

    assert status["candidates_scored"] == 3 and status["candidates_needs_review"] == 0
    attempts = fake.screen_feedback[target]
    assert len(attempts) == 2 and attempts[0] == "none"
    assert "the quote is about something else" in attempts[1]  # the critic's reason was passed on


async def test_invented_quotes_are_rejected_until_needs_review(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    target = (await flow.candidates())[0]
    fake.fabricate = {str(target.id)}

    status = await flow.to_shortlist()

    assert len(fake.screen_feedback[str(target.id)]) == 3  # first try + 2 critic re-screens
    assert status["candidates_scored"] == 2 and status["candidates_needs_review"] == 1
    ranking = await flow.ranking()
    assert [n["candidate_id"] for n in ranking["needs_review"]] == [target.id]
    assert len(ranking["ranking"]) == 2  # nothing was saved for the rejected candidate


# ---------- github ----------


async def test_github_profile_becomes_citable_evidence(session, graph, fake, monkeypatch) -> None:
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        if request.url.path.endswith("/repos"):
            return httpx.Response(
                200,
                json=[
                    {
                        "name": "payments-ledger",
                        "language": "Go",
                        "stargazers_count": 12,
                        "description": "Ledger service",
                        "pushed_at": "2026-11-01T00:00:00Z",
                        "fork": False,
                    }
                ],
            )
        return httpx.Response(200, json={"login": "x"})

    monkeypatch.setattr(get_settings(), "github_token", SecretStr("token"))
    monkeypatch.setattr(
        github,
        "make_client",
        lambda: httpx.AsyncClient(base_url=github.API, transport=httpx.MockTransport(handler)),
    )
    flow = await Flow(session, graph).setup()
    await flow.to_shortlist()

    shown = " ".join(fake.prompts)
    assert "[github:" in shown and "payments-ledger" in shown
    assert calls  # the GitHub API was called through the guarded tool
    audits = (
        await session.scalars(select(m.AuditLog).where(m.AuditLog.action == "get_github_profile"))
    ).all()
    assert audits  # and every tool call leaves an audit row


async def test_github_failure_does_not_stop_screening(session, graph, fake, monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "github_token", SecretStr("token"))
    monkeypatch.setattr(
        github,
        "make_client",
        lambda: httpx.AsyncClient(
            base_url=github.API, transport=httpx.MockTransport(lambda r: httpx.Response(429))
        ),
    )
    flow = await Flow(session, graph).setup()
    status = await flow.to_shortlist()
    assert status["candidates_scored"] == 3  # missing GitHub data is missing evidence, not a crash


# ---------- reliability ----------


async def test_checkpoint_survives_a_restart(session, fake) -> None:
    """A brand-new graph and run manager (as after a server restart) picks up the paused run."""
    async with open_graph() as before:
        flow = await Flow(session, before).setup()
        await flow.start()

    async with open_graph() as after:  # new connection pool, nothing in memory
        flow.graph, flow.runs = after, svc.RunManager()
        assert (await flow.status())["pending_approval"]["kind"] == "rubric"
        status = await flow.decide(approved=True)
        assert status["pending_approval"]["kind"] == "shortlist"


async def test_interrupted_run_resumes_on_startup(session, graph, fake) -> None:
    """Kill a run mid-screening; `resume_interrupted` finishes it from the checkpoint."""
    flow = await Flow(session, graph).setup()
    await flow.start()

    fake.gate = asyncio.Event()  # screening blocks, like a slow model call
    await svc.decide(session, graph, flow.runs, flow.job_id, {"approved": True})
    await fake.screen_started.wait()
    await flow.runs.cancel_all()  # "the server was killed"
    fake.gate = None

    status = await flow.status()
    assert status["status"] == m.JobStatus.RUNNING
    assert status["candidates_scored"] == 0 and "screen_candidate" in status["next_steps"]

    assert await svc.resume_interrupted(graph, flow.runs) == 1
    await flow.runs.wait()
    status = await flow.status()
    assert status["candidates_scored"] == 3 and status["pending_approval"]["kind"] == "shortlist"


async def test_failing_candidate_goes_to_needs_review_and_job_continues(
    session, graph, fake
) -> None:
    flow = await Flow(session, graph).setup()
    target = (await flow.candidates())[0]
    fake.fail_for = {str(target.id)}

    status = await flow.to_shortlist()

    assert status["candidates_scored"] == 2 and status["candidates_needs_review"] == 1
    result = await flow.ranking()
    assert len(result["ranking"]) == 2 and result["needs_review"][0]["candidate_id"] == target.id


async def test_start_requires_resumes(session, graph, fake) -> None:
    job = await jobs_svc.create_job(session, title="Empty", description=JD)
    await session.commit()
    with pytest.raises(ConflictError):
        await svc.start(session, graph, svc.RunManager(), job.id)
