"""Task management, dependency validation, completion, and graph analysis endpoints."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models import Dependency, Task, User
from app.schemas.task import (
    BridgeImportRequest,
    BridgeImportResponse,
    DependencyCreate,
    GraphEdgeResponse,
    GraphNodeResponse,
    GraphResponse,
    TaskCompleteResponse,
    TaskCreate,
    TaskResponse,
    TaskUpdate,
)
from app.services.graph_engine import (
    CriticalPathResult,
    CycleDetectedError,
    DuplicateDependencyError,
    InvalidDependencyError,
    InvalidTaskError,
    TaskGraph,
)
from app.services.graph_sync import compute_safe_cpm, load_task_graph
from app.services.reward_service import award_stars_for_task
from app.services.scheduler import get_ready_tasks, mark_task_completed

router = APIRouter(tags=["Tasks & Graph"])


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _serialize_task(
    task: Task,
    ready_set: set[str],
    cpm: Optional[CriticalPathResult],
) -> TaskResponse:
    """Convert a SQLAlchemy Task into a TaskResponse enriched with graph metrics."""
    prereq_ids = [dep.prerequisite_id for dep in task.incoming_dependencies]
    dependent_ids = [dep.dependent_id for dep in task.outgoing_dependencies]
    metric = cpm.task_metrics.get(task.id) if cpm else None

    return TaskResponse(
        id=task.id,
        title=task.title,
        description=task.description,
        estimated_duration=task.estimated_duration,
        priority=task.priority,  # type: ignore[arg-type]
        deadline=task.deadline,
        status=task.status,  # type: ignore[arg-type]
        created_at=task.created_at,
        completed_at=task.completed_at,
        prerequisite_ids=prereq_ids,
        dependent_ids=dependent_ids,
        is_ready=task.id in ready_set,
        is_critical=metric.is_critical if metric else False,
        slack=metric.slack if metric else None,
        stars_earned=task.reward.stars_earned if task.reward else 0,
    )


def _validate_candidate_graph(
    graph: TaskGraph,
    new_or_updated_id: str,
    prerequisite_ids: list[str],
) -> None:
    """Validate incoming edges for `new_or_updated_id` and ensure the graph stays acyclic."""
    try:
        for prereq_id in prerequisite_ids:
            graph.add_dependency(prereq_id, new_or_updated_id)
        cycle = graph.detect_cycle()
        if cycle is not None:
            raise CycleDetectedError(cycle)
    except (
        InvalidTaskError,
        InvalidDependencyError,
        DuplicateDependencyError,
        CycleDetectedError,
    ) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@router.get("/api/tasks", response_model=list[TaskResponse])
def list_tasks(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskResponse]:
    """Return all tasks belonging to the authenticated user."""
    graph, tasks = load_task_graph(db, current_user.id)
    ready_set = set(get_ready_tasks(graph))
    cpm, _ = compute_safe_cpm(graph)
    return [_serialize_task(task, ready_set, cpm) for task in tasks]


@router.post("/api/tasks", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
def create_task(
    payload: TaskCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskResponse:
    """Create a new task for the authenticated user and validate dependencies."""
    graph, _ = load_task_graph(db, current_user.id)

    new_task = Task(
        user_id=current_user.id,
        title=payload.title,
        description=payload.description,
        estimated_duration=payload.estimated_duration,
        priority=payload.priority,
        deadline=payload.deadline,
        status="Pending",
    )
    db.add(new_task)
    db.flush()

    try:
        graph.add_task(
            task_id=new_task.id,
            duration=new_task.estimated_duration,
            title=new_task.title,
            priority=new_task.priority,
            deadline=new_task.deadline,
            completed=False,
        )
    except InvalidTaskError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if payload.prerequisite_ids:
        try:
            _validate_candidate_graph(graph, new_task.id, payload.prerequisite_ids)
        except HTTPException:
            db.rollback()
            raise

        for prereq_id in payload.prerequisite_ids:
            db.add(Dependency(prerequisite_id=prereq_id, dependent_id=new_task.id))

    db.commit()

    refreshed_graph, tasks = load_task_graph(db, current_user.id)
    created = next(t for t in tasks if t.id == new_task.id)
    ready_set = set(get_ready_tasks(refreshed_graph))
    cpm, _ = compute_safe_cpm(refreshed_graph)
    return _serialize_task(created, ready_set, cpm)


@router.post("/api/tasks/import-plan", response_model=BridgeImportResponse, status_code=status.HTTP_201_CREATED)
def import_bridge_plan(
    payload: BridgeImportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BridgeImportResponse:
    """Validate and atomically import tasks + title-based dependencies from ChatGPT Bridge JSON."""
    graph, existing_tasks = load_task_graph(db, current_user.id)
    title_to_id: dict[str, str] = {
        t.title.strip().lower(): t.id for t in existing_tasks
    }

    created_records: list[tuple[Task, list[str]]] = []
    for item in payload.tasks:
        new_task = Task(
            user_id=current_user.id,
            title=item.title,
            description=item.description.strip(),
            estimated_duration=item.estimated_duration,
            priority=item.priority,
            status="Pending",
        )
        db.add(new_task)
        db.flush()

        graph.add_task(
            task_id=new_task.id,
            duration=new_task.estimated_duration,
            title=new_task.title,
            priority=new_task.priority,
            deadline=None,
            completed=False,
        )
        title_to_id[item.title.strip().lower()] = new_task.id
        created_records.append((new_task, item.depends_on))

    warnings: list[str] = []
    added_edges: set[tuple[str, str]] = set()
    for new_task, dep_titles in created_records:
        for raw_dep in dep_titles:
            dep_key = raw_dep.strip().lower()
            if not dep_key:
                continue
            prereq_id = title_to_id.get(dep_key)
            if prereq_id is None:
                warnings.append(
                    f"Skipped unknown prerequisite '{raw_dep}' for '{new_task.title}'."
                )
                continue
            if prereq_id == new_task.id:
                warnings.append(
                    f"Ignored self-dependency on '{new_task.title}'."
                )
                continue
            edge = (prereq_id, new_task.id)
            if edge in added_edges:
                continue
            added_edges.add(edge)
            try:
                graph.add_dependency(prereq_id, new_task.id)
            except (InvalidDependencyError, DuplicateDependencyError) as exc:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
                ) from exc
            db.add(Dependency(prerequisite_id=prereq_id, dependent_id=new_task.id))

    cycle = graph.detect_cycle()
    if cycle is not None:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(CycleDetectedError(cycle)),
        )

    db.commit()

    created_ids = {t.id for t, _ in created_records}
    refreshed_graph, all_tasks = load_task_graph(db, current_user.id)
    ready_set = set(get_ready_tasks(refreshed_graph))
    cpm, _ = compute_safe_cpm(refreshed_graph)
    imported = [
        _serialize_task(task, ready_set, cpm)
        for task in all_tasks
        if task.id in created_ids
    ]
    return BridgeImportResponse(imported_tasks=imported, warnings=warnings)


@router.get("/api/tasks/{task_id}", response_model=TaskResponse)
def get_task(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskResponse:
    """Retrieve a single task owned by the authenticated user."""
    graph, tasks = load_task_graph(db, current_user.id)
    task = next((t for t in tasks if t.id == task_id), None)
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )
    ready_set = set(get_ready_tasks(graph))
    cpm, _ = compute_safe_cpm(graph)
    return _serialize_task(task, ready_set, cpm)


@router.put("/api/tasks/{task_id}", response_model=TaskResponse)
def update_task(
    task_id: str,
    payload: TaskUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskResponse:
    """Update a user's task fields and/or prerequisite dependencies."""
    task = (
        db.query(Task)
        .filter(Task.id == task_id, Task.user_id == current_user.id)
        .first()
    )
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )

    if payload.title is not None:
        task.title = payload.title
    if payload.description is not None:
        task.description = payload.description
    if payload.estimated_duration is not None:
        task.estimated_duration = payload.estimated_duration
    if payload.priority is not None:
        task.priority = payload.priority
    if payload.clear_deadline:
        task.deadline = None
    elif payload.deadline is not None:
        task.deadline = payload.deadline

    if payload.status is not None:
        task.status = payload.status
        if payload.status == "Completed":
            if task.completed_at is None:
                task.completed_at = _utc_now()
            award_stars_for_task(db, task)
        else:
            task.completed_at = None

    if payload.prerequisite_ids is not None:
        graph, _ = load_task_graph(db, current_user.id)
        for existing_prereq in list(graph.get_prerequisites(task_id)):
            graph.remove_dependency(existing_prereq, task_id)
        _validate_candidate_graph(graph, task_id, payload.prerequisite_ids)

        db.query(Dependency).filter(Dependency.dependent_id == task_id).delete(
            synchronize_session=False
        )
        for prereq_id in payload.prerequisite_ids:
            db.add(Dependency(prerequisite_id=prereq_id, dependent_id=task_id))

    db.commit()

    refreshed_graph, tasks = load_task_graph(db, current_user.id)
    updated = next(t for t in tasks if t.id == task_id)
    ready_set = set(get_ready_tasks(refreshed_graph))
    cpm, _ = compute_safe_cpm(refreshed_graph)
    return _serialize_task(updated, ready_set, cpm)


@router.delete("/api/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Delete a user's task and cascade its dependencies and reward record."""
    task = (
        db.query(Task)
        .filter(Task.id == task_id, Task.user_id == current_user.id)
        .first()
    )
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )
    db.delete(task)
    db.commit()


@router.post("/api/tasks/{task_id}/complete", response_model=TaskCompleteResponse)
def complete_task(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskCompleteResponse:
    """Mark a user's task completed, award stars once, and return newly unlocked tasks."""
    task = (
        db.query(Task)
        .filter(Task.id == task_id, Task.user_id == current_user.id)
        .first()
    )
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )

    if task.status != "Completed":
        task.status = "Completed"
        task.completed_at = _utc_now()

    stars_awarded, already_rewarded = award_stars_for_task(db, task)
    db.commit()

    graph, tasks = load_task_graph(db, current_user.id)
    newly_unlocked = mark_task_completed(graph, task_id)
    ready_set = set(get_ready_tasks(graph))
    cpm, _ = compute_safe_cpm(graph)
    completed_task = next(t for t in tasks if t.id == task_id)

    return TaskCompleteResponse(
        task=_serialize_task(completed_task, ready_set, cpm),
        stars_awarded=stars_awarded,
        already_rewarded=already_rewarded,
        newly_unlocked_task_ids=newly_unlocked,
    )


@router.post("/api/dependencies", status_code=status.HTTP_201_CREATED)
def add_dependency(
    payload: DependencyCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Add a directed dependency between two tasks owned by the authenticated user."""
    graph, _ = load_task_graph(db, current_user.id)
    try:
        graph.add_dependency(payload.prerequisite_id, payload.dependent_id)
        cycle = graph.detect_cycle()
        if cycle is not None:
            raise CycleDetectedError(cycle)
    except (
        InvalidDependencyError,
        DuplicateDependencyError,
        CycleDetectedError,
    ) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    db.add(
        Dependency(
            prerequisite_id=payload.prerequisite_id,
            dependent_id=payload.dependent_id,
        )
    )
    db.commit()
    return {
        "prerequisite_id": payload.prerequisite_id,
        "dependent_id": payload.dependent_id,
        "status": "created",
    }


@router.delete("/api/dependencies", status_code=status.HTTP_204_NO_CONTENT)
def remove_dependency(
    prerequisite_id: str,
    dependent_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Remove a directed dependency edge owned by the authenticated user."""
    user_task_ids = {
        tid
        for (tid,) in db.query(Task.id).filter(Task.user_id == current_user.id).all()
    }
    if prerequisite_id not in user_task_ids or dependent_id not in user_task_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Dependency '{prerequisite_id} -> {dependent_id}' not found.",
        )

    dep = (
        db.query(Dependency)
        .filter(
            Dependency.prerequisite_id == prerequisite_id,
            Dependency.dependent_id == dependent_id,
        )
        .first()
    )
    if dep is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Dependency '{prerequisite_id} -> {dependent_id}' not found.",
        )
    db.delete(dep)
    db.commit()


@router.get("/api/graph", response_model=GraphResponse)
def get_graph_analysis(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GraphResponse:
    """Return full graph topology, BFS levels, cycle status, ready tasks, and CPM metrics."""
    graph, tasks = load_task_graph(db, current_user.id)
    ready_ids = get_ready_tasks(graph)
    ready_set = set(ready_ids)

    cycle = graph.detect_cycle()
    has_cycle = cycle is not None

    levels_by_task: dict[str, int] = {}
    cpm: Optional[CriticalPathResult] = None

    if not has_cycle:
        levels = graph.bfs_dependency_levels()
        for lvl, ids in levels.items():
            for tid in ids:
                levels_by_task[tid] = lvl
        cpm = graph.compute_critical_path()

    nodes: list[GraphNodeResponse] = []
    for task in tasks:
        metric = cpm.task_metrics.get(task.id) if cpm else None
        nodes.append(
            GraphNodeResponse(
                id=task.id,
                title=task.title,
                description=task.description,
                duration=task.estimated_duration,
                priority=task.priority,  # type: ignore[arg-type]
                status=task.status,  # type: ignore[arg-type]
                deadline=task.deadline,
                level=levels_by_task.get(task.id, 0),
                earliest_start=metric.earliest_start if metric else None,
                earliest_finish=metric.earliest_finish if metric else None,
                latest_start=metric.latest_start if metric else None,
                latest_finish=metric.latest_finish if metric else None,
                slack=metric.slack if metric else None,
                is_critical=metric.is_critical if metric else False,
                is_ready=task.id in ready_set,
                prerequisite_ids=graph.get_prerequisites(task.id),
                dependent_ids=graph.get_dependents(task.id),
            )
        )

    edges: list[GraphEdgeResponse] = []
    for u, v in graph.get_edges():
        is_crit_edge = False
        if cpm is not None:
            mu = cpm.task_metrics[u]
            mv = cpm.task_metrics[v]
            is_crit_edge = (
                mu.is_critical
                and mv.is_critical
                and mu.earliest_finish == mv.earliest_start
            )
        edges.append(
            GraphEdgeResponse(
                id=f"{u}->{v}",
                source=u,
                target=v,
                is_critical_edge=is_crit_edge,
            )
        )

    return GraphResponse(
        nodes=nodes,
        edges=edges,
        has_cycle=has_cycle,
        cycle=cycle,
        topological_order=cpm.topological_order if cpm else [],
        critical_path=cpm.critical_path if cpm else [],
        ready_task_ids=ready_ids,
        minimum_completion_time=cpm.minimum_completion_time if cpm else 0,
    )
