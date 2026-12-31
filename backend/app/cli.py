"""Developer commands: `uv run hireloop --help`."""

import sys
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


def _with_provider(model: str | None) -> str | None:
    """Accept "gemini-3.8-flash" as well as "google_genai:gemini-3.8-flash"."""
    return model if model is None or ":" in model else f"google_genai:{model}"


@app.command("eval")
def run_evals(
    only: str = typer.Option(None, help="Comma-separated checks to run (default: all)"),
    fast: str = typer.Option(None, help="Scoring model to test instead of MODEL_FAST"),
    strong: str = typer.Option(None, help="Strong model to test instead of MODEL_STRONG"),
    no_save: bool = typer.Option(False, "--no-save", help="Print only; do not save the report"),
    strict: bool = typer.Option(False, help="Exit with an error if any check misses its target"),
) -> None:
    """Measure ranking, faithfulness, retrieval, consistency, bias and injection resistance.

    Calls the real models (a few cents). Each set of models keeps its own report, so running
    this with --fast or --strong adds a row to the comparison on the Evaluations page:

        uv run hireloop eval --strong gemini-3.8-flash
    """
    from app.core.llm import use_models
    from app.evals.suite import CHECKS, run_eval

    # Targets contain symbols such as "≥"; Windows consoles default to a narrower encoding.
    for stream in (sys.stdout, sys.stderr):
        getattr(stream, "reconfigure", lambda **_: None)(encoding="utf-8", errors="replace")

    checks = [c.strip() for c in only.split(",")] if only else None
    # A partial run would replace a full report with a few checks, so it is only printed.
    save = not no_save and checks is None
    typer.echo(f"Running: {', '.join(checks or CHECKS)}  (this calls the models)\n")
    try:
        with use_models(_with_provider(fast), _with_provider(strong)):
            report = run_async(run_eval(checks, save=save))
    except ValueError as exc:
        raise typer.BadParameter(str(exc)) from exc

    for metric in report.metrics:
        mark = {True: "PASS", False: "FAIL", None: "n/a "}[metric.passed]
        typer.echo(f"[{mark}] {metric.name:<38} {metric.display:>12}   target {metric.target}")
        if metric.detail:
            typer.echo(f"         {metric.detail}")
    cost = (
        f"${report.cost_usd:.3f}"
        if report.cost_usd is not None
        else "unknown (model price not listed)"
    )
    typer.echo(f"\nmodels: {report.models}   embeddings: {report.embeddings}   cost: {cost}")
    if save:
        typer.echo("saved: see the Evaluations page")
    elif checks is not None:
        typer.echo("not saved: run every check to publish a report")
    if strict and any(metric.passed is False for metric in report.metrics):
        raise typer.Exit(code=1)


if __name__ == "__main__":
    app()
