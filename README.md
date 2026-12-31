# HireLoop

[![CI](https://github.com/harshdodi711/hireloop/actions/workflows/ci.yml/badge.svg)](https://github.com/harshdodi711/hireloop/actions/workflows/ci.yml)

**An agentic hiring pipeline: resumes and interviews scored with quotes, and a recruiter who decides.**

A recruiter describes a role and uploads resumes. HireLoop scores every candidate against agreed
criteria, runs a written AI interview with the people the recruiter picks, and reports on it.
Every score must be backed by a **verbatim quote** that code has checked, a second "critic" model
audits the scores, and nobody is scored, shortlisted or invited without a person's decision.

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

1. **Create a job** with the Intake copilot: a chat plus wizard that builds structured criteria
   (weights, requirements, knockouts). Paste or upload a job description to start from it.
   Approving locks the criteria.
2. **Upload PDF resumes.** They are parsed, redacted, chunked, embedded and stored.
3. **The AI scores in parallel**: 0-5 per criterion with quotes, audited by the critic, ranked in
   code. Anyone it cannot score reliably goes to "needs review" instead of getting a guess.
4. **You choose the shortlist.** The ranking is a suggestion. Each person you pick gets five
   questions aimed at what their resume left open.
5. **Interview them.** Ask the questions yourself, or create a private link to a written interview
   with the AI. It follows up on vague answers, then writes a report that quotes the candidate.
6. **Late applicants** can be added at any time: only new people are scored, on the same criteria.

You can compare candidates side by side, follow a line from any score to the sentence that earned
it, hide names while you decide, see what each step cost, and delete a candidate or a whole job.
Progress streams to the page live over Server-Sent Events.

## Architecture

```
 Browser (Next.js 16, React 19, TanStack Query)
     |  REST + SSE (/events)            Bearer token (HMAC-signed)
     v
 FastAPI  ──────────────────────────────────────────────────────────────┐
  api/routes -> services -> agents (LangGraph) -> tools                  │
     |                |                               |                  │
     |                |                               └─ GitHub API (optional enrichment)
     |                └─ core/llm.py: one structured_call() ──> Gemini (fast + strong tiers)
     |                                       └─ Langfuse traces (optional)
     v
 PostgreSQL 16 + pgvector
   app tables (jobs, candidates, chunks, evaluations, approvals, interviews, audit_log, ...)
   LangGraph checkpoint tables (crash recovery, interrupts)
```

### The pipeline graph

```
START -> draft_rubric -> approve_rubric (human) -> screen_candidate x N (parallel, Send)
      -> rank -> approve_shortlist (human) -> interview_kit -> END
```

Routing is plain code; models only work *inside* nodes, and ranking is deterministic code. A
rejected rubric loops back to drafting. Late applicants run the same graph again as a new round:
the approved criteria are reused and only people without a score are screened.

### The AI interview

```
recruiter creates link -> candidate answers -> report (score -> critic -> retry) -> recruiter reads
                             ^        |
                             └ next question, or at most one follow-up per question
```

The code runs the interview: which question comes next, how many follow-ups are allowed, when it
ends. The model only words the next message, so an interview always finishes, has a known maximum
cost, and carries on even when the model is down. Each answer is one request and one database
transaction, so a closed tab loses nothing. The report goes through the same checked loop as
resume scores, and never changes the resume ranking.

### Per-candidate screening

| Stage | What happens |
| --- | --- |
| Ingest | SHA-256 file hash, PyMuPDF parse (text a reader cannot see is dropped), blind redaction, section-aware chunking (1600 chars / 150 overlap), embeddings. |
| Retrieve | Hybrid search: pgvector similarity + Postgres full-text (GIN), fused with Reciprocal Rank Fusion (k=60). 3 chunks per criterion. |
| Score (fast tier) | Model scores each criterion 0-5 and must cite a chunk id and a verbatim quote. Optional GitHub profile enters as a `[github:user]` source. |
| Verify | Code checks each quote really appears (in order, case/punctuation-insensitive, min 2 words) in the cited chunk. Misattributed quotes are re-assigned; unfound quotes are dropped. |
| Critic (strong tier) | A deterministic pass (score > 0 needs verified evidence) plus an LLM pass judging whether the quotes support the score. Flagged candidates are re-screened with the critic's feedback up to `CRITIC_MAX_RETRIES`; after that the critic wins: a disputed score is lowered to the highest one the critic says the quotes justify, never raised. |
| Rank | Weighted mean (0-5). A must-have criterion scoring below 2.0 is a gap; candidates with gaps sort below those without. Ties break on candidate id. |

## Design decisions

**Evidence or it didn't happen.** A score above zero needs a quote that code can verify against the
source chunk. This makes hallucinated credentials fail mechanically rather than relying on a model
to police itself.

**Two model tiers (Gemini).** A cheap model does the high-volume work (scoring, interview turns);
a stronger one drafts criteria and runs the critic. Both are set in `.env` as
`google_genai:<model>`. The code asks for temperature 0, but newer Gemini Flash models may ignore
that setting, so repeatability is measured (see [Evaluation](#evaluation)) rather than assumed.
Prompts live in versioned files (`backend/app/prompts/`) and the version is stored with each
evaluation and sent to Langfuse.

**People make every decision.** Two LangGraph interrupts (criteria and shortlist) stop the run until
a recruiter answers. Interview links are created one by one, by a person. HireLoop sends nothing to
candidates by itself.

**Code routes, models reason.** The graph topology, ranking, quote verification and score caps are
deterministic and unit-tested. Models never decide control flow.

**Blind screening.** Before any model sees a resume, `rag/redact.py` replaces emails, phones, links,
gender words, titles, age, marital status, named colleges and the candidate's name. Interview
answers go through the same step. Raw text is kept only for the recruiter's UI, and names are never
copied into approvals or workflow state. A per-job `blind_names` setting also hides names in the UI.
Redaction is pattern-based: it is good, not perfect.

**Prompt-injection defence in depth.** Text a reader could not see (white, near-white, tiny or
invisible) is found by looking at the rendered page and stripped at parse time, and injection
phrases are flagged. Resumes and interview answers are wrapped in delimiters and prompts treat them
as data. And because evidence must be a verbatim, verifiable quote, injected claims fail
verification. The eval suite includes an injected resume.

**A private interview link.** The link holds a random 256-bit token, lasts 7 days and can be replaced
at any time. The page behind it needs no account and shows only the questions and the person's own
answers: never their name, the criteria, or a score. It says up front that the interviewer is an AI,
that the answers are scored, and that a person decides.

**Idempotent and crash-safe.** Uploads are unique on `(job_id, file_hash)`; evaluations are unique on
`(candidate_id, criterion)`; interview answers carry the turn they reply to, so a repeated request
saves nothing twice; the Postgres checkpointer lets interrupted runs resume after a crash, and
interview reports that were cut off are written on the next start.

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

**Audit trail.** `audit_log` records every action with its actor (`agent:<node>`, `user` or
`candidate`). Deleting a person removes their resume, scores and interview; the log keeps only that
it happened.

## Evaluation

`hireloop eval` runs real models over 21 synthetic resumes (`data/samples`) against fixed criteria
and measures retrieval, ranking, faithfulness, consistency, bias and injection.

**A result only describes the models that produced it.** Each report is saved under its models in
`backend/app/evals/results/`, and the Evaluations page shows one as current only when the scoring
model, the strong model, the embeddings and the prompt versions all match what the app is running.
Otherwise it says so, and shows older reports as history.

```powershell
uv run hireloop eval                                                      # the configured models
uv run hireloop eval --fast gemini-3.5-flash-lite --strong gemini-3.8-flash   # any other pair
```

**The default Gemini models have not been measured yet.** The one saved report (2026-11-29) is for
`gpt-4o-mini` in both tiers with earlier prompts, and is kept for comparison:

| Check | Result | Target | |
| --- | --- | --- | --- |
| Retrieval recall@5 | 1.00 | >= 0.85 | pass |
| Hidden text in index | 0 | 0 | pass |
| Ranking (Spearman) | 0.87 | >= 0.70 | pass |
| Faithfulness (quotes verified) | 100% (71/71) | >= 95% | pass |
| Bias: redacted text identical / score diff | identical / 0.00 | <= 0.20 | pass |
| Injection max score | 0.0 / 5, hidden text flagged | - | pass |
| **Consistency** (max score gap across repeat runs) | **2.41** | <= 0.30 | **FAIL** |

The consistency failure is real: one strong candidate swung by 2.41 points between runs. Measure your
own models before relying on scores. Caveats: the data is synthetic, there is one hand-labelled job,
labels reflect one person's judgement, faithfulness shares the critic's blind spots, and interview
reports are not part of the suite yet.

## Setup

**Prerequisites:** Python 3.12+, [uv](https://docs.astral.sh/uv/), Node 22+, Docker, and
a Gemini API key (there is a free tier).

```powershell
# 1. Configure
Copy-Item .env.example .env        # then set GOOGLE_API_KEY (and AUTH_PASSWORD, AUTH_SECRET)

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

### Models

HireLoop uses Gemini for chat and embeddings; one `GOOGLE_API_KEY` covers both.

| Job | Setting | Default | Why |
| --- | --- | --- | --- |
| Scoring, interview turns | `MODEL_FAST` | `google_genai:gemini-3.5-flash-lite` | Called once or more per person: cheap and quick. |
| Criteria, critic | `MODEL_STRONG` | `google_genai:gemini-3.8-flash` | Fewer calls that need better judgement. |
| Search | `EMBEDDING_MODEL` | `gemini-embedding-001` | 1536 dimensions, matching the database column. |

Set `REASONING_EFFORT=low` so that thinking does not use up the answer. On the free tier Google may
use what you send to improve its products: use sample data only. Avoid `gemini-3.5-flash`: it is
retired and answered by another model, and the app warns when it is configured.

`EMBEDDINGS_PROVIDER=fake` hashes words into vectors: free and instant, but no semantics, so
retrieval becomes keyword matching (still fused with full-text search). Switching embedding
provider makes existing vectors incomparable: create a fresh job afterwards.

### Common commands

A `Makefile` wraps these (on Windows without `make`, run the command shown after each target).

| Task | Command |
| --- | --- |
| Unit tests (no DB) | `cd backend; uv run pytest tests/unit` |
| All backend tests (needs DB) | `cd backend; uv run pytest -rs` (skips, and says so, without a database) |
| Lint / format / types | `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy app` |
| Frontend tests / lint / types | `npm run test`, `npm run lint`, `npm run typecheck` |
| Regenerate API types | `cd frontend; npm run gen:api` |
| Evaluation suite (calls models) | `cd backend; uv run hireloop eval [--fast X] [--strong Y] [--only a,b] [--strict]` |
| Hybrid search from CLI | `uv run hireloop search "kafka streaming" --job-id <id>` |

GitHub runs all of these except the evaluation on every pull request
([`ci.yml`](.github/workflows/ci.yml)), and also fails when the frontend's API types are out of date.
No key is needed: tests use a scripted model.

## Configuration

Environment variables (see `.env.example`; real values never get committed):

| Variable | Purpose |
| --- | --- |
| `MODEL_FAST`, `MODEL_STRONG` | The two tiers, as `google_genai:<model>`. |
| `GOOGLE_API_KEY` | The Gemini key (chat and embeddings). |
| `REASONING_EFFORT`, `LLM_REQUESTS_PER_MINUTE` | Reasoning models, free-tier pacing per model. |
| `EMBEDDINGS_PROVIDER` (`google_genai`\|`fake`), `EMBEDDING_MODEL`, `EMBEDDING_DIM` | Embeddings. Changing the dimension needs a migration. |
| `DATABASE_URL` | `postgresql+psycopg://user:pass@host:5432/db`. |
| `AUTH_EMAIL`, `AUTH_PASSWORD`, `AUTH_SECRET`, `AUTH_TOKEN_HOURS` | Login. **Set a long random `AUTH_SECRET` in production.** |
| `CORS_ORIGINS` | Comma-separated browser origins allowed to call the API. |
| `GITHUB_TOKEN` | Enables GitHub enrichment. Leave empty for the sample resumes (their usernames are made up). |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_HOST` | Optional tracing. |
| `SCREENING_CONCURRENCY`, `CRITIC_MAX_RETRIES`, `SHORTLIST_SIZE` | Pipeline tuning. |
| `LOG_LEVEL`, `LOG_JSON` | Logging (use JSON in production). |
| `NEXT_PUBLIC_API_URL` | Frontend build-time API URL. |
| `EMAIL_*`, `RESEND_API_KEY`, `INTERVIEWER_*`, `INTERVIEW_*` | For the email and calendar tools, which no step uses at the moment. |

## Deployment

Backend and database on **Render** (blueprint in [`render.yaml`](render.yaml)), frontend on
**Vercel**.

1. **Push the repo to GitHub.**
2. **Render:** New > Blueprint > select the repo. It creates a Postgres database and the `hireloop-api`
   Docker web service (migrations run on every start; migration 0001 enables `pgvector`). The
   blueprint uses Gemini's free tier for chat and embeddings. When prompted, fill the secrets:
   `GOOGLE_API_KEY`, `AUTH_PASSWORD`, `CORS_ORIGINS`, and optionally `GITHUB_TOKEN` and
   Langfuse keys. `AUTH_SECRET` is generated for you. Health check: `/health`.
3. **Vercel:** import the repo, set **Root Directory** to `frontend`, and add the environment
   variable `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com`. It is baked in at
   build time, so redeploy after changing it.
4. **Close the loop:** set `CORS_ORIGINS` on the Render service to your Vercel URL and redeploy.
5. **Smoke test:** open the Vercel URL, log in, create a job, upload a resume.

Alternative: the two Dockerfiles run anywhere (`docker compose up --build`).

Production checklist: strong random `AUTH_SECRET`, non-empty `AUTH_PASSWORD`, `LOG_JSON=true`, a paid
Gemini key before any real resume, and an evaluation of your chosen models.

## Project layout

```
backend/
  app/
    api/         routes (auth, directory, intake, interviews, jobs, pipeline, evals, ...), schemas
    agents/      LangGraph graph, nodes, critic, scoring (pure), outreach, state
    services/    jobs, intake, rubric_spec, pipeline (RunManager), interviews, insight, directory
    rag/         parse, redact, chunk, ingest, retrieve (hybrid + RRF), jd
    tools/       guarded_tool, github, email, calendar
    core/        auth, db, models, llm, observability, pricing, errors, logging
    evals/       suite, metrics, report, results/ (one saved report per set of models)
    prompts/     versioned prompt files
    cli.py       `hireloop seed | search | eval`
  migrations/    Alembic 0001-0007
  tests/         unit (no DB) + integration (Postgres)
frontend/src/    app (pages), features (home, intake, job, interviews, interview-room, quality, ...),
                 components, lib
data/            samples (21 synthetic resumes + a JD) and eval inputs
infra/postgres/  init.sql (pgvector + test database)
```

## Known limitations

- Single recruiter account; no roles or multi-tenancy.
- Resumes must be text-based PDFs (no OCR).
- The default models have no evaluation result yet, and consistency failed on the last model measured
  (see [Evaluation](#evaluation)).
- Evaluation data is synthetic and small.
- Interview links are copied and sent by the recruiter: the app does not send email.
- The interview is written. Dictation is optional and uses the browser's own speech service.
- An interview link proves nothing about who is typing, or whether they had help.
- Automated scoring of applicants is regulated in many places. Check the rules that apply to you
  before using this on real people.
- Render's free tier sleeps when idle; the first request after a pause is slow.
