import {
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Flame,
  GitBranch,
  Play,
  Plus,
  Sparkles,
  Zap,
} from "lucide-react";
import PomodoroTimer from "../components/PomodoroTimer";
import {
  formatDeadline,
  formatMinutes,
  formatTime,
  priorityBadgeClass,
} from "../utils/format";

export default function DashboardPage({
  settings,
  tasks,
  graph,
  schedule,
  rewards,
  focusTaskId,
  onSelectFocusTask,
  onOpenNewTask,
  onCompleteTask,
  onGenerateSchedule,
  onNavigate,
  onNotify,
  busySchedule,
}) {
  const completedTasks = tasks.filter((t) => t.status === "Completed");
  const pendingTasks = tasks.filter((t) => t.status !== "Completed");
  const totalStars =
    rewards?.total_stars ?? tasks.reduce((sum, t) => sum + (t.stars_earned || 0), 0);
  const progressPct =
    tasks.length > 0 ? Math.round((completedTasks.length / tasks.length) * 100) : 0;

  const readyTasks = tasks.filter((t) => t.is_ready);
  const scheduledSlots = schedule?.scheduled_tasks || [];
  const featuredTasks =
    readyTasks.length > 0 ? readyTasks.slice(0, 2) : pendingTasks.slice(0, 2);

  const titleById = Object.fromEntries(tasks.map((t) => [t.id, t.title]));
  const criticalTitles = (graph?.critical_path || []).map(
    (id) => titleById[id] || id
  );

  return (
    <div className="space-y-6">
      {/* Hero Greeting Strip */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-rose-400 via-amber-400 to-violet-500 text-lg font-bold text-white shadow-md">
            {(settings.display_name || "S").slice(0, 1).toUpperCase()}
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Hi, {settings.display_name || "Student"}!
            </h2>
            <p className="text-xs font-medium text-slate-500">
              {tasks.length === 0
                ? "Add tasks to compute your Critical Path & schedule"
                : `${readyTasks.length} task${readyTasks.length === 1 ? "" : "s"} ready · Min parallel time ${formatMinutes(
                    graph?.minimum_completion_time || 0
                  )}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 shadow-xs">
            Today&apos;s Tasks: <strong>{pendingTasks.length}</strong> left
          </span>
          <button
            type="button"
            onClick={() => onGenerateSchedule(settings.default_available_hours)}
            disabled={busySchedule}
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
          >
            <CalendarClock className="h-3.5 w-3.5 text-amber-300" />
            {busySchedule ? "Scheduling..." : "Generate Today's Plan"}
          </button>
        </div>
      </div>

      {/* 3-Column Bento Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN */}
        <div className="space-y-5 lg:col-span-4">
          <div className="flex items-center justify-between rounded-2xl border border-white/90 bg-white/85 p-3.5 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
                <Zap className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">Critical Path Studio</p>
                <p className="text-[11px] font-medium text-slate-500">
                  {settings.default_available_hours}h daily budget · {rewards?.current_streak || 0}d streak
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("graph")}
              className="rounded-xl bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
            >
              DAG
            </button>
          </div>

          <div className="px-2 py-1">
            <p className="text-6xl font-extrabold tracking-tight text-slate-900">
              {progressPct}%
            </p>
            <p className="mt-1 text-sm font-medium text-slate-600">
              Today&apos;s productivity ({completedTasks.length}/{tasks.length} tasks done)
            </p>
          </div>

          <div className="rounded-3xl bg-[#ffd859] p-5 text-slate-900 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Project Activity</h3>
              <span className="rounded-full bg-indigo-500 px-3 py-0.5 text-[11px] font-semibold text-white">
                Statistic
              </span>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-2">
              <div>
                <p className="text-2xl font-extrabold text-slate-900">
                  {formatMinutes(schedule?.total_scheduled_minutes || 0)}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-slate-800/80">
                  Scheduled
                </p>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-slate-900">
                  {readyTasks.length}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-slate-800/80">
                  Ready Now
                </p>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-slate-900">{totalStars}★</p>
                <p className="mt-0.5 text-[11px] font-semibold text-slate-800/80">
                  Stars
                </p>
              </div>
            </div>
          </div>

          <PomodoroTimer
            tasks={tasks}
            selectedTaskId={focusTaskId}
            onSelectTask={onSelectFocusTask}
            onCompleteTask={onCompleteTask}
            onNotify={onNotify}
          />
        </div>

        {/* CENTER COLUMN */}
        <div className="space-y-5 lg:col-span-5">
          {featuredTasks.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white/80 p-10 text-center shadow-xs">
              <Sparkles className="mx-auto h-9 w-9 text-violet-500" />
              <h3 className="mt-3 text-base font-bold text-slate-900">
                {tasks.length === 0 ? "Your workspace is ready!" : "All tasks completed!"}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Add tasks and prerequisite dependencies to build your Critical Path schedule.
              </p>
              <button
                type="button"
                onClick={onOpenNewTask}
                className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Create First Task
              </button>
            </div>
          ) : (
            featuredTasks.map((task) => {
              const slot = scheduledSlots.find((s) => s.task_id === task.id);
              return (
                <article
                  key={task.id}
                  className="rounded-3xl border border-white bg-white p-5 shadow-md shadow-slate-900/5 transition hover:shadow-lg"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">{task.title}</h3>
                      {task.description && (
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                          {task.description}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {task.is_ready && (
                        <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          Ready
                        </span>
                      )}
                      {task.priority === "High" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          <Flame className="h-3 w-3" />
                          High Priority
                        </span>
                      )}
                      {task.is_critical && (
                        <span className="rounded-full bg-[#ffd859] px-2.5 py-0.5 text-[11px] font-bold text-slate-900">
                          Critical
                        </span>
                      )}
                      {task.priority !== "High" && (
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${priorityBadgeClass(
                            task.priority
                          )}`}
                        >
                          {task.priority}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-3.5 text-xs">
                    <div>
                      <p className="text-slate-400">When</p>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {slot
                          ? `${formatTime(slot.start_at)} – ${formatTime(slot.end_at)}`
                          : "Unscheduled"}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Duration</p>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {formatMinutes(task.estimated_duration)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Deadline</p>
                      <p className="mt-0.5 truncate font-semibold text-slate-800">
                        {formatDeadline(task.deadline)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-medium text-slate-500">
                      Slack: {formatMinutes(task.slack || 0)}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (onSelectFocusTask) onSelectFocusTask(task.id);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        <Play className="h-3 w-3" />
                        Focus
                      </button>
                      <button
                        type="button"
                        onClick={() => onCompleteTask(task.id)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        Complete Task
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}

          {/* Today's Sequential Plan Mini-Timeline */}
          <section className="rounded-3xl border border-white bg-white/90 p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Today&apos;s Sequential Schedule</h3>
              <button
                type="button"
                onClick={() => onNavigate("scheduler")}
                className="text-xs font-semibold text-violet-700 hover:text-violet-600"
              >
                Full schedule →
              </button>
            </div>
            {scheduledSlots.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Click &quot;Generate Today&apos;s Plan&quot; to pack your tasks without overlap.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {scheduledSlots.slice(0, 4).map((slot, idx) => (
                  <li
                    key={slot.task_id}
                    className="flex items-center justify-between rounded-2xl bg-slate-50 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 font-bold text-violet-700">
                        {idx + 1}
                      </span>
                      <span className="truncate font-semibold text-slate-800">{slot.title}</span>
                    </div>
                    <span className="shrink-0 font-medium text-slate-500">
                      {formatTime(slot.start_at)} – {formatTime(slot.end_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN */}
        <div className="space-y-5 lg:col-span-3">
          <section className="rounded-3xl border border-white bg-white/90 p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                Quick actions
              </h3>
              <button
                type="button"
                onClick={onOpenNewTask}
                className="text-xs font-semibold text-slate-700 hover:text-slate-950"
              >
                + Set Task
              </button>
            </div>

            <div className="mt-4 space-y-2">
              <button
                type="button"
                onClick={() => onNavigate("scheduler")}
                className="flex w-full items-center justify-between rounded-2xl bg-slate-50 p-3 text-left text-xs font-medium text-slate-700 transition hover:bg-violet-50 hover:text-violet-900"
              >
                <span>Open Smart Sequential Scheduler</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate("graph")}
                className="flex w-full items-center justify-between rounded-2xl bg-slate-50 p-3 text-left text-xs font-medium text-slate-700 transition hover:bg-rose-50 hover:text-rose-900"
              >
                <span className="inline-flex items-center gap-1.5">
                  <GitBranch className="h-3.5 w-3.5 text-rose-500" />
                  Inspect Critical Path Graph
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate("tasks")}
                className="flex w-full items-center justify-between rounded-2xl bg-slate-50 p-3 text-left text-xs font-medium text-slate-700 transition hover:bg-amber-50 hover:text-amber-900"
              >
                <span>Manage all {tasks.length} task(s) & dependencies</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            </div>
          </section>

          {/* Colorful Critical Path Insights Card */}
          <section className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-[#e0e7ff] via-[#ede9fe] to-[#fce7f3] p-5 shadow-sm">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500 px-2.5 py-0.5 text-[11px] font-semibold text-white">
              <GitBranch className="h-3 w-3" />
              DAG Critical Path
            </span>
            <h3 className="mt-3 text-lg font-bold text-slate-900">
              Critical Chain
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-700">
              {criticalTitles.length > 0
                ? criticalTitles.join(" → ")
                : "Add dependent tasks to calculate the longest zero-slack critical path."}
            </p>
            <p className="mt-2 text-[11px] font-semibold text-indigo-700">
              Parallel Lower Bound: {formatMinutes(graph?.minimum_completion_time || 0)}
            </p>

            <button
              type="button"
              onClick={() => onNavigate("graph")}
              className="mt-4 w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800"
            >
              View Dependency Graph
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
