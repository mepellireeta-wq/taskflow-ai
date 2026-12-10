"""Smart sequential daily scheduling and per-user settings endpoints."""

from __future__ import annotations

import json
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models import DailyPlan, User, UserPreference
from app.schemas.schedule import (
    ScheduleGenerateRequest,
    ScheduleResponse,
    ScheduledSlotResponse,
    UnscheduledTaskResponse,
    UserPreferenceResponse,
    UserPreferenceUpdate,
)
from app.services.graph_engine import CycleDetectedError
from app.services.graph_sync import load_task_graph
from app.services.scheduler import generate_daily_schedule

router = APIRouter(tags=["Scheduler & Settings"])


def _get_or_create_preferences(db: Session, user: User) -> UserPreference:
    prefs = (
        db.query(UserPreference)
        .filter(UserPreference.user_id == user.id)
        .first()
    )
    if prefs is None:
        prefs = UserPreference(
            user_id=user.id,
            display_name=user.display_name,
            default_available_hours=6.0,
            workday_start_hour=9,
        )
        db.add(prefs)
        db.commit()
        db.refresh(prefs)
    return prefs


def _slot_to_dict(slot) -> dict:
    return {
        "task_id": slot.task_id,
        "title": slot.title,
        "duration": slot.duration,
        "priority": slot.priority,
        "is_critical": slot.is_critical,
        "slack": slot.slack,
        "start_minute": slot.start_minute,
        "end_minute": slot.end_minute,
        "start_at": slot.start_at.isoformat(),
        "end_at": slot.end_at.isoformat(),
        "deadline": slot.deadline.isoformat() if slot.deadline else None,
    }


def _unscheduled_to_dict(item) -> dict:
    return {
        "task_id": item.task_id,
        "title": item.title,
        "duration": item.duration,
        "priority": item.priority,
        "is_critical": item.is_critical,
        "reason": item.reason,
        "deadline": item.deadline.isoformat() if item.deadline else None,
    }


@router.post("/api/schedule/generate", response_model=ScheduleResponse)
def generate_schedule_endpoint(
    payload: ScheduleGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ScheduleResponse:
    """Generate and persist a sequential non-overlapping daily schedule for `current_user`."""
    prefs = _get_or_create_preferences(db, current_user)
    plan_date = payload.plan_date or date.today()
    available_hours = (
        payload.available_hours
        if payload.available_hours is not None
        else prefs.default_available_hours
    )
    start_hour = (
        payload.workday_start_hour
        if payload.workday_start_hour is not None
        else prefs.workday_start_hour
    )
    day_start = datetime(plan_date.year, plan_date.month, plan_date.day, start_hour, 0, 0)

    graph, _ = load_task_graph(db, current_user.id)
    try:
        result = generate_daily_schedule(
            graph=graph,
            available_hours=available_hours,
            day_start=day_start,
        )
    except (CycleDetectedError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    scheduled_dicts = [_slot_to_dict(s) for s in result.scheduled_tasks]
    unscheduled_dicts = [_unscheduled_to_dict(u) for u in result.unscheduled_tasks]

    plan = (
        db.query(DailyPlan)
        .filter(DailyPlan.user_id == current_user.id, DailyPlan.plan_date == plan_date)
        .first()
    )
    if plan is None:
        plan = DailyPlan(
            user_id=current_user.id,
            plan_date=plan_date,
            available_hours=available_hours,
        )
        db.add(plan)

    plan.available_hours = available_hours
    plan.total_scheduled_minutes = result.total_scheduled_minutes
    plan.minimum_parallel_completion_time = result.minimum_parallel_completion_time
    plan.is_overloaded = result.is_overloaded
    plan.critical_path_json = json.dumps(result.critical_path)
    plan.scheduled_slots_json = json.dumps(scheduled_dicts)
    plan.unscheduled_tasks_json = json.dumps(unscheduled_dicts)
    db.commit()

    return ScheduleResponse(
        has_plan=True,
        plan_date=plan_date,
        available_hours=available_hours,
        total_available_minutes=result.total_available_minutes,
        total_scheduled_minutes=result.total_scheduled_minutes,
        remaining_free_minutes=result.remaining_free_minutes,
        total_required_minutes=result.total_required_minutes,
        minimum_parallel_completion_time=result.minimum_parallel_completion_time,
        is_overloaded=result.is_overloaded,
        critical_path=result.critical_path,
        ready_tasks_initial=result.ready_tasks_initial,
        scheduled_tasks=[ScheduledSlotResponse(**d) for d in scheduled_dicts],
        unscheduled_tasks=[UnscheduledTaskResponse(**d) for d in unscheduled_dicts],
    )


@router.get("/api/schedule/today", response_model=ScheduleResponse)
def get_today_schedule(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ScheduleResponse:
    """Return today's persisted daily plan for `current_user`."""
    today = date.today()
    prefs = _get_or_create_preferences(db, current_user)
    plan = (
        db.query(DailyPlan)
        .filter(DailyPlan.user_id == current_user.id, DailyPlan.plan_date == today)
        .first()
    )

    if plan is None:
        total_avail = round(prefs.default_available_hours * 60)
        return ScheduleResponse(
            has_plan=False,
            plan_date=today,
            available_hours=prefs.default_available_hours,
            total_available_minutes=total_avail,
            total_scheduled_minutes=0,
            remaining_free_minutes=total_avail,
            total_required_minutes=0,
            minimum_parallel_completion_time=0,
            is_overloaded=False,
            critical_path=[],
            ready_tasks_initial=[],
            scheduled_tasks=[],
            unscheduled_tasks=[],
        )

    scheduled_dicts = json.loads(plan.scheduled_slots_json)
    unscheduled_dicts = json.loads(plan.unscheduled_tasks_json)
    critical_path = json.loads(plan.critical_path_json)
    total_avail = round(plan.available_hours * 60)
    total_required = sum(s["duration"] for s in scheduled_dicts) + sum(
        u["duration"] for u in unscheduled_dicts
    )

    return ScheduleResponse(
        has_plan=True,
        plan_date=plan.plan_date,
        available_hours=plan.available_hours,
        total_available_minutes=total_avail,
        total_scheduled_minutes=plan.total_scheduled_minutes,
        remaining_free_minutes=max(0, total_avail - plan.total_scheduled_minutes),
        total_required_minutes=total_required,
        minimum_parallel_completion_time=plan.minimum_parallel_completion_time,
        is_overloaded=plan.is_overloaded,
        critical_path=critical_path,
        ready_tasks_initial=[],
        scheduled_tasks=[ScheduledSlotResponse(**d) for d in scheduled_dicts],
        unscheduled_tasks=[UnscheduledTaskResponse(**d) for d in unscheduled_dicts],
    )


@router.get("/api/settings", response_model=UserPreferenceResponse)
def get_settings_endpoint(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserPreferenceResponse:
    """Return workspace preferences for `current_user`."""
    prefs = _get_or_create_preferences(db, current_user)
    return UserPreferenceResponse.model_validate(prefs)


@router.put("/api/settings", response_model=UserPreferenceResponse)
def update_settings_endpoint(
    payload: UserPreferenceUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserPreferenceResponse:
    """Update workspace preferences for `current_user`."""
    prefs = _get_or_create_preferences(db, current_user)
    if payload.display_name is not None:
        cleaned = payload.display_name.strip()
        if not cleaned:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Display name cannot be blank.",
            )
        prefs.display_name = cleaned
        current_user.display_name = cleaned
    if payload.default_available_hours is not None:
        prefs.default_available_hours = payload.default_available_hours
    if payload.workday_start_hour is not None:
        prefs.workday_start_hour = payload.workday_start_hour

    db.commit()
    db.refresh(prefs)
    return UserPreferenceResponse.model_validate(prefs)
