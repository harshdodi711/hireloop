# Agent graph

> **Status:** built (Days 2–3). Everything below matches `backend/app/agents/`.

The main pipeline is one LangGraph `StateGraph` per job (`thread_id` stored on `jobs`). Routing between nodes is plain code; LLMs work *inside* nodes ([ADR 0006](../adr/0006-deterministic-pipeline-routing.md)). The recruiter approves three times: the rubric, the shortlist and the outgoing emails.

```mermaid
flowchart LR
    START((start)) --> rubric[draft_rubric<br/>JD → weighted criteria]
    rubric --> ar{{interrupt:<br/>approve rubric}}
    ar -->|rejected + feedback| rubric
    ar -->|Send per candidate| screen
    subgraph screen [screen_candidate x N, in parallel]
      direction TB
      gh[GitHub profile<br/>optional evidence] --> sc[Score + cite quotes]
      sc --> cr[Critic: quotes real?<br/>quotes support score?]
      cr -->|objects, retries < 2| sc
    end
    screen -->|retries exhausted| nr[needs_review]
    screen --> rank[rank<br/>weighted score in code]
    rank --> as{{interrupt:<br/>approve shortlist}}
    as -->|rejected| END((end))
    as --> kit[interview_kit<br/>questions + email drafts]
    kit --> ao{{interrupt:<br/>approve outreach}}
    ao --> send[send_outreach<br/>email + .ics via guarded tools]
    send --> END
```

The critic loop and GitHub lookup run *inside* each candidate's `screen_candidate` node rather than as separate graph nodes. A candidate is saved only after the critic passes, so a crash never leaves half-checked scores, and the parallel branches still meet at a single `rank` barrier.

### The critic

1. **Deterministic check:** every score above 0 needs at least one quote that appears verbatim in the chunk it cites (`normalise_screening`).
2. **Model check (strong tier):** does each quote justify its score, with a one-point margin?
3. Anything flagged goes back to the screener with the critic's reasons. After `CRITIC_MAX_RETRIES` (default 2) re-screens the candidate goes to `needs_review`.

### Outreach

`interview_kit` writes five questions per shortlisted candidate (three on weak spots, two on strengths) and drafts an invitation. The email model never sees the candidate's name: it writes `{{name}}`, which code fills in. The address is read from the original resume text locally. Each candidate gets a distinct interview slot. Every draft is a pending `outreach` approval; `send_outreach` only touches those the recruiter approved.

## State

See `backend/app/agents/state.py`. State holds plain dicts and ids (the checkpointer serialises it); parallel screening branches append to `screened` / `needs_review` through a reducer, and evaluations are written to Postgres.

## Running it

```text
POST /jobs/{id}/pipeline/start      -> drafts the rubric, pauses (status: waiting_approval)
GET  /jobs/{id}/pipeline            -> status, pending approval payload, progress counts
POST /jobs/{id}/pipeline/decision   -> answers whatever is pending (see below)
GET  /jobs/{id}/ranking             -> ranked candidates with scores and cited evidence
GET  /jobs/{id}/approvals           -> the approvals inbox: rubric, shortlist and email drafts
```

`pending_approval.kind` says what the decision applies to:

| kind | Decision body |
| --- | --- |
| `rubric` | `{"approved": true}`, optionally with edited `"criteria"`; or `{"approved": false, "feedback": "..."}` to redraft |
| `shortlist` | `{"approved": true}` accepts the suggestion; add `"candidate_ids": [...]` to override; `{"approved": false}` ends the run |
| `outreach` | `{"approved": true}` approves every draft; `"outreach": [{"approval_id", "approved", "subject?", "body?"}]` decides one by one and can edit the text |

Runs execute as background tasks. On server start, any job still `running` continues from its last checkpoint.

## Reliability rules

| Concern | Mechanism |
| --- | --- |
| Crash mid-run | `AsyncPostgresSaver` checkpoints after every node; restart resumes from the last one |
| Flaky LLM / API | `RetryPolicy(max_attempts=3)` on LLM and tool nodes; `tenacity` inside tools |
| Repeated node execution | Evaluations upsert on `(candidate_id, criterion)` |
| Retries exhausted | Candidate moves to `needs_review`; the job continues |
| Human decisions | `interrupt()` stores the request; API resumes with `Command(resume=decision)` |
| Side effects | Tools refuse to run without an approved `approvals` row |

## Tools

Every tool goes through `@guarded_tool` (`backend/app/tools/base.py`): timeout, retry with backoff for transient errors (429, 5xx, timeouts), structured logging and an audit row. A permanent error (4xx) is not retried. Either way the agent gets `ToolResult(ok=False, error=...)`, so a flaky API becomes missing evidence rather than a crashed job.

| Tool | Side effect | Notes |
| --- | --- | --- |
| `get_github_profile` | No | Needs `GITHUB_TOKEN`; skipped without one. Cached 24 h in Postgres; forks ignored; the profile text is citable as `[github:<user>]` |
| `find_free_slots` | No | Interviewer working hours from config, weekdays, no lunch hour |
| `draft_email` | No | LLM; writes `{{name}}` instead of a name |
| `create_invite` | **Yes** | Builds the `.ics` text |
| `send_email` | **Yes** | `EMAIL_PROVIDER=log` (default) records the email; `resend` sends it |

For tools with side effects the caller must pass an `approval_id`. The guard raises `NotAuthorizedError` unless that approval exists, has the right kind and is `approved`. A successful run is stored on the approval, so a retry or a resumed graph returns the stored result instead of sending a second email.
