# 0006. Code-defined routing for the pipeline; LLMs work inside nodes

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

Multi-agent systems often use an LLM supervisor to pick the next agent. Our pipeline's order is known in advance (rubric → screen → critic → shortlist → interview → send).

## Decision

Edges are plain Python (`add_edge`, `add_conditional_edges` with deterministic functions). LLMs are called inside nodes for judgment: building the rubric, scoring, critiquing, drafting. An LLM supervisor is used only in the recruiter copilot chat (stretch), where the route really is open-ended.

## Alternatives considered

| Option | Why not |
| --- | --- |
| LLM supervisor for the whole pipeline | Extra tokens per step, non-deterministic routing, harder to test and to reason about after a crash |
| Swarm / handoff agents | Same issues; suited to open conversations, not a fixed process |

## Consequences

- Routing is unit-testable without model calls.
- Cheaper and more predictable runs.
- New steps require a code change, which is acceptable for a defined business process.
