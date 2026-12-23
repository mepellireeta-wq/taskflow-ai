"""SQLAlchemy database engine, session management, and fast SQLite pragmas."""

from __future__ import annotations

from typing import Generator

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    """Declarative base for all SQLAlchemy ORM models."""


def _configure_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
    """Enable SQLite foreign keys, WAL concurrency, and busy timeout."""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA synchronous=NORMAL")
    cursor.execute("PRAGMA busy_timeout=5000")
    cursor.close()


def normalize_database_url(database_url: str) -> str:
    """Normalize PostgreSQL URLs to use psycopg v3 when no driver is specified."""
    if database_url.startswith("postgres://"):
        return "postgresql+psycopg://" + database_url[len("postgres://") :]
    if database_url.startswith("postgresql://"):
        return "postgresql+psycopg://" + database_url[len("postgresql://") :]
    return database_url


def create_db_engine(database_url: str | None = None) -> Engine:
    """Create a configured SQLAlchemy Engine for SQLite or PostgreSQL."""
    raw_url = database_url or get_settings().database_url
    url = normalize_database_url(raw_url)
    is_sqlite = url.startswith("sqlite")
    if is_sqlite:
        db_engine = create_engine(
            url,
            connect_args={"check_same_thread": False, "timeout": 15},
        )
        event.listen(db_engine, "connect", _configure_sqlite_foreign_keys)
    else:
        db_engine = create_engine(url, pool_pre_ping=True)
    return db_engine


engine = create_db_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def init_db(target_engine: Engine | None = None) -> None:
    """Create all database tables and upgrade legacy SQLite columns if needed."""
    import app.models  # noqa: F401

    eng = target_engine or engine
    inspector = inspect(eng)
    is_sqlite = eng.dialect.name == "sqlite"

    # Archive legacy single-user tables if upgrading an existing pre-auth SQLite DB
    if is_sqlite and inspector.has_table("tasks"):
        task_cols = {col["name"] for col in inspector.get_columns("tasks")}
        if "user_id" not in task_cols:
            with eng.begin() as conn:
                conn.execute(text("PRAGMA foreign_keys=OFF"))
                for tbl in (
                    "dependencies",
                    "rewards",
                    "daily_plans",
                    "user_preferences",
                    "tasks",
                ):
                    if inspector.has_table(tbl):
                        conn.execute(text(f"DROP TABLE IF EXISTS legacy_{tbl}"))
                        conn.execute(text(f"ALTER TABLE {tbl} RENAME TO legacy_{tbl}"))
                conn.execute(text("PRAGMA foreign_keys=ON"))

    # Add verification columns if upgrading an existing SQLite `users` table
    if is_sqlite and inspector.has_table("users"):
        user_cols = {col["name"] for col in inspector.get_columns("users")}
        with eng.begin() as conn:
            if "is_verified" not in user_cols:
                conn.execute(
                    text("ALTER TABLE users ADD COLUMN is_verified BOOLEAN NOT NULL DEFAULT 1")
                )
            if "verification_code" not in user_cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN verification_code VARCHAR(16)"))
            if "verification_expires_at" not in user_cols:
                conn.execute(
                    text("ALTER TABLE users ADD COLUMN verification_expires_at DATETIME")
                )

    Base.metadata.create_all(bind=eng)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a transactional database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
