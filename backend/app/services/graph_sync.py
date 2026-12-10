"""Shared helpers bridging per-user SQLAlchemy ORM models and TaskGraph."""

from __future__ import annotations

from sqlalchemy.orm import Session, joinedload

from app.models import Dependency, Task
from app.services.graph_engine import CriticalPathResult, TaskGraph


def load_task_graph(db: Session, user_id: str) -> tuple[TaskGraph, list[Task]]:
    """Load persisted tasks and dependencies for `user_id` into a pure-Python TaskGraph."""
    tasks = (
        db.query(Task)
        .filter(Task.user_id == user_id)
        .options(
            joinedload(Task.incoming_dependencies),
            joinedload(Task.outgoing_dependencies),
            joinedload(Task.reward),
        )
        .order_by(Task.created_at.asc(), Task.id.asc())
        .all()
    )

    user_task_ids = {t.id for t in tasks}
    dependencies = (
        db.query(Dependency)
        .filter(
            Dependency.prerequisite_id.in_(user_task_ids),
            Dependency.dependent_id.in_(user_task_ids),
        )
        .order_by(Dependency.id.asc())
        .all()
        if user_task_ids
        else []
    )

    task_dicts = [
        {
            "task_id": t.id,
            "title": t.title,
            "duration": t.estimated_duration,
            "priority": t.priority,
            "deadline": t.deadline,
            "completed": t.status == "Completed",
        }
        for t in tasks
    ]
    edges = [(d.prerequisite_id, d.dependent_id) for d in dependencies]
    graph = TaskGraph.from_tasks(task_dicts, edges)
    return graph, tasks


def compute_safe_cpm(graph: TaskGraph) -> tuple[CriticalPathResult | None, list[str] | None]:
    """Compute CPM if acyclic; otherwise return `(None, cycle_path)`."""
    cycle = graph.detect_cycle()
    if cycle is not None:
        return None, cycle
    return graph.compute_critical_path(), None
