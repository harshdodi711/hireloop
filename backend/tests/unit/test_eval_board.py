"""A report may only be shown as the app's own when it measured the models the app uses."""

from datetime import UTC, datetime, timedelta

import pytest

from app.api.routes.overview import active_models
from app.config import get_settings
from app.core.llm import use_models
from app.evals.report import EvalReport, current_prompt_versions, load_board, save_report

FAST, STRONG, EMB = "google_genai:fast-1", "google_genai:strong-1", "google_genai:emb-1"


@pytest.fixture(autouse=True)
def configured(monkeypatch, tmp_path):
    s = get_settings()
    monkeypatch.setattr(s, "eval_results_dir", tmp_path / "results")
    monkeypatch.setattr(s, "model_fast", FAST)
    monkeypatch.setattr(s, "model_strong", STRONG)
    monkeypatch.setattr(s, "embeddings_provider", "google_genai")
    monkeypatch.setattr(s, "embedding_model", "emb-1")
    return s


def report(fast=FAST, strong=STRONG, embeddings=EMB, age=0, prompts=None) -> EvalReport:
    return EvalReport(
        created_at=datetime.now(UTC) - timedelta(days=age),
        models={"fast": fast, "strong": strong},
        embeddings=embeddings,
        prompt_versions=current_prompt_versions() if prompts is None else prompts,
        dataset={"resumes": 21},
        cost_usd=None,
        metrics=[],
        notes=[],
    )


def test_no_reports_means_missing() -> None:
    board = load_board()
    assert board.status == "missing" and board.current is None and board.reports == []


@pytest.mark.parametrize(
    "other",
    [{"fast": "google_genai:x"}, {"strong": "google_genai:x"}, {"embeddings": "fake"}],
)
def test_a_report_for_other_models_is_never_the_current_one(other) -> None:
    save_report(report(**other))
    board = load_board()
    assert board.status == "missing" and board.current is None
    assert len(board.reports) == 1  # still listed, for comparison


def test_matching_models_and_prompts_are_current() -> None:
    save_report(report(age=3))
    save_report(report(fast="google_genai:x"))  # newer, but about another model
    board = load_board()
    assert board.status == "current" and board.current is not None
    assert board.current.models["fast"] == FAST
    assert [r.models["fast"] for r in board.reports] == ["google_genai:x", FAST]


def test_a_changed_prompt_makes_the_report_outdated() -> None:
    save_report(report(prompts={**current_prompt_versions(), "screen": "screen-v0"}))
    board = load_board()
    assert board.status == "outdated" and "screen" in board.reason
    assert board.current is not None


def test_a_rerun_replaces_only_the_same_models() -> None:
    save_report(report(age=5))
    save_report(report(strong="google_genai:x"))
    save_report(report())
    assert len(load_board().reports) == 2


def test_use_models_is_temporary(configured) -> None:
    with use_models(strong="google_genai:other"):
        assert (configured.model_fast, configured.model_strong) == (FAST, "google_genai:other")
    assert configured.model_strong == STRONG


def test_a_retired_model_is_reported(configured, monkeypatch) -> None:
    assert active_models().warnings == []
    monkeypatch.setattr(configured, "model_strong", "google_genai:gemini-3.5-flash")
    assert "gemini-3.6-flash" in active_models().warnings[0]
