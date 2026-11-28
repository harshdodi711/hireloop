# 0004. Use Langfuse for tracing and token cost

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

The brief requires observability and token tracking. We need to debug multi-agent runs (which node said what) and show cost per candidate in the UI.

## Decision

Attach the Langfuse LangChain callback to every model call (`app/core/observability.py`), tagged with `job_id`, `candidate_id` and prompt version. Also write tokens per call to the `llm_usage` table for the in-app cost panel. Application logs use structlog with the same IDs.

## Alternatives considered

| Option | Why not |
| --- | --- |
| LangSmith | Works well with LangGraph, but closed source; Langfuse is open source, self-hostable and taught in the course |
| Logs only | No trace tree, no per-call cost |

## Consequences

- Tracing is off when keys are missing, so local dev and tests need no account.
- Cost appears in two places: Langfuse (exploration) and `llm_usage` (product UI). The table is the source for the UI so the app works without Langfuse.
