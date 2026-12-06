"""The read-only views the UI depends on: counts, candidate detail and the live snapshot."""

import pytest

from app.core import models as m
from app.services import insight
from tests.flow import Flow

pytestmark = pytest.mark.integration


async def test_snapshot_follows_the_run_through_each_phase(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()

    async def snap() -> dict:
        session.expire_all()
        return await insight.snapshot(session, graph, flow.job_id)

    assert (await snap())["phase"] == "idle"
    await flow.start()
    assert (await snap())["phase"] == "rubric_approval"

    target = str((await flow.candidates())[0].id)
    fake.critic_rejections[target] = 1
    await flow.decide(approved=True)
    s = await snap()
    assert s["phase"] == "shortlist_approval" and s["pending_kind"] == "shortlist"
    assert s["candidates_scored"] == 3 and s["critic_retries"] == 1
    assert {a["action"] for a in s["activity"]} >= {"rubric_drafted", "screened", "ranked"}
    assert set(s["milestones"]) >= {"rubric_drafted", "rubric_approved", "ranked"}
    assert "shortlist_decided" not in s["milestones"]
    assert all(v == "screening" for v in s["stages"].values())

    await flow.decide(approved=True)
    s = await snap()
    assert s["phase"] == "done" and s["status"] == m.JobStatus.DONE.value
    assert s["milestones"]["shortlist_decided"]["chosen"] >= 1
    assert "interview_ready" in s["milestones"]


async def test_candidate_detail_lets_the_ui_highlight_every_quote(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    await flow.to_shortlist()
    await flow.decide(approved=True)  # shortlist -> interview kit drafted
    top = (await flow.ranking())["ranking"][0]["candidate_id"]

    session.expire_all()
    detail = await insight.candidate_detail(session, flow.job_id, top)

    assert detail["rank"]["rank"] == 1 and detail["rank"]["of"] == 3
    assert len(detail["interview_questions"]) == 5
    assert detail["interview_session_id"]
    assert detail["interview_status"] == "ready"
    text = " ".join(c["text"] for c in detail["chunks"]).lower()
    assert detail["evaluations"] and detail["chunks"]
    for ev in detail["evaluations"]:
        assert ev["weight"] is not None and ev["evidence"]
        for item in ev["evidence"]:
            # The drawer finds the quote in the chunk it cites, so that chunk must be returned.
            chunk = next(c for c in detail["chunks"] if str(c["id"]) == item["chunk_id"])
            assert item["quote"].lower() in chunk["text"].lower()
            assert item["quote"].lower() in text
    assert detail["display_name"] not in text  # the resume text is the redacted one


async def test_job_counts(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    session.expire_all()
    assert (await insight.job_counts(session, [flow.job_id]))[flow.job_id] == {
        "total": 3,
        "scored": 0,
        "needs_review": 0,
    }
    await flow.to_shortlist()
    session.expire_all()
    assert (await insight.job_counts(session, [flow.job_id]))[flow.job_id]["scored"] == 3


async def test_overview_and_waiting_on(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()

    session.expire_all()
    empty = await insight.overview(session)
    assert empty["totals"]["jobs"] == 1 and empty["totals"]["candidates"] == 3
    assert empty["waiting_on_you"] == [] and empty["cost"]["total_usd"] == 0

    await flow.start()
    session.expire_all()
    waiting = await insight.waiting_on(session, [flow.job_id])
    assert waiting == {flow.job_id: m.ApprovalKind.RUBRIC}

    await flow.decide(approved=True)  # rubric approved, screening done, shortlist now waits
    session.expire_all()
    data = await insight.overview(session)
    assert data["totals"]["active_jobs"] == 1 and data["totals"]["scored"] == 3
    assert data["stages"]["screening"] == 3 and data["stages"]["new"] == 0
    item = data["waiting_on_you"][0]
    assert item["kind"] == m.ApprovalKind.SHORTLIST and item["job_title"] == "Backend Engineer"
