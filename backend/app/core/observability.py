"""Langfuse tracing. Returns no callbacks when keys are not set, so local dev works offline."""

from functools import lru_cache
from typing import Any

from app.config import get_settings
from app.core.logging import log


@lru_cache
def _handler() -> Any | None:
    if not get_settings().langfuse_enabled:
        return None
    try:
        from langfuse.langchain import CallbackHandler  # reads LANGFUSE_* env vars
    except ImportError:  # pragma: no cover
        log.warning("langfuse_not_installed")
        return None
    return CallbackHandler()


def langfuse_callbacks() -> list[Any]:
    handler = _handler()
    return [handler] if handler else []
