import uuid

from app.rag.retrieve import reciprocal_rank_fusion


def test_item_found_by_both_retrievers_ranks_first() -> None:
    a, b, c = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    fused = reciprocal_rank_fusion([[a, b], [c, b]], k=60)
    assert fused[0][0] == b
    assert {doc for doc, _ in fused} == {a, b, c}


def test_scores_follow_formula() -> None:
    a = uuid.uuid4()
    [(doc, score)] = reciprocal_rank_fusion([[a], [a]], k=60)
    assert doc == a
    assert score == 2 / 61


def test_empty_rankings() -> None:
    assert reciprocal_rank_fusion([[], []]) == []
