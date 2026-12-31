"""FastAPI application factory."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.agents.runtime import open_graph
from app.api.routes import (
    auth,
    directory,
    evals,
    health,
    intake,
    interviews,
    jobs,
    overview,
    pipeline,
    search,
)
from app.config import get_settings
from app.core.auth import require_user, warn_if_unsafe
from app.core.db import get_engine
from app.core.errors import (
    ConflictError,
    HireLoopError,
    InvalidDocumentError,
    NotFoundError,
    QuotaExceededError,
)
from app.core.logging import configure_logging, log
from app.core.unhandled import CatchUnhandledErrors
from app.services.interviews import resume_reports
from app.services.pipeline import RunManager, resume_interrupted

_STATUS = {
    NotFoundError: 404,
    InvalidDocumentError: 422,
    ConflictError: 409,
    QuotaExceededError: 429,
}


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    configure_logging()
    log.info("api_starting")
    warn_if_unsafe()
    async with open_graph() as graph:
        app.state.graph = graph
        app.state.runs = RunManager()
        # A crash mid-run loses nothing: pick up from the last checkpoint.
        await resume_interrupted(graph, app.state.runs)
        await resume_reports()
        yield
        await app.state.runs.cancel_all()
    await get_engine().dispose()


def create_app() -> FastAPI:
    app = FastAPI(
        title="HireLoop API",
        version="0.1.0",
        description="Agentic hiring pipeline with evidence-cited screening.",
        lifespan=lifespan,
    )
    # Added first so it sits inside CORS: a crash still reaches the browser, with CORS headers.
    app.add_middleware(CatchUnhandledErrors)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=get_settings().cors_origin_list,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(HireLoopError)
    async def domain_error(_: Request, exc: HireLoopError) -> JSONResponse:
        code = next((c for t, c in _STATUS.items() if isinstance(exc, t)), 400)
        return JSONResponse(
            status_code=code, content={"error": type(exc).__name__, "detail": str(exc)}
        )

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(interviews.public)
    for module in (intake, jobs, pipeline, search, evals, overview, directory, interviews):
        app.include_router(module.router, dependencies=[Depends(require_user)])
    return app


app = create_app()
