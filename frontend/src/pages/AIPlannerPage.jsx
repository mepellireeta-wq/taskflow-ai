import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  Loader2,
  Sparkles,
  Wand2,
} from "lucide-react";
import { priorityBadgeClass, starsForPriority } from "../utils/format";

const EXAMPLE_NOTES =
  "I have to revise DSA trees for 60 minutes, then practice graph traversal for 90 minutes, finish my DBMS assignment in 45 minutes, and water the plants for 15 minutes. I only have 4 hours today.";

function normalizePriority(raw) {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "high") return "High";
  if (val === "low") return "Low";
  return "Medium";
}

export function parseChatGPTBridgeResponse(rawText) {
  const trimmed = (rawText || "").trim();
  if (!trimmed) {
    throw new Error("Paste ChatGPT's JSON reply first.");
  }

  // Strip optional markdown code fences (```json ... ```)
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  let jsonText = candidate;
  if (!jsonText.startsWith("{") && !jsonText.startsWith("[")) {
    const objStart = jsonText.indexOf("{");
    const objEnd = jsonText.lastIndexOf("}");
    const arrStart = jsonText.indexOf("[");
    const arrEnd = jsonText.lastIndexOf("]");
    if (objStart !== -1 && objEnd > objStart) {
      jsonText = jsonText.slice(objStart, objEnd + 1);
    } else if (arrStart !== -1 && arrEnd > arrStart) {
      jsonText = jsonText.slice(arrStart, arrEnd + 1);
    }
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error(
      "Could not read valid JSON from that reply. Ask ChatGPT to reply with ONLY the JSON code block."
    );
  }

  const rawTasks = Array.isArray(parsed) ? parsed : parsed?.tasks;
  if (!Array.isArray(rawTasks) || rawTasks.length === 0) {
    throw new Error("The JSON must include a non-empty 'tasks' list.");
  }

  const tasks = rawTasks
    .map((item, idx) => {
      const title = String(item?.title || "").trim();
      if (!title) return null;
      const mins = Math.round(Number(item?.estimated_duration) || 30);
      const safeDuration = Math.min(1440, Math.max(1, mins));
      const deps = Array.isArray(item?.depends_on)
        ? item.depends_on.map((d) => String(d).trim()).filter(Boolean)
        : [];
      return {
        localId: `bridge_${idx}_${Date.now()}`,
        selected: true,
        title: title.slice(0, 200),
        description: String(item?.description || "").trim().slice(0, 2000),
        estimated_duration: safeDuration,
        priority: normalizePriority(item?.priority),
        depends_on: deps,
      };
    })
    .filter(Boolean);

  if (tasks.length === 0) {
    throw new Error("No valid tasks with titles were found in the JSON.");
  }

  const parsedHours =
    !Array.isArray(parsed) && parsed?.available_hours !== undefined
      ? Number(parsed.available_hours)
      : null;

  return {
    tasks,
    availableHours:
      parsedHours !== null && !Number.isNaN(parsedHours) && parsedHours >= 0 && parsedHours <= 24
        ? parsedHours
        : null,
    advice: !Array.isArray(parsed) && parsed?.advice ? String(parsed.advice).trim() : "",
  };
}

export default function AIPlannerPage({
  settings,
  existingTasks,
  onImportPlan,
  onNavigate,
  onNotify,
}) {
  const [notes, setNotes] = useState("");
  const [availableHours, setAvailableHours] = useState(
    String(settings?.default_available_hours ?? 6)
  );
  const [startHour, setStartHour] = useState(
    String(settings?.workday_start_hour ?? 9)
  );
  const [copied, setCopied] = useState(false);

  const [rawReply, setRawReply] = useState("");
  const [parseError, setParseError] = useState("");
  const [draftTasks, setDraftTasks] = useState([]);
  const [advice, setAdvice] = useState("");
  const [warnings, setWarnings] = useState([]);
  const [importing, setImporting] = useState(false);

  const pendingTitles = useMemo(
    () => existingTasks.filter((t) => t.status !== "Completed").map((t) => t.title),
    [existingTasks]
  );

  const generatedPrompt = useMemo(() => {
    const userGoal = notes.trim() || EXAMPLE_NOTES;
    const existingLine =
      pendingTitles.length > 0
        ? `Existing pending tasks already in my list (link depends_on to them if needed, do not repeat them): ${pendingTitles.join(", ")}\n`
        : "";
    return (
      `Convert my daily plans below into TaskFlow JSON.\n` +
      `My available hours today: ${availableHours || 6} hours (starting around ${startHour || 9}:00).\n` +
      existingLine +
      `\nMy rough plans:\n"${userGoal}"\n\n` +
      `Rules:\n` +
      `- Return ONLY a valid JSON code block (no extra explanation outside the JSON).\n` +
      `- Break big goals into clear tasks.\n` +
      `- Keep "estimated_duration" in whole minutes (e.g., 25, 45, 60).\n` +
      `- "priority" must be exactly "High", "Medium", or "Low".\n` +
      `- Use "depends_on" (array of prerequisite task titles) when one task must finish before another.\n\n` +
      `Exact JSON format:\n` +
      `{\n` +
      `  "available_hours": ${Number(availableHours) || 6},\n` +
      `  "advice": "1-2 sentences on what to focus on first today",\n` +
      `  "tasks": [\n` +
      `    {\n` +
      `      "title": "Short clear task name",\n` +
      `      "description": "Optional actionable note",\n` +
      `      "estimated_duration": 45,\n` +
      `      "priority": "High",\n` +
      `      "depends_on": []\n` +
      `    }\n` +
      `  ]\n` +
      `}`
    );
  }, [notes, availableHours, startHour, pendingTitles]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setCopied(true);
      if (onNotify) onNotify("Prompt copied! Paste it into ChatGPT.");
      setTimeout(() => setCopied(false), 3000);
    } catch {
      if (onNotify) onNotify("Select and copy the prompt box text manually.");
    }
  };

  const handleParseReply = () => {
    setParseError("");
    setWarnings([]);
    try {
      const result = parseChatGPTBridgeResponse(rawReply);
      setDraftTasks(result.tasks);
      setAdvice(result.advice);
      if (result.availableHours !== null) {
        setAvailableHours(String(result.availableHours));
      }
      if (onNotify) {
        onNotify(`Extracted ${result.tasks.length} task(s) — review below before saving!`);
      }
    } catch (err) {
      setParseError(err.message || "Could not parse ChatGPT response.");
    }
  };

  const updateDraft = (localId, patch) => {
    setDraftTasks((prev) =>
      prev.map((t) => (t.localId === localId ? { ...t, ...patch } : t))
    );
  };

  const selectedDrafts = draftTasks.filter((t) => t.selected);

  const handleConfirmImport = async () => {
    if (selectedDrafts.length === 0) {
      setParseError("Select at least one task to import.");
      return;
    }
    setParseError("");
    setImporting(true);
    try {
      const payload = {
        tasks: selectedDrafts.map((t) => ({
          title: t.title.trim(),
          description: t.description.trim(),
          estimated_duration: Math.max(1, Math.round(Number(t.estimated_duration) || 30)),
          priority: t.priority,
          depends_on: t.depends_on,
        })),
      };
      const res = await onImportPlan(
        payload,
        Number(availableHours) || 6,
        Number(startHour) || 9
      );
      if (res?.warnings?.length) {
        setWarnings(res.warnings);
      }
      setDraftTasks([]);
      setRawReply("");
      setNotes("");
    } catch (err) {
      setParseError(err.message || "Failed to import tasks into DAG.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            ChatGPT Bridge Planner
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Use your own free ChatGPT (or Gemini/local LLM) to structure tasks, then let TaskFlow&apos;s Python DAG engine schedule your day.
          </p>
        </div>

        <a
          href="https://chatgpt.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800"
        >
          Open ChatGPT
          <ExternalLink className="h-3.5 w-3.5 text-amber-300" />
        </a>
      </div>

      {/* Step 1 & Step 2 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-3xl border border-white bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              1. Describe What You Need Today
            </h3>
            <button
              type="button"
              onClick={() => setNotes(EXAMPLE_NOTES)}
              className="text-xs font-semibold text-violet-700 hover:underline"
            >
              Fill Example
            </button>
          </div>

          <textarea
            aria-label="Describe your rough daily tasks"
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={EXAMPLE_NOTES}
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-900 placeholder-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none"
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="bridge-hours"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Available Hours
              </label>
              <input
                id="bridge-hours"
                type="number"
                step="0.5"
                min="0.5"
                max="24"
                value={availableHours}
                onChange={(e) => setAvailableHours(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="bridge-start"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Start Hour (0–23)
              </label>
              <input
                id="bridge-start"
                type="number"
                min="0"
                max="23"
                value={startHour}
                onChange={(e) => setStartHour(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </section>

        <section className="flex flex-col justify-between space-y-4 rounded-3xl border border-indigo-100 bg-gradient-to-br from-[#eef2ff] via-[#f5f3ff] to-[#fffbeb] p-5 shadow-xs">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                2. Copy Prompt &amp; Ask ChatGPT
              </h3>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                ₹0 · No API Key
              </span>
            </div>
            <pre className="mt-3 max-h-44 overflow-auto rounded-2xl border border-indigo-100 bg-white/90 p-3 font-mono text-[11px] whitespace-pre-wrap text-slate-700">
              {generatedPrompt}
            </pre>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyPrompt}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" />
                  Prompt Copied!
                </>
              ) : (
                <>
                  <ClipboardCopy className="h-4 w-4 text-amber-300" />
                  Copy AI Prompt
                </>
              )}
            </button>

            <a
              href="https://chatgpt.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Go to ChatGPT
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </section>
      </div>

      {/* Step 3 — Paste Reply */}
      <section className="space-y-4 rounded-3xl border border-white bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              3. Paste ChatGPT&apos;s Reply &amp; Build Schedule
            </h3>
            <p className="text-xs text-slate-500">
              Paste the JSON answer from ChatGPT below to preview tasks before saving them.
            </p>
          </div>

          <button
            type="button"
            onClick={handleParseReply}
            className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700"
          >
            <Wand2 className="h-3.5 w-3.5" />
            Parse ChatGPT Reply
          </button>
        </div>

        <textarea
          aria-label="Paste ChatGPT JSON response"
          rows={5}
          value={rawReply}
          onChange={(e) => {
            setRawReply(e.target.value);
            if (parseError) setParseError("");
          }}
          placeholder='Paste ChatGPT output here (e.g. ```json { "tasks": [...] } ```)'
          className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs text-slate-900 placeholder-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none"
        />

        {parseError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{parseError}</span>
          </div>
        )}

        {warnings.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            {warnings.map((w, i) => (
              <p key={i}>• {w}</p>
            ))}
          </div>
        )}

        {/* Preview Extracted Tasks Before Saving */}
        {draftTasks.length > 0 && (
          <div className="space-y-4 border-t border-slate-100 pt-4">
            {advice && (
              <div className="flex items-start gap-2.5 rounded-2xl bg-[#ffd859]/45 p-3.5 text-xs font-medium text-slate-900">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <span className="font-bold">AI Suggestion: </span>
                  {advice}
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              {draftTasks.map((task) => (
                <div
                  key={task.localId}
                  className={`flex flex-col gap-3 rounded-2xl border p-3.5 sm:flex-row sm:items-center ${
                    task.selected
                      ? "border-violet-200 bg-violet-50/40"
                      : "border-slate-100 bg-slate-50 opacity-60"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={task.selected}
                    onChange={(e) =>
                      updateDraft(task.localId, { selected: e.target.checked })
                    }
                    aria-label={`Include "${task.title}"`}
                    className="h-5 w-5 shrink-0 cursor-pointer rounded accent-violet-600"
                  />

                  <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
                    <input
                      type="text"
                      value={task.title}
                      onChange={(e) =>
                        updateDraft(task.localId, { title: e.target.value })
                      }
                      aria-label="Draft task title"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 sm:col-span-6"
                    />

                    <div className="flex items-center gap-1.5 sm:col-span-3">
                      <input
                        type="number"
                        min={1}
                        max={1440}
                        value={task.estimated_duration}
                        onChange={(e) =>
                          updateDraft(task.localId, {
                            estimated_duration: e.target.value,
                          })
                        }
                        aria-label="Draft duration minutes"
                        className="w-20 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                      />
                      <span className="text-xs text-slate-500">min</span>
                    </div>

                    <select
                      value={task.priority}
                      onChange={(e) =>
                        updateDraft(task.localId, { priority: e.target.value })
                      }
                      aria-label="Draft priority"
                      className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold sm:col-span-3 ${priorityBadgeClass(
                        task.priority
                      )}`}
                    >
                      <option value="High">High (+{starsForPriority("High")}★)</option>
                      <option value="Medium">Medium (+{starsForPriority("Medium")}★)</option>
                      <option value="Low">Low (+{starsForPriority("Low")}★)</option>
                    </select>
                  </div>

                  {task.depends_on.length > 0 && (
                    <span className="text-[11px] font-medium text-slate-500">
                      After: {task.depends_on.join(", ")}
                    </span>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDraftTasks([])}
                className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Clear Preview
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={importing || selectedDrafts.length === 0}
                className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
              >
                {importing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CalendarClock className="h-4 w-4 text-amber-300" />
                )}
                {importing
                  ? "Saving & Scheduling..."
                  : `Add ${selectedDrafts.length} Task(s) & Generate Schedule`}
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-900">
        <span className="inline-flex items-center gap-2 font-medium">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          All dependencies and time slots are computed by TaskFlow&apos;s Python DAG &amp; CPM engine.
        </span>
        <button
          type="button"
          onClick={() => onNavigate("scheduler")}
          className="font-bold text-emerald-800 hover:underline"
        >
          View Smart Schedule →
        </button>
      </div>
    </div>
  );
}
