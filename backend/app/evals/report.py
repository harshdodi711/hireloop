"""Eval reports: their shape, where they are kept, and which one describes the running app.

A result only says something about the models that produced it. So every report is stored under
the models it measured, and the app shows a report as its own only when the scoring model, the
strong model, the embeddings and the prompts all match what is configured now.

Reports live inside the package (`app/evals/results`), so they are committed with the code and
shipped in the Docker image.
"""

import re
from datetime import datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from app.config import get_settings
from app.core.llm import load_prompt

# The prompts whose wording changes what an eval measures.
MEASURED_PROMPTS = ("screen", "critic")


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
    models: dict[str, str]  # {"fast": ..., "strong": ...}
    embeddings: str
    prompt_versions: dict[str, str] = Field(default_factory=dict)
    dataset: dict[str, int]
    cost_usd: float | None
    metrics: list[Metric]
    notes: list[str]


class EvalBoard(BaseModel):
    """Every saved report, and how the newest matching one relates to the app as configured."""

    status: Literal["current", "outdated", "missing"]
    reason: str  # one plain sentence behind `status`
    current: EvalReport | None  # the report for the configured models, if there is one
    reports: list[EvalReport]  # newest first, all models


def current_prompt_versions() -> dict[str, str]:
    return {name: load_prompt(name)[2] for name in MEASURED_PROMPTS}


def _file_name(report: EvalReport) -> str:
    parts = (report.models.get("fast", ""), report.models.get("strong", ""), report.embeddings)
    return "__".join(re.sub(r"[^a-z0-9.]+", "-", p.lower()).strip("-") for p in parts) + ".json"


def save_report(report: EvalReport) -> Path:
    """Keep the newest report per set of models: a re-run replaces its own earlier result only."""
    folder = get_settings().eval_results_dir
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / _file_name(report)
    path.write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
    return path


def load_reports() -> list[EvalReport]:
    folder = get_settings().eval_results_dir
    reports = [
        EvalReport.model_validate_json(p.read_text(encoding="utf-8")) for p in folder.glob("*.json")
    ]
    return sorted(reports, key=lambda r: r.created_at, reverse=True)


def load_board() -> EvalBoard:
    s = get_settings()
    reports = load_reports()
    match = next(
        (
            r
            for r in reports
            if r.models == {"fast": s.model_fast, "strong": s.model_strong}
            and r.embeddings == s.embeddings_name
        ),
        None,
    )
    if match is None:
        return EvalBoard(
            status="missing",
            reason="The models this app uses now have not been evaluated yet.",
            current=None,
            reports=reports,
        )
    changed = [
        name
        for name, version in current_prompt_versions().items()
        if match.prompt_versions.get(name) != version
    ]
    if changed:
        return EvalBoard(
            status="outdated",
            reason=f"The {' and '.join(changed)} prompt changed after this evaluation ran.",
            current=match,
            reports=reports,
        )
    return EvalBoard(
        status="current",
        reason="Measured with the models and prompts this app uses now.",
        current=match,
        reports=reports,
    )
