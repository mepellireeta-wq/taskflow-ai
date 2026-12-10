import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

export default function TaskModal({
  open,
  editingTask,
  allTasks,
  onClose,
  onSave,
}) {
  const dialogRef = useRef(null);
  const titleInputRef = useRef(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState("45");
  const [priority, setPriority] = useState("Medium");
  const [status, setStatus] = useState("Pending");
  const [prereqIds, setPrereqIds] = useState([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      if (editingTask) {
        setTitle(editingTask.title || "");
        setDescription(editingTask.description || "");
        setDuration(String(editingTask.estimated_duration || 45));
        setPriority(editingTask.priority || "Medium");
        setStatus(editingTask.status || "Pending");
        setPrereqIds(editingTask.prerequisite_ids || []);
      } else {
        setTitle("");
        setDescription("");
        setDuration("45");
        setPriority("Medium");
        setStatus("Pending");
        setPrereqIds([]);
      }
      setError("");
      setSubmitting(false);
    }
  }, [open, editingTask]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.returnValue = "";
      dialog.close();
    }
  }, [open]);

  const togglePrereq = (id) => {
    setPrereqIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanedTitle = title.trim();
    const parsedDuration = Number(duration);

    if (!cleanedTitle) {
      setError("Please enter a task title.");
      titleInputRef.current?.focus();
      return;
    }
    if (!Number.isInteger(parsedDuration) || parsedDuration <= 0 || parsedDuration > 1440) {
      setError("Duration must be a whole number between 1 and 1440 minutes.");
      return;
    }

    setError("");
    setSubmitting(true);
    try {
      const payload = {
        title: cleanedTitle,
        description: description.trim(),
        estimated_duration: parsedDuration,
        priority,
        prerequisite_ids: prereqIds,
      };
      if (editingTask) {
        payload.status = status;
      }
      await onSave(payload, editingTask?.id || null);
      onClose();
    } catch (err) {
      setError(err.message || "Unable to save task.");
    } finally {
      setSubmitting(false);
    }
  };

  const availablePrereqs = allTasks.filter((t) => !editingTask || t.id !== editingTask.id);

  return (
    <dialog
      ref={dialogRef}
      closedby="closerequest"
      aria-labelledby="task-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="w-full max-w-xl"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
        <h1 id="task-modal-title" className="text-lg font-bold text-slate-900">
          {editingTask ? "Edit Task" : "Create New Task"}
        </h1>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 p-6" noValidate>
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
          >
            {error}
          </div>
        )}

        <div>
          <label htmlFor="task-title" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Task Title <span className="text-rose-500" aria-hidden="true">*</span>
          </label>
          <input
            ref={titleInputRef}
            id="task-title"
            name="title"
            type="text"
            autoFocus
            required
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError("");
            }}
            placeholder="e.g., Revise Graph Algorithms"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="task-desc" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Description
          </label>
          <textarea
            id="task-desc"
            name="description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional notes, topics, or deliverables..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="task-duration" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Duration (minutes) <span className="text-rose-500" aria-hidden="true">*</span>
            </label>
            <input
              id="task-duration"
              name="estimated_duration"
              type="number"
              min={1}
              max={1440}
              required
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="task-priority" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Priority
            </label>
            <select
              id="task-priority"
              name="priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
            >
              <option value="High">High (+20 stars)</option>
              <option value="Medium">Medium (+15 stars)</option>
              <option value="Low">Low (+10 stars)</option>
            </select>
          </div>
        </div>

        {editingTask && (
          <div>
            <label htmlFor="task-status" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Status
            </label>
            <select
              id="task-status"
              name="status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
            >
              <option value="Pending">Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
        )}

        <fieldset className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
          <legend className="px-1.5 text-[11px] font-bold tracking-wide text-slate-600 uppercase">
            Prerequisite Tasks (must finish first)
          </legend>
          {availablePrereqs.length === 0 ? (
            <p className="py-1 text-xs text-slate-500">
              No other tasks available yet to set as prerequisites.
            </p>
          ) : (
            <div className="mt-2 grid max-h-36 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
              {availablePrereqs.map((candidate) => {
                const checked = prereqIds.includes(candidate.id);
                return (
                  <label
                    key={candidate.id}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition ${
                      checked
                        ? "border-violet-400 bg-violet-50 text-violet-950"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePrereq(candidate.id)}
                      className="h-4 w-4 accent-violet-600"
                    />
                    <span className="truncate font-semibold">{candidate.title}</span>
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>

        <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting
              ? "Saving..."
              : editingTask
              ? "Save Changes"
              : "Create Task"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
