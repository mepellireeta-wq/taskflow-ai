"""SQLAlchemy ORM model for directed task dependencies."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

if TYPE_CHECKING:
    from app.models.task import Task


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Dependency(Base):
    """Represents a directed edge `prerequisite_id -> dependent_id`."""

    __tablename__ = "dependencies"
    __table_args__ = (
        UniqueConstraint("prerequisite_id", "dependent_id", name="uq_dependency_edge"),
        CheckConstraint("prerequisite_id != dependent_id", name="ck_no_self_dependency"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    prerequisite_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True
    )
    dependent_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_utc_now)

    prerequisite_task: Mapped[Task] = relationship(
        "Task",
        foreign_keys=[prerequisite_id],
        back_populates="outgoing_dependencies",
    )
    dependent_task: Mapped[Task] = relationship(
        "Task",
        foreign_keys=[dependent_id],
        back_populates="incoming_dependencies",
    )
