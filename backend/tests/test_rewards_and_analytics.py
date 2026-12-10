"""Phase 9 tests for Star Rewards, streaks, achievement badges, and Analytics endpoints."""

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.db.database import Base, create_db_engine, get_db, init_db
from app.main import create_app
from app.services.reward_service import compute_streaks


@pytest.fixture()
def rewards_client(tmp_path):
    db_file = tmp_path / "test_rewards.db"
    test_engine = create_db_engine(f"sqlite:///{db_file}")
    init_db(test_engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    app = create_app()

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        reg = test_client.post(
            "/api/auth/register",
            json={
                "email": "rewards@taskflow.ai",
                "display_name": "Rewards Student",
                "password": "password123",
            },
        )
        assert reg.status_code == 201
        test_client.headers.update({"Authorization": f"Bearer {reg.json()['access_token']}"})
        yield test_client

    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()


def test_compute_streaks_logic():
    today = date(2026, 12, 9)
    assert compute_streaks(set(), reference_date=today) == (0, 0)

    # 3-day streak ending today, plus an older 4-day streak
    dates = {
        date(2026, 11, 1),
        date(2026, 11, 2),
        date(2026, 11, 3),
        date(2026, 11, 4),
        date(2026, 12, 7),
        date(2026, 12, 8),
        date(2026, 12, 9),
    }
    assert compute_streaks(dates, reference_date=today) == (3, 4)

    # Streak ending yesterday still counts as active current streak
    yesterday_only = {today - timedelta(days=2), today - timedelta(days=1)}
    assert compute_streaks(yesterday_only, reference_date=today) == (2, 2)

    # Gap of 2+ days resets current streak to 0
    stale = {today - timedelta(days=3), today - timedelta(days=2)}
    assert compute_streaks(stale, reference_date=today) == (0, 2)


def test_rewards_and_analytics_endpoints(rewards_client):
    # Empty initial state
    empty_rewards = rewards_client.get("/api/rewards").json()
    assert empty_rewards["total_stars"] == 0
    assert empty_rewards["current_streak"] == 0

    empty_analytics = rewards_client.get("/api/analytics").json()
    assert empty_analytics["total_tasks"] == 0
    assert len(empty_analytics["weekly_series"]) == 7

    # Create High(60m), Medium(30m), Low(20m) + 1 pending task(40m)
    t_high = rewards_client.post("/api/tasks", json={"title": "Critical Task", "estimated_duration": 60, "priority": "High"}).json()
    t_med = rewards_client.post("/api/tasks", json={"title": "Medium Task", "estimated_duration": 30, "priority": "Medium"}).json()
    t_low = rewards_client.post("/api/tasks", json={"title": "Low Task", "estimated_duration": 20, "priority": "Low"}).json()
    rewards_client.post("/api/tasks", json={"title": "Pending Task", "estimated_duration": 40, "priority": "Medium"})

    rewards_client.post(f"/api/tasks/{t_high['id']}/complete")
    rewards_client.post(f"/api/tasks/{t_med['id']}/complete")
    rewards_client.post(f"/api/tasks/{t_low['id']}/complete")
    # Duplicate completion must not add extra stars
    rewards_client.post(f"/api/tasks/{t_high['id']}/complete")

    rewards = rewards_client.get("/api/rewards").json()
    assert rewards["total_stars"] == 45  # 20 + 15 + 10
    assert rewards["stars_by_priority"] == {"High": 20, "Medium": 15, "Low": 10}
    assert rewards["current_streak"] == 1
    assert rewards["weekly_completed_tasks"] == 3
    assert rewards["daily_completion_percentage"] == 75.0
    assert len(rewards["completed_history"]) == 3

    badge_map = {b["id"]: b["earned"] for b in rewards["badges"]}
    assert badge_map["first_step"] is True
    assert badge_map["critical_finisher"] is True
    assert badge_map["star_collector"] is False

    analytics = rewards_client.get("/api/analytics").json()
    assert analytics["total_tasks"] == 4
    assert analytics["completed_tasks"] == 3
    assert analytics["pending_tasks"] == 1
    assert analytics["completion_rate"] == 75.0
    assert analytics["total_time_spent_minutes"] == 110
    assert analytics["total_planned_minutes"] == 150
    assert analytics["weekly_series"][-1]["completed_tasks"] == 3
    assert analytics["weekly_series"][-1]["stars_earned"] == 45
