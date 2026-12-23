import { Award, CheckCircle2, Flame, Lock, Star, Trophy } from "lucide-react";
import { formatDeadline, formatMinutes, priorityBadgeClass } from "../utils/format";

export default function RewardsPage({ rewards }) {
  const data = rewards || {
    total_stars: 0,
    current_streak: 0,
    longest_streak: 0,
    weekly_stars: 0,
    weekly_completed_tasks: 0,
    daily_completion_percentage: 0,
    stars_by_priority: { High: 0, Medium: 0, Low: 0 },
    badges: [],
    completed_history: [],
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Rewards & Streaks</h2>
        <p className="mt-1 text-sm text-slate-500">
          Earn stars once per checked-off task (High: 5 ★, Medium: 3 ★, Low: 1 ★) and unlock achievement milestones.
        </p>
      </div>

      {/* Reward KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-3xl bg-[#ffd859] p-5 text-slate-900 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-800">
            <span>Total Stars</span>
            <Star className="h-4 w-4 fill-slate-900 text-slate-900" />
          </div>
          <p className="mt-2 text-3xl font-extrabold">{data.total_stars}</p>
          <p className="mt-1 text-xs font-medium text-slate-800/80">
            +{data.weekly_stars} earned this week
          </p>
        </div>

        <div className="rounded-3xl border border-white bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Current Streak</span>
            <Flame className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">
            {data.current_streak} {data.current_streak === 1 ? "day" : "days"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Longest streak: {data.longest_streak} day(s)
          </p>
        </div>

        <div className="rounded-3xl border border-white bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Weekly Completed</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{data.weekly_completed_tasks}</p>
          <p className="mt-1 text-xs text-slate-500">Tasks completed in last 7 days</p>
        </div>

        <div className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-indigo-700">
            <span>Completion Rate</span>
            <Trophy className="h-4 w-4" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">
            {data.daily_completion_percentage}%
          </p>
          <p className="mt-1 text-xs text-slate-600">
            High: {data.stars_by_priority.High}★ · Med: {data.stars_by_priority.Medium}★ · Low:{" "}
            {data.stars_by_priority.Low}★
          </p>
        </div>
      </div>

      {/* Achievement Badges */}
      <section className="rounded-3xl border border-white bg-white p-6 shadow-xs">
        <h3 className="text-base font-bold text-slate-900">Achievement Badges</h3>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.badges.map((badge) => (
            <div
              key={badge.id}
              className={`flex items-start gap-3 rounded-2xl border p-4 ${
                badge.earned
                  ? "border-violet-200 bg-gradient-to-br from-violet-50 to-indigo-50"
                  : "border-slate-100 bg-slate-50 opacity-70"
              }`}
            >
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  badge.earned
                    ? "bg-violet-600 text-white"
                    : "bg-slate-200 text-slate-500"
                }`}
              >
                {badge.earned ? <Award className="h-5 w-5" /> : <Lock className="h-4 w-4" />}
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">{badge.name}</p>
                <p className="mt-0.5 text-xs text-slate-600">{badge.description}</p>
                <span
                  className={`mt-2 inline-block text-[11px] font-bold ${
                    badge.earned ? "text-emerald-600" : "text-slate-400"
                  }`}
                >
                  {badge.earned ? "Unlocked" : "Locked"}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Completed Task History */}
      <section className="rounded-3xl border border-white bg-white p-6 shadow-xs">
        <h3 className="text-base font-bold text-slate-900">Completed Task History</h3>
        {data.completed_history.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            Complete tasks to see your star reward ledger here.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 text-xs text-slate-400">
                <tr>
                  <th className="pb-3 font-semibold">Task</th>
                  <th className="pb-3 font-semibold">Priority</th>
                  <th className="pb-3 font-semibold">Duration</th>
                  <th className="pb-3 font-semibold">Stars</th>
                  <th className="pb-3 font-semibold">Completed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.completed_history.map((item) => (
                  <tr key={item.task_id} className="text-slate-700">
                    <td className="py-3 font-bold text-slate-900">{item.title}</td>
                    <td className="py-3">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${priorityBadgeClass(
                          item.priority
                        )}`}
                      >
                        {item.priority}
                      </span>
                    </td>
                    <td className="py-3 text-slate-500">{formatMinutes(item.duration)}</td>
                    <td className="py-3 font-bold text-amber-600">+{item.stars_earned} ★</td>
                    <td className="py-3 text-xs text-slate-500">
                      {formatDeadline(item.awarded_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
