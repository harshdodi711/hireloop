"""End-to-end over a real Postgres + pgvector (fake embeddings, no API calls)."""

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select

from app.core.models import Candidate, Chunk
from app.rag.retrieve import search
from app.services import jobs as svc
from tests.conftest import resume_bytes

pytestmark = pytest.mark.integration


async def test_ingest_is_idempotent_and_flags_injection(session) -> None:
    job = await svc.create_job(session, title="Backend", description="Python Kafka " * 5)
    files = [(f"{s}.pdf", resume_bytes(s)) for s in ("01_strong_kafka", "19_injection")]

    first, errors = await svc.ingest_files(session, job.id, files)
    again, _ = await svc.ingest_files(session, job.id, files)

    assert errors == []
    assert [r.created for r in first] == [True, True]
    assert [r.created for r in again] == [False, False]
    assert await session.scalar(select(func.count()).select_from(Candidate)) == 2
    injected = await session.get(Candidate, first[1].candidate_id)
    assert "hidden_text_removed" in injected.flags


async def test_bad_file_does_not_fail_the_batch(session) -> None:
    job = await svc.create_job(session, title="Backend", description="Python Kafka " * 5)
    results, errors = await svc.ingest_files(
        session, job.id, [("bad.pdf", b"nope"), ("ok.pdf", resume_bytes("03_mid_python"))]
    )
    assert len(results) == 1
    assert errors[0]["filename"] == "bad.pdf"


async def test_hybrid_search_cites_chunks(session, samples_dir) -> None:
    job = await svc.create_job(session, title="Backend", description="Python Kafka " * 5)
    await svc.ingest_folder(session, job.id, samples_dir / "resumes")
    await session.commit()  # retrievers use their own connections

    hits = await search(session, "Kafka", job_id=job.id, k=5)

    assert hits, "expected results"
    assert all("kafka" in h.text.lower() for h in hits)
    assert all(h.keyword_rank is not None for h in hits)
    chunk = await session.get(Chunk, hits[0].chunk_id)
    assert chunk is not None and chunk.candidate_id == hits[0].candidate_id
    # Models never see names: the stored chunk text is redacted.
    assert "Ananya" not in " ".join(h.text for h in hits)


async def test_api_flow(session) -> None:
    from app.main import create_app

    async with AsyncClient(transport=ASGITransport(app=create_app()), base_url="http://t") as c:
        assert (await c.get("/health")).json()["status"] == "ok"
        job = (
            await c.post("/jobs", json={"title": "Backend", "description": "Python Kafka " * 5})
        ).json()
        files = [("files", ("a.pdf", resume_bytes("17_strong_python_kafka_2"), "application/pdf"))]
        upload = (await c.post(f"/jobs/{job['id']}/resumes", files=files)).json()
        assert upload["ingested"][0]["chunks"] > 0

        candidates = (await c.get(f"/jobs/{job['id']}/candidates")).json()
        assert candidates[0]["display_name"] == "Tanvi Shah"
        assert candidates[0]["github_username"] == "tanvi-shah"

        hits = (
            await c.get("/search", params={"q": "exactly-once Kafka", "job_id": job["id"]})
        ).json()
        assert hits and hits[0]["candidate_id"] == candidates[0]["id"]
        assert (await c.get("/jobs/00000000-0000-0000-0000-000000000000")).status_code == 404
