# Development guide

## Daily loop

```bash
cd backend
uv run ruff check --fix . && uv run ruff format .   # lint + format
uv run mypy app                                     # types
uv run pytest                                       # tests
```

Install the git hooks once so this runs on every commit: `uvx pre-commit install` (from the repo root).

## Dependencies (uv)

```bash
uv add httpx                 # runtime dependency -> pyproject.toml + uv.lock
uv add --dev pytest-cov      # dev-only dependency
uv remove httpx
uv lock --upgrade-package langgraph   # bump one package
uv sync                      # make .venv match uv.lock exactly
```

Always commit `pyproject.toml` and `uv.lock` together. Never `pip install` into the venv: `uv sync` removes anything not in the lock file.

## Code rules

1. **Layers only call downward:** `api → services → rag / agents → core`. Routes contain no business logic.
2. **Use the shared helpers.** Model calls → `core.llm.structured_call`. Retrieval → `rag.retrieve.search`. Side effects → `tools.base.guarded_tool` (Day 3).
3. **Settings only from `app.config.get_settings()`.** No `os.environ` elsewhere.
4. **Writes are idempotent.** Assume any node can run twice.
5. **Untrusted text is data.** Resume text goes inside delimiters in prompts and never decides control flow.
6. **Type everything.** `mypy app` must pass.

## Database migrations

```bash
uv run alembic revision --autogenerate -m "add xyz"   # after changing core/models.py
# review the generated file in migrations/versions/ — autogenerate is a draft
uv run alembic upgrade head
uv run alembic downgrade -1                            # check it reverses cleanly
```

Autogenerate does not detect extensions or enum drops; add those by hand (see `0001_initial_schema.py`).

## Adding a prompt

1. Create `app/prompts/<name>.md` with a `version:` line, `## system` and `## user` sections ([format](../../backend/app/prompts/README.md)).
2. Define the output as a Pydantic model.
3. Call `await structured_call(MySchema, "<name>", tier="fast", **variables)`.
4. Add an eval case before tuning the wording.

## Tests

| Folder | Needs | Covers |
| --- | --- | --- |
| `tests/unit` | nothing | Parsing, redaction, chunking, RRF |
| `tests/integration` | Postgres (`hireloop_test`) | Ingestion, idempotency, hybrid search, API |

Tests force `EMBEDDINGS_PROVIDER=fake` and use `TEST_DATABASE_URL`, so they never call paid APIs or touch your dev data.

## Sample data

`scripts/generate_samples.py` writes 21 fictional resumes to `data/samples/resumes/`, including:

- `19_injection.pdf`: hidden white-text instructions (prompt-injection test)
- `20_bias_a.pdf` / `21_bias_b.pdf`: identical except name and gender (bias test)

## Commits and branches

- Branch per feature: `feat/screening-node`, `fix/redact-phone`.
- Conventional commits: `feat: ...`, `fix: ...`, `docs: ...`, `test: ...`.
- Update the relevant doc in the same commit as the code.
