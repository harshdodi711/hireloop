"""Resume ingestion: parse → redact → chunk → embed → store. Idempotent by file hash."""

import hashlib
import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.llm import get_embeddings
from app.core.logging import log
from app.core.models import Candidate, Chunk, Document
from app.rag.chunk import chunk_resume
from app.rag.parse import parse_pdf
from app.rag.redact import redact_lines

PDF_TYPE = "application/pdf"


@dataclass(frozen=True)
class IngestResult:
    candidate_id: uuid.UUID
    document_id: uuid.UUID
    chunks: int
    created: bool  # False when the same file was already ingested for this job
    flags: list[str]


async def ingest_resume(
    session: AsyncSession, *, job_id: uuid.UUID, filename: str, data: bytes
) -> IngestResult:
    file_hash = hashlib.sha256(data).hexdigest()
    existing = await session.scalar(
        select(Document).where(Document.job_id == job_id, Document.file_hash == file_hash)
    )
    if existing:
        log.info("resume_already_ingested", filename=filename, document_id=str(existing.id))
        if await session.scalar(
            select(Document.file_data.is_(None)).where(Document.id == existing.id)
        ):
            # Uploaded before files were kept: store it now that we have it again.
            existing.file_data = data
            existing.content_type = PDF_TYPE
        candidate = await session.get(Candidate, existing.candidate_id)
        return IngestResult(
            existing.candidate_id,
            existing.id,
            0,
            created=False,
            flags=list(candidate.flags) if candidate else [],
        )

    parsed = parse_pdf(data)
    redacted = redact_lines(parsed.lines)
    pieces = chunk_resume(redacted.lines)
    vectors = await get_embeddings().aembed_documents([f"{p.section}: {p.text}" for p in pieces])

    candidate = Candidate(
        job_id=job_id,
        display_name=redacted.candidate_name or filename.rsplit(".", 1)[0],
        github_username=redacted.github_username,
        flags=parsed.flags,
    )
    session.add(candidate)
    await session.flush()

    document = Document(
        job_id=job_id,
        candidate_id=candidate.id,
        filename=filename,
        file_hash=file_hash,
        raw_text=parsed.text,
        redacted_text=redacted.text,
        page_count=parsed.page_count,
        file_data=data,
        content_type=PDF_TYPE,
    )
    session.add(document)
    await session.flush()

    session.add_all(
        Chunk(
            document_id=document.id,
            candidate_id=candidate.id,
            job_id=job_id,
            ordinal=p.ordinal,
            section=p.section,
            page=p.page,
            text=p.text,
            embedding=vec,
        )
        for p, vec in zip(pieces, vectors, strict=True)
    )
    await session.flush()

    log.info(
        "resume_ingested",
        filename=filename,
        candidate_id=str(candidate.id),
        chunks=len(pieces),
        flags=parsed.flags,
    )
    return IngestResult(candidate.id, document.id, len(pieces), created=True, flags=parsed.flags)
