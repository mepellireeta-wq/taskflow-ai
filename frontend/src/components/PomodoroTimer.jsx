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

      // Fundamental warm bell tone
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

      // Bright bell shimmer harmonic (2x octave)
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
    if (
      typeof Notification !== "undefined" &&
      Notification.permission === "granted"
    ) {
      new Notification(title, { body });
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
  onNotify,
  initialFocusSeconds,
}) {
  const activeTasks = tasks.filter((t) => t.status !== "Completed");
  const currentTask =
    activeTasks.find((t) => t.id === selectedTaskId) || activeTasks[0] || null;

  const defaultSeconds = initialFocusSeconds || POMODORO_MODES.focus.minutes * 60;
  const [mode, setMode] = useState("focus");
  const [totalSeconds, setTotalSeconds] = useState(defaultSeconds);
  const [secondsLeft, setSecondsLeft] = useState(defaultSeconds);
  const [running, setRunning] = useState(false);
  const [alarmRinging, setAlarmRinging] = useState(false);
  const [sessionsCompleted, setSessionsCompleted] = useState(0);
  const [reminder, setReminder] = useState(null); // { kind: "take_break" | "back_to_focus", message: string }

  const audioCtxRef = useRef(null);
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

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

  useEffect(() => {
    if (!running) {
      document.title = "TaskFlow — Critical Path Task Scheduler";
      return undefined;
    }

    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setRunning(false);
          setAlarmRinging(true);

          if (mode === "focus") {
            setSessionsCompleted((c) => c + 1);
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
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [running, mode]);

  useEffect(() => {
    if (running) {
      document.title = `${formatCountdown(secondsLeft)} · ${POMODORO_MODES[mode].label} — TaskFlow`;
    }
    return () => {
      document.title = "TaskFlow — Critical Path Task Scheduler";
    };
  }, [running, secondsLeft, mode]);

  const switchMode = (nextMode, autoStart = false) => {
    const secs = POMODORO_MODES[nextMode].minutes * 60;
    stopAlarm();
    setReminder(null);
    setMode(nextMode);
    setTotalSeconds(secs);
    setSecondsLeft(secs);
    if (autoStart) {
      getOrResumeAudioContext(audioCtxRef);
    }
    setRunning(autoStart);
  };

  const matchTaskDuration = () => {
    if (!currentTask) return;
    const secs = currentTask.estimated_duration * 60;
    stopAlarm();
    setRunning(false);
    setReminder(null);
    setMode("focus");
    setTotalSeconds(secs);
    setSecondsLeft(secs);
  };

  const resetTimer = () => {
    stopAlarm();
    setRunning(false);
    setReminder(null);
    setSecondsLeft(totalSeconds);
  };

  const handleToggleStart = () => {
    stopAlarm();
    setReminder(null);
    // Unlock Web Audio on the user's tap so the 25-min bell plays reliably on mobile
    getOrResumeAudioContext(audioCtxRef);
    if (
      !running &&
      typeof Notification !== "undefined" &&
      Notification.permission === "default"
    ) {
      Notification.requestPermission().catch(() => {});
    }
    setRunning((r) => !r);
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
              {sessionsCompleted} session{sessionsCompleted === 1 ? "" : "s"} done · Musical bell on finish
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
