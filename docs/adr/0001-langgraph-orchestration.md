# 0001. Use LangGraph to orchestrate the hiring pipeline

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

The pipeline runs for hours or days, fans out over many candidates, and must pause for human approval three times. It must survive restarts. The hackathon also requires LangGraph.

## Decision

Model the pipeline as one LangGraph `StateGraph` per job, with `AsyncPostgresSaver` checkpoints, `Send` for per-candidate fan-out, and `interrupt()` for approvals.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Celery / task queue + hand-written state machine | Rebuilds checkpointing and resume ourselves; more infrastructure |
| Plain LangChain agents | No durable state or interrupts |
| Temporal | Strong durability but heavy to run and learn in 6 days |

## Consequences

- Checkpoints, resume and human-in-the-loop come from the framework.
- The graph is the job runner: no separate queue.
- Node functions must be idempotent because a resumed run can re-execute the interrupted node.
