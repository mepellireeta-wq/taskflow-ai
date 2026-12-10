"""Phase 1 & 2 unit tests for TaskGraph construction, traversal, cycle detection, topological sort, and CPM."""

import pytest

from app.services.graph_engine import (
    CycleDetectedError,
    DuplicateDependencyError,
    InvalidDependencyError,
    InvalidTaskError,
    TaskGraph,
)


def test_empty_graph():
    graph = TaskGraph()
    assert graph.vertex_count == 0
    assert graph.edge_count == 0
    assert graph.get_tasks() == []
    assert graph.get_edges() == []
    assert graph.get_adjacency_list() == {}
    assert graph.get_durations() == {}


def test_single_task():
    graph = TaskGraph()
    node = graph.add_task("T1", duration=45, title="Study Graphs", priority="High")

    assert node.task_id == "T1"
    assert node.duration == 45
    assert graph.vertex_count == 1
    assert graph.edge_count == 0
    assert graph.has_task("T1")
    assert graph.get_duration("T1") == 45
    assert graph.get_durations() == {"T1": 45}
    assert graph.get_indegree("T1") == 0
    assert graph.get_outdegree("T1") == 0
    assert graph.get_prerequisites("T1") == []
    assert graph.get_dependents("T1") == []


def test_multiple_independent_tasks():
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "A", "duration": 30, "priority": "High"},
            {"task_id": "B", "duration": 60, "priority": "Medium"},
            {"task_id": "C", "duration": 15, "priority": "Low"},
        ]
    )
    assert graph.vertex_count == 3
    assert graph.edge_count == 0
    assert graph.get_tasks() == ["A", "B", "C"]
    assert graph.get_durations() == {"A": 30, "B": 60, "C": 15}


def test_linear_dependencies():
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "A", "duration": 20},
            {"task_id": "B", "duration": 40},
            {"task_id": "C", "duration": 30},
        ],
        dependencies=[("A", "B"), ("B", "C")],
    )
    assert graph.edge_count == 2
    assert graph.get_adjacency_list() == {"A": ["B"], "B": ["C"], "C": []}
    assert graph.get_prerequisites("A") == []
    assert graph.get_prerequisites("B") == ["A"]
    assert graph.get_prerequisites("C") == ["B"]
    assert graph.get_indegree("A") == 0
    assert graph.get_indegree("B") == 1
    assert graph.get_indegree("C") == 1


def test_branching_dependencies_prompt_example():
    """Verify construction of the canonical example: A->B, A->C, B->D, C->E, D->E."""
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "A", "duration": 30},
            {"task_id": "B", "duration": 45},
            {"task_id": "C", "duration": 20},
            {"task_id": "D", "duration": 60},
            {"task_id": "E", "duration": 15},
        ],
        dependencies=[
            ("A", "B"),
            ("A", "C"),
            ("B", "D"),
            ("C", "E"),
            ("D", "E"),
        ],
    )
    assert graph.vertex_count == 5
    assert graph.edge_count == 5
    assert graph.get_dependents("A") == ["B", "C"]
    assert graph.get_prerequisites("E") == ["C", "D"]
    assert graph.get_indegree("E") == 2
    assert graph.get_outdegree("A") == 2
    assert graph.has_dependency("B", "D")
    assert not graph.has_dependency("D", "B")


@pytest.mark.parametrize("bad_id", ["", "   ", " A", "A ", None, 123])
def test_invalid_task_ids_rejected(bad_id):
    graph = TaskGraph()
    with pytest.raises(InvalidTaskError):
        graph.add_task(bad_id, duration=30)  # type: ignore[arg-type]


def test_duplicate_task_id_rejected():
    graph = TaskGraph()
    graph.add_task("A", duration=30)
    with pytest.raises(InvalidTaskError):
        graph.add_task("A", duration=45)


@pytest.mark.parametrize("bad_duration", [0, -10, 12.5, True, False, "30", None])
def test_invalid_durations_rejected(bad_duration):
    graph = TaskGraph()
    with pytest.raises(InvalidTaskError):
        graph.add_task("A", duration=bad_duration)  # type: ignore[arg-type]


def test_invalid_priority_rejected():
    graph = TaskGraph()
    with pytest.raises(InvalidTaskError):
        graph.add_task("A", duration=30, priority="Urgent")


def test_invalid_dependencies_rejected():
    graph = TaskGraph()
    graph.add_task("A", duration=30)
    graph.add_task("B", duration=45)

    # Unknown prerequisite
    with pytest.raises(InvalidDependencyError):
        graph.add_dependency("UNKNOWN", "A")

    # Unknown dependent
    with pytest.raises(InvalidDependencyError):
        graph.add_dependency("A", "UNKNOWN")

    # Self-dependency
    with pytest.raises(InvalidDependencyError):
        graph.add_dependency("A", "A")

    # Empty IDs
    with pytest.raises(InvalidDependencyError):
        graph.add_dependency("", "A")


def test_duplicate_dependency_rejected():
    graph = TaskGraph()
    graph.add_task("A", duration=30)
    graph.add_task("B", duration=45)
    graph.add_dependency("A", "B")

    with pytest.raises(DuplicateDependencyError):
        graph.add_dependency("A", "B")


def test_remove_dependency_and_remove_task():
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "A", "duration": 20},
            {"task_id": "B", "duration": 30},
            {"task_id": "C", "duration": 40},
        ],
        dependencies=[("A", "B"), ("B", "C"), ("A", "C")],
    )

    graph.remove_dependency("A", "C")
    assert not graph.has_dependency("A", "C")
    assert graph.edge_count == 2

    with pytest.raises(InvalidDependencyError):
        graph.remove_dependency("A", "C")

    # Removing B should also clean up A->B and B->C
    graph.remove_task("B")
    assert not graph.has_task("B")
    assert graph.vertex_count == 2
    assert graph.edge_count == 0
    assert graph.get_dependents("A") == []
    assert graph.get_prerequisites("C") == []

    with pytest.raises(InvalidTaskError):
        graph.get_duration("B")


# ----------------------------------------------------------------------
# Phase 2 Tests: BFS, 3-State DFS Cycle Detection, Kahn's Topo Sort, CPM
# ----------------------------------------------------------------------


def _build_canonical_dag() -> TaskGraph:
    """Canonical branching DAG: A->B, A->C, B->D, C->E, D->E."""
    return TaskGraph.from_tasks(
        tasks=[
            {"task_id": "A", "duration": 30},
            {"task_id": "B", "duration": 45},
            {"task_id": "C", "duration": 20},
            {"task_id": "D", "duration": 60},
            {"task_id": "E", "duration": 15},
        ],
        dependencies=[
            ("A", "B"),
            ("A", "C"),
            ("B", "D"),
            ("C", "E"),
            ("D", "E"),
        ],
    )


def test_bfs_reachable_tasks():
    graph = _build_canonical_dag()

    assert graph.bfs_reachable("A") == ["B", "C", "D", "E"]
    assert graph.bfs_reachable("B") == ["D", "E"]
    assert graph.bfs_reachable("C") == ["E"]
    assert graph.bfs_reachable("E") == []

    with pytest.raises(InvalidTaskError):
        graph.bfs_reachable("MISSING")


def test_bfs_reachable_handles_cycles_without_infinite_loop():
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "A", "duration": 10},
            {"task_id": "B", "duration": 10},
            {"task_id": "C", "duration": 10},
        ],
        dependencies=[("A", "B"), ("B", "C"), ("C", "A")],
    )
    assert graph.bfs_reachable("A") == ["B", "C"]


def test_bfs_dependency_levels():
    empty = TaskGraph()
    assert empty.bfs_dependency_levels() == {}

    graph = _build_canonical_dag()
    levels = graph.bfs_dependency_levels()
    assert levels == {
        0: ["A"],
        1: ["B", "C"],
        2: ["D", "E"],
    }


def test_bfs_dependency_levels_rejects_cycle():
    graph = TaskGraph.from_tasks(
        tasks=[{"task_id": "A", "duration": 10}, {"task_id": "B", "duration": 10}],
        dependencies=[("A", "B"), ("B", "A")],
    )
    with pytest.raises(CycleDetectedError) as exc_info:
        graph.bfs_dependency_levels()
    assert exc_info.value.cycle[0] == exc_info.value.cycle[-1]


def test_dfs_detect_cycle_on_dag_including_diamond():
    dag = _build_canonical_dag()
    assert dag.detect_cycle() is None
    assert not dag.has_cycle()


def test_dfs_detect_cycle_two_node_and_disconnected_cycle():
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "Start", "duration": 10},
            {"task_id": "X", "duration": 20},
            {"task_id": "Y", "duration": 20},
            {"task_id": "Z", "duration": 20},
        ],
        dependencies=[
            ("X", "Y"),
            ("Y", "Z"),
            ("Z", "X"),
        ],
    )
    cycle = graph.detect_cycle()
    assert graph.has_cycle()
    assert cycle is not None
    assert cycle[0] == cycle[-1]
    assert set(cycle) == {"X", "Y", "Z"}
    # Verify every consecutive pair in the reported cycle is a real edge
    for u, v in zip(cycle, cycle[1:]):
        assert graph.has_dependency(u, v)


def test_topological_sort_empty_and_independent():
    assert TaskGraph().topological_sort() == []

    indep = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "T1", "duration": 10},
            {"task_id": "T2", "duration": 20},
            {"task_id": "T3", "duration": 30},
        ]
    )
    assert indep.topological_sort() == ["T1", "T2", "T3"]


def test_topological_sort_valid_dag_and_cycle_rejection():
    dag = _build_canonical_dag()
    order = dag.topological_sort()
    pos = {task_id: idx for idx, task_id in enumerate(order)}

    assert len(order) == 5
    for u, v in dag.get_edges():
        assert pos[u] < pos[v]

    # Introduce a cycle E -> B
    dag.add_dependency("E", "B")
    with pytest.raises(CycleDetectedError) as exc_info:
        dag.topological_sort()
    assert "Circular dependency detected" in str(exc_info.value)
    assert exc_info.value.cycle[0] == exc_info.value.cycle[-1]


def test_cpm_empty_and_single_task():
    empty_res = TaskGraph().compute_critical_path()
    assert empty_res.minimum_completion_time == 0
    assert empty_res.critical_path == []
    assert empty_res.critical_tasks == []
    assert empty_res.task_metrics == {}

    single = TaskGraph()
    single.add_task("Solo", duration=50)
    res = single.compute_critical_path()
    assert res.minimum_completion_time == 50
    assert res.critical_path == ["Solo"]
    assert res.critical_tasks == ["Solo"]
    assert res.task_metrics["Solo"].earliest_start == 0
    assert res.task_metrics["Solo"].earliest_finish == 50
    assert res.task_metrics["Solo"].latest_start == 0
    assert res.task_metrics["Solo"].latest_finish == 50
    assert res.task_metrics["Solo"].slack == 0


def test_cpm_independent_tasks_parallel_slack():
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "Short", "duration": 20},
            {"task_id": "Long", "duration": 90},
            {"task_id": "Medium", "duration": 45},
        ]
    )
    res = graph.compute_critical_path()
    assert res.minimum_completion_time == 90
    assert res.critical_tasks == ["Long"]
    assert res.critical_path == ["Long"]
    assert res.task_metrics["Short"].slack == 70
    assert res.task_metrics["Medium"].slack == 45
    assert res.task_metrics["Long"].slack == 0


def test_cpm_canonical_branching_dag():
    """Verify ES, EF, LS, LF, slack, and critical path on A->B, A->C, B->D, C->E, D->E."""
    dag = _build_canonical_dag()
    res = dag.compute_critical_path()

    # Path A->B->D->E: 30 + 45 + 60 + 15 = 150
    # Path A->C->E:    30 + 20 + 15      = 65
    assert res.minimum_completion_time == 150
    assert res.critical_path == ["A", "B", "D", "E"]
    assert res.critical_tasks == ["A", "B", "D", "E"]

    m = res.task_metrics
    assert (m["A"].earliest_start, m["A"].earliest_finish, m["A"].latest_start, m["A"].latest_finish, m["A"].slack) == (0, 30, 0, 30, 0)
    assert (m["B"].earliest_start, m["B"].earliest_finish, m["B"].latest_start, m["B"].latest_finish, m["B"].slack) == (30, 75, 30, 75, 0)
    assert (m["C"].earliest_start, m["C"].earliest_finish, m["C"].latest_start, m["C"].latest_finish, m["C"].slack) == (30, 50, 115, 135, 85)
    assert (m["D"].earliest_start, m["D"].earliest_finish, m["D"].latest_start, m["D"].latest_finish, m["D"].slack) == (75, 135, 75, 135, 0)
    assert (m["E"].earliest_start, m["E"].earliest_finish, m["E"].latest_start, m["E"].latest_finish, m["E"].slack) == (135, 150, 135, 150, 0)


def test_cpm_tight_edge_reconstruction():
    """Ensure critical path reconstruction follows tight edges (EF[u] == ES[v]), not loose edges between critical nodes."""
    # A(10) -> X(10) (total 20) AND A(10) -> Y(50) (total 60)
    # B(40) -> Y(50) (total 90 -> critical!)
    # Notice A is NOT critical (slack 30), B IS critical, Y IS critical.
    # Now add A(10) -> Z(80) (total 90 -> A and Z critical!) and A -> Y(50).
    # Both A and Y are critical (slack 0), but EF[A]=10 != ES[Y]=40!
    # The tight path from A must go A -> Z, NOT A -> Y.
    graph = TaskGraph.from_tasks(
        tasks=[
            {"task_id": "A", "duration": 10},
            {"task_id": "B", "duration": 40},
            {"task_id": "Y", "duration": 50},
            {"task_id": "Z", "duration": 80},
        ],
        dependencies=[
            ("A", "Y"),
            ("A", "Z"),
            ("B", "Y"),
        ],
    )
    res = graph.compute_critical_path()
    assert res.minimum_completion_time == 90
    assert res.critical_path == ["A", "Z"]
    assert res.task_metrics["Y"].is_critical
    assert res.task_metrics["B"].is_critical


def test_cpm_rejects_cyclic_graph():
    graph = TaskGraph.from_tasks(
        tasks=[{"task_id": "A", "duration": 10}, {"task_id": "B", "duration": 20}],
        dependencies=[("A", "B"), ("B", "A")],
    )
    with pytest.raises(CycleDetectedError):
        graph.compute_critical_path()
