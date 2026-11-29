import pytest

from app.core.pricing import cost_usd
from app.evals.metrics import mean, recall_at_k, spearman, spread


def test_spearman_perfect_inverse_and_ties() -> None:
    assert spearman([1, 2, 3, 4], [10, 20, 30, 40]) == pytest.approx(1.0)
    assert spearman([1, 2, 3, 4], [40, 30, 20, 10]) == pytest.approx(-1.0)
    # Ties share an average rank; a monotone relation with ties is still strongly correlated.
    rho = spearman([1, 2, 3, 4, 5, 6], [0, 0, 1, 1, 2, 2])
    assert rho is not None and 0.9 < rho <= 1.0


def test_spearman_is_undefined_without_variation_or_enough_points() -> None:
    assert spearman([1, 1, 1], [1, 2, 3]) is None
    assert spearman([1, 2], [1, 2]) is None
    assert spearman([1, 2, 3], [1, 2]) is None


def test_recall_at_k_counts_distinct_resumes_not_chunks() -> None:
    retrieved = ["a", "a", "a", "b", "c", "d", "e"]  # one resume fills three chunk slots
    assert recall_at_k(retrieved, ["a", "b", "c"], k=5) == 1.0
    assert recall_at_k(retrieved, ["a", "e", "z"], k=3) == pytest.approx(
        1 / 3
    )  # e is below the top 3
    # With more relevant resumes than slots, the best possible score is still 1.0.
    assert recall_at_k(["a", "b", "c", "d", "e"], list("abcdefgh"), k=5) == 1.0
    assert recall_at_k([], ["a"], k=5) == 0.0


def test_spread_and_mean() -> None:
    assert spread([2.0, 2.3, 2.1]) == pytest.approx(0.3)
    assert spread([]) == 0.0
    assert mean([1, 2, 3]) == 2 and mean([]) == 0.0


def test_cost_is_estimated_from_list_prices_and_unknown_models_have_none() -> None:
    # gpt-4o-mini: $0.15 per million input, $0.60 per million output.
    assert cost_usd("openai/gpt-4o-mini", 1_000_000, 1_000_000) == pytest.approx(0.75)
    assert cost_usd("openai/gpt-4o-mini", 2_000, 500) == pytest.approx(0.0006)
    assert cost_usd("some/unknown-model", 1000, 1000) is None
