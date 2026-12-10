"""Gamification rewards and productivity analytics REST endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models import User
from app.services.reward_service import get_analytics_summary, get_rewards_summary

router = APIRouter(tags=["Rewards & Analytics"])


@router.get("/api/rewards")
def read_rewards(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return star balance, streaks, badges, and completed task reward history."""
    return get_rewards_summary(db, user_id=current_user.id)


@router.get("/api/analytics")
def read_analytics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return daily/weekly productivity statistics and chart data."""
    return get_analytics_summary(db, user_id=current_user.id)
