"""Shortlist approval and interview preparation.

After the recruiter confirms the shortlist, `interview_kit` writes tailored questions for each
person on it. The recruiter then uses them in person, or makes a private link for the AI interview
(`services/interviews.py`). Nothing is sent to candidates by the app.
"""

import json
import uuid
from datetime import UTC, datetime
from typing import Any

from langgraph.graph import END
from langgraph.types import interrupt
from sqlalchemy import select

from app.agents.scoring import match_names
from app.agents.state import InterviewKit, PipelineState
from app.core import llm
from app.core import models as m
from app.core.db import session_scope
from app.core.errors import NotFoundError
from app.core.logging import log
from app.services import jobs as jobs_svc


def _audit(actor: str, action: str, target: str, **detail: Any) -> m.AuditLog:
    return m.AuditLog(actor=actor, action=action, target=target, detail=detail)


# ---------- shortlist ----------


async def approve_shortlist(state: PipelineState) -> dict[str, Any]:
    """Pause until the recruiter confirms or overrides the shortlist."""
    proposal = state["shortlist_payload"]
    decision: dict[str, Any] = interrupt(
        {
            "kind": "shortlist",
            "approval_id": state["shortlist_approval_id"],
            "job_id": state["job_id"],
            **proposal,
        }
    )
    approved = bool(decision.get("approved"))
    allowed = {c["candidate_id"] for c in proposal["candidates"]}
    wanted = decision.get("candidate_ids") or proposal["suggested"]
    chosen = list(dict.fromkeys(cid for cid in wanted if cid in allowed)) if approved else []

    job_id = uuid.UUID(state["job_id"])
    async with session_scope() as s:
        # Someone may have been deleted while the shortlist was waiting.
        present = {str(c.id) for c in await jobs_svc.list_candidates(s, job_id)}
        chosen = [cid for cid in chosen if cid in present]
        approval = await s.get(m.Approval, uuid.UUID(state["shortlist_approval_id"]))
        if approval is None:
            raise NotFoundError("shortlist approval not found")
        approval.status = m.ApprovalStatus.APPROVED if chosen else m.ApprovalStatus.REJECTED
        approval.decided_at = datetime.now(UTC)
        approval.payload = {**approval.payload, "chosen": chosen}
        job = await jobs_svc.get_job(s, job_id)
        if chosen:
            for cid in chosen:
                (
                    await jobs_svc.get_candidate(s, job_id, uuid.UUID(cid))
                ).stage = m.CandidateStage.SHORTLISTED
            job.status = m.JobStatus.RUNNING
        else:
            job.status = m.JobStatus.DONE
        s.add(_audit("user", "shortlist_decided", f"job:{job_id}", chosen=len(chosen)))
    return {"shortlist": chosen}


def route_after_shortlist(state: PipelineState) -> str:
    return "interview_kit" if state.get("shortlist") else END


# ---------- interview questions ----------


def _notes(evals: list[m.Evaluation]) -> str:
    return json.dumps(
        [
            {
                "criterion": e.criterion,
                "score": e.score,
                "rationale": e.rationale,
                "quotes": [x["quote"] for x in e.evidence],
            }
            for e in evals
        ],
        indent=2,
    )


async def interview_kit(state: PipelineState) -> dict[str, Any]:
    """Prepare interview questions for each shortlisted candidate. Re-running after a crash
    reuses the sets already written."""
    job_id = uuid.UUID(state["job_id"])
    shortlist = state["shortlist"]
    now = datetime.now(UTC)

    names = [str(c["name"]) for c in state["rubric"]]
    kit_ids: list[str] = []
    async with session_scope() as s:
        job = await jobs_svc.get_job(s, job_id)
        existing: dict[str, m.Approval] = {
            a.payload["candidate_id"]: a
            for a in (
                await s.scalars(
                    select(m.Approval).where(
                        m.Approval.job_id == job_id, m.Approval.kind == m.ApprovalKind.OUTREACH
                    )
                )
            ).all()
        }
        for cid in shortlist:
            if cid in existing:
                kit_ids.append(str(existing[cid].id))
                continue
            candidate = await s.get(m.Candidate, uuid.UUID(cid))
            if candidate is None:
                continue
            evals = (
                await s.scalars(
                    select(m.Evaluation)
                    .where(m.Evaluation.candidate_id == candidate.id)
                    .order_by(m.Evaluation.score)
                )
            ).all()
            kit = await llm.structured_call(
                InterviewKit,
                "interview_kit",
                tier="strong",
                session=s,
                node="interview_kit",
                job_id=job_id,
                candidate_id=candidate.id,
                job_title=job.title,
                rubric=json.dumps(state["rubric"], indent=2),
                notes=_notes(list(evals)),
            )
            handoff = m.Approval(
                job_id=job_id,
                kind=m.ApprovalKind.OUTREACH,
                status=m.ApprovalStatus.APPROVED,
                decided_at=now,
                payload={
                    "candidate_id": cid,
                    "questions": [
                        {
                            **q.model_dump(),
                            # The model may reword a name; the interview is scored on the real one.
                            "criterion": match_names([q.criterion], names).get(0, q.criterion),
                        }
                        for q in kit.questions
                    ],
                },
            )
            s.add(handoff)
            await s.flush()
            candidate.stage = m.CandidateStage.INTERVIEW
            kit_ids.append(str(handoff.id))
            s.add(
                _audit(
                    "agent:interview_kit",
                    "interview_prepared",
                    f"candidate:{candidate.id}",
                    questions=len(kit.questions),
                )
            )
        job.status = m.JobStatus.DONE
        s.add(
            _audit(
                "agent:interview_kit",
                "interview_ready",
                f"job:{job_id}",
                candidates=len(kit_ids),
            )
        )
        log.info("ai_interviews_prepared", job_id=str(job_id), candidates=len(kit_ids))
    return {"interview_kit_ids": kit_ids}
