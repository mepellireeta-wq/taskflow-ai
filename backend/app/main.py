"""FastAPI application entrypoint for TaskFlow."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.routes.admin import router as admin_router
from app.api.routes.auth import router as auth_router
from app.api.routes.bootstrap import router as bootstrap_router
from app.api.routes.rewards import router as rewards_router
from app.api.routes.scheduler import router as scheduler_router
from app.api.routes.tasks import router as tasks_router
from app.core.config import get_settings
from app.db.database import get_db, init_db


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite tables on application startup."""
    init_db()
    yield


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Critical Path Task Scheduler built on manual Graph DSA algorithms.",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(auth_router)
    application.include_router(admin_router)
    application.include_router(bootstrap_router)
    application.include_router(tasks_router)
    application.include_router(scheduler_router)
    application.include_router(rewards_router)

    @application.get("/", tags=["Health"])
    def root() -> dict[str, str]:
        """Provide API discovery metadata at the root path."""
        return {
            "app": settings.app_name,
            "version": settings.app_version,
            "health": "/api/health",
            "docs": "/docs",
        }

    @application.get("/api/health", tags=["Health"])
    def health_check(db: Session = Depends(get_db)) -> dict[str, str]:
        """Verify FastAPI server and SQLite database connectivity."""
        db.execute(text("SELECT 1"))
        return {
            "status": "ok",
            "app": settings.app_name,
            "database": "connected",
        }

    return application


app = create_app()
