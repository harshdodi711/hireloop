"""What is left of a provider's limits, read from the rate-limit headers on its replies.

Providers such as Groq have no balance API: they send `x-ratelimit-*` headers with every
response instead. LangChain drops those, so an httpx response hook on the model's HTTP client
records the latest values per model. The numbers live in memory (one backend process) and are
only as fresh as the last call.
"""

from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from typing import Any

import httpx

from app.core.errors import PermanentError


class QuotaExceededError(PermanentError):
    """The provider refused a call for a limit or a spent quota. Retrying at once will not help."""


@dataclass
class RateLimits:
    model: str
    limit_tokens: int | None = None  # per minute
    remaining_tokens: int | None = None
    reset_tokens: str | None = None  # e.g. "2.5s"
    limit_requests: int | None = None  # per day
    remaining_requests: int | None = None
    reset_requests: str | None = None
    updated_at: datetime | None = None


_latest: dict[str, RateLimits] = {}


def _int(value: str | None) -> int | None:
    try:
        return int(float(value)) if value is not None else None
    except ValueError:
        return None


def record_headers(model: str, headers: httpx.Headers | dict[str, str]) -> RateLimits | None:
    """Store the rate-limit headers of one response. Returns None if it carried none."""
    h = {k.lower(): v for k, v in headers.items()}
    if not any(k.startswith("x-ratelimit-") for k in h):
        return None
    limits = RateLimits(
        model=model,
        limit_tokens=_int(h.get("x-ratelimit-limit-tokens")),
        remaining_tokens=_int(h.get("x-ratelimit-remaining-tokens")),
        reset_tokens=h.get("x-ratelimit-reset-tokens"),
        limit_requests=_int(h.get("x-ratelimit-limit-requests")),
        remaining_requests=_int(h.get("x-ratelimit-remaining-requests")),
        reset_requests=h.get("x-ratelimit-reset-requests"),
        updated_at=datetime.now(UTC),
    )
    _latest[model] = limits
    return limits


def latest_limits() -> list[dict[str, Any]]:
    return [asdict(v) for v in sorted(_latest.values(), key=lambda v: v.model)]


def make_async_client(model: str) -> httpx.AsyncClient:
    """An HTTP client that records the rate-limit headers of every reply for `model`."""

    async def _on_response(response: httpx.Response) -> None:
        record_headers(model, response.headers)

    return httpx.AsyncClient(event_hooks={"response": [_on_response]})


def is_quota_error(exc: BaseException) -> bool:
    """A 429 (rate limit) or 402 (payment / quota) from any provider's SDK."""
    return getattr(exc, "status_code", None) in (402, 429)


def quota_message(exc: BaseException) -> str:
    status = getattr(exc, "status_code", None)
    if status == 402:
        return "The AI provider's quota or credit is used up. Top it up or switch model."
    return "The AI provider's rate limit was reached. Wait a minute and retry."
