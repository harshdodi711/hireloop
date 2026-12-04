"""The single entry point for model calls.

Every agent uses `structured_call`: it loads a versioned prompt file, calls the right model
tier through LangChain (OpenRouter, or any provider it supports), validates the output
against a Pydantic schema and records tokens.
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
from langchain_core.rate_limiters import InMemoryRateLimiter
from langchain_core.runnables import RunnableConfig
from langchain_openai import OpenAIEmbeddings
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings, model_provider
from app.core.errors import PermanentError
from app.core.logging import log
from app.core.models import LlmUsage
from app.core.observability import langfuse_callbacks
from app.core.quota import QuotaExceededError, is_quota_error, make_async_client, quota_message

PROMPTS_DIR = Path(__file__).resolve().parents[1] / "prompts"
Tier = Literal["fast", "strong"]


# ---------- models ----------


# How each provider is asked for JSON, where LangChain's default is not the reliable one. Groq's
# default (a tool call) is validated server-side and rejected outright on a near miss (4.5 for an
# int); its json_schema mode constrains the output to the schema instead.
# Gemini (google_genai) and Ollama already default to json_schema.
STRUCTURED_METHOD: dict[str, str] = {"groq": "json_schema"}


def _model_name(tier: Tier) -> str:
    s = get_settings()
    return s.model_fast if tier == "fast" else s.model_strong


@lru_cache
def _rate_limiter(model: str) -> InMemoryRateLimiter | None:
    """One limiter per model name: providers count limits per model, so both tiers on the same
    model share one budget. Off unless LLM_REQUESTS_PER_MINUTE is set (free tiers need it)."""
    rpm = get_settings().llm_requests_per_minute
    if not rpm:
        return None
    return InMemoryRateLimiter(
        requests_per_second=rpm / 60, check_every_n_seconds=0.25, max_bucket_size=1
    )


@lru_cache
def get_chat_model(tier: Tier = "fast") -> BaseChatModel:
    s = get_settings()
    name = _model_name(tier)
    common: dict[str, Any] = {
        "temperature": 0,
        "max_tokens": s.max_output_tokens,
        # The SDKs wait out a 429's retry-after; enough retries to ride out a per-minute limit.
        "max_retries": 6,
        "timeout": 60,
    }
    if limiter := _rate_limiter(name):
        common["rate_limiter"] = limiter
    provider = model_provider(name)
    if provider == "ollama":
        # A local model: no API key, no per-minute limit. Ollama names the output cap num_predict
        # and its default context (4k) is too small for a resume plus a rubric. Thinking is off
        # unless asked for: on a small GPU it costs more time than it buys in accuracy.
        return init_chat_model(
            name,
            temperature=0,
            num_predict=s.max_output_tokens,
            num_ctx=s.ollama_num_ctx,
            reasoning=bool(s.reasoning_effort),
            keep_alive="30m",
        )
    if s.reasoning_effort:
        common["reasoning_effort"] = s.reasoning_effort
    if provider:
        # "groq:...", "google_genai:...": LangChain's own integration, with its own API key.
        if provider == "groq":
            # Groq has no balance API; its replies carry the limits that are left (core/quota.py).
            common["http_async_client"] = make_async_client(name)
        return init_chat_model(name, **common)
    return init_chat_model(
        model=name,
        model_provider="openai",  # OpenRouter (or any OpenAI-compatible API)
        base_url=s.openrouter_base_url,
        api_key=s.openrouter_api_key.get_secret_value(),
        **common,
    )


def _output_cap_field(model: BaseChatModel) -> str:
    """Each integration names the output-token cap differently."""
    fields = type(model).model_fields
    for name in ("num_predict", "max_output_tokens", "max_tokens"):  # Ollama, Gemini, OpenAI/Groq
        if name in fields:
            return name
    return "max_tokens"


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
    if s.embeddings_provider == "google_genai":
        from langchain_google_genai import GoogleGenerativeAIEmbeddings

        # Free tier, reads GOOGLE_API_KEY. gemini-embedding-001 can shorten its vectors to fit
        # the existing column; retrieval uses cosine distance, so they need no re-normalising.
        return GoogleGenerativeAIEmbeddings(
            model=s.embedding_model, output_dimensionality=s.embedding_dim
        )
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
        base = base.model_copy(update={_output_cap_field(base): max_tokens})
    method = STRUCTURED_METHOD.get(model_provider(_model_name(tier)) or "")
    kwargs: dict[str, Any] = {"method": method} if method else {}
    model = base.with_structured_output(schema, include_raw=True, **kwargs)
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
        try:
            result = cast(dict[str, Any], await model.ainvoke(messages, config=config))
        except Exception as exc:
            if is_quota_error(exc):  # the SDK already waited out its retries
                log.warning("llm_quota_exceeded", model=_model_name(tier), node=node or prompt_name)
                raise QuotaExceededError(quota_message(exc)) from exc
            raise
        usage = getattr(result["raw"], "usage_metadata", None) or {}
        if session is not None:
            session.add(
                LlmUsage(
                    job_id=job_id,
                    candidate_id=candidate_id,
                    node=node or prompt_name,
                    # The configured name ("groq:openai/gpt-oss-20b"): not every integration
                    # has .model_name (Gemini and Ollama only have .model).
                    model=_model_name(tier),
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
