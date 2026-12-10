"""Manual Directed Graph Engine for TaskFlow AI.

Phase 1:
- Directed graph construction using an adjacency list (no external graph libraries).
- Separate storage of task durations.
- Strict validation of task IDs, durations, and dependency edges.

Phase 2:
- BFS dependency-level exploration and reachable task discovery.
- 3-state DFS circular dependency detection with cycle path reporting.
- Kahn's Algorithm topological sorting (indegree + queue).
- Critical Path Method (CPM) via DAG dynamic programming.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from datetime import datetime
from enum import IntEnum
from typing import Iterable, Optional


class GraphError(Exception):
    """Base exception for all TaskGraph errors."""


class InvalidTaskError(GraphError):
    """Raised when a task ID or task attribute (e.g. duration) is invalid or missing."""


class InvalidDependencyError(GraphError):
    """Raised when a dependency edge is invalid (e.g. self-loop or unknown task)."""


class DuplicateDependencyError(GraphError):
    """Raised when attempting to add an already existing dependency edge."""


class CycleDetectedError(GraphError):
    """Raised when a cycle is detected in a directed graph requiring a DAG."""

    def __init__(self, cycle: list[str], message: Optional[str] = None) -> None:
        self.cycle = cycle
        cycle_str = " -> ".join(cycle)
        super().__init__(message or f"Circular dependency detected: {cycle_str}")


@dataclass(slots=True)
class TaskNode:
    """Lightweight metadata for a task vertex inside the graph engine."""

    task_id: str
    title: str = ""
    duration: int = 30  # Estimated duration in minutes
    priority: str = "Medium"  # "High", "Medium", or "Low"
    deadline: Optional[datetime] = None
    completed: bool = False


class VisitState(IntEnum):
    """Three-state vertex coloring used in DFS cycle detection."""

    UNVISITED = 0
    VISITING = 1
    VISITED = 2


@dataclass(slots=True)
class TaskCPMResult:
    """Critical Path Method metrics computed for a single task."""

    task_id: str
    duration: int
    earliest_start: int
    earliest_finish: int
    latest_start: int
    latest_finish: int
    slack: int
    is_critical: bool


@dataclass(slots=True)
class CriticalPathResult:
    """Full Critical Path Method output for a directed acyclic task graph."""

    task_metrics: dict[str, TaskCPMResult]
    critical_tasks: list[str]
    critical_path: list[str]
    minimum_completion_time: int
    topological_order: list[str]


class TaskGraph:
    """Directed graph representing tasks (vertices) and dependencies (directed edges).

    Edge convention:
        An edge `u -> v` means task `u` is a prerequisite of task `v`
        (i.e. `u` must finish before `v` can start).

    Internal representation:
        - `_adj[u]`: ordered list of tasks `v` that depend on `u` (outgoing edges).
        - `_rev_adj[v]`: ordered list of prerequisite tasks `u` for `v` (incoming edges).
        - `_edge_set`: set of `(u, v)` pairs for O(1) duplicate-edge checks.
        - `_durations[u]`: integer duration in minutes stored separately as required.
        - `_nodes[u]`: `TaskNode` metadata for scheduling and status tracking.
    """

    def __init__(self) -> None:
        self._adj: dict[str, list[str]] = {}
        self._rev_adj: dict[str, list[str]] = {}
        self._edge_set: set[tuple[str, str]] = set()
        self._durations: dict[str, int] = {}
        self._nodes: dict[str, TaskNode] = {}

    @staticmethod
    def _validate_task_id(task_id: str) -> str:
        """Validate that a task ID is a non-empty string without surrounding whitespace."""
        if not isinstance(task_id, str) or not task_id.strip():
            raise InvalidTaskError("Task ID must be a non-empty string.")
        if task_id != task_id.strip():
            raise InvalidTaskError(
                f"Task ID '{task_id}' cannot have leading or trailing whitespace."
            )
        return task_id

    @staticmethod
    def _validate_duration(duration: int) -> int:
        """Validate that task duration is a strictly positive integer (minutes)."""
        if isinstance(duration, bool) or not isinstance(duration, int) or duration <= 0:
            raise InvalidTaskError(
                f"Task duration must be a positive integer (minutes), got {duration!r}."
            )
        return duration

    def _require_task_exists(self, task_id: str) -> str:
        """Ensure a task ID is valid and already registered in the graph."""
        valid_id = self._validate_task_id(task_id)
        if valid_id not in self._adj:
            raise InvalidTaskError(f"Task '{valid_id}' does not exist in the graph.")
        return valid_id

    def add_task(
        self,
        task_id: str,
        duration: int,
        title: str = "",
        priority: str = "Medium",
        deadline: Optional[datetime] = None,
        completed: bool = False,
    ) -> TaskNode:
        """Add a task vertex to the graph.

        Time Complexity: O(1) average.
        Space Complexity: O(1) per vertex.
        """
        valid_id = self._validate_task_id(task_id)
        if valid_id in self._adj:
            raise InvalidTaskError(f"Task '{valid_id}' already exists in the graph.")

        valid_duration = self._validate_duration(duration)
        if priority not in {"High", "Medium", "Low"}:
            raise InvalidTaskError(
                f"Priority must be 'High', 'Medium', or 'Low', got {priority!r}."
            )

        node = TaskNode(
            task_id=valid_id,
            title=title or valid_id,
            duration=valid_duration,
            priority=priority,
            deadline=deadline,
            completed=completed,
        )
        self._adj[valid_id] = []
        self._rev_adj[valid_id] = []
        self._durations[valid_id] = valid_duration
        self._nodes[valid_id] = node
        return node

    def remove_task(self, task_id: str) -> None:
        """Remove a task vertex and all its incident dependency edges.

        Time Complexity: O(V + E) in the worst case when cleaning up incident lists.
        """
        valid_id = self._require_task_exists(task_id)

        # Remove outgoing edges u -> v from v's reverse adjacency list
        for dependent in list(self._adj[valid_id]):
            self._rev_adj[dependent].remove(valid_id)
            self._edge_set.discard((valid_id, dependent))

        # Remove incoming edges p -> u from p's forward adjacency list
        for prereq in list(self._rev_adj[valid_id]):
            self._adj[prereq].remove(valid_id)
            self._edge_set.discard((prereq, valid_id))

        del self._adj[valid_id]
        del self._rev_adj[valid_id]
        del self._durations[valid_id]
        del self._nodes[valid_id]

    def add_dependency(self, prerequisite_id: str, dependent_id: str) -> None:
        """Add a directed edge `prerequisite_id -> dependent_id`.

        Validates that both tasks exist, prevents self-dependencies, and
        rejects duplicate dependency edges.

        Time Complexity: O(1) average.
        """
        if not isinstance(prerequisite_id, str) or not prerequisite_id.strip():
            raise InvalidDependencyError("Prerequisite task ID must be a non-empty string.")
        if not isinstance(dependent_id, str) or not dependent_id.strip():
            raise InvalidDependencyError("Dependent task ID must be a non-empty string.")

        u = prerequisite_id
        v = dependent_id

        if u not in self._adj:
            raise InvalidDependencyError(f"Prerequisite task '{u}' does not exist.")
        if v not in self._adj:
            raise InvalidDependencyError(f"Dependent task '{v}' does not exist.")
        if u == v:
            raise InvalidDependencyError(f"Task '{u}' cannot depend on itself.")
        if (u, v) in self._edge_set:
            raise DuplicateDependencyError(
                f"Dependency '{u} -> {v}' already exists in the graph."
            )

        self._adj[u].append(v)
        self._rev_adj[v].append(u)
        self._edge_set.add((u, v))

    def remove_dependency(self, prerequisite_id: str, dependent_id: str) -> None:
        """Remove a directed edge `prerequisite_id -> dependent_id`.

        Time Complexity: O(deg_out(u) + deg_in(v)).
        """
        if (prerequisite_id, dependent_id) not in self._edge_set:
            raise InvalidDependencyError(
                f"Dependency '{prerequisite_id} -> {dependent_id}' does not exist."
            )

        self._adj[prerequisite_id].remove(dependent_id)
        self._rev_adj[dependent_id].remove(prerequisite_id)
        self._edge_set.remove((prerequisite_id, dependent_id))

    def has_task(self, task_id: str) -> bool:
        """Return True if `task_id` exists in the graph. O(1) average."""
        return task_id in self._adj

    def has_dependency(self, prerequisite_id: str, dependent_id: str) -> bool:
        """Return True if edge `prerequisite_id -> dependent_id` exists. O(1) average."""
        return (prerequisite_id, dependent_id) in self._edge_set

    def get_tasks(self) -> list[str]:
        """Return all task IDs in insertion order. O(V)."""
        return list(self._adj.keys())

    def get_task_node(self, task_id: str) -> TaskNode:
        """Return the TaskNode metadata for `task_id`. O(1) average."""
        valid_id = self._require_task_exists(task_id)
        return self._nodes[valid_id]

    def get_duration(self, task_id: str) -> int:
        """Return the stored duration (minutes) for `task_id`. O(1) average."""
        valid_id = self._require_task_exists(task_id)
        return self._durations[valid_id]

    def get_durations(self) -> dict[str, int]:
        """Return a shallow copy of the separate task durations map. O(V)."""
        return dict(self._durations)

    def get_dependents(self, task_id: str) -> list[str]:
        """Return tasks that directly depend on `task_id` (outgoing neighbors). O(deg_out)."""
        valid_id = self._require_task_exists(task_id)
        return list(self._adj[valid_id])

    def get_prerequisites(self, task_id: str) -> list[str]:
        """Return direct prerequisites of `task_id` (incoming neighbors). O(deg_in)."""
        valid_id = self._require_task_exists(task_id)
        return list(self._rev_adj[valid_id])

    def get_indegree(self, task_id: str) -> int:
        """Return the number of direct prerequisites for `task_id`. O(1)."""
        valid_id = self._require_task_exists(task_id)
        return len(self._rev_adj[valid_id])

    def get_outdegree(self, task_id: str) -> int:
        """Return the number of tasks directly depending on `task_id`. O(1)."""
        valid_id = self._require_task_exists(task_id)
        return len(self._adj[valid_id])

    def get_adjacency_list(self) -> dict[str, list[str]]:
        """Return a defensive copy of the adjacency list. O(V + E)."""
        return {task_id: list(neighbors) for task_id, neighbors in self._adj.items()}

    def get_edges(self) -> list[tuple[str, str]]:
        """Return all directed edges `(prerequisite, dependent)` deterministically. O(V + E)."""
        edges: list[tuple[str, str]] = []
        for u, neighbors in self._adj.items():
            for v in neighbors:
                edges.append((u, v))
        return edges

    @property
    def vertex_count(self) -> int:
        """Return total number of tasks (|V|). O(1)."""
        return len(self._adj)

    @property
    def edge_count(self) -> int:
        """Return total number of dependency edges (|E|). O(1)."""
        return len(self._edge_set)

    @classmethod
    def from_tasks(
        cls,
        tasks: Iterable[dict],
        dependencies: Iterable[tuple[str, str]] = (),
    ) -> TaskGraph:
        """Construct and validate a TaskGraph from task dicts and `(prereq, dependent)` edges.

        Each task dict must contain `"task_id"` and `"duration"`, and may optionally
        include `"title"`, `"priority"`, `"deadline"`, and `"completed"`.

        Time Complexity: O(V + E).
        """
        graph = cls()
        for task in tasks:
            if "task_id" not in task or "duration" not in task:
                raise InvalidTaskError(
                    "Each task dictionary must include 'task_id' and 'duration'."
                )
            graph.add_task(
                task_id=task["task_id"],
                duration=task["duration"],
                title=task.get("title", ""),
                priority=task.get("priority", "Medium"),
                deadline=task.get("deadline"),
                completed=task.get("completed", False),
            )

        for prereq_id, dependent_id in dependencies:
            graph.add_dependency(prereq_id, dependent_id)

        return graph

    # ------------------------------------------------------------------
    # Phase 2: Graph Traversal, Cycle Detection, Topological Sort & CPM
    # ------------------------------------------------------------------

    def bfs_reachable(self, start_task_id: str) -> list[str]:
        """Explore all downstream tasks reachable from `start_task_id` using BFS.

        Uses a FIFO queue (`collections.deque`) and a visited set so each
        reachable vertex and edge is explored at most once.
        Does not include `start_task_id` itself in the returned list.

        Time Complexity: O(V + E).
        Space Complexity: O(V).
        """
        start = self._require_task_exists(start_task_id)
        visited: set[str] = {start}
        queue: deque[str] = deque([start])
        reachable: list[str] = []

        while queue:
            current = queue.popleft()
            for neighbor in self._adj[current]:
                if neighbor not in visited:
                    visited.add(neighbor)
                    reachable.append(neighbor)
                    queue.append(neighbor)

        return reachable

    def bfs_dependency_levels(self) -> dict[int, list[str]]:
        """Group tasks into dependency levels using multi-source BFS.

        Level 0 contains all root tasks (indegree == 0). Each subsequent level
        `k + 1` contains tasks first reached in `k + 1` hops from a root task.
        Rejects cyclic graphs with `CycleDetectedError`.

        Time Complexity: O(V + E).
        Space Complexity: O(V).
        """
        if self.vertex_count == 0:
            return {}

        cycle = self.detect_cycle()
        if cycle is not None:
            raise CycleDetectedError(cycle)

        roots = [task_id for task_id in self._adj if len(self._rev_adj[task_id]) == 0]
        queue: deque[str] = deque(roots)
        distances: dict[str, int] = {root: 0 for root in roots}
        levels: dict[int, list[str]] = {}

        while queue:
            current = queue.popleft()
            lvl = distances[current]
            levels.setdefault(lvl, []).append(current)

            for neighbor in self._adj[current]:
                if neighbor not in distances:
                    distances[neighbor] = lvl + 1
                    queue.append(neighbor)

        return levels

    def detect_cycle(self) -> Optional[list[str]]:
        """Detect circular dependencies using 3-state DFS.

        States:
            - UNVISITED: Vertex has not been entered yet.
            - VISITING: Vertex is currently on the active DFS recursion stack.
            - VISITED: Vertex and all its descendants have been fully explored.

        If an edge `u -> v` leads to a `VISITING` vertex `v`, a back-edge has
        been found and the exact closed cycle `[v, ..., u, v]` is returned.
        Returns `None` if the graph is acyclic (a valid DAG).

        Time Complexity: O(V + E).
        Space Complexity: O(V) for state tracking and recursion stack.
        """
        state: dict[str, VisitState] = {
            task_id: VisitState.UNVISITED for task_id in self._adj
        }
        active_path: list[str] = []
        path_index: dict[str, int] = {}

        def dfs(node: str) -> Optional[list[str]]:
            state[node] = VisitState.VISITING
            path_index[node] = len(active_path)
            active_path.append(node)

            for neighbor in self._adj[node]:
                neighbor_state = state[neighbor]
                if neighbor_state == VisitState.VISITING:
                    cycle_start = path_index[neighbor]
                    return active_path[cycle_start:] + [neighbor]
                if neighbor_state == VisitState.UNVISITED:
                    found = dfs(neighbor)
                    if found is not None:
                        return found

            active_path.pop()
            del path_index[node]
            state[node] = VisitState.VISITED
            return None

        for task_id in self._adj:
            if state[task_id] == VisitState.UNVISITED:
                cycle = dfs(task_id)
                if cycle is not None:
                    return cycle

        return None

    def has_cycle(self) -> bool:
        """Return True if the graph contains at least one directed cycle. O(V + E)."""
        return self.detect_cycle() is not None

    def topological_sort(self) -> list[str]:
        """Compute a valid execution order using Kahn's Algorithm (indegree + queue).

        Raises `CycleDetectedError` with meaningful cycle details if any cycle
        prevents all vertices from being ordered.

        Time Complexity: O(V + E).
        Space Complexity: O(V).
        """
        if self.vertex_count == 0:
            return []

        indegree: dict[str, int] = {
            task_id: len(prereqs) for task_id, prereqs in self._rev_adj.items()
        }
        queue: deque[str] = deque(
            task_id for task_id, deg in indegree.items() if deg == 0
        )
        order: list[str] = []

        while queue:
            current = queue.popleft()
            order.append(current)
            for dependent in self._adj[current]:
                indegree[dependent] -= 1
                if indegree[dependent] == 0:
                    queue.append(dependent)

        if len(order) != self.vertex_count:
            cycle = self.detect_cycle() or []
            raise CycleDetectedError(cycle)

        return order

    def compute_critical_path(self) -> CriticalPathResult:
        """Run the Critical Path Method (CPM) using Dynamic Programming on the DAG.

        Steps:
            1. Obtain a topological ordering via Kahn's Algorithm (rejects cycles).
            2. Forward pass (topological order):
               ES[u] = max(EF[p] for p in prerequisites(u)), or 0 if root
               EF[u] = ES[u] + duration[u]
            3. Minimum parallel project completion time = max(EF[u] for all u).
            4. Backward pass (reverse topological order):
               LF[u] = min(LS[v] for v in dependents(u)), or min_completion_time if leaf
               LS[u] = LF[u] - duration[u]
            5. Slack[u] = LS[u] - ES[u]. Tasks with slack == 0 are critical.
            6. Reconstruct a critical path along tight critical edges (EF[u] == ES[v]).

        Time Complexity: O(V + E).
        Space Complexity: O(V).
        """
        topo_order = self.topological_sort()
        if not topo_order:
            return CriticalPathResult(
                task_metrics={},
                critical_tasks=[],
                critical_path=[],
                minimum_completion_time=0,
                topological_order=[],
            )

        earliest_start: dict[str, int] = {}
        earliest_finish: dict[str, int] = {}

        # Forward pass: compute ES and EF in topological order
        for task_id in topo_order:
            prereqs = self._rev_adj[task_id]
            es = max((earliest_finish[p] for p in prereqs), default=0)
            earliest_start[task_id] = es
            earliest_finish[task_id] = es + self._durations[task_id]

        min_completion_time = max(earliest_finish.values())

        latest_start: dict[str, int] = {}
        latest_finish: dict[str, int] = {}

        # Backward pass: compute LF and LS in reverse topological order
        for task_id in reversed(topo_order):
            dependents = self._adj[task_id]
            lf = (
                min(latest_start[d] for d in dependents)
                if dependents
                else min_completion_time
            )
            latest_finish[task_id] = lf
            latest_start[task_id] = lf - self._durations[task_id]

        task_metrics: dict[str, TaskCPMResult] = {}
        critical_tasks: list[str] = []
        for task_id in topo_order:
            slack = latest_start[task_id] - earliest_start[task_id]
            is_critical = slack == 0
            if is_critical:
                critical_tasks.append(task_id)
            task_metrics[task_id] = TaskCPMResult(
                task_id=task_id,
                duration=self._durations[task_id],
                earliest_start=earliest_start[task_id],
                earliest_finish=earliest_finish[task_id],
                latest_start=latest_start[task_id],
                latest_finish=latest_finish[task_id],
                slack=slack,
                is_critical=is_critical,
            )

        # Reconstruct one deterministic critical path along tight edges (EF[u] == ES[v])
        critical_path: list[str] = []
        start_candidates = [
            t for t in critical_tasks if earliest_start[t] == 0 and not self._rev_adj[t]
        ]
        if start_candidates:
            current: Optional[str] = start_candidates[0]
            while current is not None:
                critical_path.append(current)
                if earliest_finish[current] == min_completion_time and not self._adj[current]:
                    break
                next_node: Optional[str] = None
                for dep in self._adj[current]:
                    if (
                        task_metrics[dep].is_critical
                        and earliest_finish[current] == earliest_start[dep]
                    ):
                        next_node = dep
                        break
                current = next_node

        return CriticalPathResult(
            task_metrics=task_metrics,
            critical_tasks=critical_tasks,
            critical_path=critical_path,
            minimum_completion_time=min_completion_time,
            topological_order=topo_order,
        )
