"""Application settings for the CareerPilot AI Service.

Values are loaded from environment variables and an optional ``.env`` file.
When no OpenAI API key is configured the service runs in explicit
``development-fallback`` mode: every capability endpoint still validates its
contract but returns a structured 501 instead of executing AI logic.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration for the AI microservice."""

    ai_service_port: int = 8000
    ai_provider: str = "development-fallback"
    openai_api_key: str | None = None
    openai_base_url: str | None = None
    embeddings_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    spacy_model: str = "en_core_web_sm"
    log_level: str = "INFO"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def fallback_mode(self) -> bool:
        """True when no OpenAI API key is configured (development fallback)."""
        return not self.openai_api_key

    @property
    def effective_provider(self) -> str:
        """Provider actually in use; forced to fallback without a real key."""
        if self.fallback_mode:
            return "development-fallback"
        return self.ai_provider


@lru_cache
def get_settings() -> Settings:
    """Return the cached settings singleton."""
    return Settings()


settings = get_settings()
