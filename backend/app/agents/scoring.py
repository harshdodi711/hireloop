"""Pure scoring logic. Ranking is plain code, never an LLM call (ADR 0006)."""

import re
from collections.abc import Mapping, Sequence
from typing import Any

from app.agents.state import MUST_HAVE_MIN_SCORE, ScreeningResult


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().lower()


def quote_in_chunk(quote: str, chunk_text: str) -> bool:
    q = _norm(quote)
    return bool(q) and q in _norm(chunk_text)


def normalise_screening(
    result: ScreeningResult,
    criteria: Sequence[Mapping[str, Any]],
    chunks: Mapping[str, str],
) -> list[dict[str, Any]]:
    """One row per rubric criterion, in rubric order.

    Evidence is kept only if it points at a retrieved chunk and its quote really appears in
    that chunk. Criteria the model skipped score 0 so a candidate is never ranked on a gap.
    """
    by_name = {s.criterion.strip().lower(): s for s in result.scores}
    rows: list[dict[str, Any]] = []
    for c in criteria:
        scored = by_name.get(str(c["name"]).strip().lower())
        if scored is None:
            rows.append(
                {
                    "criterion": c["name"],
                    "score": 0.0,
                    "rationale": "Not assessed by the model.",
                    "evidence": [],
                }
            )
            continue
        evidence = [
            {"chunk_id": e.chunk_id, "quote": e.quote.strip()}
            for e in scored.evidence
            if e.chunk_id in chunks and quote_in_chunk(e.quote, chunks[e.chunk_id])
        ]
        rows.append(
            {
                "criterion": c["name"],
                "score": scored.score,
                "rationale": scored.rationale,
                "evidence": evidence,
            }
        )
    return rows


def weighted_score(
    criteria: Sequence[Mapping[str, Any]], scores: Mapping[str, float]
) -> tuple[float, list[str]]:
    """Weighted mean on the 0-5 scale, plus the must-have criteria the candidate fails."""
    total_weight = sum(float(c["weight"]) for c in criteria)
    if total_weight <= 0:
        return 0.0, []
    total = 0.0
    gaps: list[str] = []
    for c in criteria:
        s = scores.get(c["name"], 0.0)
        total += float(c["weight"]) * s
        if c.get("must_have") and s < MUST_HAVE_MIN_SCORE:
            gaps.append(c["name"])
    return round(total / total_weight, 3), gaps


def _sort_key(row: dict[str, Any]) -> tuple[bool, float, str]:
    return (bool(row["must_have_gaps"]), -float(row["score"]), str(row["candidate_id"]))


def rank_candidates(
    criteria: Sequence[Mapping[str, Any]], scores_by_candidate: Mapping[str, Mapping[str, float]]
) -> list[dict[str, Any]]:
    """Best first. Candidates missing a must-have sort below everyone who has them all."""
    rows = []
    for cid, scores in scores_by_candidate.items():
        score, gaps = weighted_score(criteria, scores)
        rows.append({"candidate_id": cid, "score": score, "must_have_gaps": gaps})
    rows.sort(key=_sort_key)
    for i, row in enumerate(rows, start=1):
        row["rank"] = i
    return rows
