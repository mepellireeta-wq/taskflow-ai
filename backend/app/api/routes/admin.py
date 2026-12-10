"""Owner-only database user count endpoint (zero credentials or task exposure)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.db.database import get_db
from app.models import User
from app.schemas.auth import AdminUsersSummaryResponse

router = APIRouter(prefix="/api/admin", tags=["Owner Stats"])


def build_users_summary(db: Session) -> AdminUsersSummaryResponse:
    """Compute aggregate user counts without reading or returning credentials/tasks."""
    total_users = db.query(func.count(User.id)).scalar() or 0
    cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=7)
    recent_signups_7d = (
        db.query(func.count(User.id)).filter(User.created_at >= cutoff).scalar() or 0
    )
    return AdminUsersSummaryResponse(
        total_users=total_users,
        recent_signups_7d=recent_signups_7d,
    )


@router.get("/users-summary", response_model=AdminUsersSummaryResponse)
def read_users_summary(
    _admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminUsersSummaryResponse:
    """Return ONLY numeric user counts to the configured owner (`ADMIN_EMAIL`)."""
    return build_users_summary(db)
