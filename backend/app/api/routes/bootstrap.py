"""Single-request workspace bootstrap endpoint using one shared graph/DB pass."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, is_admin_user
from app.api.routes.admin import build_users_summary
from app.api.routes.auth import _serialize_user
from app.api.routes.scheduler import _get_or_create_preferences, get_today_schedule
from app.api.routes.tasks import _serialize_task
from app.db.database import get_db
from app.models import User
from app.schemas.schedule import UserPreferenceResponse
from app.schemas.task import GraphEdgeResponse, GraphNodeResponse, GraphResponse
from app.services.graph_sync import compute_safe_cpm, load_task_graph
from app.services.reward_service import get_analytics_summary, get_rewards_summary
from app.services.scheduler import get_ready_tasks

router = APIRouter(tags=["Bootstrap"])


@router.get("/api/bootstrap")
def bootstrap_workspace(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return all dashboard/workspace state in one fast pass."""
    graph, tasks = load_task_graph(db, current_user.id)
    ready_ids = get_ready_tasks(graph)
    ready_set = set(ready_ids)
    cpm, cycle = compute_safe_cpm(graph)
    has_cycle = cycle is not None

    levels_by_task: dict[str, int] = {}
    if not has_cycle:
        for lvl, ids in graph.bfs_dependency_levels().items():
            for tid in ids:
                levels_by_task[tid] = lvl

    serialized_tasks = [_serialize_task(t, ready_set, cpm) for t in tasks]

    graph_nodes = []
    for task in tasks:
        metric = cpm.task_metrics.get(task.id) if cpm else None
        graph_nodes.append(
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

    graph_edges = []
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
        graph_edges.append(
            GraphEdgeResponse(
                id=f"{u}->{v}",
                source=u,
                target=v,
                is_critical_edge=is_crit_edge,
            )
        )

    graph_payload = GraphResponse(
        nodes=graph_nodes,
        edges=graph_edges,
        has_cycle=has_cycle,
        cycle=cycle,
        topological_order=cpm.topological_order if cpm else [],
        critical_path=cpm.critical_path if cpm else [],
        ready_task_ids=ready_ids,
        minimum_completion_time=cpm.minimum_completion_time if cpm else 0,
    )

    prefs = _get_or_create_preferences(db, current_user)
    is_owner = is_admin_user(current_user)

    return {
        "user": _serialize_user(current_user),
        "tasks": serialized_tasks,
        "graph": graph_payload,
        "schedule": get_today_schedule(current_user=current_user, db=db),
        "settings": UserPreferenceResponse.model_validate(prefs),
        "rewards": get_rewards_summary(db=db, user_id=current_user.id),
        "analytics": get_analytics_summary(db=db, user_id=current_user.id),
        "admin_summary": build_users_summary(db) if is_owner else None,
    }
