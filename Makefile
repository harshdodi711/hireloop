# Run from the repo root. On Windows without make, copy the command after each target.
.PHONY: setup db migrate samples seed dev web test test-unit lint fmt typecheck gen-api eval test-web

setup:      ## install backend deps
	cd backend && uv sync

db:         ## start Postgres + pgvector
	docker compose up -d db

migrate:    ## apply database migrations
	cd backend && uv run alembic upgrade head

samples:    ## regenerate synthetic resumes
	cd backend && uv run python scripts/generate_samples.py

seed:       ## create demo job + ingest sample resumes
	cd backend && uv run hireloop seed

dev:        ## run the API on :8000
	cd backend && uv run python -m app.serve

test:       ## all tests (needs `make db`)
	cd backend && uv run pytest

test-unit:  ## unit tests only, no database
	cd backend && uv run pytest tests/unit

lint:
	cd backend && uv run ruff check . && uv run ruff format --check .

fmt:
	cd backend && uv run ruff check --fix . && uv run ruff format .

typecheck:
	cd backend && uv run mypy app

web:        ## run the web app on :3000
	cd frontend && npm run dev

gen-api:    ## regenerate frontend API types from the backend schema
	cd frontend && npm run gen:api

eval:       ## measure ranking, faithfulness, retrieval, consistency, bias, injection (calls the models)
	cd backend && uv run hireloop eval

test-web:   ## frontend unit tests
	cd frontend && npm run test
