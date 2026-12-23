"""Pydantic schemas for tasks, dependencies, completion rewards, and graph visualization."""

from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

PriorityType = Literal["High", "Medium", "Low"]
StatusType = Literal["Pending", "In Progress", "Completed"]


class TaskBase(BaseModel):
    """Shared validated fields for creating or updating a task."""

    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    estimated_duration: int = Field(..., gt=0, le=1440, description="Duration in minutes")
    priority: PriorityType = Field(default="Medium")
    deadline: Optional[datetime] = None

    @field_validator("title")
    @classmethod
    def strip_and_validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Task title cannot be blank.")
        return cleaned


class TaskCreate(TaskBase):
    """Payload for creating a new task."""

    prerequisite_ids: list[str] = Field(default_factory=list)


class TaskUpdate(BaseModel):
    """Payload for updating an existing task."""

    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = Field(default=None, max_length=2000)
    estimated_duration: Optional[int] = Field(default=None, gt=0, le=1440)
    priority: Optional[PriorityType] = None
    deadline: Optional[datetime] = None
    clear_deadline: bool = Field(default=False)
    status: Optional[StatusType] = None
    prerequisite_ids: Optional[list[str]] = None

    @field_validator("title")
    @classmethod
    def strip_optional_title(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Task title cannot be blank.")
        return cleaned


class TaskResponse(BaseModel):
    """API representation of a task with computed graph metadata."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    description: str
    estimated_duration: int
    priority: PriorityType
    deadline: Optional[datetime]
    status: StatusType
    created_at: datetime
    completed_at: Optional[datetime]
    prerequisite_ids: list[str] = Field(default_factory=list)
    dependent_ids: list[str] = Field(default_factory=list)
    is_ready: bool = False
    is_critical: bool = False
    slack: Optional[int] = None
    stars_earned: int = 0


class TaskCompleteResponse(BaseModel):
    """Response returned when completing a task."""

    task: TaskResponse
    stars_awarded: int
    already_rewarded: bool
    newly_unlocked_task_ids: list[str] = Field(default_factory=list)


class DependencyCreate(BaseModel):
    """Payload to add a single directed dependency `prerequisite_id -> dependent_id`."""

    prerequisite_id: str = Field(..., min_length=1)
    dependent_id: str = Field(..., min_length=1)


class GraphNodeResponse(BaseModel):
    """Vertex payload formatted for React Flow visualization and inspection."""

    id: str
    title: str
    description: str
    duration: int
    priority: PriorityType
    status: StatusType
    deadline: Optional[datetime]
    level: int = 0
    earliest_start: Optional[int] = None
    earliest_finish: Optional[int] = None
    latest_start: Optional[int] = None
    latest_finish: Optional[int] = None
    slack: Optional[int] = None
    is_critical: bool = False
    is_ready: bool = False
    prerequisite_ids: list[str] = Field(default_factory=list)
    dependent_ids: list[str] = Field(default_factory=list)


class GraphEdgeResponse(BaseModel):
    """Directed edge payload formatted for React Flow visualization."""

    id: str
    source: str
    target: str
    is_critical_edge: bool = False


class GraphResponse(BaseModel):
    """Full graph analysis response combining DAG topology and CPM metrics."""

    nodes: list[GraphNodeResponse]
    edges: list[GraphEdgeResponse]
    has_cycle: bool
    cycle: Optional[list[str]] = None
    topological_order: list[str] = Field(default_factory=list)
    critical_path: list[str] = Field(default_factory=list)
    ready_task_ids: list[str] = Field(default_factory=list)
    minimum_completion_time: int = 0


class BridgeTaskInput(BaseModel):
    """Single task parsed from external ChatGPT / AI Bridge JSON."""

    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    estimated_duration: int = Field(default=30, gt=0, le=1440)
    priority: PriorityType = Field(default="Medium")
    depends_on: list[str] = Field(default_factory=list)

    @field_validator("title")
    @classmethod
    def strip_bridge_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Task title cannot be blank.")
        return cleaned


class BridgeImportRequest(BaseModel):
    """Batch task import payload validated before persisting to the DAG."""

    tasks: list[BridgeTaskInput] = Field(..., min_length=1, max_length=30)


class BridgeImportResponse(BaseModel):
    """Imported tasks enriched with DAG metrics and non-fatal resolution warnings."""

    imported_tasks: list[TaskResponse]
    warnings: list[str] = Field(default_factory=list)
