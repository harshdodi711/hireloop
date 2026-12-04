"""All configuration in one place. Values come from environment variables or `.env`."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


def model_provider(model: str) -> str | None:
    """The LangChain provider in "provider:model", or None for a bare OpenAI-compatible name.

    A colon after the first "/" is part of the name, as in OpenRouter's "vendor/model:free".
    """
    prefix, sep, _ = model.partition(":")
    return prefix if sep and "/" not in prefix else None


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT / ".env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    env: Literal["local", "test", "prod"] = "local"
    log_level: str = "INFO"
    log_json: bool = False

    # Browser origins allowed to call the API (comma-separated). Add your deployed frontend.
    cors_origins: str = "http://localhost:3000"

    # Login. One recruiter account from the environment; empty AUTH_PASSWORD leaves the API open.
    auth_email: str = "recruiter@hireloop.dev"
    auth_password: SecretStr = SecretStr("")
    auth_secret: SecretStr = SecretStr("change-me-in-production")  # signs session tokens
    auth_token_hours: int = 12

    # Database (SQLAlchemy URL, psycopg 3 driver)
    database_url: str = "postgresql+psycopg://hireloop:hireloop@localhost:5432/hireloop"

    # LLM. A model is either "provider:model" (e.g. "groq:openai/gpt-oss-20b",
    # "google_genai:gemini-2.5-flash"): LangChain loads that provider's integration, which reads
    # its own key (GROQ_API_KEY, GOOGLE_API_KEY, ...). Or a bare name (e.g. "openai/gpt-4.1"):
    # sent to the OpenAI-compatible API below, OpenRouter by default.
    openrouter_api_key: SecretStr = SecretStr("")
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    # For reasoning models (e.g. gpt-oss): "low" keeps reasoning from eating the output budget.
    reasoning_effort: Literal["", "low", "medium", "high"] = ""
    # Pace calls per model to stay under a provider's free-tier limit (0 = no pacing). Groq's
    # free tier allows ~8k tokens/minute per model and a screening call is ~3k: use 2.
    llm_requests_per_minute: float = Field(default=0, ge=0)
    # A soft daily cap on tokens, shown as "used of budget" in the UI (0 = no budget). Providers
    # with no balance API (Groq) cannot say what is left, so the app counts its own usage.
    llm_daily_token_budget: int = Field(default=0, ge=0)
    # Local models via Ollama ("ollama:qwen3:4b"). OLLAMA_HOST picks the server (default
    # http://localhost:11434). Context window in tokens: a resume, the rubric and the answer.
    ollama_num_ctx: int = 8192
    model_fast: str = "openai/gpt-4.1-mini"  # screening: many calls, keep cheap
    model_strong: str = "openai/gpt-4.1"  # rubric + critic: few calls, need judgment

    max_output_tokens: int = 2000  # caps the length of each call's reply
    screening_concurrency: int = Field(default=4, ge=1, description="Parallel screening calls")

    # Critic and shortlist
    critic_max_retries: int = 2  # re-screens after the critic rejects, before needs_review
    # The second, strong-model check that each quote supports its score. Off = one model call per
    # candidate (quotes are still verified against the resume in code). Faster, a little less strict.
    critic_llm_judge: bool = True
    shortlist_size: int = 5

    # Tools. GitHub enrichment only runs with a token (anonymous limits are 60 requests/hour).
    github_token: SecretStr = SecretStr("")
    github_cache_hours: int = 24
    tool_timeout_seconds: float = 20.0

    # Email: "log" only records the message; "resend" really sends it.
    email_provider: Literal["log", "resend"] = "log"
    resend_api_key: SecretStr = SecretStr("")
    email_from: str = "HireLoop <onboarding@resend.dev>"
    # Resend's free plan without a verified domain only delivers to your own address.
    email_redirect_to: str = ""

    # Interview scheduling (interviewer working hours, until Google Calendar is wired in)
    interviewer_name: str = "The hiring team"
    interviewer_email: str = "hiring@example.com"
    interview_slot_minutes: int = 45
    interview_day_start_hour: int = 10
    interview_day_end_hour: int = 17
    interview_utc_offset_minutes: int = 330  # IST

    # Embeddings. "fake" = deterministic hash vectors for tests and offline dev.
    # "google_genai" = Gemini's free embeddings (GOOGLE_API_KEY,
    # EMBEDDING_MODEL=gemini-embedding-001).
    embeddings_provider: Literal["openrouter", "google_genai", "fake"] = "openrouter"
    embedding_model: str = "openai/text-embedding-3-small"
    embedding_dim: int = 1536

    # Retrieval
    rrf_k: int = 60
    candidate_pool: int = Field(default=30, description="Hits per retriever before fusion")

    # Observability (Langfuse reads these from the environment itself)
    langfuse_public_key: str = ""
    langfuse_secret_key: SecretStr = SecretStr("")
    langfuse_host: str = "https://cloud.langfuse.com"

    # Paths
    samples_dir: Path = REPO_ROOT / "data" / "samples"
    eval_dir: Path = REPO_ROOT / "data" / "eval"

    @field_validator("database_url")
    @classmethod
    def _use_psycopg_driver(cls, url: str) -> str:
        """Hosts hand out `postgres://` or `postgresql://`; the app needs the psycopg 3 driver."""
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix) :]
        return url

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def github_enabled(self) -> bool:
        return bool(self.github_token.get_secret_value())

    @property
    def langfuse_enabled(self) -> bool:
        return bool(self.langfuse_public_key and self.langfuse_secret_key.get_secret_value())


@lru_cache
def get_settings() -> Settings:
    # Settings reads .env itself, but provider integrations (GROQ_API_KEY, GOOGLE_API_KEY) and
    # Langfuse read the process environment: export .env there too. Real env vars still win.
    load_dotenv(REPO_ROOT / ".env", override=False)
    return Settings()
