# Getting started

## Prerequisites

| Tool | Version | Install |
| --- | --- | --- |
| Python | 3.12+ | uv installs it for you |
| uv | latest | `pip install uv` or see [docs.astral.sh/uv](https://docs.astral.sh/uv/) |
| Docker Desktop | latest | For Postgres + pgvector |
| OpenRouter API key | — | [openrouter.ai/keys](https://openrouter.ai/keys) (optional for offline dev) |

## 1. Configure

```bash
cp .env.example .env
```

Set `OPENROUTER_API_KEY`. To work offline without any API calls, set `EMBEDDINGS_PROVIDER=fake` (search still works, but without real semantics).

## 2. Start the database

```bash
docker compose up -d db
```

This starts Postgres 16 with pgvector on port 5432 and creates two databases: `hireloop` and `hireloop_test`.

## 3. Install and migrate

```bash
cd backend
uv sync
uv run alembic upgrade head
```

## 4. Load demo data and try search

```bash
uv run hireloop seed
uv run hireloop search "exactly-once Kafka" -k 5
```

Expected: `ingested=21`, one candidate flagged `hidden_text_removed` (the prompt-injection sample), and search results with section, page and both retriever ranks.

## 5. Run the API

```bash
uv run python -m app.serve
```

Open http://localhost:8000/docs for the interactive API.

## 6. Run the tests

```bash
uv run pytest              # unit + integration (needs the database)
uv run pytest tests/unit   # no database needed
```

## Windows notes

- **Always start the API with `python -m app.serve`, not `uvicorn` directly.** psycopg's async driver needs a selector event loop, which Windows does not use by default. `app.serve` and the CLI handle this for you.
- `make` is not installed on Windows by default. Every Makefile target is one command; run it directly (see [`Makefile`](../../Makefile)).
- Use PowerShell: `Copy-Item .env.example .env` instead of `cp`.
- If port 5432 is taken by a local Postgres install, stop that service or change the port in `docker-compose.yml` and `DATABASE_URL`.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `connection refused` on 5432 | `docker compose up -d db`, wait for it to be healthy (`docker compose ps`) |
| `type "vector" does not exist` | Run migrations: `uv run alembic upgrade head` (it creates the extension) |
| Integration tests are skipped | `hireloop_test` database missing: recreate the volume with `docker compose down -v && docker compose up -d db` |
| `401` from OpenRouter | Check `OPENROUTER_API_KEY` in `.env` |
