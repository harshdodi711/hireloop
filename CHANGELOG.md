# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Project scaffold: uv, FastAPI, SQLAlchemy 2 async, Alembic, Docker Compose (Postgres 16 + pgvector).
- Resume ingestion: PDF parsing with hidden-text removal, blind redaction (maskflow + rules), section-aware chunking, OpenRouter embeddings, idempotent storage.
- Hybrid search (pgvector + full-text, RRF) via API (`GET /search`) and CLI (`hireloop search`).
- Jobs API: create, list, upload resumes, list candidates.
- 21 synthetic resumes including prompt-injection and bias-pair fixtures.
- Unit and integration tests, ruff, mypy, pre-commit.
- Docs: architecture, data model, RAG pipeline, 6 ADRs, guides, security, roadmap.
- Pipeline graph (LangGraph): rubric draft, recruiter approval interrupt (approve / edit / reject with feedback), parallel per-candidate screening via `Send`, weighted ranking in code.
- Postgres checkpointer: a killed server resumes in-flight runs on startup; paused approvals survive restarts.
- Pipeline API: `POST /jobs/{id}/pipeline/start`, `GET /jobs/{id}/pipeline`, `POST /jobs/{id}/pipeline/decision`, `GET /jobs/{id}/ranking`.
- Evidence checks: a cited quote is kept only if it appears verbatim in the retrieved chunk.
- Screening limits: `SCREENING_CONCURRENCY` (default 4) and `MAX_OUTPUT_TOKENS` (default 2000) keep batches inside provider credit and rate limits.
- Critic: every score is checked for a verbatim quote, then judged by a stronger model; objections trigger a re-screen with the critic's reasons, and `needs_review` after `CRITIC_MAX_RETRIES`.
- GitHub enrichment (`get_github_profile`): cached 24 h, forks ignored, profile text is citable evidence. Runs only when `GITHUB_TOKEN` is set.
- Shortlist approval (confirm, override or reject), interview kit (5 questions per candidate) and outreach drafts with one interview slot each.
- Outreach approval per email (approve, edit, reject), then `.ics` invite and email sent via guarded tools. `EMAIL_PROVIDER=log` by default.
- `guarded_tool`: timeout, retries, audit log, approval check and send-once guarantee for side-effect tools.
- `GET /jobs/{id}/approvals` approvals inbox; `/pipeline/decision` now answers rubric, shortlist and outreach approvals.
- Web UI (`frontend/`): jobs list, new-job form with resume dropzone, job page with Board, Workflow and Approvals tabs, candidate evidence drawer with quotes highlighted in the redacted resume, blind view, light/dark theme.
- Live updates: `GET /jobs/{id}/events` (server-sent events) drives the board, workflow and activity feed.
- `GET /jobs/{id}/candidates/{id}` (scores, redacted resume chunks, GitHub profile, interview questions); job list now includes progress counts; `GET /ranking` is empty (not an error) before the rubric is approved.
- Fixed: candidate order was unstable when resumes were uploaded together, which made blind labels shift between refreshes.
- UI redesign for clarity: step bar and plain-words "next step" box on every job; Dashboard, Jobs, Approvals and Analytics pages; split Candidates view (ranked list + evidence); plain-language labels with hints; candidate names visible by default (switch is now "Hide names"); match shown as Strong/Good/Partial/Weak.
- `GET /overview` (dashboard and analytics data) and `waiting_on` on each job in `GET /jobs`.
- Critic: quote matching ignores punctuation, accepts `[bracketed]` ids and re-attributes a quote cited against the wrong chunk; when the screener never satisfies the critic, the critic lowers the disputed score (flag `critic_adjusted`) instead of discarding the candidate.
- Candidates that fail screening three times move to `needs_review`; the job continues.
