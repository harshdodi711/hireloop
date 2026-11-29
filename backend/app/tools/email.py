"""draft_email (LLM, no side effect) and send_email (approval required)."""

import base64
import re
import uuid
from typing import Any

import httpx
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core import llm
from app.core.errors import PermanentError, TransientError
from app.core.logging import log
from app.tools.base import guarded_tool

RESEND_URL = "https://api.resend.com/emails"
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
NAME_TOKEN = "{{name}}"


class EmailDraft(BaseModel):
    subject: str
    body: str


def find_email(text: str) -> str | None:
    """The first address in the original resume text. Done locally, never by a model."""
    match = EMAIL_RE.search(text)
    return match.group(0) if match else None


async def draft_email(
    *,
    job_title: str,
    company_note: str,
    slots: list[dict[str, str]],
    session: AsyncSession | None = None,
    job_id: uuid.UUID | None = None,
    candidate_id: uuid.UUID | None = None,
) -> EmailDraft:
    """Draft the outreach. The model never sees the candidate's name: it writes `{{name}}`."""
    draft = await llm.structured_call(
        EmailDraft,
        "outreach",
        tier="fast",
        session=session,
        node="draft_email",
        job_id=job_id,
        candidate_id=candidate_id,
        job_title=job_title,
        company_note=company_note,
        slots="\n".join(f"- {s['start']}" for s in slots),
    )
    return draft


def personalise(draft: EmailDraft, display_name: str) -> EmailDraft:
    first = display_name.split()[0] if display_name.strip() else "there"
    return EmailDraft(
        subject=draft.subject.replace(NAME_TOKEN, first), body=draft.body.replace(NAME_TOKEN, first)
    )


def make_client() -> httpx.AsyncClient:
    """Replaced in tests with a client backed by `httpx.MockTransport`."""
    return httpx.AsyncClient(timeout=15)


@guarded_tool(name="send_email", side_effect=True)
async def send_email(*, to: str, subject: str, body: str, ics: str | None = None) -> dict[str, Any]:
    s = get_settings()
    recipient = s.email_redirect_to or to
    if s.email_redirect_to:
        subject = f"[to: {to}] {subject}"

    if s.email_provider == "log":
        message_id = f"logged-{uuid.uuid4()}"
        log.info("email_logged", to=recipient, subject=subject, has_invite=bool(ics))
        return {"provider": "log", "message_id": message_id, "to": recipient}

    if not s.resend_api_key.get_secret_value():
        raise PermanentError("EMAIL_PROVIDER=resend but RESEND_API_KEY is not set")
    payload: dict[str, Any] = {
        "from": s.email_from,
        "to": [recipient],
        "subject": subject,
        "text": body,
    }
    if ics:
        payload["attachments"] = [
            {"filename": "interview.ics", "content": base64.b64encode(ics.encode()).decode()}
        ]
    async with make_client() as client:
        resp = await client.post(
            RESEND_URL,
            json=payload,
            headers={"Authorization": f"Bearer {s.resend_api_key.get_secret_value()}"},
        )
    if resp.status_code == 429 or resp.status_code >= 500:
        raise TransientError(f"Resend returned {resp.status_code}")
    if resp.status_code >= 400:
        raise PermanentError(f"Resend returned {resp.status_code}: {resp.text[:200]}")
    return {"provider": "resend", "message_id": resp.json().get("id"), "to": recipient}
