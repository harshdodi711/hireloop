"""Developer commands: `uv run hireloop --help`."""

from pathlib import Path

import typer

from app.config import get_settings
from app.core.db import run_async, session_scope
from app.core.logging import configure_logging
from app.rag.retrieve import search as hybrid_search
from app.services import jobs as svc

app = typer.Typer(no_args_is_help=True, add_completion=False)


@app.callback()
def _setup() -> None:
    configure_logging()


@app.command()
def seed(
    job_file: Path = typer.Option(None, help="Job description (markdown, first line = title)"),
    resumes: Path = typer.Option(None, help="Folder of PDF resumes"),
) -> None:
    """Create the demo job and ingest the sample resumes."""
    samples = get_settings().samples_dir
    job_file = job_file or samples / "jobs" / "backend_engineer.md"
    resumes = resumes or samples / "resumes"

    async def _run() -> None:
        title, _, description = job_file.read_text(encoding="utf-8").partition("\n")
        async with session_scope() as session:
            job = await svc.create_job(
                session, title=title.lstrip("# ").strip(), description=description.strip()
            )
            results, errors = await svc.ingest_folder(session, job.id, resumes)
        typer.echo(f"job_id={job.id}")
        typer.echo(f"ingested={len(results)} chunks={sum(r.chunks for r in results)}")
        flagged = [r for r in results if r.flags]
        for r in flagged:
            typer.echo(f"  flagged candidate {r.candidate_id}: {', '.join(r.flags)}")
        for e in errors:
            typer.echo(f"  error {e['filename']}: {e['error']}", err=True)

    run_async(_run())


@app.command()
def search(
    query: str,
    job_id: str = typer.Option(None, help="Limit to one job"),
    k: int = typer.Option(5, "--k", "-k", help="Number of results"),
) -> None:
    """Hybrid search over ingested resumes, with citations."""
    import uuid

    async def _run() -> None:
        async with session_scope() as session:
            hits = await hybrid_search(
                session, query, job_id=uuid.UUID(job_id) if job_id else None, k=k
            )
        for i, h in enumerate(hits, start=1):
            preview = " ".join(h.text.split())[:160]
            typer.echo(
                f"{i}. [{h.section} p.{h.page}] score={h.score} "
                f"(vector #{h.vector_rank}, keyword #{h.keyword_rank})\n"
                f"   candidate={h.candidate_id} chunk={h.chunk_id}\n   {preview}"
            )

    run_async(_run())


if __name__ == "__main__":
    app()
