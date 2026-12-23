export function formatMinutes(totalMinutes) {
  if (!totalMinutes || totalMinutes <= 0) return "0m";
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatTime(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatDeadline(isoString) {
  if (!isoString) return "No deadline";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function priorityBadgeClass(priority) {
  switch (priority) {
    case "High":
      return "border-rose-200 bg-rose-100 text-rose-700";
    case "Medium":
      return "border-amber-200 bg-amber-100 text-amber-800";
    case "Low":
      return "border-sky-200 bg-sky-100 text-sky-700";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

export function starsForPriority(priority) {
  switch (priority) {
    case "High":
      return 5;
    case "Medium":
      return 3;
    case "Low":
      return 1;
    default:
      return 1;
  }
}

export function statusBadgeClass(status) {
  switch (status) {
    case "Completed":
      return "border-emerald-200 bg-emerald-100 text-emerald-700";
    case "In Progress":
      return "border-indigo-200 bg-indigo-100 text-indigo-700";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}
