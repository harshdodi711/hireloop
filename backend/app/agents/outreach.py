"""Shortlist approval, interview kits and outreach.

Nothing here contacts a candidate until the recruiter approves that exact email. As in
`nodes.py`, interrupt nodes do no writes before `interrupt()`, because they re-run on resume.
"""

import json
import uuid
from datetime import UTC, datetime
from typing import Any

from langgraph.graph import END
from langgraph.types import interrupt
from sqlalchemy import select

from app.agents.state import InterviewKit, PipelineState
from app.config import get_settings
from app.core import llm
from app.core import models as m
from app.core.db import session_scope
from app.core.errors import NotFoundError, PermanentError
from app.core.logging import log
from app.services import jobs as jobs_svc
from app.tools.calendar import create_invite, find_free_slots
from app.tools.email import draft_email, find_email, personalise, send_email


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
        approval = await s.get(m.Approval, uuid.UUID(state["shortlist_approval_id"]))
        if approval is None:
            raise NotFoundError("shortlist approval not found")
        approval.status = m.ApprovalStatus.APPROVED if chosen else m.ApprovalStatus.REJECTED
        approval.decided_at = datetime.now(UTC)
        approval.payload = {**approval.payload, "chosen": chosen}
        job = await jobs_svc.get_job(s, job_id)
        if chosen:
            for cid in chosen:
                candidate = await s.get(m.Candidate, uuid.UUID(cid))
                if candidate is not None:
                    candidate.stage = m.CandidateStage.SHORTLISTED
            job.status = m.JobStatus.RUNNING
        else:
            job.status = m.JobStatus.DONE
        s.add(_audit("user", "shortlist_decided", f"job:{job_id}", chosen=len(chosen)))
    return {"shortlist": chosen}


def route_after_shortlist(state: PipelineState) -> str:
    return "interview_kit" if state.get("shortlist") else END


# ---------- interview kit + outreach drafts ----------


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
    """For each shortlisted candidate: interview questions plus a drafted invitation email.

    Drafts are saved as pending `outreach` approvals. Re-running after a crash reuses the
    drafts already made.
    """
    job_id = uuid.UUID(state["job_id"])
    settings = get_settings()
    shortlist = state["shortlist"]
    slots_result = await find_free_slots(count=len(shortlist))
    if not slots_result.ok or not slots_result.data:
        raise PermanentError(f"no interview slots available: {slots_result.error}")
    slots: list[dict[str, str]] = slots_result.data

    outreach_ids: list[str] = []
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
        for i, cid in enumerate(shortlist):
            if cid in existing:
                outreach_ids.append(str(existing[cid].id))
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
            raw_text = await s.scalar(
                select(m.Document.raw_text).where(m.Document.candidate_id == candidate.id).limit(1)
            )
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
            slot = slots[i % len(slots)]  # one slot each, so shortlisted candidates never clash
            draft = personalise(
                await draft_email(
                    job_title=job.title,
                    company_note=settings.interviewer_name,
                    slots=[slot],
                    session=s,
                    job_id=job_id,
                    candidate_id=candidate.id,
                ),
                candidate.display_name,
            )
            to = find_email(raw_text or "")
            approval = m.Approval(
                job_id=job_id,
                kind=m.ApprovalKind.OUTREACH,
                payload={
                    "candidate_id": cid,
                    "display_name": candidate.display_name,
                    "to": to,
                    "subject": draft.subject,
                    "body": draft.body,
                    "slot": slot,
                    "questions": [q.model_dump() for q in kit.questions],
                    "issues": [] if to else ["no email address found in the resume"],
                },
            )
            s.add(approval)
            await s.flush()
            outreach_ids.append(str(approval.id))
        job.status = m.JobStatus.WAITING_APPROVAL
        s.add(_audit("agent:interview_kit", "drafted", f"job:{job_id}", drafts=len(outreach_ids)))
    return {"outreach_ids": outreach_ids}


# ---------- outreach approval and sending ----------


async def _load_outreach(ids: list[str]) -> list[m.Approval]:
    async with session_scope() as s:
        rows = await s.scalars(
            select(m.Approval).where(m.Approval.id.in_([uuid.UUID(i) for i in ids]))
        )
        return sorted(rows.all(), key=lambda a: ids.index(str(a.id)))


async def approve_outreach(state: PipelineState) -> dict[str, Any]:
    """Pause until the recruiter approves, edits or rejects each drafted email."""
    drafts = await _load_outreach(state["outreach_ids"])  # read-only, safe before interrupt
    decision: dict[str, Any] = interrupt(
        {
            "kind": "outreach",
            "job_id": state["job_id"],
            "drafts": [{"approval_id": str(a.id), **a.payload} for a in drafts],
        }
    )
    default = bool(decision.get("approved"))
    per_item = {str(i["approval_id"]): i for i in decision.get("outreach") or []}

    approved_ids: list[str] = []
    now = datetime.now(UTC)
    async with session_scope() as s:
        for a in drafts:
            row = await s.get(m.Approval, a.id)
            if row is None:
                continue
            item = per_item.get(str(a.id), {})
            ok = bool(item.get("approved", default))
            row.status = m.ApprovalStatus.APPROVED if ok else m.ApprovalStatus.REJECTED
            row.decided_at = now
            if ok:
                edits = {k: item[k] for k in ("subject", "body") if item.get(k)}
                row.payload = {**row.payload, **edits}
                approved_ids.append(str(a.id))
        job = await jobs_svc.get_job(s, uuid.UUID(state["job_id"]))
        job.status = m.JobStatus.RUNNING if approved_ids else m.JobStatus.DONE
        s.add(
            _audit("user", "outreach_decided", f"job:{state['job_id']}", approved=len(approved_ids))
        )
    return {"approved_outreach": approved_ids}


async def _finish_send(
    approval_id: uuid.UUID,
    candidate_id: uuid.UUID,
    *,
    sent: dict[str, Any] | None,
    error: str | None,
) -> None:
    async with session_scope() as s:
        row = await s.get(m.Approval, approval_id)  # fresh read: the tools wrote `executions`
        if row is not None:
            update = (
                {"sent": sent, "sent_at": datetime.now(UTC).isoformat()}
                if sent
                else {"send_error": error}
            )
            row.payload = {**row.payload, **update}
        if sent:
            candidate = await s.get(m.Candidate, candidate_id)
            if candidate is not None:
                candidate.stage = m.CandidateStage.INTERVIEW
        s.add(
            _audit(
                "agent:send_outreach",
                "sent" if sent else "send_failed",
                f"candidate:{candidate_id}",
                error=error,
            )
        )


async def send_outreach(state: PipelineState) -> dict[str, Any]:
    """Send every approved email with its .ics invite. A failure is recorded, not fatal."""
    job_id = uuid.UUID(state["job_id"])
    async with session_scope() as s:
        title = (await jobs_svc.get_job(s, job_id)).title

    for aid in state.get("approved_outreach", []):
        approval_id = uuid.UUID(aid)
        row = (await _load_outreach([aid]))[0]
        p = row.payload
        candidate_id = uuid.UUID(p["candidate_id"])
        if not p.get("to"):
            await _finish_send(approval_id, candidate_id, sent=None, error="no email address")
            continue

        invite = await create_invite(
            summary=f"Interview: {title}",
            start=p["slot"]["start"],
            end=p["slot"]["end"],
            attendee_email=p["to"],
            description=f"First interview for {title}.",
            approval_id=approval_id,
        )
        if not invite.ok:
            await _finish_send(approval_id, candidate_id, sent=None, error=invite.error)
            continue
        sent = await send_email(
            to=p["to"],
            subject=p["subject"],
            body=p["body"],
            ics=invite.data,
            approval_id=approval_id,
        )
        await _finish_send(
            approval_id, candidate_id, sent=sent.data if sent.ok else None, error=sent.error
        )
        log.info("outreach_processed", approval_id=aid, ok=sent.ok)

    async with session_scope() as s:
        (await jobs_svc.get_job(s, job_id)).status = m.JobStatus.DONE
    return {}
