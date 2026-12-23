"""Phase 5 API integration tests for Tasks, Dependencies, Graph, and Scheduler endpoints."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.db.database import Base, create_db_engine, get_db, init_db
from app.main import create_app


@pytest.fixture()
def client(tmp_path):
    db_file = tmp_path / "test_api.db"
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
                "email": "student@taskflow.ai",
                "display_name": "Student",
                "password": "password123",
            },
        )
        assert reg.status_code == 201
        test_client.headers.update({"Authorization": f"Bearer {reg.json()['access_token']}"})
        yield test_client

    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()


def test_root_and_empty_initial_state(client):
    root_res = client.get("/")
    assert root_res.status_code == 200
    assert root_res.json()["docs"] == "/docs"

    assert client.get("/api/tasks").json() == []
    graph = client.get("/api/graph").json()
    assert graph["nodes"] == []
    assert graph["edges"] == []
    assert not graph["has_cycle"]

    today_sched = client.get("/api/schedule/today").json()
    assert not today_sched["has_plan"]
    assert today_sched["scheduled_tasks"] == []


def test_task_crud_and_dependency_validation(client):
    # Create task A
    res_a = client.post(
        "/api/tasks",
        json={
            "title": "Read Graph Theory",
            "description": "Review BFS, DFS, and DAGs",
            "estimated_duration": 30,
            "priority": "High",
        },
    )
    assert res_a.status_code == 201
    task_a = res_a.json()
    assert task_a["is_ready"] is True

    # Create task B depending on A
    res_b = client.post(
        "/api/tasks",
        json={
            "title": "Implement CPM",
            "estimated_duration": 60,
            "priority": "Medium",
            "prerequisite_ids": [task_a["id"]],
        },
    )
    assert res_b.status_code == 201
    task_b = res_b.json()
    assert task_b["prerequisite_ids"] == [task_a["id"]]
    assert task_b["is_ready"] is False

    # Reject unknown prerequisite
    bad_dep = client.post(
        "/api/tasks",
        json={
            "title": "Invalid Task",
            "estimated_duration": 20,
            "prerequisite_ids": ["nonexistent_id"],
        },
    )
    assert bad_dep.status_code == 400

    # Reject circular dependency: trying to make A depend on B
    cycle_attempt = client.put(
        f"/api/tasks/{task_a['id']}",
        json={"prerequisite_ids": [task_b["id"]]},
    )
    assert cycle_attempt.status_code == 400
    assert "Circular dependency detected" in cycle_attempt.json()["detail"]

    # Reject duplicate dependency via /api/dependencies
    dup_edge = client.post(
        "/api/dependencies",
        json={"prerequisite_id": task_a["id"], "dependent_id": task_b["id"]},
    )
    assert dup_edge.status_code == 400


def test_complete_task_awards_stars_once_and_unlocks_dependents(client):
    a = client.post(
        "/api/tasks",
        json={"title": "Step 1", "estimated_duration": 30, "priority": "High"},
    ).json()
    b = client.post(
        "/api/tasks",
        json={
            "title": "Step 2",
            "estimated_duration": 45,
            "priority": "Low",
            "prerequisite_ids": [a["id"]],
        },
    ).json()

    # Complete A -> earns 5 stars (High) and unlocks B
    comp_1 = client.post(f"/api/tasks/{a['id']}/complete")
    assert comp_1.status_code == 200
    body_1 = comp_1.json()
    assert body_1["stars_awarded"] == 5
    assert body_1["already_rewarded"] is False
    assert body_1["newly_unlocked_task_ids"] == [b["id"]]
    assert body_1["task"]["status"] == "Completed"

    # Completing A a second time must NOT award duplicate stars
    comp_2 = client.post(f"/api/tasks/{a['id']}/complete")
    assert comp_2.status_code == 200
    body_2 = comp_2.json()
    assert body_2["stars_awarded"] == 0
    assert body_2["already_rewarded"] is True

    # Even if reopened and re-completed, stars must still only be awarded once
    client.put(f"/api/tasks/{a['id']}", json={"status": "Pending"})
    comp_3 = client.post(f"/api/tasks/{a['id']}/complete")
    assert comp_3.json()["stars_awarded"] == 0
    assert comp_3.json()["already_rewarded"] is True


def test_graph_endpoint_and_schedule_generation_and_persistence(client):
    # Canonical branching graph: A->B, A->C, B->D, C->E, D->E
    a = client.post("/api/tasks", json={"title": "A", "estimated_duration": 30, "priority": "High"}).json()
    b = client.post("/api/tasks", json={"title": "B", "estimated_duration": 45, "priority": "Medium", "prerequisite_ids": [a["id"]]}).json()
    c = client.post("/api/tasks", json={"title": "C", "estimated_duration": 20, "priority": "Low", "prerequisite_ids": [a["id"]]}).json()
    d = client.post("/api/tasks", json={"title": "D", "estimated_duration": 60, "priority": "High", "prerequisite_ids": [b["id"]]}).json()
    e = client.post("/api/tasks", json={"title": "E", "estimated_duration": 15, "priority": "Medium", "prerequisite_ids": [c["id"], d["id"]]}).json()

    graph_res = client.get("/api/graph")
    assert graph_res.status_code == 200
    graph = graph_res.json()
    assert not graph["has_cycle"]
    assert graph["minimum_completion_time"] == 150
    assert graph["critical_path"] == [a["id"], b["id"], d["id"], e["id"]]
    assert graph["ready_task_ids"] == [a["id"]]

    crit_edges = [edge["id"] for edge in graph["edges"] if edge["is_critical_edge"]]
    assert f"{a['id']}->{b['id']}" in crit_edges
    assert f"{b['id']}->{d['id']}" in crit_edges
    assert f"{d['id']}->{e['id']}" in crit_edges
    assert f"{a['id']}->{c['id']}" not in crit_edges

    # Generate schedule for 2 hours (120 min) -> overload! Only A(30), B(45), C(20) fit (95m), D(60) & E(15) unscheduled
    sched_res = client.post("/api/schedule/generate", json={"available_hours": 2.0})
    assert sched_res.status_code == 200
    sched = sched_res.json()
    assert sched["is_overloaded"] is True
    assert sched["total_scheduled_minutes"] == 95
    assert [s["task_id"] for s in sched["scheduled_tasks"]] == [a["id"], b["id"], c["id"]]
    assert {u["task_id"] for u in sched["unscheduled_tasks"]} == {d["id"], e["id"]}

    # Verify /api/schedule/today returns the persisted plan
    today_res = client.get("/api/schedule/today")
    assert today_res.status_code == 200
    assert today_res.json()["has_plan"] is True
    assert today_res.json()["total_scheduled_minutes"] == 95


def test_delete_task_and_settings_endpoints(client):
    a = client.post("/api/tasks", json={"title": "Temp", "estimated_duration": 25}).json()
    del_res = client.delete(f"/api/tasks/{a['id']}")
    assert del_res.status_code == 204
    assert client.get(f"/api/tasks/{a['id']}").status_code == 404

    settings = client.get("/api/settings").json()
    assert settings["default_available_hours"] == 6.0

    updated = client.put(
        "/api/settings",
        json={"display_name": "Alex", "default_available_hours": 4.5, "workday_start_hour": 8},
    )
    assert updated.status_code == 200
    assert updated.json()["display_name"] == "Alex"
    assert updated.json()["default_available_hours"] == 4.5
    assert updated.json()["workday_start_hour"] == 8


def test_end_to_end_reschedule_and_dependency_removal_flow(client):
    t1 = client.post("/api/tasks", json={"title": "Outline", "estimated_duration": 30, "priority": "High"}).json()
    t2 = client.post("/api/tasks", json={"title": "Draft", "estimated_duration": 90, "priority": "Medium", "prerequisite_ids": [t1["id"]]}).json()

    # Schedule for 1 hour -> only Outline fits, Draft unscheduled
    sched_1 = client.post("/api/schedule/generate", json={"available_hours": 1.0}).json()
    assert [s["task_id"] for s in sched_1["scheduled_tasks"]] == [t1["id"]]
    assert [u["task_id"] for u in sched_1["unscheduled_tasks"]] == [t2["id"]]

    # Complete Outline -> earns 5 stars and unlocks Draft
    comp = client.post(f"/api/tasks/{t1['id']}/complete").json()
    assert comp["stars_awarded"] == 5
    assert comp["newly_unlocked_task_ids"] == [t2["id"]]

    # Reschedule unfinished tasks with 2 hours -> Draft now fits!
    sched_2 = client.post("/api/schedule/generate", json={"available_hours": 2.0}).json()
    assert [s["task_id"] for s in sched_2["scheduled_tasks"]] == [t2["id"]]
    assert sched_2["unscheduled_tasks"] == []

    # Remove dependency edge cleanly
    del_edge = client.delete(
        f"/api/dependencies?prerequisite_id={t1['id']}&dependent_id={t2['id']}"
    )
    assert del_edge.status_code == 204
    assert client.get(f"/api/tasks/{t2['id']}").json()["prerequisite_ids"] == []


def test_import_bridge_plan_resolves_titles_and_rejects_cycles(client):
    res = client.post(
        "/api/tasks/import-plan",
        json={
            "tasks": [
                {"title": "DSA Trees", "estimated_duration": 60, "priority": "High", "depends_on": []},
                {
                    "title": "Graph Algorithms",
                    "estimated_duration": 90,
                    "priority": "Medium",
                    "depends_on": ["dsa trees", "Missing Task"],
                },
            ]
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert len(body["imported_tasks"]) == 2
    assert len(body["warnings"]) == 1
    by_title = {t["title"]: t for t in body["imported_tasks"]}
    assert by_title["Graph Algorithms"]["prerequisite_ids"] == [by_title["DSA Trees"]["id"]]
    assert by_title["Graph Algorithms"]["is_ready"] is False

    # Cycle inside imported batch must roll back cleanly
    cycle_res = client.post(
        "/api/tasks/import-plan",
        json={
            "tasks": [
                {"title": "Cycle A", "estimated_duration": 30, "depends_on": ["Cycle B"]},
                {"title": "Cycle B", "estimated_duration": 30, "depends_on": ["Cycle A"]},
            ]
        },
    )
    assert cycle_res.status_code == 400
    assert "Circular dependency detected" in cycle_res.json()["detail"]
    all_titles = {t["title"] for t in client.get("/api/tasks").json()}
    assert "Cycle A" not in all_titles
    assert "Cycle B" not in all_titles
