"""Authentication endpoints: register, login, and current-user profile."""

from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, is_admin_user
from app.core.security import create_access_token, hash_password, verify_password
from app.db.database import get_db
from app.models import User, UserPreference
from app.schemas.auth import (
    TokenResponse,
    UserLoginRequest,
    UserRegisterRequest,
    UserResponse,
)
from app.services.email_service import send_welcome_email, smtp_is_configured

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _serialize_user(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        is_admin=is_admin_user(user),
        created_at=user.created_at,
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: UserRegisterRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Create a user account, queue welcome email if SMTP is configured, and return a JWT."""
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email already exists.",
        )

    user = User(
        email=payload.email,
        display_name=payload.display_name,
        password_hash=hash_password(payload.password),
        is_verified=True,
    )
    db.add(user)
    db.flush()

    db.add(
        UserPreference(
            user_id=user.id,
            display_name=user.display_name,
            default_available_hours=6.0,
            workday_start_hour=9,
        )
    )
    db.commit()
    db.refresh(user)

    email_queued = smtp_is_configured()
    if email_queued:
        background_tasks.add_task(send_welcome_email, user.email, user.display_name)

    token = create_access_token(
        user_id=user.id,
        email=user.email,
        expires_minutes=None if payload.remember_me else 1440,
    )
    return TokenResponse(
        access_token=token,
        welcome_email_queued=email_queued,
        user=_serialize_user(user),
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: UserLoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Authenticate an existing user and issue a JWT."""
    user = db.query(User).filter(User.email == payload.email).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = create_access_token(
        user_id=user.id,
        email=user.email,
        expires_minutes=None if payload.remember_me else 1440,
    )
    return TokenResponse(
        access_token=token,
        user=_serialize_user(user),
    )


@router.get("/me", response_model=UserResponse)
def read_current_user(current_user: User = Depends(get_current_user)) -> UserResponse:
    """Return the currently authenticated user's profile."""
    return _serialize_user(current_user)
