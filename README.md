# HireLoop

**Your hiring pipeline as a durable agent.** It runs for days, pauses for you at every decision, and never gives a score it can't cite.

Built for **AgentForge 2026** (Coding Shuttle AI Engineering cohort), Theme 01: AI-Powered Talent & Workforce Platforms.

> **Status:** Day 1 of 6 — ingestion, blind redaction and hybrid search are working and tested. Agents, approvals and UI land next. See the [roadmap](docs/roadmap.md).

## What it does

A recruiter drops in a job description and a pile of resumes. A team of LangGraph agents builds a weighted rubric, screens every candidate in parallel, checks their public GitHub work, and drafts interview kits and invites. The graph pauses for the recruiter before any decision or outbound email.

| Differentiator | How |
| --- | --- |
| Evidence-cited scoring | Every score links to the resume chunk it came from; a critic agent rejects scores without evidence |
| Blind screening + bias test | Names, gender, age and colleges are removed before any model call; a test proves a name/gender swap gives identical model input |
| Crash-proof pipeline | LangGraph checkpoints in Postgres; kill the server mid-run and it resumes |
| Human approval on every side effect | Agents read freely; emails and invites wait in an approvals inbox |
| Prompt-injection defence | Hidden text in resumes is stripped and the candidate is flagged |

## Quick start

Prerequisites: [uv by Astral](https://docs.astral.sh/uv/) and Docker Desktop. uv installs Python 3.12 itself; no separate Python or pip needed.

```bash
cp .env.example .env            # add OPENROUTER_API_KEY (or set EMBEDDINGS_PROVIDER=fake)
docker compose up -d db         # Postgres 16 + pgvector
cd backend
uv sync
uv run alembic upgrade head
uv run hireloop seed            # demo job + 21 synthetic resumes
uv run hireloop search "kafka in production" -k 5
uv run python -m app.serve      # API on http://localhost:8000/docs
```

Full instructions, including Windows notes: [docs/guides/getting-started.md](docs/guides/getting-started.md).

## Architecture

```mermaid
flowchart TB
    UI[Next.js frontend] -->|REST + SSE| API[FastAPI]
    API -->|start / resume by thread_id| G
    subgraph G[LangGraph pipeline - checkpointed in Postgres]
        R[Rubric agent] --> S[Screening xN] --> C[Critic] --> SL[Shortlist] --> I[Interview agent]
    end
    G --> H1[search - hybrid RAG]
    G --> H2[structured_call - LLM helper]
    G --> H3[guarded_tool - retries + approvals]
    H1 --> PG[(Postgres + pgvector)]
    H2 --> OR[OpenRouter]
    H3 --> EXT[GitHub / Resend]
    G -. traces .-> LF[Langfuse]
```

Details: [docs/architecture/overview.md](docs/architecture/overview.md). Key decisions are recorded as [ADRs](docs/adr/README.md).

## Repository layout

```
hireloop/
├── backend/
│   ├── app/
│   │   ├── api/          # FastAPI routes + request/response schemas
│   │   ├── core/         # shared infrastructure: db, models, llm, logging, observability
│   │   ├── rag/          # parse → redact → chunk → embed → retrieve
│   │   ├── services/     # use cases shared by API, CLI and agents
│   │   ├── prompts/      # versioned prompt files
│   │   ├── config.py     # every setting, from env
│   │   ├── cli.py        # `hireloop seed | search`
│   │   └── main.py       # app factory
│   ├── migrations/       # Alembic
│   ├── scripts/          # sample data generator
│   └── tests/            # unit + integration (real Postgres)
├── data/samples/         # synthetic resumes + job description
├── docs/                 # architecture, ADRs, guides, roadmap
├── infra/                # database init scripts
├── docker-compose.yml
└── Makefile
```

## Tech stack

| Layer | Choice |
| --- | --- |
| Orchestration | LangGraph |
| API | FastAPI, SSE |
| Data | PostgreSQL 16 + pgvector, SQLAlchemy 2 (async), Alembic |
| LLM gateway | OpenRouter via `langchain-openai` |
| RAG | PyMuPDF, section-aware chunking, hybrid vector + full-text search with RRF |
| PII | maskflow (emails, phones) + rule-based redaction |
| Observability | Langfuse, structlog |
| Evals | pytest, Ragas (planned) |
| Frontend | Next.js, shadcn/ui, TanStack Query (planned) |

All open-source dependencies are pinned in [`backend/uv.lock`](backend/uv.lock).

## Documentation

| Doc | What's in it |
| --- | --- |
| [Getting started](docs/guides/getting-started.md) | Setup on macOS, Linux and Windows |
| [Development guide](docs/guides/development.md) | Workflow, tests, migrations, adding prompts |
| [Architecture overview](docs/architecture/overview.md) | Components, data flow, design principles |
| [RAG pipeline](docs/architecture/rag-pipeline.md) | Parsing, redaction, chunking, retrieval |
| [Data model](docs/architecture/data-model.md) | Tables and why they exist |
| [Agent graph](docs/architecture/agent-graph.md) | Nodes, interrupts, retries |
| [Security](docs/security.md) | PII, prompt injection, secrets, authorization |
| [Evaluation](docs/guides/evaluation.md) | Metrics and how to run them |
| [ADRs](docs/adr/README.md) | Why we chose what we chose |
| [Roadmap](docs/roadmap.md) | Build plan and status |
