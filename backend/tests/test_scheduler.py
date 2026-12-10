"""Phase 3 unit tests for ready tasks, binary heap priority queue, and sequential scheduler."""

from datetime import datetime, timedelta

import pytest

from app.services.graph_engine import CycleDetectedError, TaskGraph
from app.services.scheduler import (
    ReadyTaskPriorityQueue,
    generate_daily_schedule,
    get_ready_tasks,
    mark_task_completed,
)


def test_ready_tasks_and_dynamic_completion_updates():
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "A", "duration": 30},
            {"task_id": "B", "duration": 30},
            {"task_id": "C", "duration": 45},
            {"task_id": "D", "duration": 20},
        ],
        dependencies=[
            ("A", "C"),
            ("B", "C"),
            ("C", "D"),
        ],
    )

    assert get_ready_tasks(graph) == ["A", "B"]

    # Completing A alone does NOT unlock C because B is still incomplete
    unlocked_after_a = mark_task_completed(graph, "A")
    assert unlocked_after_a == []
    assert get_ready_tasks(graph) == ["B"]

    # Completing B unlocks C
    unlocked_after_b = mark_task_completed(graph, "B")
    assert unlocked_after_b == ["C"]
    assert get_ready_tasks(graph) == ["C"]

    # Completing C unlocks D
    unlocked_after_c = mark_task_completed(graph, "C")
    assert unlocked_after_c == ["D"]
    assert get_ready_tasks(graph) == ["D"]


def test_priority_queue_ordering_factors():
    now = datetime(2026, 12, 9, 9, 0)
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "LowNoDue", "duration": 20, "priority": "Low"},
            {"task_id": "MedLateDue", "duration": 30, "priority": "Medium", "deadline": now + timedelta(hours=6)},
            {"task_id": "MedEarlyDue", "duration": 30, "priority": "Medium", "deadline": now + timedelta(hours=2)},
            {"task_id": "HighTask", "duration": 60, "priority": "High"},
            {"task_id": "MedCrit", "duration": 40, "priority": "Medium"},
            {"task_id": "MedNonCritLong", "duration": 50, "priority": "Medium"},
            {"task_id": "MedNonCritShort", "duration": 15, "priority": "Medium"},
        ]
    )

    pq = ReadyTaskPriorityQueue()
    pq.push(graph.get_task_node("LowNoDue"), is_critical=True, slack=0)
    pq.push(graph.get_task_node("MedLateDue"), is_critical=False, slack=20)
    pq.push(graph.get_task_node("MedEarlyDue"), is_critical=False, slack=20)
    pq.push(graph.get_task_node("HighTask"), is_critical=False, slack=30)
    pq.push(graph.get_task_node("MedCrit"), is_critical=True, slack=0)
    pq.push(graph.get_task_node("MedNonCritLong"), is_critical=False, slack=10)
    pq.push(graph.get_task_node("MedNonCritShort"), is_critical=False, slack=10)

    popped = [pq.pop() for _ in range(len(pq))]
    assert popped == [
        "HighTask",        # High priority beats Medium/Low
        "MedEarlyDue",     # Medium + earliest deadline
        "MedLateDue",      # Medium + later deadline
        "MedCrit",         # Medium + no deadline + critical path (slack 0)
        "MedNonCritShort", # Medium + no deadline + non-critical + shorter duration
        "MedNonCritLong",  # Medium + no deadline + non-critical + longer duration
        "LowNoDue",        # Low priority last
    ]


def test_schedule_empty_and_all_completed():
    empty_res = generate_daily_schedule(TaskGraph(), available_hours=4.0)
    assert empty_res.scheduled_tasks == []
    assert empty_res.unscheduled_tasks == []
    assert empty_res.total_available_minutes == 240
    assert empty_res.total_scheduled_minutes == 0
    assert not empty_res.is_overloaded

    done_graph = TaskGraph.from_tasks(
        tasks=[{"task_id": "Done", "duration": 60, "completed": True}]
    )
    done_res = generate_daily_schedule(done_graph, available_hours=4.0)
    assert done_res.scheduled_tasks == []
    assert done_res.unscheduled_tasks == []
    assert done_res.minimum_parallel_completion_time == 0


def test_sequential_schedule_distinguishes_parallel_cpm_from_individual_slots():
    """Two independent 60-min tasks have parallel CPM=60 min, but sequential schedule=120 min with zero overlap."""
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "T1", "duration": 60, "priority": "High"},
            {"task_id": "T2", "duration": 60, "priority": "Medium"},
        ]
    )
    day_start = datetime(2026, 12, 9, 9, 0)
    res = generate_daily_schedule(graph, available_hours=3.0, day_start=day_start)

    assert res.minimum_parallel_completion_time == 60
    assert res.total_scheduled_minutes == 120
    assert res.remaining_free_minutes == 60
    assert not res.is_overloaded

    assert [s.task_id for s in res.scheduled_tasks] == ["T1", "T2"]
    assert res.scheduled_tasks[0].start_minute == 0
    assert res.scheduled_tasks[0].end_minute == 60
    assert res.scheduled_tasks[1].start_minute == 60
    assert res.scheduled_tasks[1].end_minute == 120
    assert res.scheduled_tasks[0].end_at <= res.scheduled_tasks[1].start_at


def test_schedule_respects_all_dependencies_and_no_overlap():
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "A", "duration": 30, "priority": "Low"},
            {"task_id": "B", "duration": 45, "priority": "High"},
            {"task_id": "C", "duration": 20, "priority": "Medium"},
            {"task_id": "D", "duration": 60, "priority": "High"},
            {"task_id": "E", "duration": 15, "priority": "High"},
        ],
        dependencies=[
            ("A", "B"),
            ("A", "C"),
            ("B", "D"),
            ("C", "E"),
            ("D", "E"),
        ],
    )
    res = generate_daily_schedule(graph, available_hours=5.0)
    assert len(res.scheduled_tasks) == 5
    assert res.unscheduled_tasks == []
    assert res.critical_path == ["A", "B", "D", "E"]
    assert res.minimum_parallel_completion_time == 150
    assert res.total_scheduled_minutes == 170  # Sequential sum: 30+45+20+60+15

    slot_by_id = {s.task_id: s for s in res.scheduled_tasks}
    # Verify dependencies
    for prereq, dep in graph.get_edges():
        assert slot_by_id[prereq].end_minute <= slot_by_id[dep].start_minute

    # Verify strictly non-overlapping sequential slots
    for prev_slot, next_slot in zip(res.scheduled_tasks, res.scheduled_tasks[1:]):
        assert prev_slot.end_minute == next_slot.start_minute
        assert prev_slot.end_at <= next_slot.start_at


def test_schedule_with_completed_prerequisites():
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "Setup", "duration": 60, "completed": True},
            {"task_id": "Build", "duration": 90, "priority": "High"},
            {"task_id": "Test", "duration": 30, "priority": "Medium"},
        ],
        dependencies=[("Setup", "Build"), ("Build", "Test")],
    )
    res = generate_daily_schedule(graph, available_hours=3.0)

    assert [s.task_id for s in res.scheduled_tasks] == ["Build", "Test"]
    assert res.total_scheduled_minutes == 120
    assert res.minimum_parallel_completion_time == 120


def test_schedule_handles_overload_and_blocked_dependents():
    """When a ready task doesn't fit, it and its dependents go to unscheduled while smaller ready tasks can still fit."""
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "BigHigh", "duration": 150, "priority": "High"},
            {"task_id": "AfterBig", "duration": 30, "priority": "High"},
            {"task_id": "QuickWin", "duration": 45, "priority": "Medium"},
        ],
        dependencies=[("BigHigh", "AfterBig")],
    )

    # Only 2 hours (120 min) available: BigHigh (150m) cannot fit, AfterBig is blocked, QuickWin (45m) fits!
    res = generate_daily_schedule(graph, available_hours=2.0)

    assert res.is_overloaded
    assert [s.task_id for s in res.scheduled_tasks] == ["QuickWin"]
    assert res.total_scheduled_minutes == 45
    assert res.remaining_free_minutes == 75

    unscheduled_by_id = {u.task_id: u for u in res.unscheduled_tasks}
    assert set(unscheduled_by_id.keys()) == {"BigHigh", "AfterBig"}
    assert "Exceeds remaining available time" in unscheduled_by_id["BigHigh"].reason
    assert "Blocked by unscheduled prerequisite(s): BigHigh" in unscheduled_by_id["AfterBig"].reason


def test_schedule_zero_hours_and_invalid_hours_and_cycles():
    graph = TaskGraph.from_tasks(
        tasks=[{"task_id": "A", "duration": 30}]
    )
    zero_res = generate_daily_schedule(graph, available_hours=0)
    assert zero_res.scheduled_tasks == []
    assert len(zero_res.unscheduled_tasks) == 1

    with pytest.raises(ValueError):
        generate_daily_schedule(graph, available_hours=-1.0)

    cyclic = TaskGraph.from_tasks(
        tasks=[{"task_id": "A", "duration": 20}, {"task_id": "B", "duration": 20}],
        dependencies=[("A", "B"), ("B", "A")],
    )
    with pytest.raises(CycleDetectedError):
        generate_daily_schedule(cyclic, available_hours=4.0)
