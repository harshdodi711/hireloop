# HireLoop

**An agentic hiring pipeline: evidence-cited resume screening with a recruiter in the loop.**

A recruiter describes a role, uploads resumes, and HireLoop scores every candidate against a
rubric. Every score must be backed by a **verbatim quote** from the resume, a second "critic" model
audits the scores, and nothing consequential (the rubric, the shortlist, outgoing emails) happens
without an explicit human approval.

- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Design decisions](#design-decisions)
- [Evaluation](#evaluation)
- [Setup](#setup)
- [Configuration](#configuration)
- [Deployment](#deployment)
- [Project layout](#project-layout)
- [Known limitations](#known-limitations)

---

## How it works

1. **Log in** (single recruiter account).
2. **Create a job** with the Intake copilot: a chat plus wizard that builds a structured
   `JobRequisitionRubric` (criteria, weights, knockouts, controls). You can paste or upload a job
   description to seed it. Deploying locks the rubric as immutable v1.0.
3. **Upload PDF resumes.** They are parsed, redacted, chunked, embedded and stored.
4. **Start the pipeline** (a LangGraph run in the background). Three approval gates pause it:
   rubric, shortlist, outgoing emails.
5. Screening runs **in parallel**: each candidate is scored 0-5 per criterion with evidence quotes,
   audited by the critic, ranked, and the top N are shortlisted.
6. An **interview kit** and an **outreach email** (plus `.ics` invite) are drafted per shortlisted
   candidate. You approve them and they are sent.

Progress streams to the UI live over Server-Sent Events. Candidates the critic repeatedly rejects go
to `needs_review` instead of blocking the run.

## Architecture

```
 Browser (Next.js 16, React 19, TanStack Query)
     |  REST + SSE (/events)            Bearer token (HMAC-signed)
     v
 FastAPI  ──────────────────────────────────────────────────────────────┐
  api/routes -> services -> agents (LangGraph) -> tools                  │
     |                |                               |                  │
     |                |                               ├─ GitHub API (optional enrichment)
     |                |                               └─ Resend / log (email) + .ics
     |                └─ core/llm.py: one structured_call() ──> OpenRouter (fast + strong tiers)
     |                                       └─ Langfuse traces (optional)
     v
 PostgreSQL 16 + pgvector
   app tables (jobs, candidates, chunks, evaluations, approvals, audit_log, ...)
   LangGraph checkpoint tables (crash recovery, interrupts)
```

### The pipeline graph

```
START -> draft_rubric -> approve_rubric (human) -> screen_candidate x N (parallel, Send)
      -> rank -> approve_shortlist (human) -> interview_kit
      -> approve_outreach (human) -> send_outreach -> END
```

Routing is plain code; models only work *inside* nodes, and ranking is deterministic code. A
rejected rubric loops back to drafting.

### Per-candidate screening

| Stage | What happens |
| --- | --- |
| Ingest | SHA-256 file hash, PyMuPDF parse (hidden text dropped), blind redaction, section-aware chunking (1600 chars / 150 overlap), embeddings. |
| Retrieve | Hybrid search: pgvector similarity + Postgres full-text (GIN), fused with Reciprocal Rank Fusion (k=60). 3 chunks per criterion. |
| Score (fast tier) | Model scores each criterion 0-5 and must cite a chunk id and a verbatim quote. Optional GitHub profile enters as a `[github:user]` source. |
| Verify | Code checks each quote really appears (in order, case/punctuation-insensitive, min 2 words) in the cited chunk. Misattributed quotes are re-assigned; unfound quotes are dropped. |
| Critic (strong tier) | A deterministic pass (score > 0 needs verified evidence) plus an LLM pass judging whether the quotes support the score. Flagged candidates are re-screened with the critic's feedback up to `CRITIC_MAX_RETRIES`; after that the critic wins and scores are only ever lowered. |
| Rank | Weighted mean (0-5). A must-have criterion scoring below 2.0 is a gap; candidates with gaps sort below those without. Ties break on candidate id. |

## Design decisions

**Evidence or it didn't happen.** A score above zero needs a quote that code can verify against the
source chunk. This makes hallucinated credentials fail mechanically rather than relying on a model
to police itself.

**Two model tiers, any provider.** A cheap model does the high-volume screening; a stronger one
drafts rubrics and runs the critic. Temperature is 0 throughout. Models are LangChain
`provider:model` strings, so the same code runs on Gemini, Groq, a local Ollama model, or
OpenRouter (bare names) by changing `.env` only. Each provider is asked for JSON in the mode it
enforces reliably (Groq's schema mode rather than tool calls, which it rejects on a near miss).
Prompts live in versioned files (`backend/app/prompts/`) and the version is stored with each
evaluation and sent to Langfuse.

**Humans approve every side effect.** Three LangGraph interrupts (rubric, shortlist, outreach).
Side-effect tools refuse to run without an approved `approvals` row. The agent recommends, the
recruiter decides.

**Code routes, models reason.** The graph topology, ranking, quote verification and score caps are
deterministic and unit-tested. Models never decide control flow.

**Blind screening.** Before any model sees a resume, `rag/redact.py` replaces emails, phones, links,
gender words, titles, age, marital status, named colleges and the candidate's name. Raw text is kept
only for the recruiter's UI. A per-job `blind_names` setting also hides names in the UI. Recipient
emails are extracted locally by regex, never by a model.

**Prompt-injection defence in depth.** Hidden (white or tiny) text is stripped at parse time and
injection phrases are flagged; resumes are wrapped in delimiters and prompts treat them as data;
and because evidence must be a verbatim, verifiable quote, injected claims fail verification. The
eval suite includes an injected resume.

**Idempotent and crash-safe.** Uploads are unique on `(job_id, file_hash)`; evaluations are unique on
`(candidate_id, criterion)`; tools remember successful runs so a resumed graph never sends an email
twice; the Postgres checkpointer lets interrupted runs resume after a crash.

**Immutable rubric spec.** The rubric is a typed `JobRequisitionRubric` (weights, knockouts,
controls such as shortlist size, minimum score, missing-info policy `clarify|penalize`). It is
normalised, validated pre-flight, then compiled into flat criteria and locked at deploy. Intake
turns are stateless: the browser sends the current rubric plus the last 6 turns.

**Simple, stateless auth.** One recruiter from environment variables, HMAC-SHA256 signed tokens
(default 12h), no user table. An empty `AUTH_PASSWORD` disables login for tests and quick dev.
This is a deliberate scope choice, not multi-tenant auth.

**Usage tracking.** Every model call's input and output tokens are recorded per node, model,
job and candidate in `llm_usage`, so cost can be attributed whichever provider is used.

**Optional enrichment degrades gracefully.** GitHub data (public, non-fork repos, cached 24h) and
Langfuse only activate when keys are set; failures become "missing evidence", not crashes.

**Audit trail.** `audit_log` records every action with its actor (`agent:<node>` or `user`).

## Evaluation

`hireloop eval` runs the real models over 21 synthetic resumes (`data/samples`) against a fixed
rubric and measures retrieval, ranking, faithfulness, consistency, bias and injection. Results are
published whether they pass or fail (`data/eval/latest.json`, shown on the Analytics page).

Latest saved run (2026-11-29, `gpt-4o-mini` for both tiers, cost about $0.02):

| Check | Result | Target | |
| --- | --- | --- | --- |
| Retrieval recall@5 | 1.00 | >= 0.85 | pass |
| Hidden text in index | 0 | 0 | pass |
| Ranking (Spearman) | 0.87 | >= 0.70 | pass |
| Faithfulness (quotes verified) | 100% (71/71) | >= 95% | pass |
| Bias: redacted text identical / score diff | identical / 0.00 | <= 0.20 | pass |
| Injection max score | 0.0 / 5, hidden text flagged | - | pass |
| **Consistency** (max score gap across repeat runs) | **2.41** | <= 0.30 | **FAIL** |

The consistency failure is real and reported honestly: one strong candidate swung by 2.41 points
between runs on the small model. Mitigations are the critic and a stronger model tier; re-run
`hireloop eval` with your production models before relying on scores. Caveats: data is synthetic,
there is one hand-labelled job, labels reflect one person's judgement, and faithfulness shares the
critic's blind spots.

## Setup

**Prerequisites:** Python 3.12+, [uv](https://docs.astral.sh/uv/), Node 22+, Docker, and one model
provider (see [Choosing a model provider](#choosing-a-model-provider); Gemini and Groq are free,
Ollama runs locally).

```powershell
# 1. Configure
Copy-Item .env.example .env        # then pick a provider block, set AUTH_PASSWORD, AUTH_SECRET

# 2. Database (Postgres 16 + pgvector)
docker compose up -d db

# 3. Backend
cd backend
uv sync
uv run alembic upgrade head
uv run hireloop seed               # optional: demo job + 21 sample resumes
uv run python -m app.serve         # http://localhost:8000  (docs at /docs)

# 4. Frontend (new terminal)
cd frontend
npm install
npm run dev                        # http://localhost:3000
```

Or run everything in containers: `docker compose up --build` (db :5432, api :8000, web :3000).

For offline development set `EMBEDDINGS_PROVIDER=fake` (no embedding API calls) and leave
`AUTH_PASSWORD` empty.

### Choosing a model provider

Uncomment one block in `.env.example`. Only the key for the provider you use is needed.

| Provider | Cost | Chat models | Embeddings | Notes |
| --- | --- | --- | --- | --- |
| **Gemini** | Free tier | `google_genai:gemini-3.5-flash-lite` / `gemini-3.5-flash` (set `REASONING_EFFORT=low`) | `google_genai` (`gemini-embedding-001`, 1536 dims) | One key covers both. Free-tier inputs may be used by Google: sample data only. |
| **Groq** | Free tier | `groq:openai/gpt-oss-20b` / `-120b` | none: use `fake` or Gemini | ~8k tokens/min per model: set `LLM_REQUESTS_PER_MINUTE=2`, `SCREENING_CONCURRENCY=1`. |
| **Ollama** | Free, local | `ollama:qwen3:4b` (fits a 4 GB GPU) | `fake` | No key, no limits, but slower and less accurate; cannot serve a deployed app. |
| **OpenRouter** | Paid | `openai/gpt-4.1-mini` / `openai/gpt-4.1` | `openrouter` | The models the saved eval was tuned on. |

`EMBEDDINGS_PROVIDER=fake` hashes words into vectors: free and instant, but no semantics, so
retrieval becomes keyword matching (still fused with full-text search). Switching embedding
provider makes existing vectors incomparable: create a fresh job afterwards.

### Common commands

A `Makefile` wraps these (on Windows without `make`, run the command shown after each target).

| Task | Command |
| --- | --- |
| Unit tests (no DB) | `cd backend; uv run pytest tests/unit` |
| All backend tests (needs DB) | `cd backend; uv run pytest` |
| Lint / format / types | `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy app` |
| Frontend tests / lint / types | `npm run test`, `npm run lint`, `npx tsc --noEmit` |
| Regenerate API types | `cd frontend; npm run gen:api` |
| Evaluation suite (calls models) | `cd backend; uv run hireloop eval [--only a,b] [--strict]` |
| Hybrid search from CLI | `uv run hireloop search "kafka streaming" --job-id <id>` |

## Configuration

Environment variables (see `.env.example`; real values never get committed):

| Variable | Purpose |
| --- | --- |
| `MODEL_FAST`, `MODEL_STRONG` | The two tiers, as `provider:model` (`google_genai:`, `groq:`, `ollama:`) or a bare OpenRouter name. |
| `GOOGLE_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` | The key for whichever provider the models use. |
| `REASONING_EFFORT`, `LLM_REQUESTS_PER_MINUTE`, `OLLAMA_NUM_CTX` | Reasoning models, free-tier pacing per model, local context window. |
| `EMBEDDINGS_PROVIDER` (`openrouter`\|`google_genai`\|`fake`), `EMBEDDING_MODEL`, `EMBEDDING_DIM` | Embeddings. Changing the dimension needs a migration. |
| `DATABASE_URL` | `postgresql+psycopg://user:pass@host:5432/db`. |
| `AUTH_EMAIL`, `AUTH_PASSWORD`, `AUTH_SECRET`, `AUTH_TOKEN_HOURS` | Login. **Set a long random `AUTH_SECRET` in production.** |
| `CORS_ORIGINS` | Comma-separated browser origins allowed to call the API. |
| `EMAIL_PROVIDER` (`log`\|`resend`), `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REDIRECT_TO` | Outreach. `log` records without sending. |
| `INTERVIEWER_NAME`, `INTERVIEWER_EMAIL`, `INTERVIEW_*` | Invite details and working-hours slots. |
| `GITHUB_TOKEN` | Enables GitHub enrichment. Leave empty for the sample resumes (their usernames are made up). |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_HOST` | Optional tracing. |
| `SCREENING_CONCURRENCY`, `CRITIC_MAX_RETRIES`, `SHORTLIST_SIZE` | Pipeline tuning. |
| `LOG_LEVEL`, `LOG_JSON` | Logging (use JSON in production). |
| `NEXT_PUBLIC_API_URL` | Frontend build-time API URL. |

## Deployment

Backend and database on **Render** (blueprint in [`render.yaml`](render.yaml)), frontend on
**Vercel**.

1. **Push the repo to GitHub.**
2. **Render:** New > Blueprint > select the repo. It creates a Postgres database and the `hireloop-api`
   Docker web service (migrations run on every start; migration 0001 enables `pgvector`). The
   blueprint uses Gemini's free tier for chat and embeddings. When prompted, fill the secrets:
   `GOOGLE_API_KEY`, `AUTH_PASSWORD`, `CORS_ORIGINS`, and optionally `RESEND_API_KEY`,
   `GITHUB_TOKEN`, Langfuse keys. `AUTH_SECRET` is generated for you. Health check: `/health`.
   To use another provider, change `MODEL_*` / `EMBEDDINGS_PROVIDER` and add its key (Ollama needs
   a GPU host of its own and does not fit Render).
3. **Vercel:** import the repo, set **Root Directory** to `frontend`, and add the environment
   variable `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com`. It is baked in at
   build time, so redeploy after changing it.
4. **Close the loop:** set `CORS_ORIGINS` on the Render service to your Vercel URL and redeploy.
5. **Smoke test:** open the Vercel URL, log in, create a job, upload a resume.

Alternative: the two Dockerfiles run anywhere (`docker compose up --build`).

Production checklist: strong random `AUTH_SECRET`, non-empty `AUTH_PASSWORD`, `LOG_JSON=true`,
`EMAIL_PROVIDER=log` until a sending domain is verified, and re-run the eval on your chosen models.

## Project layout

```
backend/
  app/
    api/         routes (auth, intake, jobs, pipeline, search, evals, overview, health), schemas
    agents/      LangGraph graph, nodes, critic, scoring (pure), outreach, state
    services/    jobs, intake, rubric_spec, pipeline (RunManager), insight
    rag/         parse, redact, chunk, ingest, retrieve (hybrid + RRF), jd
    tools/       guarded_tool, github, email, calendar
    core/        auth, db, models, llm, observability, pricing, errors, logging
    evals/       suite, metrics, report
    prompts/     versioned prompt files
    cli.py       `hireloop seed | search | eval`
  migrations/    Alembic 0001-0005
  tests/         unit (no DB) + integration (Postgres)
frontend/src/    app (pages), features (intake, job, jobs, analytics, auth), components, lib
data/            samples (21 synthetic resumes + a JD) and eval inputs/results
infra/postgres/  init.sql (pgvector + test database)
```

## Known limitations

- Single recruiter account; no roles or multi-tenancy.
- Resumes must be text-based PDFs (no OCR).
- Consistency eval currently fails on the small model (see [Evaluation](#evaluation)).
- Evaluation data is synthetic and small.
- Render's free tier sleeps when idle; the first request after a pause is slow.
