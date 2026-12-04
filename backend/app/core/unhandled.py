"""Turn an unexpected crash into a JSON 500 the browser can read.

Starlette handles unhandled exceptions in its outermost middleware, outside CORS, so the 500 it
sends has no CORS headers: the browser blocks it and the UI can only say "cannot reach the API".
This middleware sits inside CORS (add it before CORSMiddleware), so the error reaches the UI with
a message. A plain ASGI class rather than BaseHTTPMiddleware, so streaming (SSE) is untouched.
"""

from typing import Any

from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import get_settings
from app.core.logging import log


def public_message(exc: BaseException) -> str:
    """The error text locally; a generic message in production (no internals to the browser)."""
    if get_settings().env == "prod":
        return "Unexpected server error. It has been logged."
    text = str(exc).strip().splitlines()[0] if str(exc).strip() else ""
    return f"Server error ({type(exc).__name__}){': ' + text[:300] if text else ''}"


class CatchUnhandledErrors:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        started = False

        async def send_tracking(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, receive, send_tracking)
        except Exception as exc:
            log.exception("unhandled_error", method=scope.get("method"), path=scope.get("path"))
            if started:  # headers already sent (e.g. mid-stream): nothing left to replace
                raise
            body: dict[str, Any] = {"error": "InternalServerError", "detail": public_message(exc)}
            await JSONResponse(status_code=500, content=body)(scope, receive, send)
