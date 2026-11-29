from fastapi import APIRouter

from app.evals.report import EvalReport, load_latest

router = APIRouter(prefix="/evals", tags=["evals"])


@router.get("/latest", response_model=EvalReport | None)
async def latest_eval() -> EvalReport | None:
    """The most recent `hireloop eval` report, or null if none has been run."""
    return load_latest()
