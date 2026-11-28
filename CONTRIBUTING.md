# Contributing

1. Read [docs/guides/getting-started.md](docs/guides/getting-started.md) and [docs/guides/development.md](docs/guides/development.md).
2. Branch from `main`: `feat/<short-name>`.
3. Before pushing: `make lint typecheck test` (or the commands in the Makefile).
4. Update docs in the same PR. A design change needs an ADR ([template](docs/adr/template.md)).
5. Use conventional commit messages (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`).
