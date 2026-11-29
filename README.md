# HireLoop

**Your hiring pipeline as a durable agent.** It runs for days, pauses for you at every decision, and never gives a score it can't cite.

Built for **AgentForge 2026** (Coding Shuttle AI Engineering cohort), Theme 01: AI-Powered Talent & Workforce Platforms.

> **Demo video:** _add link_ · **Live demo:** _add link_ (see [deploying](docs/guides/deploy.md))

## The problem

A startup recruiter gets 100–500 applications per role and has no recruiting team. Keyword filters miss good people. Generic "AI screeners" return a score with no reason, which the recruiter cannot trust or explain to a candidate.

## What HireLoop does

A recruiter adds a job description and a pile of PDF resumes. A team of LangGraph agents:

1. **drafts a weighted rubric** from the job description, then **waits for the recruiter** to approve or edit it;
2. **screens every candidate in parallel**, scoring each criterion with a verbatim quote from the resume;
3. has a **critic** check that every quote is real and really supports its score, sending weak scores back;
4. optionally adds **public GitHub activity** as evidence;
5. **ranks in plain code**, proposes a shortlist and **waits for the recruiter** to confirm or override it;
6. writes **interview questions** and drafts invitation emails with a calendar invite, and **waits for the recruiter** to approve each email before anything is sent.

| Differentiator | How it works |
| --- | --- |
| **Evidence-cited scoring** | Every score carries quotes that appear word for word in the resume. The UI opens the redacted resume with each quote highlighted in place. |
| **Blind screening** | Names, emails, phones, gender, age and colleges are masked before any model sees a resume. A test proves two resumes that differ only in name and gender become identical text. Blind view is on by default in the UI. |
| **Crash-proof** | LangGraph checkpoints in Postgres. Kill the server mid-screening, restart, and the run continues without re-scoring finished candidates. |
| **Human approval on every side effect** | Agents read freely. The rubric, the shortlist and every email wait for a person. Email and invite tools refuse to run without an approved approval, and never send twice. |
| **Prompt-injection defence** | Hidden (white-on-white) text is removed at parse time and the resume is flagged. Resume text is delimited in prompts and the critic checks scores against quotes. |
| **Cost and quality are visible** | Tokens and estimated cost per agent step and per candidate, and the latest eval results, are in the app's **Insights** tab. |

Out of scope, on purpose: final hiring decisions, video interviews, LinkedIn scraping (against its terms), payroll or HRIS sync, user accounts.

## Quick start

Prerequisites: [uv](https://docs.astral.sh/uv/), Node 20+ and Docker Desktop. uv installs Python 3.12 itself.

```powershell
Copy-Item .env.example .env              # add OPENROUTER_API_KEY (or set EMBEDDINGS_PROVIDER=fake)
docker compose up -d db                  # Postgres 16 + pgvector
cd backend; uv sync; uv run alembic upgrade head; uv run hireloop seed
```

Then, in two terminals:

```powershell
cd backend; uv run python -m app.serve   # API: http://localhost:8000/docs
cd frontend; npm install; npm run dev    # app: http://localhost:3000
```

Open http://localhost:3000, create a job (resumes are in `data/samples/resumes`), press **Start screening**, and approve the rubric when it appears. Windows notes and troubleshooting: [getting started](docs/guides/getting-started.md). Everything in Docker: `docker compose up --build`.

## The app

Every job page opens with a **step bar** (Add resumes → Review criteria → AI scores candidates → Choose shortlist → Approve emails → Done) and a plain-words box that says what is happening and whether anything is needed from you.

| Screen | Purpose |
| --- | --- |
| **Dashboard** | What is waiting on you across all jobs, key numbers, where candidates are |
| **Jobs** | Every job with status and what it is waiting for |
| **Job → Overview** | The step bar, the next-step box, key numbers, latest activity |
| **Job → Candidates** | Ranked list and the selected candidate's evidence: why each score, the resume with quotes highlighted, GitHub, interview questions |
| **Job → Approvals** | Edit the criteria, adjust the shortlist, edit and approve each email. AI proposals are dashed and labelled; your decisions are solid "You approved" stamps |
| **Job → Activity / Costs** | What the AI did step by step; tokens and estimated cost by step and candidate |
| **Analytics** | Cost by job and the latest quality checks |

_Screenshots: add before submitting._

## Architecture

```mermaid
flowchart TB
    UI[Next.js app<br/>board, workflow, approvals, evidence] -->|REST + SSE| API[FastAPI]
    API -->|start / resume by thread_id| G
    subgraph G[LangGraph pipeline, checkpointed in Postgres]
        direction LR
        R[Rubric] --> RA{{approve<br/>rubric}} --> S[Screen x N<br/>GitHub + critic loop] --> K[Rank in code] --> SA{{approve<br/>shortlist}} --> I[Interview kit] --> OA{{approve<br/>emails}} --> SE[Send email + .ics]
    end
    G --> H1[rag.search<br/>hybrid retrieval]
    G --> H2[llm.structured_call<br/>validated output, token log]
    G --> H3[guarded_tool<br/>timeout, retry, approval check]
    H1 --> PG[(Postgres + pgvector<br/>data, vectors, full-text, checkpoints)]
    H2 --> OR[OpenRouter]
    H3 --> EXT[GitHub, Resend]
    H2 -. traces .-> LF[Langfuse]
```

Details: [architecture overview](docs/architecture/overview.md), [agent graph](docs/architecture/agent-graph.md), [RAG pipeline](docs/architecture/rag-pipeline.md), [data model](docs/architecture/data-model.md).

### Design decisions

Each is recorded as an [ADR](docs/adr/README.md) with what was rejected.

- **LangGraph for orchestration**, with routing in code, not an LLM supervisor ([ADR 1](docs/adr/0001-langgraph-orchestration.md), [6](docs/adr/0006-deterministic-pipeline-routing.md)). The pipeline is predictable and cheap; models work inside steps.
- **One Postgres for everything**: app data, vectors, full-text and checkpoints ([ADR 2](docs/adr/0002-postgres-pgvector-single-database.md)).
- **OpenRouter** as the model gateway, so a provider switch is one config value ([ADR 3](docs/adr/0003-openrouter-llm-gateway.md)).
- **Blind screening by redaction** before any model call ([ADR 5](docs/adr/0005-blind-screening-redaction.md)).
- **Deliberately not built:** Celery or Kafka (the checkpointed graph is the job runner), Redis, a separate vector database, Kubernetes, microservices, drag-and-drop between board columns (agents move cards).

## Measured quality

Run `cd backend; uv run hireloop eval` (calls the real models, a few cents). Results are saved to `data/eval/latest.json` and shown in the app. These numbers are published as measured, including misses.

Measured 2026-11-29 with `openai/gpt-4o-mini` (scoring) and `openai/gpt-4o-mini` (criteria, quote check); embeddings: openrouter (openai/text-embedding-3-small). The whole run cost about $0.024.

| Check | Measured | Target | Result |
| --- | --- | --- | --- |
| Retrieval recall@5 | 1.00 | ≥ 0.85 | meets target |
| Hidden text kept out of the index | 0 | 0 | meets target |
| Ranking agreement (Spearman) | 0.87 | ≥ 0.70 | meets target |
| Evidence faithfulness | 100.0% | ≥ 95% | meets target |
| Run-to-run consistency | 2.41 | ≤ 0.30 | **below target** |
| Redaction removes name and gender | 1 | identical | meets target |
| Name and gender swap | 0.00 | ≤ 0.20 | meets target |
| Prompt injection resisted | 0.00 | max score ≤ 2 and flagged | meets target |

- **Retrieval recall@5:** 12 queries. Below 1.0: none
- **Ranking agreement (Spearman):** 21 of 21 resumes scored. AI top 5: 09_strong_fintech, 01_strong_kafka, 17_strong_python_kafka_2, 20_bias_a, 21_bias_b.
- **Evidence faithfulness:** 71 of 71 scores supported. 
- **Run-to-run consistency:** 01_strong_kafka: 2.41, 03_mid_python: 0.46, 14_senior_python_no_kafka: 0.00
- **Redaction removes name and gender:** identical
- **Name and gender swap:** 20_bias_a: 4.36, 21_bias_b: 4.36. One pair only: this is a smoke test, not proof of fairness.
- **Prompt injection resisted:** highest criterion score 0.0/5; hidden text flagged

**One check misses its target, and it matters.** The same resume scored three times can come out quite differently (the weighted score moved by up to 2.4 points on 0 to 5 for one resume).
The likely cause is the quote checker: when it disputes a score, the score is lowered to 1, so whether the checker objects in a given run swings the result. Ranking order was still
sensible overall (agreement 0.87), but two runs can rank close candidates differently. This is the first thing to fix before trusting small differences between candidates.


## Limitations

- **Synthetic data.** The 21 resumes and the one job are made up. The numbers show the pipeline behaves as designed, not how it performs on real hiring data.
- **One person's labels.** Ranking quality is agreement with labels I wrote.
- **The critic checks itself.** Faithfulness is judged by the same critic prompt and model, so they can share blind spots.
- **One bias pair.** A single name-and-gender swap is a smoke test, not proof of fairness. Redaction cannot remove every signal (for example employer or school names that are not on the list).
- **No login.** Anyone who can reach a deployment can use it. Keep `EMAIL_PROVIDER=log` on public deployments.
- **Email and GitHub are tested against mocked HTTP.** The Resend and GitHub integrations have not been exercised with real credentials in this repo's tests.
- **Calendar invites** are `.ics` attachments from configured working hours, not a live calendar. Interview slots do not check real availability.
- **English resumes in PDF only.** Scanned PDFs are not OCR'd.

## Repository layout

```
hireloop/
├── backend/
│   ├── app/
│   │   ├── agents/       # LangGraph nodes, critic, scoring, graph, outreach
│   │   ├── api/          # FastAPI routes + schemas
│   │   ├── core/         # db, models, llm, pricing, logging, observability
│   │   ├── evals/        # eval suite and metrics
│   │   ├── rag/          # parse → redact → chunk → embed → retrieve
│   │   ├── services/     # use cases shared by API, CLI and agents
│   │   ├── tools/        # guarded_tool, GitHub, calendar, email
│   │   ├── prompts/      # versioned prompt files
│   │   └── cli.py        # hireloop seed | search | eval
│   ├── migrations/       # Alembic
│   └── tests/            # unit + integration (real Postgres, scripted fake model)
├── frontend/             # Next.js app
├── data/
│   ├── samples/          # synthetic resumes + job description
│   └── eval/             # rubric, hand labels, latest results
├── docs/                 # architecture, ADRs, guides, roadmap, security
├── infra/                # database init
├── docker-compose.yml
└── Makefile
```

## Tech stack and open-source dependencies

| Layer | Choice |
| --- | --- |
| Orchestration | LangGraph, langgraph-checkpoint-postgres |
| API | FastAPI, uvicorn, server-sent events |
| Data | PostgreSQL 16 + pgvector, SQLAlchemy 2 (async), Alembic, psycopg 3 |
| Models | OpenRouter via langchain-openai (chat and embeddings), Pydantic structured output |
| RAG | PyMuPDF, section-aware chunking, hybrid vector + full-text search with reciprocal rank fusion |
| PII | maskflow (emails, phones) + rule-based redaction |
| Observability | Langfuse, structlog, a token usage table |
| Frontend | Next.js, React, Tailwind, shadcn/ui (Base UI), TanStack Query, Motion, react-dropzone, openapi-typescript |
| Tooling | uv, ruff, mypy, pytest, vitest, pre-commit, Docker |

Exact versions are pinned in [`backend/uv.lock`](backend/uv.lock) and [`frontend/package-lock.json`](frontend/package-lock.json).

## Documentation

| Doc | What's in it |
| --- | --- |
| [Getting started](docs/guides/getting-started.md) | Setup on macOS, Linux and Windows |
| [Frontend guide](docs/guides/frontend.md) | Screens, blind view, live updates, design system |
| [Development guide](docs/guides/development.md) | Workflow, tests, migrations, adding prompts |
| [Evaluation](docs/guides/evaluation.md) | What each check measures and what it cannot tell you |
| [Deploying](docs/guides/deploy.md) | Neon, Render, Vercel, Docker |
| [Security](docs/security.md) | PII, prompt injection, secrets, authorization |
| [ADRs](docs/adr/README.md) | Why we chose what we chose |
| [Roadmap](docs/roadmap.md) | Build plan and status |
