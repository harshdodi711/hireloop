"""How much AI credit is left on the OpenRouter key, for the always-visible credit counter.

Asks OpenRouter for the key's limit (`/key`) and, when the key may read it, the account balance
(`/credits`). The key's remaining limit is what OpenRouter actually enforces per call, so it is the
headline number: an account can sit at $0 (or slightly below, on free-tier grants) while the key
keeps working. A $0 account balance is reported as a warning (`account_empty`), not as "no credit".
Cached briefly so a page that polls it does not hammer the provider.
"""

import asyncio
import time
from typing import Any

import httpx

from app.config import get_settings
from app.core.logging import log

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
    if account and account.get("total_credits") is not None:
        total = float(account["total_credits"])
        used = float(account.get("total_usage") or 0)
        account_left = total - used
        out["account_remaining_usd"] = round(max(0.0, account_left), 4)
        out["account_empty"] = account_left <= 0
        if out["limit_usd"] is None:
            out["limit_usd"], out["used_usd"] = total, used

    # The key limit when the key has one; otherwise the account balance is all there is.
    spendable = key_left if key_left is not None else account_left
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
