# Agent graph

> **Planned** — built on Day 2–3. This page is the design; it will be updated to match the code.

The main pipeline is one LangGraph `StateGraph` per job (`thread_id` stored on `jobs`). Routing between nodes is plain code; LLMs work *inside* nodes ([ADR 0006](../adr/0006-deterministic-pipeline-routing.md)).

```mermaid
flowchart LR
    START((start)) --> rubric[Rubric agent<br/>JD → weighted criteria]
    rubric --> ar{{interrupt:<br/>approve rubric}}
    ar -->|Send per candidate| screen[Screening xN<br/>retrieve + score + cite]
    screen --> enrich[GitHub enrichment]
    enrich --> critic[Critic<br/>verify every quote]
    critic -->|missing evidence, retries < 2| screen
    critic -->|ok or retries exhausted| shortlist[Rank + shortlist<br/>weighted score in code]
    shortlist --> as{{interrupt:<br/>approve shortlist}}
    as --> interview[Interview agent<br/>questions + drafts]
    interview --> ao{{interrupt:<br/>approve outreach}}
    ao --> send[Send email + .ics<br/>guarded tools]
    send --> END((end))
```

## State

```python
class PipelineState(TypedDict):
    job_id: str
    rubric: Rubric | None
    candidate_ids: list[str]
    evaluations: Annotated[list[Evaluation], operator.add]  # merged from parallel branches
    retry_counts: dict[str, int]
    shortlist: list[str]
```

## Reliability rules

| Concern | Mechanism |
| --- | --- |
| Crash mid-run | `AsyncPostgresSaver` checkpoints after every node; restart resumes from the last one |
| Flaky LLM / API | `RetryPolicy(max_attempts=3)` on LLM and tool nodes; `tenacity` inside tools |
| Repeated node execution | Evaluations upsert on `(candidate_id, criterion)` |
| Retries exhausted | Candidate moves to `needs_review`; the job continues |
| Human decisions | `interrupt()` stores the request; API resumes with `Command(resume=decision)` |
| Side effects | Tools refuse to run without an approved `approvals` row |
