"""Per-user star reward, streak, badge, and productivity analytics service."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session, joinedload

from app.models import Reward, Task
from app.services.graph_sync import compute_safe_cpm, load_task_graph

STAR_REWARDS: dict[str, int] = {
    "High": 20,
    "Medium": 15,
    "Low": 10,
}


def stars_for_priority(priority: str) -> int:
    """Return the star reward value for a given priority level."""
    return STAR_REWARDS.get(priority, 10)


def award_stars_for_task(db: Session, task: Task) -> tuple[int, bool]:
    """Award stars for completing `task` if not already awarded.

    Returns:
        `(stars_awarded_now, already_rewarded)`
    """
    existing = db.query(Reward).filter(Reward.task_id == task.id).first()
    if existing is not None:
        return 0, True

    stars = stars_for_priority(task.priority)
    reward = Reward(
        user_id=task.user_id,
        task_id=task.id,
        stars_earned=stars,
        priority_at_completion=task.priority,
    )
    db.add(reward)
    return stars, False


def compute_streaks(activity_dates: set[date], reference_date: date | None = None) -> tuple[int, int]:
    """Compute `(current_streak, longest_streak)` from a set of completion dates."""
    if not activity_dates:
        return 0, 0

    today = reference_date or datetime.now(timezone.utc).date()
    sorted_dates = sorted(activity_dates)

    longest = 1
    run = 1
    for prev_d, next_d in zip(sorted_dates, sorted_dates[1:]):
        if (next_d - prev_d).days == 1:
            run += 1
            longest = max(longest, run)
        else:
            run = 1

    current = 0
    cursor = today if today in activity_dates else (today - timedelta(days=1))
    while cursor in activity_dates:
        current += 1
        cursor -= timedelta(days=1)

    return current, longest


def get_rewards_summary(
    db: Session, user_id: str, reference_date: date | None = None
) -> dict[str, Any]:
    """Return star balance, streaks, badges, weekly totals, and completion history for `user_id`."""
    today = reference_date or datetime.now(timezone.utc).date()
    rewards = (
        db.query(Reward)
        .filter(Reward.user_id == user_id)
        .options(joinedload(Reward.task))
        .order_by(Reward.awarded_at.desc())
        .all()
    )
    all_tasks = db.query(Task).filter(Task.user_id == user_id).all()

    total_stars = sum(r.stars_earned for r in rewards)
    stars_by_priority = {"High": 0, "Medium": 0, "Low": 0}
    completed_by_priority = {"High": 0, "Medium": 0, "Low": 0}
    activity_dates: set[date] = set()

    week_start = today - timedelta(days=6)
    weekly_stars = 0
    weekly_completed = 0

    history: list[dict[str, Any]] = []
    for r in rewards:
        prio = r.priority_at_completion if r.priority_at_completion in stars_by_priority else "Medium"
        stars_by_priority[prio] += r.stars_earned
        completed_by_priority[prio] += 1

        award_day = r.awarded_at.date()
        activity_dates.add(award_day)
        if week_start <= award_day <= today:
            weekly_stars += r.stars_earned
            weekly_completed += 1

        history.append(
            {
                "task_id": r.task_id,
                "title": r.task.title if r.task else r.task_id,
                "priority": r.priority_at_completion,
                "stars_earned": r.stars_earned,
                "duration": r.task.estimated_duration if r.task else 0,
                "awarded_at": r.awarded_at.isoformat(),
            }
        )

    current_streak, longest_streak = compute_streaks(activity_dates, reference_date=today)

    total_tasks_count = len(all_tasks)
    completed_tasks_count = sum(1 for t in all_tasks if t.status == "Completed")
    daily_completion_pct = (
        round((completed_tasks_count / total_tasks_count) * 100, 1)
        if total_tasks_count > 0
        else 0.0
    )

    graph, _ = load_task_graph(db, user_id=user_id)
    cpm, _ = compute_safe_cpm(graph)
    completed_critical = False
    if cpm:
        completed_critical = any(
            t.status == "Completed" and cpm.task_metrics.get(t.id) and cpm.task_metrics[t.id].is_critical
            for t in all_tasks
        )

    badges = [
        {
            "id": "first_step",
            "name": "First Step",
            "description": "Complete your first task and earn stars.",
            "earned": len(rewards) >= 1,
        },
        {
            "id": "momentum_builder",
            "name": "Momentum Builder",
            "description": "Complete at least 5 tasks.",
            "earned": len(rewards) >= 5,
        },
        {
            "id": "high_impact",
            "name": "High-Impact Finisher",
            "description": "Complete 3 High-priority tasks.",
            "earned": completed_by_priority["High"] >= 3,
        },
        {
            "id": "streak_3",
            "name": "Consistency Streak",
            "description": "Maintain a 3-day completion streak.",
            "earned": longest_streak >= 3,
        },
        {
            "id": "star_collector",
            "name": "Star Collector",
            "description": "Accumulate 100 or more stars.",
            "earned": total_stars >= 100,
        },
        {
            "id": "critical_finisher",
            "name": "Critical Path Master",
            "description": "Complete a task on the DAG Critical Path.",
            "earned": completed_critical,
        },
    ]

    return {
        "total_stars": total_stars,
        "current_streak": current_streak,
        "longest_streak": longest_streak,
        "weekly_stars": weekly_stars,
        "weekly_completed_tasks": weekly_completed,
        "daily_completion_percentage": daily_completion_pct,
        "stars_by_priority": stars_by_priority,
        "badges": badges,
        "completed_history": history,
    }


def get_analytics_summary(
    db: Session, user_id: str, reference_date: date | None = None
) -> dict[str, Any]:
    """Return daily/weekly productivity metrics and chart series for `user_id`."""
    today = reference_date or datetime.now(timezone.utc).date()
    tasks = (
        db.query(Task)
        .filter(Task.user_id == user_id)
        .options(joinedload(Task.reward))
        .all()
    )

    completed_tasks = [t for t in tasks if t.status == "Completed"]
    pending_tasks = [t for t in tasks if t.status != "Completed"]
    total_time_spent_minutes = sum(t.estimated_duration for t in completed_tasks)
    total_planned_minutes = sum(t.estimated_duration for t in tasks)

    day_buckets: dict[date, dict[str, Any]] = {}
    for offset in range(6, -1, -1):
        d = today - timedelta(days=offset)
        day_buckets[d] = {
            "date": d.isoformat(),
            "label": d.strftime("%a"),
            "completed_tasks": 0,
            "minutes_spent": 0,
            "stars_earned": 0,
        }

    for t in completed_tasks:
        done_date = (t.completed_at or t.created_at).date()
        if done_date in day_buckets:
            day_buckets[done_date]["completed_tasks"] += 1
            day_buckets[done_date]["minutes_spent"] += t.estimated_duration
            day_buckets[done_date]["stars_earned"] += t.reward.stars_earned if t.reward else 0

    priority_counts = {"High": 0, "Medium": 0, "Low": 0}
    status_counts = {"Pending": 0, "In Progress": 0, "Completed": 0}
    for t in tasks:
        if t.priority in priority_counts:
            priority_counts[t.priority] += 1
        if t.status in status_counts:
            status_counts[t.status] += 1

    completion_rate = (
        round((len(completed_tasks) / len(tasks)) * 100, 1) if tasks else 0.0
    )
    avg_duration = (
        round(total_planned_minutes / len(tasks), 1) if tasks else 0.0
    )

    return {
        "total_tasks": len(tasks),
        "completed_tasks": len(completed_tasks),
        "pending_tasks": len(pending_tasks),
        "completion_rate": completion_rate,
        "total_time_spent_minutes": total_time_spent_minutes,
        "total_planned_minutes": total_planned_minutes,
        "average_task_duration_minutes": avg_duration,
        "weekly_series": list(day_buckets.values()),
        "priority_breakdown": [
            {"name": k, "value": v} for k, v in priority_counts.items()
        ],
        "status_breakdown": [
            {"name": k, "value": v} for k, v in status_counts.items()
        ],
    }
