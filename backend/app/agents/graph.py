"""Pipeline graph. Routing is code; models only work inside nodes (ADR 0006).

    draft_rubric -> approve_rubric (interrupt) -> screen_candidate x N (Send) -> rank
         ^__ rejected __|        [GitHub + critic loop inside each branch]       |
                                                                                 v
    END <- send_outreach <- approve_outreach <- interview_kit <- approve_shortlist
                            (interrupt)                          (interrupt)

The recruiter approves three times: the rubric, the shortlist and the outgoing emails.
"""

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import RetryPolicy

from app.agents import nodes, outreach
from app.agents.state import PipelineState


def build_graph(checkpointer: BaseCheckpointSaver) -> CompiledStateGraph:
    retry = RetryPolicy(max_attempts=3)
    g = StateGraph(PipelineState)
    g.add_node("draft_rubric", nodes.draft_rubric, retry_policy=retry)
    g.add_node("approve_rubric", nodes.approve_rubric)
    g.add_node("screen_candidate", nodes.screen_candidate)  # type: ignore[arg-type]  # Send payload
    g.add_node("rank", nodes.rank)
    g.add_node("approve_shortlist", outreach.approve_shortlist)
    g.add_node("interview_kit", outreach.interview_kit, retry_policy=retry)
    g.add_node("approve_outreach", outreach.approve_outreach)
    g.add_node("send_outreach", outreach.send_outreach)

    g.add_edge(START, "draft_rubric")
    g.add_edge("draft_rubric", "approve_rubric")
    g.add_conditional_edges(
        "approve_rubric", nodes.route_after_approval, ["draft_rubric", "screen_candidate", "rank"]
    )
    g.add_edge("screen_candidate", "rank")
    g.add_conditional_edges("rank", nodes.route_after_rank, ["approve_shortlist", END])
    g.add_conditional_edges(
        "approve_shortlist", outreach.route_after_shortlist, ["interview_kit", END]
    )
    g.add_edge("interview_kit", "approve_outreach")
    g.add_edge("approve_outreach", "send_outreach")
    g.add_edge("send_outreach", END)
    return g.compile(checkpointer=checkpointer)
