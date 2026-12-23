import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  Flame,
  Layers,
  Play,
  RefreshCw,
} from "lucide-react";
import PomodoroTimer from "../components/PomodoroTimer";
import {
  formatMinutes,
  formatTime,
  priorityBadgeClass,
  starsForPriority,
} from "../utils/format";

export default function SchedulerPage({
  settings,
  tasks,
  schedule,
  focusTaskId,
  onSelectFocusTask,
  onGenerateSchedule,
  onToggleTask,
  onAutoCompleteTask,
  onNotify,
  busy,
}) {
  const [hours, setHours] = useState(
    String(schedule?.available_hours ?? settings.default_available_hours ?? 6)
  );
  const [startHour, setStartHour] = useState(String(settings.workday_start_hour ?? 9));

  useEffect(() => {
    if (schedule?.available_hours !== undefined) {
      setHours(String(schedule.available_hours));
    }
  }, [schedule?.available_hours]);

  useEffect(() => {
    if (settings?.workday_start_hour !== undefined) {
      setStartHour(String(settings.workday_start_hour));
    }
  }, [settings?.workday_start_hour]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const parsedHours = Number(hours);
    const parsedStart = Number(startHour);
    if (Number.isNaN(parsedHours) || parsedHours < 0 || parsedHours > 24) return;
    onGenerateSchedule(parsedHours, parsedStart);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Smart Scheduler</h2>
        <p className="mt-1 text-sm text-slate-500">
          Priority-aware topological scheduler producing non-overlapping sequential slots for one person.
        </p>
      </div>

      {/* Generator Controls */}
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-4 rounded-3xl border border-white bg-white/95 p-5 shadow-xs md:grid-cols-3 md:items-end"
      >
        <div>
          <label htmlFor="sched-hours" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Available Working Hours Today
          </label>
          <input
            id="sched-hours"
            type="number"
            step="0.5"
            min="0"
            max="24"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="sched-start" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Workday Start Hour (0–23)
          </label>
          <input
            id="sched-start"
            type="number"
            min="0"
            max="23"
            value={startHour}
            onChange={(e) => setStartHour(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-[46px] items-center justify-center gap-2 rounded-2xl bg-slate-900 px-5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 text-amber-300 ${busy ? "animate-spin" : ""}`} />
          {busy ? "Scheduling..." : schedule?.has_plan ? "Reschedule Tasks" : "Generate Schedule"}
        </button>
      </form>

      {/* CPM Parallel vs Sequential Summary */}
      {schedule?.has_plan && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700">
              <Layers className="h-4 w-4" />
              Theoretical Parallel CPM Min Time
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900">
              {formatMinutes(schedule.minimum_parallel_completion_time)}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Assumes independent tasks run simultaneously
            </p>
          </div>

          <div className="rounded-3xl bg-[#ffd859] p-5 text-slate-900">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <CalendarClock className="h-4 w-4" />
              Actual Sequential Scheduled
            </div>
            <p className="mt-2 text-2xl font-extrabold">
              {formatMinutes(schedule.total_scheduled_minutes)}
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-800/80">
              Of {formatMinutes(schedule.total_available_minutes)} available today
            </p>
          </div>

          <div className="rounded-3xl border border-emerald-100 bg-emerald-50/80 p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <Clock className="h-4 w-4" />
              Remaining Free Buffer
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900">
              {formatMinutes(schedule.remaining_free_minutes)}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Total backlog: {formatMinutes(schedule.total_required_minutes)}
            </p>
          </div>
        </div>
      )}

      {/* Overload Warning */}
      {schedule?.is_overloaded && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-3xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">Workload exceeds available hours</p>
            <p className="mt-0.5 text-xs text-amber-800">
              Pending tasks require {formatMinutes(schedule.total_required_minutes)}, but you have{" "}
              {formatMinutes(schedule.total_available_minutes)}. High-priority, urgent-deadline,
              and critical-path tasks were placed first.
            </p>
          </div>
        </div>
      )}

      {/* Scheduled vs Pomodoro & Unscheduled */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-3xl border border-white bg-white p-5 shadow-xs lg:col-span-2">
          <h3 className="text-base font-bold text-slate-900">Time-Blocked Daily Schedule</h3>
          {!schedule?.has_plan || schedule.scheduled_tasks.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
              No scheduled time blocks yet. Add pending tasks and click Generate Schedule.
            </div>
          ) : (
            <ol className="mt-4 space-y-3">
              {schedule.scheduled_tasks.map((slot, index) => {
                const taskObj = tasks.find((t) => t.id === slot.task_id) || {
                  id: slot.task_id,
                  title: slot.title,
                  status: "Pending",
                };
                const isDone = taskObj.status === "Completed";
                return (
                  <li
                    key={slot.task_id}
                    className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                      isDone
                        ? "border-emerald-200 bg-emerald-50/45"
                        : "border-slate-100 bg-slate-50/70"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={() => onToggleTask(taskObj)}
                        aria-label={`Mark "${slot.title}" as completed`}
                        className="mt-1 h-5 w-5 shrink-0 cursor-pointer rounded-md border-slate-300 accent-emerald-600"
                      />
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                        {index + 1}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-sm font-bold ${
                              isDone ? "text-slate-400 line-through" : "text-slate-900"
                            }`}
                          >
                            {slot.title}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${priorityBadgeClass(
                              slot.priority
                            )}`}
                          >
                            {slot.priority} +{starsForPriority(slot.priority)}★
                          </span>
                          {!isDone && slot.is_critical && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#ffd859] px-2 py-0.5 text-[11px] font-bold text-slate-900">
                              <Flame className="h-3 w-3 text-rose-600" />
                              Critical
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs font-medium text-slate-500">
                          {formatTime(slot.start_at)} – {formatTime(slot.end_at)} (
                          {formatMinutes(slot.duration)}) · Slack: {formatMinutes(slot.slack)}
                        </p>
                      </div>
                    </div>

                    {!isDone && (
                      <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                        <button
                          type="button"
                          onClick={() => onSelectFocusTask && onSelectFocusTask(slot.task_id)}
                          className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Focus
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section className="space-y-6">
          <PomodoroTimer
            tasks={tasks}
            selectedTaskId={focusTaskId}
            onSelectTask={onSelectFocusTask}
            onToggleTask={onToggleTask}
            onAutoCompleteTask={onAutoCompleteTask}
            onNotify={onNotify}
          />

          <div className="rounded-3xl border border-white bg-white p-5 shadow-xs">
            <h3 className="text-base font-bold text-slate-900">Unscheduled / Deferred</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Tasks that did not fit or were blocked by unscheduled prerequisites
            </p>

            {!schedule?.has_plan || schedule.unscheduled_tasks.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                {schedule?.has_plan
                  ? "All pending tasks fit into today's available hours."
                  : "Generate a schedule to see capacity fit."}
              </div>
            ) : (
              <ul className="mt-4 space-y-3">
                {schedule.unscheduled_tasks.map((item) => (
                  <li
                    key={item.task_id}
                    className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">{item.title}</span>
                      <span className="text-xs font-semibold text-slate-600">
                        {formatMinutes(item.duration)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs font-medium text-amber-800">{item.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
