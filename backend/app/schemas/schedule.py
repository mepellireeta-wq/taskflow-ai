"""Pydantic schemas for sequential daily scheduling and user settings."""

from __future__ import annotations

from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.task import PriorityType


class ScheduleGenerateRequest(BaseModel):
    """Request parameters for generating a daily sequential schedule."""

    available_hours: Optional[float] = Field(default=None, ge=0.0, le=24.0)
    plan_date: Optional[date] = None
    workday_start_hour: Optional[int] = Field(default=None, ge=0, le=23)


class ScheduledSlotResponse(BaseModel):
    """A single scheduled non-overlapping work block."""

    task_id: str
    title: str
    duration: int
    priority: PriorityType
    is_critical: bool
    slack: int
    start_minute: int
    end_minute: int
    start_at: datetime
    end_at: datetime
    deadline: Optional[datetime] = None


class UnscheduledTaskResponse(BaseModel):
    """A task that could not fit into the available daily hours."""

    task_id: str
    title: str
    duration: int
    priority: PriorityType
    is_critical: bool
    reason: str
    deadline: Optional[datetime] = None


class ScheduleResponse(BaseModel):
    """Full response returned by schedule generation and retrieval endpoints."""

    has_plan: bool = True
    plan_date: date
    available_hours: float
    total_available_minutes: int
    total_scheduled_minutes: int
    remaining_free_minutes: int
    total_required_minutes: int
    minimum_parallel_completion_time: int
    is_overloaded: bool
    critical_path: list[str] = Field(default_factory=list)
    ready_tasks_initial: list[str] = Field(default_factory=list)
    scheduled_tasks: list[ScheduledSlotResponse] = Field(default_factory=list)
    unscheduled_tasks: list[UnscheduledTaskResponse] = Field(default_factory=list)


class UserPreferenceResponse(BaseModel):
    """Single-user workspace settings."""

    model_config = ConfigDict(from_attributes=True)

    display_name: str
    default_available_hours: float
    workday_start_hour: int


class UserPreferenceUpdate(BaseModel):
    """Update payload for workspace settings."""

    display_name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    default_available_hours: Optional[float] = Field(default=None, ge=0.5, le=24.0)
    workday_start_hour: Optional[int] = Field(default=None, ge=0, le=23)
