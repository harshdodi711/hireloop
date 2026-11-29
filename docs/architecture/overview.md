# Architecture overview

HireLoop is one Python service (FastAPI + LangGraph), one Postgres database and one Next.js frontend. Every agent reaches data, models and external APIs through three shared helpers, which is where retries, logging, token tracking and approval checks live.

## Components

```mermaid
flowchart TB
    subgraph Client
        UI[Next.js frontend<br/>board, approvals inbox, evidence drawer]
    end
    subgraph Backend[Backend - one deployable]
        API[FastAPI routes]
        SVC[services/<br/>use cases]
        G[LangGraph pipeline]
        subgraph Shared[Shared helpers]
            RAG[rag/retrieve.search]
            LLM[core/llm.structured_call]
            TOOL[tools/base.guarded_tool]
        end
    end
    PG[(Postgres 16 + pgvector<br/>data, vectors, full-text, checkpoints)]
    OR[OpenRouter<br/>chat + embeddings]
    EXT[GitHub API, Resend]
    LF[Langfuse]

    UI --> API --> SVC
    API --> G
    G --> RAG & LLM & TOOL
    SVC --> RAG
    RAG --> PG
    SVC --> PG
    G -. checkpoints .-> PG
    LLM --> OR
    TOOL --> EXT
    LLM -. traces .-> LF
```

| Layer | Module | Responsibility | Status |
| --- | --- | --- | --- |
| API | `app/api` | HTTP, validation, error mapping. No business logic. | Done (jobs, upload, search, pipeline, approvals, candidate detail, usage, evals, SSE events) |
| Services | `app/services` | Use cases shared by API, CLI and agents | Done (jobs, ingestion, pipeline runs, insight views) |
| RAG | `app/rag` | Parse, redact, chunk, embed, store, retrieve | Done |
| Core | `app/core` | DB session, ORM models, LLM factory, logging, tracing, errors | Done |
| Agents | `app/agents` | LangGraph pipeline, nodes, prompts | Done |
| Tools | `app/tools` | GitHub, email, `.ics` invites behind `@guarded_tool` | Done |
| Frontend | `frontend/` | Next.js UI | Done |

## Request flow: uploading resumes (built)

```mermaid
sequenceDiagram
    participant R as Recruiter
    participant API as FastAPI
    participant S as services.jobs
    participant I as rag.ingest
    participant OR as OpenRouter
    participant DB as Postgres

    R->>API: POST /jobs/{id}/resumes (PDFs)
    API->>S: ingest_files(job_id, files)
    loop each file (own savepoint)
        S->>I: ingest_resume
        I->>DB: file hash seen for this job? (idempotency)
        I->>I: parse (drop hidden text) → redact → chunk by section
        I->>OR: embed chunks (batched)
        I->>DB: insert candidate, document, chunks
    end
    API-->>R: ingested + per-file errors
```

A bad file produces a per-file error; it never fails the batch.

## Design principles

1. **One database.** Postgres holds relational data, vectors, the keyword index and LangGraph checkpoints. See [ADR 0002](../adr/0002-postgres-pgvector-single-database.md).
2. **Shared helpers, not copy-paste.** Model calls go through `structured_call`, retrieval through `search`, side effects through `guarded_tool`.
3. **Deterministic routing, LLM inside nodes.** The pipeline's next step is decided in code. See [ADR 0006](../adr/0006-deterministic-pipeline-routing.md).
4. **Models never see identity.** Only redacted text is embedded or sent to an LLM. See [ADR 0005](../adr/0005-blind-screening-redaction.md).
5. **Idempotent writes.** Re-running a step (after a crash or retry) never duplicates data: file-hash dedup, `UNIQUE (candidate_id, criterion)` on evaluations.
6. **Nothing leaves without approval.** Emails and invites require an approved `approvals` row.

## Related

- [RAG pipeline](rag-pipeline.md)
- [Data model](data-model.md)
- [Agent graph](agent-graph.md)
