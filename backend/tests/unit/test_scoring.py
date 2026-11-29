from app.agents.scoring import normalise_screening, quote_in_chunk, rank_candidates, weighted_score
from app.agents.state import EvidenceItem, ScoredCriterion, ScreeningResult

CRITERIA = [
    {"name": "Kafka", "description": "", "weight": 8, "must_have": True},
    {"name": "Python", "description": "", "weight": 2, "must_have": False},
]


def test_quote_match_ignores_case_and_whitespace() -> None:
    assert quote_in_chunk("built  Kafka\npipelines", "I Built Kafka pipelines at scale")
    assert not quote_in_chunk("led a team of ten", "I Built Kafka pipelines at scale")
    assert not quote_in_chunk("   ", "anything")


def test_weighted_score_and_must_have_gap() -> None:
    score, gaps = weighted_score(CRITERIA, {"Kafka": 5, "Python": 0})
    assert score == 4.0 and gaps == []
    score, gaps = weighted_score(CRITERIA, {"Kafka": 1, "Python": 5})
    assert score == 1.8 and gaps == ["Kafka"]


def test_missing_criterion_counts_as_zero() -> None:
    score, gaps = weighted_score(CRITERIA, {"Python": 5})
    assert score == 1.0 and gaps == ["Kafka"]


def test_ranking_puts_must_have_gaps_last_even_with_higher_score() -> None:
    ranked = rank_candidates(
        CRITERIA,
        {
            "a": {"Kafka": 1, "Python": 5},  # 1.8 but fails the must-have
            "b": {"Kafka": 3, "Python": 0},  # 2.4 passes
            "c": {"Kafka": 5, "Python": 5},
        },
    )
    assert [r["candidate_id"] for r in ranked] == ["c", "b", "a"]
    assert [r["rank"] for r in ranked] == [1, 2, 3]


def test_normalise_drops_fake_quotes_and_unknown_chunks_and_fills_gaps() -> None:
    result = ScreeningResult(
        scores=[
            ScoredCriterion(
                criterion="kafka",  # name match is case-insensitive
                score=4,
                rationale="ok",
                evidence=[
                    EvidenceItem(chunk_id="c1", quote="Kafka pipelines"),  # real
                    EvidenceItem(chunk_id="c1", quote="won a Nobel prize"),  # invented
                    EvidenceItem(chunk_id="zzz", quote="Kafka pipelines"),  # not retrieved
                ],
            )
        ]
    )
    rows = normalise_screening(result, CRITERIA, {"c1": "Built Kafka pipelines"})
    assert rows[0]["criterion"] == "Kafka"
    assert rows[0]["evidence"] == [{"chunk_id": "c1", "quote": "Kafka pipelines"}]
    assert rows[1] == {
        "criterion": "Python",
        "score": 0.0,
        "rationale": "Not assessed by the model.",
        "evidence": [],
    }
