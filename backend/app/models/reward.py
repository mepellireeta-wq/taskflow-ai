"""SQLAlchemy ORM models for gamified star rewards and per-user workspace preferences."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

if TYPE_CHECKING:
    from app.models.task import Task
    from app.models.user import User


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Reward(Base):
    """Stores stars awarded once per completed task."""

    __tablename__ = "rewards"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    task_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    stars_earned: Mapped[int] = mapped_column(Integer, nullable=False)
    priority_at_completion: Mapped[str] = mapped_column(String(20), nullable=False)
    awarded_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_utc_now)

    task: Mapped[Task] = relationship("Task", back_populates="reward")
    owner: Mapped[User] = relationship("User", back_populates="rewards")


class UserPreference(Base):
    """Per-user productivity preferences persisted in SQLite."""

    __tablename__ = "user_preferences"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    display_name: Mapped[str] = mapped_column(String(100), nullable=False, default="Student")
    default_available_hours: Mapped[float] = mapped_column(Float, nullable=False, default=6.0)
    workday_start_hour: Mapped[int] = mapped_column(Integer, nullable=False, default=9)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=_utc_now, onupdate=_utc_now
    )

    owner: Mapped[User] = relationship("User", back_populates="preference")
