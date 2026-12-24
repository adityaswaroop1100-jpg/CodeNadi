"""Application settings loaded from environment variables."""

import os
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


def _default_database_url() -> str:
    if os.environ.get("VERCEL"):
        return "sqlite:////tmp/codenadi.db"
    return "sqlite:///./codenadi.db"


class Settings(BaseSettings):
    """Runtime configuration for CodeNadi."""

    database_url: str = _default_database_url()
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    codenadi_allow_local_test_targets: bool = False
    clone_base_dir: str = "/tmp/codenadi_clones"
    clone_timeout_seconds: int = 120
    clone_max_repo_mb: int = 500
    scan_timeout_seconds: int = 600
    rate_limit_scans_per_hour: int = 20

    # Production auth & live-site verification
    auth_required: bool = False
    require_live_site_verification: bool = False
    github_client_id: str = ""
    github_client_secret: str = ""
    github_oauth_redirect_uri: str = "http://127.0.0.1:8000/api/auth/github/callback"
    session_secret: str = "change-me-in-production"
    github_webhook_secret: str = ""
    webhook_debounce_seconds: int = 30
    credential_encryption_key: str = ""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
