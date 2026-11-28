# 0002. One Postgres with pgvector instead of a separate vector database

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

We need relational data (jobs, candidates, approvals), vector search, keyword search and LangGraph checkpoints. The data size is small: hundreds of candidates per job, a few thousand chunks.

## Decision

Use PostgreSQL 16 with the pgvector extension for everything. Vectors use an HNSW index; keyword search uses a generated `tsvector` column with a GIN index.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Qdrant (used in the course) | Native hybrid search, but a second service to run, back up and keep consistent with Postgres. No retrieval benefit at our scale. |
| Pinecone / managed vector DB | Network hop, vendor lock-in, data split across systems |

## Consequences

- Chunks, candidates and evaluations join in one SQL query; filters (`job_id`, `candidate_id`) are plain `WHERE` clauses.
- One backup, one connection pool, one deploy target (Neon / Render Postgres both support pgvector).
- Hybrid fusion (RRF) is done in Python, which keeps it testable.
- If the corpus grew to millions of chunks, revisit (pgvector HNSW still scales well into the millions).
