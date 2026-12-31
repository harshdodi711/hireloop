"""The AI interview, from the link to the report, over HTTP the way both people use it."""

import asyncio
import json
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import select

from app.agents.state import InterviewTurn
from app.config import get_settings
from app.core import models as m
from app.main import create_app
from app.services import insight
from app.services import interviews as svc
from app.services import pipeline as pipeline_svc
from tests.flow import Flow

pytestmark = pytest.mark.integration

ANSWER = "I moved our payment events to Kafka and halved the delay."


class Interviewed:
    """One shortlisted candidate, the recruiter's address and the candidate's private one."""

    def __init__(self, session, graph, fake) -> None:
        self.session, self.graph, self.fake = session, graph, fake
        self.http = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=create_app()), base_url="http://test"
        )

    async def setup(self) -> "Interviewed":
        self.flow = await Flow(self.session, self.graph).setup()
        await self.flow.to_shortlist()
        self.person = (await self.flow.candidates())[0]
        await self.flow.decide(approved=True, candidate_ids=[str(self.person.id)])
        self.admin = f"/jobs/{self.flow.job_id}/candidates/{self.person.id}/interview"
        return self

    async def link(self) -> str:
        made = await self.http.post(self.admin)
        assert made.status_code == 200, made.text
        self.page = f"/interview/{made.json()['token']}"
        return self.page

    async def start(self) -> dict:
        await self.link()
        return (await self.http.post(f"{self.page}/start")).json()

    async def answer(self, view: dict, text: str = ANSWER) -> dict:
        res = await self.http.post(f"{self.page}/answer", json={"text": text, "turn": view["turn"]})
        assert res.status_code == 200, res.text
        return res.json()

    async def view(self) -> dict:
        await svc.wait_reports()
        return (await self.http.get(self.admin)).json()


@pytest.fixture
async def one(session, graph, fake):
    it = await Interviewed(session, graph, fake).setup()
    yield it
    await svc.wait_reports()
    await it.http.aclose()


async def test_from_link_to_report(one) -> None:
    assert (await one.http.get(one.admin)).json() is None
    view = await one.start()
    assert (view["status"], view["question"], view["total_questions"]) == ("in_progress", 0, 5)
    assert view["messages"][0]["text"] == "Question 1?"

    for n in range(1, 5):
        view = await one.answer(view)
        assert view["question"] == n
        assert view["messages"][-1]["lead"] == "Thank you."
    view = await one.answer(view)
    assert view["status"] == "finished"

    seen = await one.view()
    assert seen["answered_questions"] == 5 and seen["token"] is None
    report = seen["report"]
    assert report["overall"] == 4 and report["not_asked"] == []
    quote = report["scores"][0]["evidence"][0]
    answers = {x["id"]: x["text"] for x in seen["messages"] if x["kind"] == "answer"}
    assert quote["quote"] in answers[quote["chunk_id"]]  # the candidate's own words
    kits = (await one.http.get("/interviews")).json()
    assert (kits[0]["status"], kits[0]["interview_score"]) == ("finished", 4)
    # The resume ranking is not touched by the interview.
    assert (await one.http.post(one.admin)).status_code == 409


async def test_the_candidate_never_sees_the_private_side(one) -> None:
    await one.start()
    shown = (await one.http.get(one.page)).text
    for secret in (one.person.display_name.split()[0], "depth", "Kafka", "criterion", "score"):
        assert secret not in shown, secret


async def test_follow_ups_are_limited_whatever_the_model_wants(one) -> None:
    ask = InterviewTurn(action="follow_up", message="How did you measure that?")
    one.fake.moves = [ask, ask]
    view = await one.start()
    view = await one.answer(view)
    assert (view["messages"][-1]["kind"], view["question"]) == ("follow_up", 0)
    view = await one.answer(view)
    assert view["question"] == 1  # the second follow-up was refused


async def test_the_interview_goes_on_when_the_model_does_not(one) -> None:
    one.fake.moves = [RuntimeError("no key")]
    view = await one.answer(await one.start())
    assert view["question"] == 1 and view["messages"][-1]["lead"] is None


async def test_a_model_that_hangs_costs_only_the_follow_up(one, monkeypatch) -> None:
    async def hang(*_: object, **__: object) -> None:
        await asyncio.sleep(30)

    view = await one.start()
    with monkeypatch.context() as patched:
        patched.setattr(svc, "TURN_TIMEOUT", 0.05)
        patched.setattr(svc.llm, "structured_call", hang)
        view = await one.answer(view)
    assert view["question"] == 1
    assert (await one.answer(view))["question"] == 2  # and the interview still works after it


async def test_a_repeated_request_saves_nothing_twice(one) -> None:
    first = await one.start()
    again = (await one.http.post(f"{one.page}/start")).json()
    assert again["turn"] == first["turn"] == 1
    after = await one.answer(first)
    assert await one.answer(first) == after  # the same answer sent again
    assert [x["kind"] for x in after["messages"]] == ["question", "answer", "question"]


async def test_the_model_is_not_told_who_it_is(one) -> None:
    first = one.person.display_name.split()[0]
    view = await one.start()
    one.fake.prompts.clear()
    await one.answer(view, f"I am {first}, call me on 98765 43210. {ANSWER}")
    assert one.fake.prompts and first not in " ".join(one.fake.prompts)
    assert "98765" not in " ".join(one.fake.prompts)
    # The recruiter reads what was written, unless the job hides names.
    raw = (await one.view())["messages"][1]["text"]
    assert first in raw
    await one.http.patch(f"/jobs/{one.flow.job_id}/settings", json={"blind_names": True})
    assert first not in (await one.view())["messages"][1]["text"]


async def test_ending_early_scores_only_what_was_asked(one) -> None:
    kit = await one.session.scalar(select(m.Approval).where(m.Approval.kind == "outreach"))
    kit.payload = {
        **kit.payload,
        "questions": [
            {"criterion": c, "question": f"{c}?", "why": "w"} for c in ("Kafka", "Python")
        ],
    }
    await one.session.commit()
    view = await one.start()
    assert (await one.http.post(f"{one.page}/finish")).status_code == 409  # nothing said yet
    await one.answer(view)
    assert (await one.http.post(f"{one.page}/finish")).json()["status"] == "finished"
    report = (await one.view())["report"]
    assert [s["criterion"] for s in report["scores"]] == ["Kafka"]
    assert report["not_asked"] == ["Python"]


async def test_an_invented_quote_never_becomes_a_score(one) -> None:
    one.fake.report_quote = "I once built all of Amazon alone"
    await one.answer(await one.start())
    await one.http.post(f"{one.page}/finish")
    seen = await one.view()
    assert seen["report"] is None and "could be verified" in seen["report_error"]
    one.fake.report_quote = None
    assert (await one.http.post(f"{one.admin}/report")).status_code == 202
    assert (await one.view())["report"]["overall"] == 4


async def test_a_failed_report_does_not_show_internals(one) -> None:
    one.fake.report_fails = True
    await one.answer(await one.start())
    await one.http.post(f"{one.page}/finish")
    assert (await one.view())["report_error"] == "The AI could not be reached."


async def test_a_cut_off_report_is_written_after_a_restart(one, monkeypatch) -> None:
    monkeypatch.setattr(svc, "launch_report", lambda _: None)  # the server stopped right here
    await one.answer(await one.start())
    await one.http.post(f"{one.page}/finish")
    assert (await one.view())["report"] is None
    monkeypatch.undo()
    one.session.expire_all()
    assert await svc.resume_reports() == 1


async def test_a_new_link_replaces_the_old_one_and_keeps_answers(one) -> None:
    old_view = await one.answer(await one.start())
    old = one.page
    new = await one.link()
    assert (await one.http.get(old)).status_code == 404
    assert (await one.http.get(new)).json() == {
        **old_view,
        "expires_at": (await one.http.get(new)).json()["expires_at"],
    }


async def test_an_expired_link_takes_no_answers(one) -> None:
    view = await one.start()
    interview = await svc.find(one.session, one.person.id)
    interview.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    await one.session.commit()
    assert (await one.http.get(one.page)).json()["expired"] is True
    res = await one.http.post(f"{one.page}/answer", json={"text": "hi", "turn": view["turn"]})
    assert res.status_code == 409 and "expired" in res.json()["detail"]


async def test_only_shortlisted_people_get_a_link(one) -> None:
    other = (await one.flow.candidates())[1]
    res = await one.http.post(f"/jobs/{one.flow.job_id}/candidates/{other.id}/interview")
    assert res.status_code == 409 and "shortlist" in res.json()["detail"]


async def test_bad_answers_and_unknown_links_are_refused(one) -> None:
    view = await one.start()
    for text in ("", "   ", "x" * (svc.MAX_ANSWER_CHARS + 1)):
        res = await one.http.post(f"{one.page}/answer", json={"text": text, "turn": view["turn"]})
        assert res.status_code == 422
    assert (await one.http.get("/interview/not-a-token")).status_code == 404


async def test_the_link_needs_no_login_but_the_recruiter_does(one, monkeypatch) -> None:
    await one.link()
    monkeypatch.setenv("AUTH_PASSWORD", "s3cret")
    get_settings.cache_clear()
    try:
        assert (await one.http.get(one.page)).status_code == 200
        assert (await one.http.get(one.admin)).status_code == 401
    finally:
        monkeypatch.undo()
        get_settings.cache_clear()


async def test_live_updates_and_deletion_cover_interviews(one) -> None:
    before = (await insight.snapshot(one.session, one.graph, one.flow.job_id))["interviews"]
    await one.answer(await one.start())
    after = (await insight.snapshot(one.session, one.graph, one.flow.job_id))["interviews"]
    assert before == {} and after[str(one.person.id)].startswith("in_progress:3")
    await pipeline_svc.delete_candidate(
        one.session, one.graph, one.flow.runs, one.flow.job_id, one.person.id
    )
    await one.session.commit()
    assert (await one.http.get(one.page)).status_code == 404
    left = await one.session.scalars(select(m.InterviewMessage))
    assert list(left.all()) == []
    log = (await one.http.get("/activity?by=ai")).json()["items"]
    assert "interview_started" not in json.dumps(log)  # the candidate did that, not the AI
