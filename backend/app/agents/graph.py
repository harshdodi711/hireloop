"""Pipeline graph. Routing is code; models only work inside nodes (ADR 0006).

draft_rubric -> approve_rubric (interrupt) -> screen_candidate x N (Send) -> rank -> END
     ^______________ rejected ______________|
"""

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import RetryPolicy

from app.agents import nodes
from app.agents.state import PipelineState


def build_graph(checkpointer: BaseCheckpointSaver) -> CompiledStateGraph:
    g = StateGraph(PipelineState)
    g.add_node("draft_rubric", nodes.draft_rubric, retry_policy=RetryPolicy(max_attempts=3))
    g.add_node("approve_rubric", nodes.approve_rubric)
    g.add_node("screen_candidate", nodes.screen_candidate)  # type: ignore[arg-type]  # Send payload, not state  # retries inside, see node docstring
    g.add_node("rank", nodes.rank)

    g.add_edge(START, "draft_rubric")
    g.add_edge("draft_rubric", "approve_rubric")
    g.add_conditional_edges(
        "approve_rubric", nodes.route_after_approval, ["draft_rubric", "screen_candidate", "rank"]
    )
    g.add_edge("screen_candidate", "rank")
    g.add_edge("rank", END)
    return g.compile(checkpointer=checkpointer)
