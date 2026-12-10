"""SQLAlchemy ORM model for registered users with email verification."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING, Optional
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

if TYPE_CHECKING:
    from app.models.daily_plan import DailyPlan
    from app.models.reward import Reward, UserPreference
    from app.models.task import Task


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _default_user_id() -> str:
    return f"user_{uuid4().hex[:10]}"


class User(Base):
    """Represents an authenticated TaskFlow AI user."""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_default_user_id)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    verification_code: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    verification_expires_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_utc_now)

    tasks: Mapped[list[Task]] = relationship(
        "Task", back_populates="owner", cascade="all, delete-orphan"
    )
    daily_plans: Mapped[list[DailyPlan]] = relationship(
        "DailyPlan", back_populates="owner", cascade="all, delete-orphan"
    )
    rewards: Mapped[list[Reward]] = relationship(
        "Reward", back_populates="owner", cascade="all, delete-orphan"
    )
    preference: Mapped[Optional[UserPreference]] = relationship(
        "UserPreference", back_populates="owner", uselist=False, cascade="all, delete-orphan"
    )
