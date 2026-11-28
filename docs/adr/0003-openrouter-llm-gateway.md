# 0003. Use OpenRouter as the LLM gateway

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

We want a cheap model for high-volume screening and a stronger model for the rubric and critic, and the freedom to swap providers without code changes. The team already uses OpenRouter in the course.

## Decision

All chat and embedding calls go through OpenRouter's OpenAI-compatible API, created only in `app/core/llm.py`. Two tiers are configured by env: `MODEL_FAST` and `MODEL_STRONG`.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Direct provider SDKs | One integration per provider; switching costs code changes |
| Self-hosted models | GPU cost and ops time not justified for a 6-day build |

## Consequences

- Switching models is a config change; prompt versions and Langfuse traces show the effect.
- One extra hop and dependency on OpenRouter's uptime; `max_retries=3` and node retry policies absorb transient failures.
- Tests use `EMBEDDINGS_PROVIDER=fake` and never call the API.
