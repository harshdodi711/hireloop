# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Project scaffold: uv, FastAPI, SQLAlchemy 2 async, Alembic, Docker Compose (Postgres 16 + pgvector).
- Resume ingestion: PDF parsing with hidden-text removal, blind redaction (maskflow + rules), section-aware chunking, OpenRouter embeddings, idempotent storage.
- Hybrid search (pgvector + full-text, RRF) via API (`GET /search`) and CLI (`hireloop search`).
- Jobs API: create, list, upload resumes, list candidates.
- 21 synthetic resumes including prompt-injection and bias-pair fixtures.
- Unit and integration tests, ruff, mypy, pre-commit.
- Docs: architecture, data model, RAG pipeline, 6 ADRs, guides, security, roadmap.
- Pipeline graph (LangGraph): rubric draft, recruiter approval interrupt (approve / edit / reject with feedback), parallel per-candidate screening via `Send`, weighted ranking in code.
- Postgres checkpointer: a killed server resumes in-flight runs on startup; paused approvals survive restarts.
- Pipeline API: `POST /jobs/{id}/pipeline/start`, `GET /jobs/{id}/pipeline`, `POST /jobs/{id}/pipeline/decision`, `GET /jobs/{id}/ranking`.
- Evidence checks: a cited quote is kept only if it appears verbatim in the retrieved chunk.
- Screening limits: `SCREENING_CONCURRENCY` (default 4) and `MAX_OUTPUT_TOKENS` (default 2000) keep batches inside provider credit and rate limits.
- Candidates that fail screening three times move to `needs_review`; the job continues.
