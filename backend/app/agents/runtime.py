"""Open the compiled graph with a Postgres checkpointer (same database as the app data)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.graph.state import CompiledStateGraph
from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

from app.agents.graph import build_graph
from app.config import get_settings


def checkpoint_conninfo() -> str:
    # SQLAlchemy URLs carry a driver suffix that libpq does not understand.
    return get_settings().database_url.replace("postgresql+psycopg://", "postgresql://", 1)


@asynccontextmanager
async def open_graph() -> AsyncIterator[CompiledStateGraph]:
    async with AsyncConnectionPool[AsyncConnection[dict[str, Any]]](
        checkpoint_conninfo(),
        max_size=10,
        open=False,
        kwargs={"autocommit": True, "prepare_threshold": 0, "row_factory": dict_row},
    ) as pool:
        saver = AsyncPostgresSaver(pool)
        await saver.setup()  # creates the checkpoint tables on first run
        yield build_graph(saver)
