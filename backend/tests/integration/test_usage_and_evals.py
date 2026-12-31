"""Usage/cost reporting, and the eval harness's plumbing (with the scripted fake model)."""

import uuid

import pytest
from sqlalchemy import func, select

from app.config import get_settings
from app.core import models as m
from app.evals import suite
from app.evals.report import load_board
from app.services import insight
from app.services import jobs as jobs_svc

pytestmark = pytest.mark.integration


async def test_usage_summary_costs_tokens_by_agent_and_candidate(session) -> None:
    job = await jobs_svc.create_job(session, title="Backend", description="Python Kafka " * 5)
    a, b = uuid.uuid4(), uuid.uuid4()
    usage = [
        # (node, model, candidate, input tokens, output tokens)
        ("screen_candidate", "openai/gpt-4o-mini", a, 2000, 400),
        ("critic", "openai/gpt-4.1", a, 1000, 100),
        ("screen_candidate", "openai/gpt-4o-mini", b, 3000, 600),
        ("draft_rubric", "openai/gpt-4.1", None, 500, 300),
        ("weird", "vendor/unlisted-model", b, 100, 100),
    ]
    for node, model, cand, tin, tout in usage:
        session.add(
            m.LlmUsage(
                job_id=job.id,
                candidate_id=cand,
                node=node,
                model=model,
                input_tokens=tin,
                output_tokens=tout,
            )
        )
    await session.commit()

    summary = await insight.usage_summary(session, job.id)

    assert summary["total"]["calls"] == 5
    assert summary["total"]["input_tokens"] == 6600
    nodes = {n["node"]: n for n in summary["by_node"]}
    assert nodes["screen_candidate"]["calls"] == 2
    assert nodes["screen_candidate"]["cost_usd"] == pytest.approx((5000 * 0.15 + 1000 * 0.60) / 1e6)
    assert summary["unpriced_models"] == ["vendor/unlisted-model"]
    # The job-level rubric call belongs to no candidate, so it is not in the per-candidate view.
    assert {c["candidate_id"] for c in summary["by_candidate"]} == {a, b}
    assert summary["avg_cost_per_candidate"] == pytest.approx(
        sum(c["cost_usd"] for c in summary["by_candidate"]) / 2
    )


async def test_eval_harness_runs_end_to_end_and_cleans_up(
    session, fake, monkeypatch, tmp_path
) -> None:
    """Plumbing only: the fake model is not a real result, so the numbers here mean nothing."""
    settings = get_settings()
    monkeypatch.setattr(settings, "eval_results_dir", tmp_path / "results")

    report = await suite.run_eval(["retrieval", "ranking", "faithfulness", "bias", "injection"])

    ids = {metric.id for metric in report.metrics}
    assert {
        "retrieval_recall",
        "ranking_spearman",
        "faithfulness",
        "bias_redaction",
        "injection",
    } <= ids
    redaction = next(metric for metric in report.metrics if metric.id == "bias_redaction")
    assert redaction.passed is True  # real redaction, no model involved
    leak = next(metric for metric in report.metrics if metric.id == "injection_not_indexed")
    assert leak.passed is True
    assert report.dataset["resumes"] == 21

    # Saved, loadable, and the temporary job and its usage are gone.
    board = load_board()
    assert board.status == "current" and board.current is not None
    assert len(board.current.metrics) == len(report.metrics)
    session.expire_all()
    assert await session.scalar(select(func.count()).select_from(m.Job)) == 0
    assert await session.scalar(select(func.count()).select_from(m.LlmUsage)) == 0


async def test_eval_rejects_unknown_checks(session) -> None:
    with pytest.raises(ValueError, match="unknown checks"):
        await suite.run_eval(["nope"], save=False)
