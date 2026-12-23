"""Application configuration loaded securely from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv

_BACKEND_DIR = Path(__file__).resolve().parents[2]
_ENV_PATH = _BACKEND_DIR / ".env"
_last_env_mtime: Optional[float] = None


@dataclass(frozen=True, slots=True)
class Settings:
    """Backend runtime settings."""

    app_name: str = "TaskFlow"
    app_version: str = "1.3.0"
    environment: str = "development"
    database_url: str = "sqlite:///./taskflow.db"
    jwt_secret_key: str = "taskflow-dev-secret-change-in-production"
    jwt_expire_minutes: int = 525600
    admin_email: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "noreply@taskflow.local"
    brevo_api_key: str = ""
    brevo_sender_email: str = ""
    cors_origins: list[str] = field(
        default_factory=lambda: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ]
    )


@lru_cache(maxsize=1)
def _build_settings() -> Settings:
    raw_origins = os.getenv("CORS_ORIGINS", "")
    cors_origins = (
        [origin.strip() for origin in raw_origins.split(",") if origin.strip()]
        if raw_origins
        else [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ]
    )
    return Settings(
        app_name=os.getenv("APP_NAME", "TaskFlow"),
        environment=os.getenv("ENVIRONMENT", "development"),
        database_url=os.getenv("DATABASE_URL", "sqlite:///./taskflow.db"),
        jwt_secret_key=os.getenv(
            "JWT_SECRET_KEY", "taskflow-dev-secret-change-in-production"
        ),
        jwt_expire_minutes=int(os.getenv("JWT_EXPIRE_MINUTES", "525600")),
        admin_email=os.getenv("ADMIN_EMAIL", "").strip().lower(),
        smtp_host=os.getenv("SMTP_HOST", ""),
        smtp_port=int(os.getenv("SMTP_PORT", "587")),
        smtp_user=os.getenv("SMTP_USER", ""),
        smtp_password=os.getenv("SMTP_PASSWORD", ""),
        smtp_from=os.getenv("SMTP_FROM", "noreply@taskflow.local"),
        brevo_api_key=os.getenv("BREVO_API_KEY", "").strip(),
        brevo_sender_email=os.getenv("BREVO_SENDER_EMAIL", "").strip(),
        cors_origins=cors_origins,
    )


def _sync_dotenv_if_modified() -> None:
    """Reload backend/.env whenever its modification time changes."""
    global _last_env_mtime
    if _ENV_PATH.exists():
        mtime = _ENV_PATH.stat().st_mtime
        if _last_env_mtime != mtime:
            load_dotenv(_ENV_PATH, override=True)
            _last_env_mtime = mtime
            _build_settings.cache_clear()


_sync_dotenv_if_modified()


def get_settings() -> Settings:
    """Return application settings, automatically refreshing if .env was edited."""
    _sync_dotenv_if_modified()
    return _build_settings()


get_settings.cache_clear = _build_settings.cache_clear  # type: ignore[attr-defined]
