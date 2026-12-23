import { useCallback, useEffect, useRef, useState } from "react";
import {
  BellOff,
  BellRing,
  Coffee,
  Music,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
} from "lucide-react";

export const POMODORO_MODES = {
  focus: { label: "Focus", minutes: 25 },
  short_break: { label: "Short Break", minutes: 5 },
  long_break: { label: "Long Break", minutes: 15 },
};

const STORAGE_KEY = "taskflow_pomodoro_state";

// Musical bell melody frequencies in Hz (C5 - E5 - G5 - C6 - G5 - C6)
const BELL_MELODY_NOTES = [
  { freq: 523.25, delay: 0.0, duration: 0.45 },
  { freq: 659.25, delay: 0.22, duration: 0.45 },
  { freq: 783.99, delay: 0.44, duration: 0.45 },
  { freq: 1046.5, delay: 0.68, duration: 0.7 },
  { freq: 783.99, delay: 1.08, duration: 0.38 },
  { freq: 1046.5, delay: 1.32, duration: 0.9 },
];

function formatCountdown(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function persistState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function postSwPomodoroMessage(payload) {
  try {
    if (
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator &&
      navigator.serviceWorker.controller
    ) {
      navigator.serviceWorker.controller.postMessage(payload);
    }
  } catch {
    // Ignore Service Worker messaging errors
  }
}

function getOrResumeAudioContext(ctxRef) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    if (ctxRef.current.state === "suspended") {
      ctxRef.current.resume().catch(() => {});
    }
    return ctxRef.current;
  } catch {
    return null;
  }
}

export function playMusicalBellAlarm(ctxRef) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate([220, 120, 220, 120, 320]);
    }
    const ctx = getOrResumeAudioContext(ctxRef);
    if (!ctx) return;

    const now = ctx.currentTime + 0.02;
    BELL_MELODY_NOTES.forEach(({ freq, delay, duration }) => {
      const start = now + delay;
      const stop = start + duration;

      const fundamental = ctx.createOscillator();
      const fundGain = ctx.createGain();
      fundamental.type = "sine";
      fundamental.frequency.setValueAtTime(freq, start);
      fundGain.gain.setValueAtTime(0.001, start);
      fundGain.gain.linearRampToValueAtTime(0.18, start + 0.015);
      fundGain.gain.exponentialRampToValueAtTime(0.001, stop);
      fundamental.connect(fundGain);
      fundGain.connect(ctx.destination);
      fundamental.start(start);
      fundamental.stop(stop);

      const harmonic = ctx.createOscillator();
      const harmGain = ctx.createGain();
      harmonic.type = "triangle";
      harmonic.frequency.setValueAtTime(freq * 2, start);
      harmGain.gain.setValueAtTime(0.001, start);
      harmGain.gain.linearRampToValueAtTime(0.07, start + 0.01);
      harmGain.gain.exponentialRampToValueAtTime(0.001, start + duration * 0.7);
      harmonic.connect(harmGain);
      harmGain.connect(ctx.destination);
      harmonic.start(start);
      harmonic.stop(stop);
    });
  } catch {
    // Ignore audio restrictions in headless/muted environments
  }
}

function sendBrowserNotification(title, body) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      if (
        typeof navigator !== "undefined" &&
        "serviceWorker" in navigator &&
        navigator.serviceWorker.ready
      ) {
        navigator.serviceWorker.ready
          .then((reg) =>
            reg.showNotification(title, {
              body,
              icon: "/icons/icon-192.png",
              tag: "taskflow-pomodoro",
              renotify: true,
              requireInteraction: true,
              vibrate: [250, 120, 250, 120, 350],
            })
          )
          .catch(() => new Notification(title, { body }));
      } else {
        new Notification(title, { body });
      }
    }
  } catch {
    // Ignore browser notification errors
  }
}

export default function PomodoroTimer({
  tasks,
  selectedTaskId,
  onSelectTask,
  onToggleTask,
  onAutoCompleteTask,
  onNotify,
  initialFocusSeconds,
}) {
  const activeTasks = tasks.filter((t) => t.status !== "Completed");
  const currentTask =
    activeTasks.find((t) => t.id === selectedTaskId) || activeTasks[0] || null;

  const defaultSeconds = initialFocusSeconds || POMODORO_MODES.focus.minutes * 60;

  const [initialBoot] = useState(() => {
    if (initialFocusSeconds) {
      return {
        mode: "focus",
        totalSeconds: defaultSeconds,
        secondsLeft: defaultSeconds,
        endAtMs: null,
        running: false,
        sessionsCompleted: 0,
        autoCompleteOnFinish: true,
        finishedOfflineTaskId: null,
        finishedOfflineMode: null,
      };
    }
    const saved = loadSavedState();
    if (!saved) {
      return {
        mode: "focus",
        totalSeconds: defaultSeconds,
        secondsLeft: defaultSeconds,
        endAtMs: null,
        running: false,
        sessionsCompleted: 0,
        autoCompleteOnFinish: true,
        finishedOfflineTaskId: null,
        finishedOfflineMode: null,
      };
    }

    const mode = POMODORO_MODES[saved.mode] ? saved.mode : "focus";
    const total = Number(saved.totalSeconds) > 0 ? Number(saved.totalSeconds) : defaultSeconds;
    const autoComplete = saved.autoCompleteOnFinish !== false;
    const sessions = Number(saved.sessionsCompleted) || 0;

    if (saved.running && typeof saved.endAtMs === "number") {
      const rem = Math.max(0, Math.ceil((saved.endAtMs - Date.now()) / 1000));
      if (rem === 0) {
        return {
          mode,
          totalSeconds: total,
          secondsLeft: 0,
          endAtMs: null,
          running: false,
          sessionsCompleted: mode === "focus" ? sessions + 1 : sessions,
          autoCompleteOnFinish: autoComplete,
          finishedOfflineTaskId: autoComplete ? saved.taskId || null : null,
          finishedOfflineMode: mode,
        };
      }
      return {
        mode,
        totalSeconds: total,
        secondsLeft: rem,
        endAtMs: saved.endAtMs,
        running: true,
        sessionsCompleted: sessions,
        autoCompleteOnFinish: autoComplete,
        finishedOfflineTaskId: null,
        finishedOfflineMode: null,
      };
    }

    return {
      mode,
      totalSeconds: total,
      secondsLeft:
        typeof saved.secondsLeft === "number" ? Math.max(0, saved.secondsLeft) : total,
      endAtMs: null,
      running: false,
      sessionsCompleted: sessions,
      autoCompleteOnFinish: autoComplete,
      finishedOfflineTaskId: null,
      finishedOfflineMode: null,
    };
  });

  const [mode, setMode] = useState(initialBoot.mode);
  const [totalSeconds, setTotalSeconds] = useState(initialBoot.totalSeconds);
  const [secondsLeft, setSecondsLeft] = useState(initialBoot.secondsLeft);
  const [endAtMs, setEndAtMs] = useState(initialBoot.endAtMs);
  const [running, setRunning] = useState(initialBoot.running);
  const [alarmRinging, setAlarmRinging] = useState(
    Boolean(initialBoot.finishedOfflineMode)
  );
  const [sessionsCompleted, setSessionsCompleted] = useState(
    initialBoot.sessionsCompleted
  );
  const [autoCompleteOnFinish, setAutoCompleteOnFinish] = useState(
    initialBoot.autoCompleteOnFinish
  );
  const [reminder, setReminder] = useState(() => {
    if (initialBoot.finishedOfflineMode === "focus") {
      return {
        kind: "take_break",
        message: "25-minute deep focus complete! Time to take a 5-minute break.",
      };
    }
    if (initialBoot.finishedOfflineMode) {
      return {
        kind: "back_to_focus",
        message:
          "Your 5-minute break is over! Ready for the next 25-minute focus session?",
      };
    }
    return null;
  });

  const audioCtxRef = useRef(null);
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;
  const onAutoCompleteRef = useRef(onAutoCompleteTask);
  onAutoCompleteRef.current = onAutoCompleteTask;
  const completedOfflineHandledRef = useRef(false);

  // Sync missed completion if timer finished while browser/mobile was closed or locked
  useEffect(() => {
    if (
      !completedOfflineHandledRef.current &&
      initialBoot.finishedOfflineMode === "focus" &&
      initialBoot.finishedOfflineTaskId &&
      onAutoCompleteRef.current
    ) {
      completedOfflineHandledRef.current = true;
      onAutoCompleteRef.current(initialBoot.finishedOfflineTaskId);
    }
  }, [initialBoot]);

  // Persist timer state whenever clock parameters change
  useEffect(() => {
    if (initialFocusSeconds) return;
    persistState({
      mode,
      taskId: currentTask?.id || null,
      totalSeconds,
      secondsLeft,
      endAtMs,
      running,
      sessionsCompleted,
      autoCompleteOnFinish,
    });
  }, [
    initialFocusSeconds,
    mode,
    currentTask?.id,
    totalSeconds,
    secondsLeft,
    endAtMs,
    running,
    sessionsCompleted,
    autoCompleteOnFinish,
  ]);

  const stopAlarm = useCallback(() => {
    setAlarmRinging(false);
  }, []);

  useEffect(() => {
    if (!alarmRinging) return undefined;
    playMusicalBellAlarm(audioCtxRef);
    const repeatTimer = setInterval(() => {
      playMusicalBellAlarm(audioCtxRef);
    }, 3600);
    return () => clearInterval(repeatTimer);
  }, [alarmRinging]);

  const completeActiveCountdown = useCallback(
    (finishedMode, taskToCompleteId) => {
      setRunning(false);
      setEndAtMs(null);
      setSecondsLeft(0);
      setAlarmRinging(true);
      postSwPomodoroMessage({ type: "CANCEL_POMODORO" });

      if (finishedMode === "focus") {
        setSessionsCompleted((c) => c + 1);
        if (autoCompleteOnFinish && taskToCompleteId && onAutoCompleteRef.current) {
          onAutoCompleteRef.current(taskToCompleteId);
        }
        const msg =
          "25-minute deep focus complete! Time to take a 5-minute break.";
        setReminder({ kind: "take_break", message: msg });
        sendBrowserNotification("TaskFlow — Break Reminder", msg);
        if (onNotifyRef.current) onNotifyRef.current(msg);
      } else {
        const msg =
          "Your 5-minute break is over! Ready for the next 25-minute focus session?";
        setReminder({ kind: "back_to_focus", message: msg });
        sendBrowserNotification("TaskFlow — Break Complete", msg);
        if (onNotifyRef.current) onNotifyRef.current(msg);
      }
    },
    [autoCompleteOnFinish]
  );

  useEffect(() => {
    if (!running || !endAtMs) {
      document.title = "TaskFlow — Critical Path Task Scheduler";
      return undefined;
    }

    const activeTaskId = currentTask?.id || null;
    const syncRemaining = () => {
      const remaining = Math.max(0, Math.ceil((endAtMs - Date.now()) / 1000));
      if (remaining <= 0) {
        completeActiveCountdown(mode, activeTaskId);
      } else {
        setSecondsLeft(remaining);
      }
    };

    syncRemaining();
    const interval = setInterval(syncRemaining, 500);
    const onVisibilityOrFocus = () => syncRemaining();
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
    window.addEventListener("focus", onVisibilityOrFocus);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
      window.removeEventListener("focus", onVisibilityOrFocus);
    };
  }, [running, endAtMs, mode, currentTask?.id, completeActiveCountdown]);

  useEffect(() => {
    if (running) {
      document.title = `${formatCountdown(secondsLeft)} · ${POMODORO_MODES[mode].label} — TaskFlow`;
    }
    return () => {
      document.title = "TaskFlow — Critical Path Task Scheduler";
    };
  }, [running, secondsLeft, mode]);

  const startCountdown = (targetMode, secs) => {
    const targetEnd = Date.now() + secs * 1000;
    getOrResumeAudioContext(audioCtxRef);
    setEndAtMs(targetEnd);
    setRunning(true);
    postSwPomodoroMessage({
      type: "SCHEDULE_POMODORO",
      endAtMs: targetEnd,
      mode: targetMode,
      taskTitle: currentTask?.title || "",
    });
  };

  const switchMode = (nextMode, autoStart = false) => {
    const secs = POMODORO_MODES[nextMode].minutes * 60;
    stopAlarm();
    setReminder(null);
    setMode(nextMode);
    setTotalSeconds(secs);
    setSecondsLeft(secs);
    if (autoStart) {
      startCountdown(nextMode, secs);
    } else {
      setRunning(false);
      setEndAtMs(null);
      postSwPomodoroMessage({ type: "CANCEL_POMODORO" });
    }
  };

  const matchTaskDuration = () => {
    if (!currentTask) return;
    const secs = currentTask.estimated_duration * 60;
    stopAlarm();
    setRunning(false);
    setEndAtMs(null);
    postSwPomodoroMessage({ type: "CANCEL_POMODORO" });
    setReminder(null);
    setMode("focus");
    setTotalSeconds(secs);
    setSecondsLeft(secs);
  };

  const resetTimer = () => {
    stopAlarm();
    setRunning(false);
    setEndAtMs(null);
    postSwPomodoroMessage({ type: "CANCEL_POMODORO" });
    setReminder(null);
    setSecondsLeft(totalSeconds);
  };

  const handleToggleStart = () => {
    stopAlarm();
    setReminder(null);
    if (!running) {
      const secs = secondsLeft > 0 ? secondsLeft : totalSeconds;
      if (secondsLeft <= 0) setSecondsLeft(totalSeconds);
      if (
        typeof Notification !== "undefined" &&
        Notification.permission === "default"
      ) {
        Notification.requestPermission().catch(() => {});
      }
      startCountdown(mode, secs);
    } else {
      const rem = endAtMs
        ? Math.max(0, Math.ceil((endAtMs - Date.now()) / 1000))
        : secondsLeft;
      setSecondsLeft(rem);
      setEndAtMs(null);
      setRunning(false);
      postSwPomodoroMessage({ type: "CANCEL_POMODORO" });
    }
  };

  const handleTestBell = () => {
    playMusicalBellAlarm(audioCtxRef);
  };

  const progressPct =
    totalSeconds > 0
      ? Math.round(((totalSeconds - secondsLeft) / totalSeconds) * 100)
      : 0;

  return (
    <section
      aria-label="Pomodoro Focus Timer"
      className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-[#eef2ff] via-[#f5f3ff] to-[#fdf2f8] p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-violet-600 shadow-xs">
            {mode === "focus" ? (
              <Timer className="h-4 w-4" />
            ) : (
              <Coffee className="h-4 w-4 text-amber-600" />
            )}
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Pomodoro Focus Timer</h3>
            <p className="text-[11px] font-medium text-slate-500">
              {sessionsCompleted} session{sessionsCompleted === 1 ? "" : "s"} done · Keeps counting while locked
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleTestBell}
          title="Test musical alarm bell"
          className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
        >
          <Music className="h-3 w-3" />
          Test Bell
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="mt-3 grid grid-cols-3 rounded-xl bg-white/90 p-1 text-[11px] shadow-xs">
        {Object.entries(POMODORO_MODES).map(([key, cfg]) => (
          <button
            key={key}
            type="button"
            onClick={() => switchMode(key, false)}
            className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
              mode === key
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {cfg.label}
          </button>
        ))}
      </div>

      {/* Task Picker */}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label htmlFor="pomodoro-task-select" className="sr-only">
          Active focus task
        </label>
        <select
          id="pomodoro-task-select"
          value={currentTask?.id || ""}
          onChange={(e) => onSelectTask && onSelectTask(e.target.value)}
          disabled={activeTasks.length === 0}
          className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-violet-500 focus:outline-none disabled:opacity-60"
        >
          {activeTasks.length === 0 ? (
            <option value="">All tasks checked off!</option>
          ) : (
            activeTasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.estimated_duration}m · {t.priority})
              </option>
            ))
          )}
        </select>

        {currentTask && (
          <button
            type="button"
            onClick={matchTaskDuration}
            className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Match {currentTask.estimated_duration}m
          </button>
        )}
      </div>

      {currentTask && mode === "focus" && (
        <label className="mt-2.5 inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium text-slate-600">
          <input
            type="checkbox"
            checked={autoCompleteOnFinish}
            onChange={(e) => setAutoCompleteOnFinish(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-violet-600"
          />
          Auto-complete task &amp; award stars when 25m focus finishes
        </label>
      )}

      {/* Countdown Readout */}
      <div className="mt-4 flex flex-col items-center">
        <p className="font-mono text-4xl font-extrabold tracking-wider text-slate-900 tabular-nums">
          {formatCountdown(secondsLeft)}
        </p>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/90">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              mode === "focus"
                ? "bg-gradient-to-r from-violet-500 via-indigo-500 to-blue-500"
                : "bg-emerald-500"
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Musical Alarm & 5-Minute Break / Focus Reminder Banner */}
      {reminder && (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-amber-300 bg-[#ffd859]/75 p-3.5 text-slate-900 shadow-xs"
        >
          <div className="flex items-start gap-2.5">
            {alarmRinging ? (
              <Volume2 className="mt-0.5 h-4 w-4 shrink-0 animate-bounce text-rose-700" />
            ) : (
              <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
            )}
            <div className="flex-1">
              <p className="text-xs font-bold">{reminder.message}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {reminder.kind === "take_break" ? (
                  <button
                    type="button"
                    onClick={() => switchMode("short_break", true)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Coffee className="h-3.5 w-3.5 text-amber-300" />
                    Start 5-Min Break
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => switchMode("focus", true)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Play className="h-3.5 w-3.5 text-emerald-400" />
                    Start 25-Min Focus
                  </button>
                )}
                {alarmRinging && (
                  <button
                    type="button"
                    onClick={stopAlarm}
                    className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <BellOff className="h-3.5 w-3.5" />
                    Stop Bell
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    stopAlarm();
                    setReminder(null);
                  }}
                  className="rounded-full border border-amber-400/60 bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-white"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={handleToggleStart}
          className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800"
        >
          {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {running ? "Pause" : "Start"}
        </button>

        <button
          type="button"
          onClick={resetTimer}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>

        {currentTask && onToggleTask && (
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-emerald-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">
            <input
              type="checkbox"
              checked={currentTask.status === "Completed"}
              onChange={() => onToggleTask(currentTask)}
              className="h-4 w-4 rounded accent-emerald-600"
            />
            Done
          </label>
        )}
      </div>
    </section>
  );
}
