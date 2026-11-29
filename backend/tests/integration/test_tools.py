"""Tools: authorization, idempotency, retries and error handling."""

import uuid

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import select
from tenacity import wait_none

from app.config import get_settings
from app.core import models as m
from app.core.errors import NotAuthorizedError
from app.services import jobs as jobs_svc
from app.tools import base, email, github
from app.tools.email import send_email

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
def _fast_retries(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(base, "tool_wait", wait_none())


async def _approval(session, status: m.ApprovalStatus, kind=m.ApprovalKind.OUTREACH) -> uuid.UUID:
    job = await jobs_svc.create_job(session, title="Backend", description="Python Kafka " * 5)
    approval = m.Approval(job_id=job.id, kind=kind, payload={}, status=status)
    session.add(approval)
    await session.commit()
    return approval.id


async def test_side_effect_tool_refuses_without_an_approved_approval(session) -> None:
    args = {"to": "a@example.com", "subject": "Hi", "body": "Hello"}
    with pytest.raises(NotAuthorizedError):
        await send_email(**args)  # no approval at all
    with pytest.raises(NotAuthorizedError):
        await send_email(**args, approval_id=uuid.uuid4())  # unknown approval
    pending = await _approval(session, m.ApprovalStatus.PENDING)
    with pytest.raises(NotAuthorizedError):
        await send_email(**args, approval_id=pending)
    rejected = await _approval(session, m.ApprovalStatus.REJECTED)
    with pytest.raises(NotAuthorizedError):
        await send_email(**args, approval_id=rejected)
    wrong_kind = await _approval(session, m.ApprovalStatus.APPROVED, m.ApprovalKind.SHORTLIST)
    with pytest.raises(NotAuthorizedError):
        await send_email(**args, approval_id=wrong_kind)
    sent = (
        await session.scalars(select(m.AuditLog).where(m.AuditLog.action == "send_email"))
    ).all()
    assert sent == []


async def test_approved_send_runs_once_even_if_called_again(session) -> None:
    approval_id = await _approval(session, m.ApprovalStatus.APPROVED)
    args = {"to": "a@example.com", "subject": "Hi", "body": "Hello"}

    first = await send_email(**args, approval_id=approval_id)
    again = await send_email(**args, approval_id=approval_id)  # e.g. the graph was resumed

    assert first.ok and again.ok and first.data == again.data
    audits = (
        await session.scalars(select(m.AuditLog).where(m.AuditLog.action == "send_email"))
    ).all()
    assert len(audits) == 1  # the provider was called once


async def test_resend_retries_server_errors_then_succeeds(session, monkeypatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "email_provider", "resend")
    monkeypatch.setattr(settings, "resend_api_key", SecretStr("re_test"))
    monkeypatch.setattr(settings, "email_redirect_to", "me@example.com")
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(500) if len(seen) == 1 else httpx.Response(200, json={"id": "msg_1"})

    monkeypatch.setattr(
        email, "make_client", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))
    )
    approval_id = await _approval(session, m.ApprovalStatus.APPROVED)

    result = await send_email(
        to="candidate@example.com",
        subject="Hi",
        body="Hello",
        ics="BEGIN:VCALENDAR",
        approval_id=approval_id,
    )

    assert result.ok and result.data == {
        "provider": "resend",
        "message_id": "msg_1",
        "to": "me@example.com",
    }
    assert len(seen) == 2
    body = seen[1].content.decode()
    assert (
        "me@example.com" in body and "candidate@example.com" in body
    )  # redirected, original in subject
    assert "interview.ics" in body  # the invite is attached


async def test_permanent_error_is_returned_not_raised(session, monkeypatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "email_provider", "resend")
    monkeypatch.setattr(settings, "resend_api_key", SecretStr("re_test"))
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(422, text="invalid to address")

    monkeypatch.setattr(
        email, "make_client", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))
    )
    approval_id = await _approval(session, m.ApprovalStatus.APPROVED)

    result = await send_email(to="bad", subject="Hi", body="Hello", approval_id=approval_id)

    assert not result.ok and "422" in result.error
    assert calls["n"] == 1  # 4xx is not retried
    row = await session.get(m.Approval, approval_id)
    await session.refresh(row)
    assert "send_email" not in (
        row.payload.get("executions") or {}
    )  # a failure can be retried later


async def test_github_tool_caches_and_handles_unknown_users(session, monkeypatch) -> None:
    hits: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        hits.append(request.url.path)
        if "ghost" in request.url.path:
            return httpx.Response(404)
        if request.url.path.endswith("/repos"):
            return httpx.Response(
                200,
                json=[
                    {
                        "name": "a",
                        "language": "Python",
                        "stargazers_count": 5,
                        "pushed_at": "2026-10-01T00:00:00Z",
                        "fork": False,
                    },
                    {
                        "name": "b",
                        "language": "Go",
                        "stargazers_count": 1,
                        "pushed_at": "2026-11-01T00:00:00Z",
                        "fork": False,
                    },
                    {
                        "name": "forked",
                        "language": "Rust",
                        "stargazers_count": 999,
                        "pushed_at": "2026-11-02T00:00:00Z",
                        "fork": True,
                    },
                ],
            )
        return httpx.Response(200, json={})

    monkeypatch.setattr(
        github,
        "make_client",
        lambda: httpx.AsyncClient(base_url=github.API, transport=httpx.MockTransport(handler)),
    )

    first = await github.get_github_profile("Alice")
    assert first.ok and first.data["found"]
    assert first.data["top_languages"] == ["Python", "Go"]  # the fork is ignored
    assert first.data["top_repos"][0]["name"] == "a"  # most-starred own repo first
    n = len(hits)
    again = await github.get_github_profile("alice")
    assert again.data == first.data and len(hits) == n  # served from the cache

    ghost = await github.get_github_profile("ghost")
    assert ghost.ok and ghost.data["found"] is False


async def test_github_rate_limit_is_retried_then_reported(session, monkeypatch) -> None:
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(403, headers={"x-ratelimit-remaining": "0"})

    monkeypatch.setattr(
        github,
        "make_client",
        lambda: httpx.AsyncClient(base_url=github.API, transport=httpx.MockTransport(handler)),
    )
    result = await github.get_github_profile("bob")
    assert not result.ok and "rate limit" in result.error
    assert calls["n"] == 3  # three attempts, then the agent gets an error value
