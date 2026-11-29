"""The shape of an eval report, shared by the CLI (writes it) and the API (reads it)."""

from datetime import datetime
from pathlib import Path

from pydantic import BaseModel

from app.config import get_settings


class Metric(BaseModel):
    id: str
    name: str
    description: str
    value: float | None  # None when the metric could not be measured
    display: str  # the measured value as shown to people
    target: str  # the pass bar as shown to people
    passed: bool | None
    detail: str = ""


class EvalReport(BaseModel):
    created_at: datetime
    models: dict[str, str]
    embeddings: str
    dataset: dict[str, int]
    cost_usd: float | None
    metrics: list[Metric]
    notes: list[str]


def latest_path() -> Path:
    return get_settings().eval_dir / "latest.json"


def load_latest() -> EvalReport | None:
    path = latest_path()
    if not path.exists():
        return None
    return EvalReport.model_validate_json(path.read_text(encoding="utf-8"))
