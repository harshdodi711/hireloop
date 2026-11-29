"""Test helper: drives one job through the service layer the way the UI would."""

import uuid
from dataclasses import dataclass
from typing import Any

from app.core import models as m
from app.services import jobs as jobs_svc
from app.services import pipeline as svc
from tests.conftest import resume_bytes

SLUGS = ["01_strong_kafka", "03_mid_python", "04_frontend"]
JD = "We need a backend engineer with Kafka and Python experience for payments. " * 2


@dataclass(frozen=True)
class Person:
    """Plain values: ORM objects expire whenever the helper refreshes the session."""

    id: uuid.UUID
    display_name: str
    stage: m.CandidateStage
    flags: list[str]


class Flow:
    """Drives one job through the API-level service calls, the way the UI would."""

    def __init__(self, session, graph) -> None:
        self.session, self.graph, self.runs = session, graph, svc.RunManager()
        self.job_id: uuid.UUID

    async def setup(self) -> "Flow":
        job = await jobs_svc.create_job(self.session, title="Backend Engineer", description=JD)
        self.job_id = job.id
        files = [(f"{s}.pdf", resume_bytes(s)) for s in SLUGS]
        await jobs_svc.ingest_files(self.session, self.job_id, files)
        await self.session.commit()
        return self

    async def status(self, graph=None) -> dict[str, Any]:
        self.session.expire_all()  # the pipeline writes through its own sessions
        return await svc.get_status(self.session, graph or self.graph, self.job_id)

    async def ranking(self) -> dict[str, Any]:
        self.session.expire_all()
        return await svc.get_ranking(self.session, self.job_id)

    async def start(self) -> None:
        await svc.start(self.session, self.graph, self.runs, self.job_id)
        await self.runs.wait()

    async def decide(self, **decision: Any) -> dict[str, Any]:
        await svc.decide(self.session, self.graph, self.runs, self.job_id, decision)
        await self.runs.wait()
        return await self.status()

    async def to_shortlist(self) -> dict[str, Any]:
        await self.start()
        return await self.decide(approved=True)

    async def candidates(self) -> list[Person]:
        self.session.expire_all()
        rows = await jobs_svc.list_candidates(self.session, self.job_id)
        return [Person(c.id, c.display_name, c.stage, list(c.flags)) for c in rows]
