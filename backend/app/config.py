"""All configuration in one place. Values come from environment variables or `.env`."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT / ".env", ".env"), env_file_encoding="utf-8", extra="ignore"
    )

    env: Literal["local", "test", "prod"] = "local"
    log_level: str = "INFO"
    log_json: bool = False

    # Database (SQLAlchemy URL, psycopg 3 driver)
    database_url: str = "postgresql+psycopg://hireloop:hireloop@localhost:5432/hireloop"

    # LLM via OpenRouter (OpenAI-compatible API)
    openrouter_api_key: SecretStr = SecretStr("")
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    model_fast: str = "openai/gpt-4.1-mini"  # screening: many calls, keep cheap
    model_strong: str = "openai/gpt-4.1"  # rubric + critic: few calls, need judgment

    max_output_tokens: int = 2000  # caps what each call can reserve against the credit balance
    screening_concurrency: int = Field(default=4, ge=1, description="Parallel screening calls")

    # Embeddings. "fake" = deterministic hash vectors for tests and offline dev.
    embeddings_provider: Literal["openrouter", "fake"] = "openrouter"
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

    @property
    def langfuse_enabled(self) -> bool:
        return bool(self.langfuse_public_key and self.langfuse_secret_key.get_secret_value())


@lru_cache
def get_settings() -> Settings:
    return Settings()
