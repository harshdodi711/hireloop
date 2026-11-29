"""FastAPI dependencies for the pipeline (the graph and run manager live on app.state)."""

from fastapi import Request
from langgraph.graph.state import CompiledStateGraph

from app.services.pipeline import RunManager


def get_graph(request: Request) -> CompiledStateGraph:
    return request.app.state.graph


def get_runs(request: Request) -> RunManager:
    return request.app.state.runs
