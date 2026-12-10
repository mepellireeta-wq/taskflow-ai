"""SQLAlchemy ORM model for tasks."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING, Optional
from uuid import uuid4

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

if TYPE_CHECKING:
    from app.models.dependency import Dependency
    from app.models.reward import Reward
    from app.models.user import User


def _utc_now() -> datetime:
    """Return a naive UTC timestamp for consistent SQLite storage."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _default_task_id() -> str:
    return f"task_{uuid4().hex[:8]}"


class Task(Base):
    """Represents a user task vertex in the SQLite database."""

    __tablename__ = "tasks"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_default_task_id)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    estimated_duration: Mapped[int] = mapped_column(Integer, nullable=False)
    priority: Mapped[str] = mapped_column(String(20), nullable=False, default="Medium")
    deadline: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="Pending")
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_utc_now)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    owner: Mapped[User] = relationship("User", back_populates="tasks")

    outgoing_dependencies: Mapped[list[Dependency]] = relationship(
        "Dependency",
        foreign_keys="Dependency.prerequisite_id",
        back_populates="prerequisite_task",
        cascade="all, delete-orphan",
    )

    incoming_dependencies: Mapped[list[Dependency]] = relationship(
        "Dependency",
        foreign_keys="Dependency.dependent_id",
        back_populates="dependent_task",
        cascade="all, delete-orphan",
    )

    reward: Mapped[Optional[Reward]] = relationship(
        "Reward",
        back_populates="task",
        uselist=False,
        cascade="all, delete-orphan",
    )
