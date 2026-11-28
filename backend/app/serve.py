"""Run the API: `uv run python -m app.serve`.

Use this instead of calling `uvicorn` directly so Windows gets the selector event loop
that psycopg's async mode needs.
"""

import uvicorn

from app.core.db import run_async


def main(host: str = "0.0.0.0", port: int = 8000) -> None:
    server = uvicorn.Server(uvicorn.Config("app.main:app", host=host, port=port))
    run_async(server.serve())


if __name__ == "__main__":
    main()
