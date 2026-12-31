"""Late applicants, and deleting jobs and candidates."""

import pytest
from sqlalchemy import func, select, text

from app.core import models as m
from app.core.errors import ConflictError, NotFoundError
from app.services import insight
from app.services import jobs as jobs_svc
from app.services import pipeline as svc
from tests.conftest import resume_bytes
from tests.flow import Flow

pytestmark = pytest.mark.integration


async def _apply(flow: Flow, slug: str) -> str:
    results, _ = await jobs_svc.ingest_files(
        flow.session, flow.job_id, [(f"{slug}.pdf", resume_bytes(slug))]
    )
    await flow.session.commit()
    return str(results[0].candidate_id)


async def _next_round(flow: Flow) -> dict:
    await svc.next_round(flow.session, flow.graph, flow.runs, flow.job_id)
    await flow.runs.wait()
    return await flow.status()


async def _count(session, table) -> int:
    return await session.scalar(select(func.count()).select_from(table)) or 0


async def test_late_applicant_joins_a_finished_job(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    first = (await flow.to_shortlist())["pending_approval"]["suggested"][0]
    await flow.decide(approved=True, candidate_ids=[first])
    calls = len(fake.screen_feedback)

    late = await _apply(flow, "17_strong_python_kafka_2")
    status = await flow.status()
    assert (status["status"], status["candidates_new"]) == (m.JobStatus.DONE, 1)

    status = await _next_round(flow)
    assert (status["round"], status["candidates_new"]) == (2, 0)
    assert len(fake.screen_feedback) == calls + 1  # only the late applicant was scored
    pending = status["pending_approval"]
    shown = [c["candidate_id"] for c in pending["candidates"]]
    assert late in shown and first not in shown  # decided people are not proposed again
    assert late in pending["suggested"]
    ranks = {str(r["candidate_id"]): r["rank"] for r in (await flow.ranking())["ranking"]}
    assert all(c["rank"] == ranks[c["candidate_id"]] for c in pending["candidates"])

    # The same criteria were used; nobody was asked to approve them again.
    kinds = [a["kind"] for a in await svc.list_approvals(session, flow.job_id)]
    assert kinds.count(m.ApprovalKind.RUBRIC) == 1

    status = await flow.decide(approved=True, candidate_ids=[late])
    assert status["status"] == m.JobStatus.DONE
    stages = {str(c.id): c.stage for c in await flow.candidates()}
    assert stages[first] == stages[late] == m.CandidateStage.INTERVIEW


async def test_late_applicant_replaces_an_open_shortlist(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    await flow.to_shortlist()
    with pytest.raises(ConflictError, match="no new applicants"):
        await _next_round(flow)
    late = await _apply(flow, "17_strong_python_kafka_2")
    status = await _next_round(flow)
    assert late in [c["candidate_id"] for c in status["pending_approval"]["candidates"]]
    # One open question, not two.
    waiting = [
        a for a in await svc.list_approvals(session, flow.job_id) if a["status"] == "pending"
    ]
    assert len(waiting) == 1
    snap = await insight.snapshot(session, graph, flow.job_id)
    assert snap["phase"] == "shortlist_approval" and "shortlist_decided" not in snap["milestones"]


async def test_a_finished_shortlist_can_be_reopened(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    await flow.to_shortlist()
    await flow.decide(approved=False)
    status = await _next_round(flow)
    assert status["pending_approval"]["kind"] == "shortlist"
    everyone = [str(c.id) for c in await flow.candidates()]
    await flow.decide(approved=True, candidate_ids=everyone)
    with pytest.raises(ConflictError, match="everyone has been scored"):
        await _next_round(flow)


async def test_no_round_before_the_criteria_are_approved(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    await flow.start()
    with pytest.raises(ConflictError, match="not approved"):
        await _next_round(flow)


async def test_deleting_a_candidate_leaves_no_trace_of_them(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    await flow.to_shortlist()
    person = (await flow.candidates())[0]
    await flow.decide(approved=True, candidate_ids=[str(person.id)])

    await svc.delete_candidate(session, graph, flow.runs, flow.job_id, person.id)
    await session.commit()

    assert person.id not in [c.id for c in await flow.candidates()]
    with pytest.raises(NotFoundError):
        await insight.candidate_detail(session, flow.job_id, person.id)
    # Look for the person in every table there is, checkpoints included.
    tables = await session.scalars(
        text("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")
    )
    first_name = person.display_name.split()[0]
    for table in tables.all():
        found = await session.scalar(
            text(f'SELECT count(*) FROM "{table}" t WHERE t::text ILIKE :name'),
            {"name": f"%{first_name}%"},
        )
        assert found == 0, table
    for table in ("checkpoint_blobs", "checkpoint_writes", "checkpoints"):
        assert (
            await session.scalar(
                text(f"SELECT count(*) FROM {table} WHERE thread_id LIKE :t"),
                {"t": f"job-{flow.job_id}%"},
            )
            == 0
        ), table


async def test_deleting_someone_from_an_open_shortlist(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    pending = (await flow.to_shortlist())["pending_approval"]
    gone = pending["suggested"][0]
    person = next(c for c in await flow.candidates() if str(c.id) == gone)
    await svc.delete_candidate(session, graph, flow.runs, flow.job_id, person.id)
    await session.commit()

    pending = (await flow.status())["pending_approval"]
    assert gone not in pending["suggested"]
    assert gone not in [c["candidate_id"] for c in pending["candidates"]]
    # Even a stale page that still sends the deleted person cannot shortlist them.
    status = await flow.decide(approved=True, candidate_ids=[gone])
    assert status["status"] == m.JobStatus.DONE
    approvals = await svc.list_approvals(session, flow.job_id)
    assert approvals[-1]["status"] == m.ApprovalStatus.REJECTED


async def test_deleting_a_job_removes_everything_but_the_audit_and_spend(
    session, graph, fake
) -> None:
    flow = await Flow(session, graph).setup()
    other = await Flow(session, graph).setup()
    await flow.to_shortlist()
    session.add(
        m.LlmUsage(job_id=flow.job_id, node="n", model="m", input_tokens=1, output_tokens=1)
    )
    await session.commit()

    await svc.delete_job(session, graph, flow.runs, flow.job_id)
    await session.commit()

    with pytest.raises(NotFoundError):
        await flow.status()
    for table in (m.Rubric, m.Approval, m.Evaluation):
        assert await _count(session, table) == 0
    assert len(await other.candidates()) == 3  # the other job is untouched
    assert await _count(session, m.LlmUsage) == 1  # money spent stays counted
    last = await session.scalar(select(m.AuditLog).order_by(m.AuditLog.created_at.desc()).limit(1))
    assert last is not None and last.action == "job_deleted"
    assert last.detail == {"title": "Backend Engineer"}


async def test_deleting_a_running_job_stops_it(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    await svc.start(session, graph, flow.runs, flow.job_id)
    assert flow.runs.is_running(flow.job_id)
    person = (await flow.candidates())[0]
    with pytest.raises(ConflictError, match="scoring is running"):
        await svc.delete_candidate(session, graph, flow.runs, flow.job_id, person.id)
    await svc.delete_job(session, graph, flow.runs, flow.job_id)
    await session.commit()
    assert not flow.runs.is_running(flow.job_id)
    assert await _count(session, m.Job) == 0
