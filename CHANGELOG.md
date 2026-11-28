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
