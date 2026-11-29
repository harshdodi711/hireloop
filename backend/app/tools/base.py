"""`guarded_tool`: the one wrapper every integration goes through.

It adds a timeout, retries for transient failures, structured logging and an audit row. For
tools with side effects it also refuses to run unless the caller passes the id of an approved
`approvals` row, and it remembers a successful run so a retry or a resumed graph never sends
the same email twice.

Errors follow one rule. `TransientError` (429, 5xx, timeouts) is retried with backoff.
`PermanentError` (4xx, bad input) is not retried. Either way the agent gets
`ToolResult(ok=False, error=...)` instead of an exception, so a flaky API becomes missing
evidence rather than a crashed job. `NotAuthorizedError` is the exception: it always raises.
"""

import asyncio
import functools
import time
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from tenacity import AsyncRetrying, retry_if_exception_type, stop_after_attempt, wait_exponential

from app.config import get_settings
from app.core import models as m
from app.core.db import session_scope
from app.core.errors import NotAuthorizedError, PermanentError, TransientError
from app.core.logging import log

# Tests replace this with wait_none().
tool_wait = wait_exponential(multiplier=0.5, max=8)


@dataclass(frozen=True)
class ToolResult:
    ok: bool
    data: Any = None
    error: str | None = None


async def _authorize(
    tool: str, approval_id: uuid.UUID | None, kind: m.ApprovalKind
) -> ToolResult | None:
    """Raise unless an approved approval of the right kind exists.

    Returns the stored result if this tool already ran for this approval.
    """
    if approval_id is None:
        raise NotAuthorizedError(f"{tool} has side effects and needs an approval_id")
    async with session_scope() as s:
        approval = await s.get(m.Approval, approval_id)
    if approval is None or approval.kind != kind:
        raise NotAuthorizedError(f"{tool}: approval {approval_id} not found for {kind.value}")
    if approval.status != m.ApprovalStatus.APPROVED:
        raise NotAuthorizedError(f"{tool}: approval {approval_id} is {approval.status.value}")
    done = (approval.payload.get("executions") or {}).get(tool)
    return ToolResult(True, done["data"]) if done is not None else None


async def _record(tool: str, approval_id: uuid.UUID | None, result: ToolResult, ms: int) -> None:
    async with session_scope() as s:
        s.add(
            m.AuditLog(
                actor="agent:tool",
                action=tool,
                target=f"approval:{approval_id}" if approval_id else "-",
                detail={"ok": result.ok, "error": result.error, "ms": ms},
            )
        )
        if approval_id is not None and result.ok:
            approval = await s.get(m.Approval, approval_id)
            if approval is not None:
                executions = dict(approval.payload.get("executions") or {})
                executions[tool] = {"data": result.data}
                approval.payload = {**approval.payload, "executions": executions}


def guarded_tool(
    *,
    name: str | None = None,
    side_effect: bool = False,
    approval_kind: m.ApprovalKind = m.ApprovalKind.OUTREACH,
    attempts: int = 3,
) -> Callable[[Callable[..., Awaitable[Any]]], Callable[..., Awaitable[ToolResult]]]:
    def decorate(fn: Callable[..., Awaitable[Any]]) -> Callable[..., Awaitable[ToolResult]]:
        tool = name or fn.__name__

        @functools.wraps(fn)
        async def wrapper(
            *args: Any, approval_id: uuid.UUID | None = None, **kwargs: Any
        ) -> ToolResult:
            if side_effect:
                previous = await _authorize(tool, approval_id, approval_kind)
                if previous is not None:
                    log.info("tool_skipped_already_done", tool=tool, approval_id=str(approval_id))
                    return previous

            started = time.perf_counter()
            timeout = get_settings().tool_timeout_seconds
            try:
                async for attempt in AsyncRetrying(
                    stop=stop_after_attempt(attempts),
                    wait=tool_wait,
                    retry=retry_if_exception_type(TransientError),
                    reraise=True,
                ):
                    with attempt:
                        try:
                            async with asyncio.timeout(timeout):
                                data = await fn(*args, **kwargs)
                        except TimeoutError as exc:
                            raise TransientError(f"{tool} timed out after {timeout}s") from exc
                result = ToolResult(True, data)
            except (TransientError, PermanentError) as exc:
                result = ToolResult(False, error=str(exc))

            ms = int((time.perf_counter() - started) * 1000)
            log.info("tool_call", tool=tool, ok=result.ok, error=result.error, ms=ms)
            await _record(tool, approval_id if side_effect else None, result, ms)
            return result

        return wrapper

    return decorate
