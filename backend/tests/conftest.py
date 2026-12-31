import asyncio
import os
import subprocess
import sys
from collections.abc import AsyncIterator
from pathlib import Path

import pytest

# Tests never call paid APIs: fake embeddings, separate database.
os.environ.setdefault("ENV", "test")
os.environ["EMBEDDINGS_PROVIDER"] = "fake"
os.environ.setdefault(
    "TEST_DATABASE_URL", "postgresql+psycopg://hireloop:hireloop@localhost:5432/hireloop_test"
)
os.environ["DATABASE_URL"] = os.environ["TEST_DATABASE_URL"]
# No login in tests, whatever the developer's .env says. Auth tests turn it on themselves.
os.environ["AUTH_PASSWORD"] = ""

BACKEND = Path(__file__).resolve().parents[1]
SAMPLES = BACKEND.parent / "data" / "samples"


if sys.platform == "win32":

    @pytest.fixture(scope="session")
    def event_loop_policy() -> asyncio.AbstractEventLoopPolicy:
        # psycopg's async mode cannot run on Windows' default proactor loop.
        return asyncio.WindowsSelectorEventLoopPolicy()


@pytest.fixture(scope="session")
def samples_dir() -> Path:
    return SAMPLES


def resume_bytes(slug: str) -> bytes:
    return (SAMPLES / "resumes" / f"{slug}.pdf").read_bytes()


@pytest.fixture(scope="session")
def migrated_db() -> None:
    """Apply migrations once per test session. Without Postgres these tests are skipped on a
    laptop, but fail in CI: a green check must mean that they ran."""
    result = subprocess.run(
        ["alembic", "upgrade", "head"], cwd=BACKEND, capture_output=True, text=True, check=False
    )
    if result.returncode != 0:
        reason = f"database not available for integration tests:\n{result.stderr[-500:]}"
        if os.environ.get("CI"):
            pytest.fail(reason)
        pytest.skip(reason)


@pytest.fixture
async def session(migrated_db: None) -> AsyncIterator:
    from sqlalchemy import text

    from app.core.db import session_scope

    async with session_scope() as s:
        await s.execute(text("TRUNCATE jobs, audit_log, llm_usage, github_profiles CASCADE"))
    async with session_scope() as s:
        yield s


@pytest.fixture
def fake(monkeypatch: pytest.MonkeyPatch):
    """Replace the model with a scripted one, and make retries instant."""
    from tenacity import wait_none

    from app.agents import nodes
    from app.core import llm
    from app.tools import base
    from tests.fakes import FakeLLM

    f = FakeLLM()
    monkeypatch.setattr(llm, "structured_call", f)
    monkeypatch.setattr(nodes, "screen_wait", wait_none())
    monkeypatch.setattr(base, "tool_wait", wait_none())
    return f


@pytest.fixture
async def graph(migrated_db: None):
    from app.agents.runtime import open_graph

    async with open_graph() as g:
        yield g
