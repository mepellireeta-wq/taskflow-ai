"""Phase 4 tests for FastAPI app startup, SQLite schema, FK cascades, and DB constraints."""

from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.core.security import hash_password
from app.db.database import Base, create_db_engine, get_db, init_db, normalize_database_url
from app.main import create_app
from app.models import DailyPlan, Dependency, Reward, Task, User


@pytest.fixture()
def test_db_session(tmp_path):
    db_file = tmp_path / "test_taskflow.db"
    test_engine = create_db_engine(f"sqlite:///{db_file}")
    init_db(test_engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    session = TestingSession()
    try:
        yield test_engine, session, TestingSession
    finally:
        session.close()
        Base.metadata.drop_all(bind=test_engine)
        test_engine.dispose()


def test_sqlite_tables_created(test_db_session):
    test_engine, _, _ = test_db_session
    inspector = inspect(test_engine)
    table_names = set(inspector.get_table_names())
    assert {
        "users",
        "tasks",
        "dependencies",
        "daily_plans",
        "rewards",
        "user_preferences",
    }.issubset(table_names)


def test_health_endpoint(test_db_session):
    _, _, TestingSession = test_db_session
    app = create_app()

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {
        "status": "ok",
        "app": "TaskFlow AI",
        "database": "connected",
    }


def test_dependency_constraints_and_cascade_delete(test_db_session):
    _, session, _ = test_db_session

    user = User(
        id="u1",
        email="student@example.com",
        display_name="Student",
        password_hash=hash_password("pass1234"),
    )
    session.add(user)
    session.commit()

    t1 = Task(id="t1", user_id="u1", title="Study Graphs", estimated_duration=60, priority="High")
    t2 = Task(id="t2", user_id="u1", title="Implement CPM", estimated_duration=90, priority="High")
    session.add_all([t1, t2])
    session.commit()

    dep = Dependency(prerequisite_id="t1", dependent_id="t2")
    session.add(dep)
    session.commit()

    session.add(Dependency(prerequisite_id="t1", dependent_id="t2"))
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()

    session.add(Dependency(prerequisite_id="t1", dependent_id="t1"))
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()

    session.add(Reward(user_id="u1", task_id="t1", stars_earned=5, priority_at_completion="High"))
    session.commit()

    session.add(Reward(user_id="u1", task_id="t1", stars_earned=5, priority_at_completion="High"))
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()

    session.delete(session.get(Task, "t1"))
    session.commit()
    assert session.query(Dependency).count() == 0
    assert session.query(Reward).count() == 0


def test_daily_plan_persistence(test_db_session):
    _, session, _ = test_db_session
    user = User(
        id="u1",
        email="planner@example.com",
        display_name="Planner",
        password_hash=hash_password("pass1234"),
    )
    session.add(user)
    session.commit()

    plan = DailyPlan(
        user_id="u1",
        plan_date=date(2026, 12, 9),
        available_hours=5.0,
        total_scheduled_minutes=180,
        minimum_parallel_completion_time=120,
        is_overloaded=False,
        critical_path_json='["t1", "t2"]',
    )
    session.add(plan)
    session.commit()

    fetched = (
        session.query(DailyPlan)
        .filter_by(user_id="u1", plan_date=date(2026, 12, 9))
        .one()
    )
    assert fetched.available_hours == 5.0
    assert fetched.critical_path_json == '["t1", "t2"]'


def test_normalize_database_url():
    assert (
        normalize_database_url("postgres://user:pass@host:5432/db")
        == "postgresql+psycopg://user:pass@host:5432/db"
    )
    assert (
        normalize_database_url("postgresql://user:pass@host:5432/db")
        == "postgresql+psycopg://user:pass@host:5432/db"
    )
    assert normalize_database_url("sqlite:///./taskflow.db") == "sqlite:///./taskflow.db"
