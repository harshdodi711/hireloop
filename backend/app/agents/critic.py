"""The critic: checks every score against its evidence before it is saved.

Two layers. A cheap deterministic pass catches a score with no verified quote. Then a stronger
model judges whether the quotes really justify each score. Anything flagged goes back to
screening with the critic's reasons as feedback. If the screener still disagrees after the
allowed retries, the critic's verdict wins and the score is lowered (`scoring.apply_critic_caps`).
"""

import json
import uuid
from collections.abc import Mapping, Sequence
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.scoring import Issue
from app.agents.state import CriticReport
from app.core import llm


def evidence_issues(rows: Sequence[Mapping[str, Any]]) -> list[Issue]:
    """Scores above 0 must carry at least one quote that was verified against its chunk."""
    return [
        Issue(
            criterion=str(r["criterion"]),
            reason=f"scored {r['score']:g} but no verified quote supports it.",
            missing_evidence=True,
        )
        for r in rows
        if r["score"] > 0 and not r["evidence"]
    ]


async def judge_support(
    session: AsyncSession,
    *,
    job_id: uuid.UUID,
    candidate_id: uuid.UUID,
    criteria: Sequence[Mapping[str, Any]],
    rows: Sequence[Mapping[str, Any]],
) -> list[Issue]:
    """Ask a strong model whether each quote supports its score. Returns the problems found."""
    scored = [r for r in rows if r["score"] > 0]
    if not scored:
        return []
    report = await llm.structured_call(
        CriticReport,
        "critic",
        tier="strong",
        session=session,
        node="critic",
        job_id=job_id,
        candidate_id=candidate_id,
        criteria=json.dumps([c["name"] for c in criteria]),
        screening=json.dumps(
            [
                {
                    "criterion": r["criterion"],
                    "score": r["score"],
                    "rationale": r["rationale"],
                    "quotes": [e["quote"] for e in r["evidence"]],
                }
                for r in scored
            ],
            indent=2,
        ),
    )
    canonical = {str(r["criterion"]).strip().lower(): str(r["criterion"]) for r in scored}
    return [
        Issue(criterion=canonical[v.criterion.strip().lower()], reason=v.reason)
        for v in report.verdicts
        if not v.supported and v.criterion.strip().lower() in canonical
    ]
