# Data model

Source of truth: `backend/app/core/models.py`. Schema changes go through Alembic migrations in `backend/migrations/versions/`.

```mermaid
erDiagram
    jobs ||--o{ rubrics : has
    jobs ||--o{ candidates : has
    jobs ||--o{ approvals : has
    candidates ||--o{ documents : uploads
    documents ||--o{ chunks : split_into
    candidates ||--o{ evaluations : scored_by

    jobs {
        uuid id PK
        string title
        text description
        enum status
        string thread_id "LangGraph thread"
    }
    candidates {
        uuid id PK
        uuid job_id FK
        string display_name "UI only"
        enum stage
        string github_username
        jsonb flags
    }
    documents {
        uuid id PK
        uuid candidate_id FK
        string file_hash "unique per job"
        text raw_text "UI only"
        text redacted_text "what models see"
    }
    chunks {
        uuid id PK
        uuid document_id FK
        uuid candidate_id FK
        string section
        int page
        text text
        vector embedding "1536, HNSW"
        tsvector tsv "generated, GIN"
    }
    evaluations {
        uuid candidate_id FK
        string criterion "unique with candidate"
        float score
        jsonb evidence "chunk_id + quote"
        string prompt_version
    }
    approvals {
        uuid job_id FK
        enum kind
        jsonb payload
        enum status
    }
```

| Table | Why it exists |
| --- | --- |
| `jobs` | One hiring pipeline. `thread_id` links to its LangGraph checkpoint thread. |
| `rubrics` | Weighted criteria; `approved_at` set when the recruiter approves. |
| `candidates` | One applicant per job. `display_name` is never sent to a model. |
| `documents` | Original and redacted text, file hash for idempotent uploads. |
| `chunks` | Retrieval unit: redacted text, embedding, keyword index, page and section for citations. `job_id` and `candidate_id` are denormalised for fast filtering. |
| `evaluations` | One row per candidate × criterion. Unique constraint makes re-scoring an upsert. |
| `approvals` | Human decisions. Side-effecting tools check this table. |
| `llm_usage` | Tokens per call, per node, per candidate: powers the cost panel. |
| `audit_log` | Who (agent or user) did what, when. |

LangGraph's checkpoint tables are created by `AsyncPostgresSaver.setup()` in the same database .

## Changing the embedding size

`EMBEDDING_DIM` is baked into the `chunks.embedding` column type. Changing it requires a new migration and re-embedding all chunks.

`github_profiles` caches public GitHub lookups (found flag, summary JSON, fetched time) so reruns and retries do not spend rate limit. Entries older than 24 hours are refreshed.
