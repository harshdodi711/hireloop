from fastapi import APIRouter

from app.evals.report import EvalBoard, load_board

router = APIRouter(prefix="/evals", tags=["evals"])


@router.get("", response_model=EvalBoard)
async def eval_board() -> EvalBoard:
    """Saved `hireloop eval` reports, and whether one describes the models in use now."""
    return load_board()
