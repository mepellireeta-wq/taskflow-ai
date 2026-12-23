"""Pydantic schemas for multi-user authentication and owner user counts."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class UserRegisterRequest(BaseModel):
    """Payload to register a new TaskFlow user."""

    email: str = Field(..., min_length=5, max_length=255)
    display_name: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=6, max_length=128)
    remember_me: bool = True

    @field_validator("email")
    @classmethod
    def normalize_and_validate_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@", 1)[-1]:
            raise ValueError("Please provide a valid email address.")
        return cleaned

    @field_validator("display_name")
    @classmethod
    def strip_display_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Display name cannot be blank.")
        return cleaned


class UserLoginRequest(BaseModel):
    """Payload to sign in with email and password."""

    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)
    remember_me: bool = True

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class UserResponse(BaseModel):
    """Public profile returned for an authenticated user."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    display_name: str
    is_admin: bool = False
    created_at: datetime


class TokenResponse(BaseModel):
    """JWT bearer token response returned on register or login."""

    access_token: str
    token_type: str = "bearer"
    welcome_email_queued: bool = False
    user: UserResponse


class AdminUsersSummaryResponse(BaseModel):
    """Privacy-preserving aggregate user count metrics for the owner only.

    Contains ONLY numeric user counts—never credentials, emails, or tasks.
    """

    total_users: int
    recent_signups_7d: int
