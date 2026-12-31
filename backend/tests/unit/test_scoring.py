import pytest

from app.agents.scoring import (
    Issue,
    apply_critic_caps,
    clean_chunk_id,
    dropped_evidence,
    match_names,
    missing_scores,
    normalise_screening,
    quote_in_chunk,
    rank_candidates,
    weighted_score,
)
from app.agents.state import EvidenceItem, ScoredCriterion, ScreeningResult

CRITERIA = [
    {"name": "Kafka", "description": "", "weight": 8, "must_have": True},
    {"name": "Python", "description": "", "weight": 2, "must_have": False},
]


def test_quote_match_ignores_case_whitespace_and_punctuation() -> None:
    assert quote_in_chunk("built  Kafka\npipelines", "I Built Kafka pipelines at scale")
    assert not quote_in_chunk("led a team of ten", "I Built Kafka pipelines at scale")
    assert not quote_in_chunk("   ", "anything")
    # Models change a trailing full stop all the time; the words are what must be real.
    assert quote_in_chunk(
        "Ran services on AWS EKS with Terraform.",
        "Ran services on AWS EKS with Terraform; was on call",
    )
    assert quote_in_chunk("Kubernetes, Terraform", "AWS, Kubernetes, Terraform, Prometheus")
    # Order and contiguity still matter, and a single word is a mention, not a quote.
    assert not quote_in_chunk("Terraform with AWS", "Ran services on AWS with Terraform")
    assert not quote_in_chunk("Kafka", "Built Kafka pipelines")


def test_chunk_ids_are_cleaned_and_misattributed_quotes_are_moved() -> None:
    uid_a, uid_b = "11111111-2222-3333-4444-555555555555", "66666666-7777-8888-9999-000000000000"
    assert clean_chunk_id(f"[{uid_a}]") == uid_a
    assert clean_chunk_id(f" ({uid_a.upper()}) ") == uid_a
    assert clean_chunk_id("[github:alice]") == "github:alice"
    result = ScreeningResult(
        scores=[
            ScoredCriterion(
                criterion="Kafka",
                score=4,
                rationale="ok",
                evidence=[
                    EvidenceItem(
                        chunk_id=f"[{uid_a}]", quote="Built Kafka pipelines at scale."
                    ),  # brackets
                    EvidenceItem(
                        chunk_id=uid_a, quote="Designed PostgreSQL schemas for wallets"
                    ),  # wrong chunk
                ],
            )
        ]
    )
    chunks = {
        uid_a: "Built Kafka pipelines at scale",
        uid_b: "Designed PostgreSQL schemas for wallets",
    }
    rows = normalise_screening(result, [{"name": "Kafka"}], chunks)
    assert rows[0]["evidence"] == [
        {"chunk_id": uid_a, "quote": "Built Kafka pipelines at scale."},
        {
            "chunk_id": uid_b,
            "quote": "Designed PostgreSQL schemas for wallets",
        },  # moved to its real chunk
    ]
    assert dropped_evidence(result, chunks) == []


def test_critic_caps_only_lower_scores_and_say_why() -> None:
    rows = [
        {
            "criterion": "Kafka",
            "score": 5.0,
            "rationale": "strong",
            "evidence": [{"chunk_id": "c", "quote": "q"}],
        },
        {"criterion": "Go", "score": 4.0, "rationale": "x", "evidence": []},
        {
            "criterion": "SQL",
            "score": 3.0,
            "rationale": "y",
            "evidence": [{"chunk_id": "c", "quote": "q"}],
        },
        {
            "criterion": "Docs",
            "score": 1.0,
            "rationale": "z",
            "evidence": [{"chunk_id": "c", "quote": "q"}],
        },
    ]
    issues = [
        Issue("Kafka", "only a mention", max_score=1.0),
        Issue("Go", "scored 4 but no verified quote supports it.", missing_evidence=True),
        Issue("Docs", "thin"),
    ]
    out, lowered = apply_critic_caps(rows, issues)
    assert [r["score"] for r in out] == [1.0, 0.0, 3.0, 1.0]  # SQL untouched; Docs already at 1
    assert lowered == 2
    assert "Lowered from 5 to 1 by the critic: only a mention" in out[0]["rationale"]
    assert out[3] is rows[3]  # a score that is not above the cap is left alone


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


def test_a_partly_supported_score_loses_only_what_the_critic_took() -> None:
    row = {
        "criterion": "Kafka",
        "score": 5.0,
        "rationale": "r",
        "evidence": [{"chunk_id": "c", "quote": "ran kafka"}],
    }
    out, lowered = apply_critic_caps([row], [Issue("Kafka", "one project", max_score=3.0)])
    assert (out[0]["score"], lowered) == (3.0, 1)
    # A critic that gives no ceiling, or one above the score, changes nothing.
    for ceiling in (None, 5.0):
        assert apply_critic_caps([row], [Issue("Kafka", "r", max_score=ceiling)]) == ([row], 0)


@pytest.mark.parametrize(
    ("given", "names", "expected"),
    [
        (["Kafka experience"], ["Kafka"], {0: "Kafka"}),
        (["kafka/event streaming"], ["Kafka / Event streaming"], {0: "Kafka / Event streaming"}),
        # The closer of two names that both fit wins, and the other stays free.
        (["Python skills"], ["Python and SQL", "Python"], {0: "Python"}),
        (["Python", "SQL work"], ["Python and SQL", "Python", "SQL"], {0: "Python", 1: "SQL"}),
        (["C++", "C"], ["C", "C++"], {0: "C++", 1: "C"}),
        (["Cloud"], ["AWS cloud", "GCP cloud"], {}),  # a tie is not guessed
        (["Leadership"], ["Kafka"], {}),
    ],
)
def test_reworded_names_find_their_criterion(
    given: list[str], names: list[str], expected: dict[int, str]
) -> None:
    assert match_names(given, names) == expected


def test_a_criterion_the_model_skipped_is_reported_not_scored_zero() -> None:
    result = ScreeningResult(
        scores=[ScoredCriterion(criterion="Kafka", score=0, rationale="No evidence.", evidence=[])]
    )
    issues = missing_scores(normalise_screening(result, CRITERIA, {"c1": "Built things"}))
    assert [i.criterion for i in issues] == ["Python"]  # Kafka really was given a 0
    assert "exactly this name" in str(issues[0])


def test_quotes_with_accents_are_checked_like_any_other() -> None:
    assert quote_in_chunk("Führte Kafka ein", "2021: führte Kafka ein.")
    assert not quote_in_chunk("Führte Kafka ein", "2021: fuhrte Kafka aus.")
