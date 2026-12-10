"""SQLAlchemy ORM model for persisted daily schedules."""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

if TYPE_CHECKING:
    from app.models.user import User


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class DailyPlan(Base):
    """Stores generated sequential daily schedules per user in `daily_plans`."""

    __tablename__ = "daily_plans"
    __table_args__ = (
        UniqueConstraint("user_id", "plan_date", name="uq_user_plan_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    plan_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    available_hours: Mapped[float] = mapped_column(Float, nullable=False)
    total_scheduled_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    minimum_parallel_completion_time: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )
    is_overloaded: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    critical_path_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    scheduled_slots_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    unscheduled_tasks_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=_utc_now, onupdate=_utc_now
    )

    owner: Mapped[User] = relationship("User", back_populates="daily_plans")
