"""Priority-Aware Sequential Daily Scheduler for TaskFlow AI.

Phase 3 implements:
6. Ready Task Identification & Dynamic Prerequisite Updates
7. Binary Min-Heap Priority Queue (using `heapq`) considering:
   - Priority (High > Medium > Low)
   - Deadline (earliest deadline first)
   - Critical-path membership (critical tasks / lower slack first)
   - Duration (shorter tasks first as tie-breaker)
8. Priority-Aware Topological Daily Scheduler:
   - Schedules tasks sequentially without overlapping time slots (single individual).
   - Strictly respects all dependency edges (`u -> v` means `u` before `v`).
   - Respects available working hours.
   - Separates scheduled tasks from unscheduled tasks with clear reasons.
"""

from __future__ import annotations

import heapq
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Optional

from app.services.graph_engine import CriticalPathResult, TaskGraph, TaskNode


PRIORITY_RANK: dict[str, int] = {
    "High": 0,
    "Medium": 1,
    "Low": 2,
}


@dataclass(slots=True)
class ScheduledSlot:
    """A concrete non-overlapping sequential time block in the daily schedule."""

    task_id: str
    title: str
    duration: int
    priority: str
    is_critical: bool
    slack: int
    start_minute: int
    end_minute: int
    start_at: datetime
    end_at: datetime
    deadline: Optional[datetime] = None


@dataclass(slots=True)
class UnscheduledTask:
    """A task that could not be placed into today's available working hours."""

    task_id: str
    title: str
    duration: int
    priority: str
    is_critical: bool
    reason: str
    deadline: Optional[datetime] = None


@dataclass(slots=True)
class ScheduleResult:
    """Complete output of the sequential daily scheduling algorithm."""

    scheduled_tasks: list[ScheduledSlot]
    unscheduled_tasks: list[UnscheduledTask]
    ready_tasks_initial: list[str]
    critical_path: list[str]
    minimum_parallel_completion_time: int
    total_available_minutes: int
    total_scheduled_minutes: int
    remaining_free_minutes: int
    total_required_minutes: int
    is_overloaded: bool


def get_ready_tasks(graph: TaskGraph) -> list[str]:
    """Identify all uncompleted tasks whose prerequisites are all completed.

    Time Complexity: O(V + E).
    Space Complexity: O(V).
    """
    ready: list[str] = []
    for task_id in graph.get_tasks():
        node = graph.get_task_node(task_id)
        if node.completed:
            continue
        prereqs = graph.get_prerequisites(task_id)
        if all(graph.get_task_node(p).completed for p in prereqs):
            ready.append(task_id)
    return ready


def mark_task_completed(graph: TaskGraph, task_id: str) -> list[str]:
    """Mark `task_id` as completed and return newly unlocked ready dependent tasks.

    Time Complexity: O(deg_out(task_id) * avg_deg_in).
    """
    node = graph.get_task_node(task_id)
    node.completed = True

    newly_ready: list[str] = []
    for dep_id in graph.get_dependents(task_id):
        dep_node = graph.get_task_node(dep_id)
        if dep_node.completed:
            continue
        if all(graph.get_task_node(p).completed for p in graph.get_prerequisites(dep_id)):
            newly_ready.append(dep_id)
    return newly_ready


@dataclass(order=True, slots=True)
class _HeapEntry:
    """Comparable entry stored in the binary min-heap priority queue.

    Ordering criteria (smallest tuple pops first):
        1. priority_rank: High (0) < Medium (1) < Low (2)
        2. missing_deadline: Tasks with deadlines (0) before tasks without (1)
        3. deadline_ts: Earlier deadline timestamp first
        4. non_critical: Critical-path tasks (0) before non-critical (1)
        5. slack: Smaller CPM slack first
        6. duration: Shorter task first (maximizes tasks completed when tied)
        7. task_id: Deterministic lexical tie-breaker
    """

    sort_key: tuple[int, int, float, int, int, int, str]
    task_id: str = field(compare=False)


class ReadyTaskPriorityQueue:
    """Binary min-heap priority queue for selecting the next ready task."""

    def __init__(self) -> None:
        self._heap: list[_HeapEntry] = []
        self._queued_ids: set[str] = set()

    @staticmethod
    def build_key(
        node: TaskNode,
        is_critical: bool,
        slack: int,
    ) -> tuple[int, int, float, int, int, int, str]:
        """Build the priority comparison tuple for a ready task."""
        prio = PRIORITY_RANK.get(node.priority, 1)
        if node.deadline is not None:
            missing_deadline = 0
            deadline_ts = node.deadline.timestamp()
        else:
            missing_deadline = 1
            deadline_ts = 0.0
        non_critical = 0 if is_critical else 1
        return (
            prio,
            missing_deadline,
            deadline_ts,
            non_critical,
            slack,
            node.duration,
            node.task_id,
        )

    def push(self, node: TaskNode, is_critical: bool, slack: int) -> None:
        """Push a ready task onto the heap. Time Complexity: O(log V)."""
        if node.task_id in self._queued_ids:
            return
        key = self.build_key(node=node, is_critical=is_critical, slack=slack)
        heapq.heappush(self._heap, _HeapEntry(sort_key=key, task_id=node.task_id))
        self._queued_ids.add(node.task_id)

    def pop(self) -> str:
        """Pop and return the highest-priority ready task ID. Time Complexity: O(log V)."""
        entry = heapq.heappop(self._heap)
        self._queued_ids.remove(entry.task_id)
        return entry.task_id

    def __len__(self) -> int:
        return len(self._heap)

    def is_empty(self) -> bool:
        return len(self._heap) == 0


def _build_remaining_subgraph(graph: TaskGraph) -> TaskGraph:
    """Build a subgraph containing only uncompleted tasks and their internal edges."""
    remaining_ids = {
        tid for tid in graph.get_tasks() if not graph.get_task_node(tid).completed
    }
    sub_tasks = []
    for tid in graph.get_tasks():
        if tid in remaining_ids:
            node = graph.get_task_node(tid)
            sub_tasks.append(
                {
                    "task_id": node.task_id,
                    "title": node.title,
                    "duration": node.duration,
                    "priority": node.priority,
                    "deadline": node.deadline,
                    "completed": False,
                }
            )
    sub_edges = [
        (u, v) for u, v in graph.get_edges() if u in remaining_ids and v in remaining_ids
    ]
    return TaskGraph.from_tasks(sub_tasks, sub_edges)


def generate_daily_schedule(
    graph: TaskGraph,
    available_hours: float,
    day_start: Optional[datetime] = None,
) -> ScheduleResult:
    """Generate a non-overlapping sequential daily schedule for one individual.

    Algorithm:
        1. Validate `available_hours >= 0` and verify the full graph is acyclic.
        2. Extract the remaining uncompleted tasks into a DAG and compute CPM
           (`ES`, `EF`, `LS`, `LF`, `slack`, `critical_path`, and theoretical
           parallel `minimum_completion_time`).
        3. Identify initial ready tasks (zero uncompleted prerequisites) and
           push them into `ReadyTaskPriorityQueue`.
        4. Greedily pop the highest-priority ready task from the heap:
           - If it fits in the remaining available minutes, assign the next
             sequential time slot (`[current_minute, current_minute + duration]`),
             and decrement the remaining prerequisite count of its dependents,
             pushing newly ready tasks onto the heap.
           - If it does not fit, record it as unscheduled (its dependents remain
             blocked and are never pushed to the heap) and continue checking
             smaller independent ready tasks that might still fit.
        5. Collect any remaining blocked tasks into `unscheduled_tasks`.

    Time Complexity: O((V + E) log V) due to heap operations across V vertices.
    Space Complexity: O(V + E).
    """
    if available_hours < 0:
        raise ValueError(f"available_hours must be non-negative, got {available_hours!r}.")

    # Ensure full graph has no cycles even among completed/mixed vertices
    graph.topological_sort()

    total_available_minutes = round(available_hours * 60)
    if day_start is None:
        now = datetime.now()
        day_start = now.replace(hour=9, minute=0, second=0, microsecond=0)

    remaining_graph = _build_remaining_subgraph(graph)
    cpm: CriticalPathResult = remaining_graph.compute_critical_path()

    remaining_tasks = remaining_graph.get_tasks()
    total_required_minutes = sum(
        remaining_graph.get_duration(tid) for tid in remaining_tasks
    )

    if not remaining_tasks:
        return ScheduleResult(
            scheduled_tasks=[],
            unscheduled_tasks=[],
            ready_tasks_initial=[],
            critical_path=[],
            minimum_parallel_completion_time=0,
            total_available_minutes=total_available_minutes,
            total_scheduled_minutes=0,
            remaining_free_minutes=total_available_minutes,
            total_required_minutes=0,
            is_overloaded=False,
        )

    remaining_prereqs: dict[str, int] = {
        tid: remaining_graph.get_indegree(tid) for tid in remaining_tasks
    }
    ready_initial = [tid for tid in remaining_tasks if remaining_prereqs[tid] == 0]

    pq = ReadyTaskPriorityQueue()
    for tid in ready_initial:
        metric = cpm.task_metrics[tid]
        pq.push(
            node=remaining_graph.get_task_node(tid),
            is_critical=metric.is_critical,
            slack=metric.slack,
        )

    scheduled: list[ScheduledSlot] = []
    unscheduled_map: dict[str, UnscheduledTask] = {}
    scheduled_ids: set[str] = set()
    current_minute = 0

    while not pq.is_empty():
        tid = pq.pop()
        node = remaining_graph.get_task_node(tid)
        metric = cpm.task_metrics[tid]

        if current_minute + node.duration <= total_available_minutes:
            start_min = current_minute
            end_min = current_minute + node.duration
            current_minute = end_min
            scheduled_ids.add(tid)

            scheduled.append(
                ScheduledSlot(
                    task_id=tid,
                    title=node.title,
                    duration=node.duration,
                    priority=node.priority,
                    is_critical=metric.is_critical,
                    slack=metric.slack,
                    start_minute=start_min,
                    end_minute=end_min,
                    start_at=day_start + timedelta(minutes=start_min),
                    end_at=day_start + timedelta(minutes=end_min),
                    deadline=node.deadline,
                )
            )

            for dep_id in remaining_graph.get_dependents(tid):
                remaining_prereqs[dep_id] -= 1
                if remaining_prereqs[dep_id] == 0:
                    dep_metric = cpm.task_metrics[dep_id]
                    pq.push(
                        node=remaining_graph.get_task_node(dep_id),
                        is_critical=dep_metric.is_critical,
                        slack=dep_metric.slack,
                    )
        else:
            remaining_left = total_available_minutes - current_minute
            unscheduled_map[tid] = UnscheduledTask(
                task_id=tid,
                title=node.title,
                duration=node.duration,
                priority=node.priority,
                is_critical=metric.is_critical,
                reason=(
                    f"Exceeds remaining available time "
                    f"(needs {node.duration} min, {remaining_left} min left)."
                ),
                deadline=node.deadline,
            )

    # Any remaining unscheduled tasks were blocked by an unscheduled prerequisite
    unscheduled: list[UnscheduledTask] = []
    for tid in cpm.topological_order:
        if tid in scheduled_ids:
            continue
        if tid in unscheduled_map:
            unscheduled.append(unscheduled_map[tid])
        else:
            node = remaining_graph.get_task_node(tid)
            metric = cpm.task_metrics[tid]
            blocking_prereqs = [
                p
                for p in remaining_graph.get_prerequisites(tid)
                if p not in scheduled_ids
            ]
            blocker_str = ", ".join(blocking_prereqs)
            unscheduled.append(
                UnscheduledTask(
                    task_id=tid,
                    title=node.title,
                    duration=node.duration,
                    priority=node.priority,
                    is_critical=metric.is_critical,
                    reason=f"Blocked by unscheduled prerequisite(s): {blocker_str}.",
                    deadline=node.deadline,
                )
            )

    return ScheduleResult(
        scheduled_tasks=scheduled,
        unscheduled_tasks=unscheduled,
        ready_tasks_initial=ready_initial,
        critical_path=cpm.critical_path,
        minimum_parallel_completion_time=cpm.minimum_completion_time,
        total_available_minutes=total_available_minutes,
        total_scheduled_minutes=current_minute,
        remaining_free_minutes=total_available_minutes - current_minute,
        total_required_minutes=total_required_minutes,
        is_overloaded=total_required_minutes > total_available_minutes,
    )
