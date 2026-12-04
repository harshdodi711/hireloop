"""The single entry point for model calls.

Every agent uses `structured_call`: it loads a versioned prompt file, calls the right model
tier through OpenRouter, validates the output against a Pydantic schema and records tokens.
"""

import hashlib
import math
import uuid
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal, cast

from langchain.chat_models import init_chat_model
from langchain_core.embeddings import Embeddings
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_core.runnables import RunnableConfig
from langchain_openai import OpenAIEmbeddings
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.errors import PermanentError
from app.core.logging import log
from app.core.models import LlmUsage
from app.core.observability import langfuse_callbacks

PROMPTS_DIR = Path(__file__).resolve().parents[1] / "prompts"
Tier = Literal["fast", "strong"]


# ---------- models ----------


@lru_cache
def get_chat_model(tier: Tier = "fast") -> BaseChatModel:
    s = get_settings()
    return init_chat_model(
        model=s.model_fast if tier == "fast" else s.model_strong,
        model_provider="openai",  # OpenRouter speaks the OpenAI API
        base_url=s.openrouter_base_url,
        api_key=s.openrouter_api_key.get_secret_value(),
        temperature=0,
        max_tokens=s.max_output_tokens,
        max_retries=3,
        timeout=60,
    )


class HashEmbeddings(Embeddings):
    """Deterministic bag-of-words vectors. For tests and offline dev only: no semantics."""

    def __init__(self, dim: int) -> None:
        self.dim = dim

    def _embed(self, text: str) -> list[float]:
        vec = [0.0] * self.dim
        for token in text.lower().split():
            h = int(hashlib.md5(token.encode()).hexdigest(), 16)
            vec[h % self.dim] += 1.0 if (h >> 8) % 2 else -1.0
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm for v in vec]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._embed(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._embed(text)


@lru_cache
def get_embeddings() -> Embeddings:
    s = get_settings()
    if s.embeddings_provider == "fake":
        return HashEmbeddings(s.embedding_dim)
    return OpenAIEmbeddings(
        model=s.embedding_model,
        openai_api_base=s.openrouter_base_url,
        openai_api_key=s.openrouter_api_key,
        dimensions=s.embedding_dim,
        check_embedding_ctx_length=False,  # OpenRouter takes raw text, not token ids
        chunk_size=64,
        max_retries=3,
    )


# ---------- prompts ----------


@lru_cache
def load_prompt(name: str) -> tuple[str, str, str]:
    """Return (system, user_template, version) from prompts/<name>.md.

    File format: a `version: x` line, then `## system` and `## user` sections.
    """
    raw = (PROMPTS_DIR / f"{name}.md").read_text(encoding="utf-8")
    version = raw.splitlines()[0].removeprefix("version:").strip()
    system = raw.split("## system", 1)[1].split("## user", 1)[0].strip()
    user = raw.split("## user", 1)[1].strip()
    return system, user, version


# ---------- the one helper ----------


async def structured_call[M: BaseModel](
    schema: type[M],
    prompt_name: str,
    *,
    tier: Tier = "fast",
    session: AsyncSession | None = None,
    node: str | None = None,
    job_id: uuid.UUID | None = None,
    candidate_id: uuid.UUID | None = None,
    max_tokens: int | None = None,
    **variables: str,
) -> M:
    """Call a model and return a validated `schema` instance.

    On a schema mismatch, retries once with the validation error in the prompt.
    `max_tokens` raises the output cap for calls with large structured answers.
    """
    system, user_tpl, version = load_prompt(prompt_name)
    base = get_chat_model(tier)
    if max_tokens is not None:
        base = base.model_copy(update={"max_tokens": max_tokens})
    model = base.with_structured_output(schema, include_raw=True)
    messages = [SystemMessage(system), HumanMessage(user_tpl.format(**variables))]
    config: RunnableConfig = {
        "callbacks": langfuse_callbacks(),
        "run_name": node or prompt_name,
        "metadata": {
            "prompt_version": version,
            "job_id": str(job_id),
            "candidate_id": str(candidate_id),
        },
    }

    for attempt in range(2):
        result = cast(dict[str, Any], await model.ainvoke(messages, config=config))
        usage = getattr(result["raw"], "usage_metadata", None) or {}
        if session is not None:
            session.add(
                LlmUsage(
                    job_id=job_id,
                    candidate_id=candidate_id,
                    node=node or prompt_name,
                    model=get_chat_model(tier).model_name,  # type: ignore[attr-defined]
                    input_tokens=usage.get("input_tokens", 0),
                    output_tokens=usage.get("output_tokens", 0),
                )
            )
        parsed = result.get("parsed")
        if parsed is not None:
            return parsed
        error = result.get("parsing_error")
        log.warning("structured_output_invalid", prompt=prompt_name, attempt=attempt, error=error)
        messages.append(
            HumanMessage(f"Your last answer did not match the schema: {error}. Try again.")
        )

    raise PermanentError(f"{prompt_name}: model output did not match {schema.__name__}")
