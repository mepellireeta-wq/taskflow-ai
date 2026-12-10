import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CheckCircle2, Clock, ListChecks, TrendingUp } from "lucide-react";
import { formatMinutes } from "../utils/format";

const PIE_COLORS = ["#f43f5e", "#f59e0b", "#38bdf8"];

export default function AnalyticsPage({ analytics }) {
  const data = analytics || {
    total_tasks: 0,
    completed_tasks: 0,
    pending_tasks: 0,
    completion_rate: 0,
    total_time_spent_minutes: 0,
    total_planned_minutes: 0,
    average_task_duration_minutes: 0,
    weekly_series: [],
    priority_breakdown: [],
    status_breakdown: [],
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Productivity Analytics</h2>
        <p className="mt-1 text-sm text-slate-500">
          Daily completion metrics, time invested, and 7-day productivity trends.
        </p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-3xl border border-white bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Completed</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{data.completed_tasks}</p>
          <p className="mt-1 text-xs text-slate-500">of {data.total_tasks} total tasks</p>
        </div>

        <div className="rounded-3xl border border-white bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Time Spent</span>
            <Clock className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">
            {formatMinutes(data.total_time_spent_minutes)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            of {formatMinutes(data.total_planned_minutes)} planned
          </p>
        </div>

        <div className="rounded-3xl bg-[#ffd859] p-5 text-slate-900 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-800">
            <span>Completion Rate</span>
            <TrendingUp className="h-4 w-4" />
          </div>
          <p className="mt-2 text-3xl font-extrabold">{data.completion_rate}%</p>
          <p className="mt-1 text-xs font-medium text-slate-800/80">
            {data.pending_tasks} pending remaining
          </p>
        </div>

        <div className="rounded-3xl border border-white bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Avg Task Duration</span>
            <ListChecks className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">
            {formatMinutes(Math.round(data.average_task_duration_minutes))}
          </p>
          <p className="mt-1 text-xs text-slate-500">Estimated effort per task</p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-3xl border border-white bg-white p-6 shadow-xs lg:col-span-2">
          <h3 className="text-base font-bold text-slate-900">7-Day Productivity Trend</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Completed tasks, minutes invested, and stars earned across the past 7 days
          </p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.weekly_series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" stroke="#64748b" fontSize={12} />
                <YAxis stroke="#64748b" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "1rem",
                    color: "#0f172a",
                  }}
                />
                <Bar dataKey="minutes_spent" name="Minutes Spent" fill="#7c3aed" radius={[8, 8, 0, 0]} />
                <Bar dataKey="stars_earned" name="Stars Earned" fill="#f59e0b" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-3xl border border-white bg-white p-6 shadow-xs">
          <h3 className="text-base font-bold text-slate-900">Tasks by Priority</h3>
          <p className="mt-0.5 text-xs text-slate-500">Distribution across High, Medium, Low</p>
          <div className="mt-4 h-60 w-full">
            {data.total_tasks === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                Add tasks to view priority distribution
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.priority_breakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={4}
                  >
                    {data.priority_breakdown.map((entry, idx) => (
                      <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      border: "1px solid #e2e8f0",
                      borderRadius: "1rem",
                      color: "#0f172a",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-2 flex justify-center gap-4 text-xs font-semibold text-slate-700">
            {data.priority_breakdown.map((entry, idx) => (
              <span key={entry.name} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                />
                {entry.name}: {entry.value}
              </span>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
