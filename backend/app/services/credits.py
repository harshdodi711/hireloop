"""How AI credit is being spent, for the always-visible credit counter.

OpenRouter reports what this key has spent (`/key`: in total, today, this week, this month) and
what is left. HireLoop's own usage log (`llm_usage`) says where the spend went: which feature made
each call. Cached briefly so a page that polls it does not hammer the provider.
"""

import asyncio
import time
from typing import Any

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core import models as m
from app.core.logging import log
from app.core.pricing import cost_usd

CACHE_SECONDS = 30
LOW_USD = 0.50  # below this the UI warns that copilot and screening may start failing

_cache: tuple[float, dict[str, Any]] | None = None


async def _get(client: httpx.AsyncClient, path: str) -> dict[str, Any] | None:
    try:
        res = await client.get(path)
        if res.status_code != 200:
            return None
        data = res.json().get("data")
        return data if isinstance(data, dict) else None
    except (httpx.HTTPError, ValueError):
        return None


async def balance() -> dict[str, Any]:
    global _cache
    if _cache is not None and time.monotonic() - _cache[0] < CACHE_SECONDS:
        return _cache[1]

    s = get_settings()
    key = s.openrouter_api_key.get_secret_value()
    out: dict[str, Any] = {
        "available": False,
        "remaining_usd": None,
        "limit_usd": None,
        "used_usd": None,
        "used_today_usd": None,
        "used_week_usd": None,
        "used_month_usd": None,
        "key_remaining_usd": None,
        "account_remaining_usd": None,
        "low": False,
        "account_empty": False,
    }
    if not key:
        out["error"] = "No OpenRouter API key is configured."
        return out

    async with httpx.AsyncClient(
        base_url=s.openrouter_base_url, headers={"authorization": f"Bearer {key}"}, timeout=10
    ) as client:
        key_info, account = await asyncio.gather(_get(client, "/key"), _get(client, "/credits"))

    key_left: float | None = None
    account_left: float | None = None
    if key_info:
        if key_info.get("limit_remaining") is not None:
            key_left = float(key_info["limit_remaining"])
            out["key_remaining_usd"] = round(key_left, 4)
        if key_info.get("limit") is not None:
            out["limit_usd"] = float(key_info["limit"])
        if key_info.get("usage") is not None:
            out["used_usd"] = float(key_info["usage"])
        for field, name in (
            ("usage_daily", "today"),
            ("usage_weekly", "week"),
            ("usage_monthly", "month"),
        ):
            if key_info.get(field) is not None:
                out[f"used_{name}_usd"] = float(key_info[field])
    if account and account.get("total_credits") is not None:
        total = float(account["total_credits"])
        used = float(account.get("total_usage") or 0)
        account_left = total - used
        out["account_remaining_usd"] = round(max(0.0, account_left), 4)
        out["account_empty"] = account_left <= 0
        if out["limit_usd"] is None:
            out["limit_usd"], out["used_usd"] = total, used

    # A call needs both: room under the key's own limit AND money in the account behind it. So the
    # spendable amount is the smaller of the two; an empty account means nothing works, however
    # much headroom the key has.
    known = [v for v in (key_left, account_left) if v is not None]
    spendable = min(known) if known else None
    if spendable is not None:
        left = max(0.0, spendable)
        out.update(available=True, remaining_usd=round(left, 4), low=left < LOW_USD)
    else:
        out["error"] = "OpenRouter did not report a balance for this key."
        log.info("credits_unavailable")
    _cache = (time.monotonic(), out)
    return out


def invalidate() -> None:
    """Forget the cached balance (after a call that spent credit)."""
    global _cache
    _cache = None


# Agent steps as a recruiter would name them. Unknown steps keep their raw name.
FEATURES: dict[str, str] = {
    "intake_turn": "Intake copilot",
    "draft_rubric": "Drafting criteria",
    "screen_candidate": "Scoring resumes",
    "critic": "Checking quotes",
    "interview_kit": "Interview questions",
    "draft_email": "Writing emails",
}


async def spend_by_feature(session: AsyncSession) -> dict[str, Any]:
    """Estimated spend per feature from HireLoop's own usage log, biggest first."""
    rows = await session.execute(
        select(
            m.LlmUsage.node,
            m.LlmUsage.model,
            func.count(),
            func.coalesce(func.sum(m.LlmUsage.input_tokens), 0),
            func.coalesce(func.sum(m.LlmUsage.output_tokens), 0),
            func.min(m.LlmUsage.created_at),
        ).group_by(m.LlmUsage.node, m.LlmUsage.model)
    )
    by_feature: dict[str, dict[str, Any]] = {}
    since = None
    for node, model, calls, tin, tout, first in rows.all():
        row = by_feature.setdefault(
            node, {"feature": node, "label": FEATURES.get(node, node), "calls": 0, "cost_usd": 0.0}
        )
        row["calls"] += int(calls)
        row["cost_usd"] += cost_usd(model, int(tin), int(tout)) or 0.0
        since = first if since is None or first < since else since
    breakdown = sorted(by_feature.values(), key=lambda r: r["cost_usd"], reverse=True)
    for row in breakdown:
        row["cost_usd"] = round(row["cost_usd"], 6)
    return {"breakdown": breakdown, "tracked_since": since}
