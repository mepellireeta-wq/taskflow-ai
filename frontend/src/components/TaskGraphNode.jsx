import { Handle, Position } from "@xyflow/react";
import { CheckCircle2, Clock, Flame, PlayCircle } from "lucide-react";
import { formatMinutes, priorityBadgeClass } from "../utils/format";

export default function TaskGraphNode({ data, selected }) {
  const isCompleted = data.status === "Completed";
  const isCritical = data.is_critical && !isCompleted;

  let borderClass = "border-slate-200 bg-white";
  if (isCompleted) {
    borderClass = "border-emerald-500 bg-emerald-50/90 shadow-md shadow-emerald-500/10";
  } else if (isCritical) {
    borderClass = "border-rose-500 bg-rose-50/90 shadow-md shadow-rose-500/10";
  } else if (data.is_ready) {
    borderClass = "border-violet-400 bg-violet-50/80 shadow-md shadow-violet-500/10";
  }

  return (
    <div
      className={`min-w-[230px] max-w-[250px] rounded-2xl border-2 p-3.5 transition ${borderClass} ${
        selected ? "ring-2 ring-slate-900 ring-offset-2" : ""
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-3 !w-3 !border-2 !border-white !bg-violet-500"
      />

      <div className="flex items-start justify-between gap-2">
        <p
          className={`text-sm font-bold leading-snug ${
            isCompleted ? "text-emerald-900 line-through" : "text-slate-900"
          }`}
        >
          {data.title}
        </p>
        {isCompleted ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
        ) : isCritical ? (
          <Flame className="h-4 w-4 shrink-0 text-rose-500" />
        ) : data.is_ready ? (
          <PlayCircle className="h-4 w-4 shrink-0 text-violet-600" />
        ) : null}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
          <Clock className="h-3 w-3 text-slate-500" />
          {formatMinutes(data.duration)}
        </span>
        <span
          className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${priorityBadgeClass(
            data.priority
          )}`}
        >
          {data.priority}
        </span>
        {isCompleted ? (
          <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
            Completed
          </span>
        ) : data.is_ready ? (
          <span className="rounded-md bg-violet-500/20 px-2 py-0.5 text-[10px] font-bold text-violet-800">
            Ready
          </span>
        ) : (
          <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
            Blocked
          </span>
        )}
      </div>

      {data.earliest_start !== null && data.earliest_start !== undefined && (
        <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl bg-white/80 px-2 py-1.5 text-[10px] font-medium text-slate-600">
          <span>
            ES/EF: {data.earliest_start}/{data.earliest_finish}
          </span>
          <span>
            LS/LF: {data.latest_start}/{data.latest_finish}
          </span>
          <span className={data.slack === 0 ? "font-bold text-rose-600" : ""}>
            Slack: {data.slack}m
          </span>
        </div>
      )}

      <Handle
        type="source"
        position={Position.Right}
        className="!h-3 !w-3 !border-2 !border-white !bg-blue-500"
      />
    </div>
  );
}
