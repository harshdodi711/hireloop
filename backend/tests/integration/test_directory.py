"""Lists across all jobs: the candidate pool, interview kits and the audit log."""

from datetime import UTC, datetime, timedelta

import pytest

from app.core import models as m
from app.services import directory, insight
from app.services import jobs as jobs_svc
from tests.flow import Flow

pytestmark = pytest.mark.integration


async def test_pool_has_scores_only_after_screening(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    session.expire_all()
    pool = await directory.list_all_candidates(session)
    assert len(pool) == 3 and all(c["score"] is None and c["rank"] is None for c in pool)

    await flow.to_shortlist()
    session.expire_all()
    pool = await directory.list_all_candidates(session)
    assert sorted(c["rank"] for c in pool) == [1, 2, 3]
    ranking = {r["candidate_id"]: r["score"] for r in (await flow.ranking())["ranking"]}
    assert {c["id"]: c["score"] for c in pool} == ranking


async def test_lists_never_reveal_a_name_the_job_hides(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    await flow.to_shortlist()
    await flow.decide(approved=True)
    names = {c.display_name for c in await flow.candidates()}
    (await jobs_svc.get_job(session, flow.job_id)).blind_names = True
    await session.commit()
    session.expire_all()

    pool = await directory.list_all_candidates(session)
    assert {c["label"] for c in pool} == {"Candidate 01", "Candidate 02", "Candidate 03"}
    kits = await directory.list_interviews(session)
    page = await directory.list_activity(session, limit=200)
    assert kits and len(kits[0]["questions"]) == 5
    shown = {k["label"] for k in kits} | {i["who"] for i in page["items"]}
    assert not shown & names


async def test_activity_pages_through_the_whole_log_once(session, graph, fake) -> None:
    flow = await Flow(session, graph).setup()
    await flow.to_shortlist()
    session.expire_all()
    everything = [i["id"] for i in (await directory.list_activity(session, limit=200))["items"]]

    seen, cursor = [], None
    for _ in range(len(everything) + 1):
        page = await directory.list_activity(session, limit=2, cursor=cursor)
        seen += [i["id"] for i in page["items"]]
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert len(everything) > 2 and sorted(seen) == sorted(everything)


async def test_activity_filters_by_job_and_by_who_acted(session, graph, fake) -> None:
    first, second = Flow(session, graph), Flow(session, graph)
    await first.setup()
    await first.to_shortlist()
    await second.setup()
    await second.start()
    session.expire_all()

    page = await directory.list_activity(session, limit=200, job_id=first.job_id)
    assert {i["job_id"] for i in page["items"]} == {first.job_id}
    people = (await directory.list_activity(session, limit=200, by="person"))["items"]
    ai = (await directory.list_activity(session, limit=200, by="ai"))["items"]
    assert people and {i["actor"] for i in people} == {"user"}
    assert ai and all(i["actor"].startswith("agent:") for i in ai)


async def test_usage_report_counts_each_call_once_per_view(session) -> None:
    now = datetime.now(UTC)
    for model, age in [
        ("openai/gpt-4o-mini", 0),
        ("openai/gpt-4o-mini", 2),
        ("x/unknown", 2),
        ("x/unknown", 40),
    ]:
        session.add(
            m.LlmUsage(
                node="critic",
                model=model,
                input_tokens=1000,
                output_tokens=500,
                created_at=now - timedelta(days=age),
            )
        )
    await session.flush()

    report = await insight.usage_report(session, days=7)
    assert len(report["by_day"]) == 7 and report["by_day"][-1]["calls"] == 1
    for view in ("by_day", "by_step", "by_model"):
        assert sum(b["calls"] for b in report[view]) == 3  # the 40-day-old call is outside
        assert sum(b["tokens"] for b in report[view]) == 4500
    assert report["unpriced_models"] == ["x/unknown"]
