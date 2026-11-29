"""get_github_profile: public repos, languages and recent activity as extra evidence."""

from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from app.config import get_settings
from app.core import models as m
from app.core.db import session_scope
from app.core.errors import PermanentError, TransientError
from app.tools.base import guarded_tool

API = "https://api.github.com"
TOP_REPOS = 5


def make_client() -> httpx.AsyncClient:
    """Replaced in tests with a client backed by `httpx.MockTransport`."""
    s = get_settings()
    headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    if s.github_enabled:
        headers["Authorization"] = f"Bearer {s.github_token.get_secret_value()}"
    return httpx.AsyncClient(base_url=API, headers=headers, timeout=10)


def _raise_for(resp: httpx.Response) -> None:
    if resp.status_code == 429 or (
        resp.status_code == 403 and resp.headers.get("x-ratelimit-remaining") == "0"
    ):
        raise TransientError("GitHub rate limit reached")
    if resp.status_code >= 500:
        raise TransientError(f"GitHub returned {resp.status_code}")
    if resp.status_code >= 400:
        raise PermanentError(f"GitHub returned {resp.status_code}")


def summarise(username: str, repos: list[dict[str, Any]]) -> dict[str, Any]:
    """Compact profile facts. Forks are skipped: they are not the candidate's own work."""
    own = [r for r in repos if not r.get("fork")]
    own.sort(key=lambda r: (r.get("stargazers_count", 0), r.get("pushed_at") or ""), reverse=True)
    languages = Counter(r["language"] for r in own if r.get("language"))
    pushed = [r["pushed_at"] for r in own if r.get("pushed_at")]
    return {
        "found": True,
        "username": username,
        "public_repos": len(own),
        "top_languages": [lang for lang, _ in languages.most_common(5)],
        "last_push": max(pushed) if pushed else None,
        "top_repos": [
            {
                "name": r["name"],
                "language": r.get("language"),
                "stars": r.get("stargazers_count", 0),
                "description": (r.get("description") or "")[:200],
                "pushed_at": r.get("pushed_at"),
            }
            for r in own[:TOP_REPOS]
        ],
    }


def profile_text(profile: dict[str, Any]) -> str:
    """The text the model may cite as evidence. Quotes are checked against exactly this."""
    lines = [
        f"GitHub profile (public): {profile['public_repos']} original repositories.",
        f"Top languages: {', '.join(profile['top_languages']) or 'none'}.",
        f"Last push: {profile['last_push'] or 'unknown'}.",
    ]
    lines += [
        f"Repository {r['name']} ({r['language'] or 'n/a'}, {r['stars']} stars): {r['description']}"
        for r in profile["top_repos"]
    ]
    return "\n".join(lines)


async def _cached(username: str) -> dict[str, Any] | None:
    async with session_scope() as s:
        row = await s.get(m.GithubProfile, username)
    if row is None:
        return None
    age = datetime.now(UTC) - row.fetched_at
    if age > timedelta(hours=get_settings().github_cache_hours):
        return None
    return row.data if row.found else {"found": False, "username": username}


@guarded_tool(name="get_github_profile")
async def get_github_profile(username: str) -> dict[str, Any]:
    """Returns {"found": False} for an unknown user. Results are cached for 24 hours."""
    username = username.lower()
    if (hit := await _cached(username)) is not None:
        return hit
    async with make_client() as client:
        user = await client.get(f"/users/{username}")
        if user.status_code == 404:
            profile: dict[str, Any] = {"found": False, "username": username}
        else:
            _raise_for(user)
            repos = await client.get(
                f"/users/{username}/repos", params={"sort": "pushed", "per_page": 50}
            )
            _raise_for(repos)
            profile = summarise(username, repos.json())
    async with session_scope() as s:
        existing = await s.get(m.GithubProfile, username)
        if existing is None:
            s.add(m.GithubProfile(username=username, found=profile["found"], data=profile))
        else:
            existing.found, existing.data = profile["found"], profile
            existing.fetched_at = datetime.now(UTC)
    return profile
