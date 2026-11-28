# Architecture Decision Records

An ADR records one significant decision: the context, what we chose, what we rejected and the consequences. Format based on [Michael Nygard's template](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions).

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-langgraph-orchestration.md) | LangGraph for orchestration | Accepted |
| [0002](0002-postgres-pgvector-single-database.md) | One Postgres with pgvector instead of a separate vector DB | Accepted |
| [0003](0003-openrouter-llm-gateway.md) | OpenRouter as the LLM gateway | Accepted |
| [0004](0004-langfuse-observability.md) | Langfuse for tracing and token cost | Accepted |
| [0005](0005-blind-screening-redaction.md) | Redact identity before any model call | Accepted |
| [0006](0006-deterministic-pipeline-routing.md) | Code-defined routing for the pipeline | Accepted |

New ADR: copy [`template.md`](template.md), take the next number, open a PR.
