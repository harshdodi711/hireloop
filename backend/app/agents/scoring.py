"""Pure scoring logic. Ranking is plain code, never an LLM call (ADR 0006)."""

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from app.agents.state import MUST_HAVE_MIN_SCORE, ScreeningResult

_WORD = re.compile(r"[^\W_]+")  # letters and digits of any alphabet
_UUID = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
MIN_QUOTE_WORDS = 2  # a single word ("Kafka") is a mention, not a quotable piece of evidence

FIX_HINT = "Lower the score to what the quote shows, or cite stronger evidence."
NO_QUOTE_HINT = "Cite a verbatim quote or lower the score."
NOT_SCORED_HINT = "Return an entry for it with exactly this name."
NOT_ASSESSED = "Not assessed by the model."
NAME_MATCH = 0.6  # share of words two names must have in common to be the same criterion


def _words(text: str) -> list[str]:
    return _WORD.findall(text.lower())


def quote_in_chunk(quote: str, chunk_text: str) -> bool:
    """True if the quote's words appear in order, contiguously, in the chunk.

    Case, spacing and punctuation are ignored ("...with Terraform." matches "...with Terraform;"),
    because models routinely change a trailing full stop. The words themselves must all be there:
    this is still a check that the quote is real, not a fuzzy match.
    """
    q = _words(quote)
    if len(q) < MIN_QUOTE_WORDS:
        return False
    c = _words(chunk_text)
    n = len(q)
    return any(c[i : i + n] == q for i in range(len(c) - n + 1))


def clean_chunk_id(raw: str) -> str:
    """Models sometimes copy the brackets from `[chunk-id]` in the prompt. Keep only the id."""
    found = _UUID.search(raw)
    if found:
        return found.group(0).lower()
    return raw.strip().strip("[]()\"' ").lower()


def _resolve_chunk(chunk_id: str, quote: str, chunks: Mapping[str, str]) -> str | None:
    """The chunk the quote really comes from. A quote cited against the wrong chunk is
    re-attributed to the one that contains it; a quote found nowhere is dropped."""
    cid = clean_chunk_id(chunk_id)
    if cid in chunks and quote_in_chunk(quote, chunks[cid]):
        return cid
    return next((other for other, text in chunks.items() if quote_in_chunk(quote, text)), None)


def match_names(given: Sequence[str], names: Sequence[str]) -> dict[int, str]:
    """Which rubric criterion each name the model returned belongs to (by position in `given`).

    Models reword names ("Kafka experience" for "Kafka"). Exact matches are settled first. What
    is left is paired by shared words, best pair first and each criterion once. A name that fits
    two criteria equally well is left out rather than guessed.
    """
    matched: dict[int, str] = {}
    free = {n: _words(n) for n in names}
    for i, g in enumerate(given):
        hit = next((n for n in free if n.strip().lower() == g.strip().lower()), None)
        if hit is not None:
            matched[i] = hit
            del free[hit]

    def alike(a: list[str], b: list[str]) -> float:
        x, y = set(a), set(b)
        if not x or not y:
            return 0.0
        share = len(x & y) / len(x | y)
        # One name inside the other only added or dropped words: always close enough, and the
        # closer of two such names still wins.
        return NAME_MATCH + (1 - NAME_MATCH) * share if x <= y or y <= x else share

    while True:
        pairs = sorted(
            (
                (alike(_words(g), w), i, n)
                for i, g in enumerate(given)
                if i not in matched
                for n, w in free.items()
            ),
            reverse=True,
        )
        sure = next(
            (
                (i, n)
                for score, i, n in pairs
                if score >= NAME_MATCH
                and not any(s >= score and j == i and o != n for s, j, o in pairs)
            ),
            None,
        )
        if sure is None:
            return matched
        matched[sure[0]] = sure[1]
        del free[sure[1]]


@dataclass(frozen=True)
class Issue:
    """One thing the critic found wrong with one score."""

    criterion: str
    reason: str
    missing_evidence: bool = False
    not_scored: bool = False
    max_score: float | None = None  # the most its quotes justify, when a judge said so

    def __str__(self) -> str:
        if self.not_scored:
            hint = NOT_SCORED_HINT
        elif self.missing_evidence:
            hint = NO_QUOTE_HINT
        else:
            hint = FIX_HINT
            if self.max_score is not None:
                hint = f"These quotes support at most {self.max_score:g}. {hint}"
        return f"{self.criterion}: {self.reason} {hint}"


def normalise_screening(
    result: ScreeningResult,
    criteria: Sequence[Mapping[str, Any]],
    chunks: Mapping[str, str],
) -> list[dict[str, Any]]:
    """One row per rubric criterion, in rubric order.

    Evidence is kept only if its quote really appears in a retrieved source (see
    `quote_in_chunk`), attributed to the source that contains it. A criterion the model skipped
    gets a placeholder that `missing_scores` reports: it is asked for again, never saved as a 0.
    """
    matched = match_names([s.criterion for s in result.scores], [str(c["name"]) for c in criteria])
    by_name = {name: result.scores[i] for i, name in matched.items()}
    rows: list[dict[str, Any]] = []
    for c in criteria:
        scored = by_name.get(str(c["name"]))
        if scored is None:
            rows.append(
                {
                    "criterion": c["name"],
                    "score": 0.0,
                    "rationale": NOT_ASSESSED,
                    "evidence": [],
                }
            )
            continue
        evidence: list[dict[str, str]] = []
        seen: set[tuple[str, str]] = set()
        for e in scored.evidence:
            cid = _resolve_chunk(e.chunk_id, e.quote, chunks)
            key = (cid or "", " ".join(_words(e.quote)))
            if cid is not None and key not in seen:
                seen.add(key)
                evidence.append({"chunk_id": cid, "quote": e.quote.strip()})
        rows.append(
            {
                "criterion": c["name"],
                "score": scored.score,
                "rationale": scored.rationale,
                "evidence": evidence,
            }
        )
    return rows


def missing_scores(rows: Sequence[Mapping[str, Any]]) -> list[Issue]:
    """Criteria the model returned nothing for. Silence is not evidence of a missing skill."""
    return [
        Issue(criterion=str(r["criterion"]), reason="was not scored.", not_scored=True)
        for r in rows
        if r["rationale"] == NOT_ASSESSED
    ]


def dropped_evidence(
    result: ScreeningResult, chunks: Mapping[str, str], limit: int = 3
) -> list[dict[str, Any]]:
    """Cited evidence that could not be verified, and why. Used only for logging, so a
    rejected screening can be diagnosed from the log alone."""
    out: list[dict[str, Any]] = []
    for scored in result.scores:
        for e in scored.evidence:
            if _resolve_chunk(e.chunk_id, e.quote, chunks) is not None:
                continue
            if len(_words(e.quote)) < MIN_QUOTE_WORDS:
                reason = "quote too short"
            elif clean_chunk_id(e.chunk_id) not in chunks:
                reason = "unknown chunk id and quote found in no source"
            else:
                reason = "quote not found in any source"
            out.append(
                {
                    "criterion": scored.criterion,
                    "reason": reason,
                    "chunk_id": e.chunk_id,
                    "quote": e.quote[:80],
                }
            )
            if len(out) >= limit:
                return out
    return out


def apply_critic_caps(
    rows: Sequence[dict[str, Any]], issues: Sequence[Issue]
) -> tuple[list[dict[str, Any]], int]:
    """The critic has the last word, and it only ever lowers a score.

    A flagged score with no verified quote becomes 0. One whose quotes are real but weaker than
    the score becomes the most the critic says they justify, so a 5 that deserved a 4 loses one
    point and not four. The change is written into the rationale so a recruiter can see it.
    Returns the new rows and how many scores were lowered.
    """
    by_name = {i.criterion.strip().lower(): i for i in issues}
    out: list[dict[str, Any]] = []
    lowered = 0
    for r in rows:
        issue = by_name.get(str(r["criterion"]).strip().lower())
        if issue is None or r["score"] <= 0:
            out.append(r)
            continue
        if not r["evidence"]:
            cap = 0.0
        else:
            cap = r["score"] if issue.max_score is None else min(r["score"], issue.max_score)
        if cap >= r["score"]:
            out.append(r)
            continue
        lowered += 1
        note = f"Lowered from {r['score']:g} to {cap:g} by the critic: {issue.reason}"
        out.append({**r, "score": cap, "rationale": f"{r['rationale']} [{note}]"})
    return out, lowered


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
