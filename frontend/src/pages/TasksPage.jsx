import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Flame,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  formatDeadline,
  formatMinutes,
  priorityBadgeClass,
  statusBadgeClass,
} from "../utils/format";

export default function TasksPage({
  tasks,
  onOpenNewTask,
  onEditTask,
  onRequestDelete,
  onCompleteTask,
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [readyOnly, setReadyOnly] = useState(false);

  const taskTitleById = useMemo(
    () => Object.fromEntries(tasks.map((t) => [t.id, t.title])),
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((task) => {
      if (statusFilter !== "All" && task.status !== statusFilter) return false;
      if (priorityFilter !== "All" && task.priority !== priorityFilter) return false;
      if (readyOnly && !task.is_ready) return false;
      if (
        q &&
        !task.title.toLowerCase().includes(q) &&
        !task.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, query, statusFilter, priorityFilter, readyOnly]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">My Tasks</h2>
          <p className="mt-1 text-sm text-slate-500">
            Manage tasks, priorities, deadlines, and DAG prerequisite dependencies.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewTask}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
        >
          <Plus className="h-4 w-4 text-amber-300" />
          New Task
        </button>
      </div>

      {/* Filters */}
      <div
        role="search"
        aria-label="Filter tasks"
        className="rounded-3xl border border-white bg-white/90 p-4 shadow-xs"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <label htmlFor="task-search" className="sr-only">
              Search tasks
            </label>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="task-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by title or description..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3.5 pl-10 text-sm text-slate-900 placeholder-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="filter-status" className="sr-only">
              Filter by status
            </label>
            <select
              id="filter-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none"
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-priority" className="sr-only">
              Filter by priority
            </label>
            <select
              id="filter-priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none"
            >
              <option value="All">All Priorities</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
        </div>

        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={readyOnly}
            onChange={(e) => setReadyOnly(e.target.checked)}
            className="h-4 w-4 accent-violet-600"
          />
          Show only ready-to-start tasks (all prerequisites completed)
        </label>
      </div>

      {/* Task List */}
      {filteredTasks.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/80 p-12 text-center">
          <Sparkles className="mx-auto h-9 w-9 text-violet-500" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            {tasks.length === 0 ? "No tasks yet" : "No matching tasks"}
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            {tasks.length === 0
              ? "Create your first task and link prerequisite dependencies to see Critical Path analysis."
              : "Try clearing or adjusting your search filters."}
          </p>
          {tasks.length === 0 && (
            <button
              type="button"
              onClick={onOpenNewTask}
              className="mt-4 inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              Add First Task
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTasks.map((task) => {
            const isDone = task.status === "Completed";
            const isOverdue =
              !isDone && task.deadline && new Date(task.deadline) < new Date();
            return (
              <article
                key={task.id}
                className={`rounded-3xl border p-5 shadow-xs transition ${
                  isDone
                    ? "border-emerald-200 bg-emerald-50/40"
                    : task.is_critical
                    ? "border-rose-200 bg-white"
                    : "border-white bg-white"
                }`}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3
                        className={`text-base font-bold ${
                          isDone ? "text-slate-400 line-through" : "text-slate-900"
                        }`}
                      >
                        {task.title}
                      </h3>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${priorityBadgeClass(
                          task.priority
                        )}`}
                      >
                        {task.priority}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(
                          task.status
                        )}`}
                      >
                        {task.status}
                      </span>
                      {task.is_ready && !isDone && (
                        <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-xs font-semibold text-white">
                          Ready
                        </span>
                      )}
                      {task.is_critical && !isDone && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#ffd859] px-2.5 py-0.5 text-xs font-bold text-slate-900">
                          <Flame className="h-3 w-3 text-rose-600" />
                          Critical Path
                        </span>
                      )}
                      {isOverdue && (
                        <span className="rounded-full bg-rose-500 px-2.5 py-0.5 text-xs font-semibold text-white">
                          Overdue
                        </span>
                      )}
                    </div>

                    {task.description && (
                      <p className="text-sm text-slate-600">{task.description}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {formatMinutes(task.estimated_duration)}
                      </span>
                      <span>Due: {formatDeadline(task.deadline)}</span>
                      {task.slack !== null && task.slack !== undefined && (
                        <span>Slack: {formatMinutes(task.slack)}</span>
                      )}
                      {task.stars_earned > 0 && (
                        <span className="font-bold text-amber-600">
                          ★ +{task.stars_earned} stars earned
                        </span>
                      )}
                    </div>

                    {task.prerequisite_ids.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-xs font-medium text-slate-400">Depends on:</span>
                        {task.prerequisite_ids.map((pid) => (
                          <span
                            key={pid}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-700"
                          >
                            {taskTitleById[pid] || pid}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isDone && (
                      <button
                        type="button"
                        onClick={() => onCompleteTask(task.id)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Complete
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditTask(task)}
                      aria-label={`Edit ${task.title}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDelete(task)}
                      aria-label={`Delete ${task.title}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
