import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import {
  api,
  getStoredToken,
  isTokenExpired,
  setLastEmail,
  setStoredToken,
  setUnauthorizedHandler,
} from "./api/client";
import ConfirmDialog from "./components/ConfirmDialog";
import Sidebar from "./components/Sidebar";
import TaskModal from "./components/TaskModal";
import AnalyticsPage from "./pages/AnalyticsPage";
import AIPlannerPage from "./pages/AIPlannerPage";
import AuthPage from "./pages/AuthPage";
import DashboardPage from "./pages/DashboardPage";
import GraphPage from "./pages/GraphPage";
import RewardsPage from "./pages/RewardsPage";
import SchedulerPage from "./pages/SchedulerPage";
import SettingsPage from "./pages/SettingsPage";
import TasksPage from "./pages/TasksPage";

export default function App() {
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [activePage, setActivePage] = useState("dashboard");
  const [mobileOpen, setMobileOpen] = useState(false);

  const [tasks, setTasks] = useState([]);
  const [graph, setGraph] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const [rewards, setRewards] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [adminSummary, setAdminSummary] = useState(null);
  const [focusTaskId, setFocusTaskId] = useState("");
  const [settings, setSettings] = useState({
    display_name: "Student",
    default_available_hours: 6.0,
    workday_start_hour: 9,
  });

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [busySchedule, setBusySchedule] = useState(false);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);

  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = "success") => {
    setToast({ message, type, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleLogout = useCallback(() => {
    setStoredToken("");
    try {
      localStorage.removeItem("taskflow_pomodoro_state");
    } catch {
      // Ignore storage errors
    }
    setUser(null);
    setTasks([]);
    setGraph(null);
    setSchedule(null);
    setRewards(null);
    setAnalytics(null);
    setAdminSummary(null);
    setActivePage("dashboard");
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleLogout);
    return () => setUnauthorizedHandler(null);
  }, [handleLogout]);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    const handleAppInstalled = () => {
      setInstallPromptEvent(null);
      showToast("TaskFlow installed on your device!");
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, [showToast]);

  const handleInstallApp = async () => {
    if (!installPromptEvent) return;
    installPromptEvent.prompt();
    await installPromptEvent.userChoice.catch(() => null);
    setInstallPromptEvent(null);
  };

  const applyBootstrap = useCallback((boot) => {
    if (boot.user) setUser(boot.user);
    setTasks(boot.tasks || []);
    setGraph(boot.graph || null);
    setSchedule(boot.schedule || null);
    if (boot.settings) setSettings(boot.settings);
    setRewards(boot.rewards || null);
    setAnalytics(boot.analytics || null);
    setAdminSummary(boot.admin_summary || null);
  }, []);

  const refreshAll = useCallback(async () => {
    const boot = await api.bootstrap();
    applyBootstrap(boot);
  }, [applyBootstrap]);

  useEffect(() => {
    let active = true;
    (async () => {
      const token = getStoredToken();
      if (!token || isTokenExpired(token)) {
        if (token) setStoredToken("");
        if (active) setAuthChecked(true);
        return;
      }
      try {
        setLoading(true);
        const boot = await api.bootstrap();
        if (!active) return;
        applyBootstrap(boot);
        setLoadError("");
      } catch (err) {
        if (err && err.status === 401) {
          setStoredToken("");
          if (active) setUser(null);
        } else if (active) {
          // Keep session UI responsive and show Retry Connection if backend was restarting/down
          setUser((prev) => prev || { display_name: "User", email: "", is_admin: false });
          setLoadError(
            err?.message || "Unable to reach the FastAPI backend on port 8000."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
          setAuthChecked(true);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [applyBootstrap]);

  const handleAuthSuccess = async (mode, credentials) => {
    const res =
      mode === "register"
        ? await api.register(credentials)
        : await api.login({
            email: credentials.email,
            password: credentials.password,
            remember_me: credentials.remember_me ?? true,
          });
    setStoredToken(res.access_token);
    setLastEmail(res.user.email);
    setUser(res.user);
    setLoading(true);
    try {
      await refreshAll();
      setLoadError("");
      showToast(
        mode === "register"
          ? res.welcome_email_queued
            ? `Account created! Confirmation email sent to ${res.user.email}.`
            : `Account created! Welcome, ${res.user.display_name} — you are signed in.`
          : `Welcome back, ${res.user.display_name}!`
      );
    } catch (err) {
      setLoadError(err.message || "Failed to load workspace.");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveTask = async (payload, taskId) => {
    if (taskId) {
      await api.updateTask(taskId, payload);
      showToast("Task updated successfully.");
    } else {
      await api.createTask(payload);
      showToast("Task created successfully.");
    }
    await refreshAll();
  };

  const handleAutoCompleteTask = useCallback(
    async (taskId) => {
      if (!taskId) return;
      const existing = tasks.find((t) => t.id === taskId);
      if (existing && existing.status === "Completed") return;
      try {
        const res = await api.completeTask(taskId);
        await refreshAll();
        if (!res.already_rewarded) {
          const unlockedMsg =
            res.newly_unlocked_task_ids.length > 0
              ? ` Unlocked ${res.newly_unlocked_task_ids.length} dependent task(s)!`
              : "";
          showToast(
            `Focus session finished! "${res.task.title}" checked off (+${res.stars_awarded} ★).${unlockedMsg}`
          );
        }
      } catch (err) {
        showToast(err.message || "Could not complete focused task.", "error");
      }
    },
    [tasks, refreshAll, showToast]
  );

  const handleToggleTask = async (taskOrId) => {
    const task =
      typeof taskOrId === "string"
        ? tasks.find((t) => t.id === taskOrId)
        : taskOrId;
    if (!task) return;

    try {
      if (task.status === "Completed") {
        await api.updateTask(task.id, { status: "Pending" });
        await refreshAll();
        showToast(`"${task.title}" moved back to to-do.`);
      } else {
        const res = await api.completeTask(task.id);
        await refreshAll();
        if (res.already_rewarded) {
          showToast(`Checked off "${task.title}"!`);
        } else {
          const unlockedMsg =
            res.newly_unlocked_task_ids.length > 0
              ? ` Unlocked ${res.newly_unlocked_task_ids.length} dependent task(s)!`
              : "";
          showToast(`Checked off "${task.title}"! +${res.stars_awarded} ★ earned.${unlockedMsg}`);
        }
      }
    } catch (err) {
      showToast(err.message || "Could not update task.", "error");
    }
  };

  const handleConnectDependency = async (prerequisiteId, dependentId) => {
    try {
      await api.addDependency(prerequisiteId, dependentId);
      await refreshAll();
      showToast("Dependency edge added.");
    } catch (err) {
      showToast(err.message || "Cannot add dependency edge.", "error");
    }
  };

  const handleRemoveDependency = async (prerequisiteId, dependentId) => {
    try {
      await api.removeDependency(prerequisiteId, dependentId);
      await refreshAll();
      showToast("Dependency edge removed.");
    } catch (err) {
      showToast(err.message || "Cannot remove dependency edge.", "error");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteTask(deleteTarget.id);
      setDeleteTarget(null);
      await refreshAll();
      showToast("Task deleted.");
    } catch (err) {
      showToast(err.message || "Failed to delete task.", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleGenerateSchedule = async (availableHours, workdayStartHour) => {
    setBusySchedule(true);
    try {
      const data = await api.generateSchedule({
        available_hours: availableHours,
        workday_start_hour: workdayStartHour,
      });
      setSchedule(data);
      showToast(
        `Generated sequential schedule for ${data.scheduled_tasks.length} task(s).`
      );
    } catch (err) {
      showToast(err.message || "Could not generate schedule.", "error");
    } finally {
      setBusySchedule(false);
    }
  };

  const handleImportBridgePlan = async (payload, availableHours, workdayStartHour) => {
    const imported = await api.importBridgePlan(payload);
    await api.generateSchedule({
      available_hours: availableHours,
      workday_start_hour: workdayStartHour,
    });
    await refreshAll();
    showToast(
      `Imported ${imported.imported_tasks.length} task(s) and updated today's schedule!`
    );
    setActivePage("scheduler");
    return imported;
  };

  const handleSaveSettings = async (payload) => {
    try {
      const updated = await api.updateSettings(payload);
      setSettings(updated);
      setUser((prev) =>
        prev ? { ...prev, display_name: updated.display_name } : prev
      );
      showToast("Preferences saved.");
    } catch (err) {
      showToast(err.message || "Could not save settings.", "error");
    }
  };

  const handleRefreshAdminSummary = async () => {
    try {
      const summary = await api.getAdminUsersSummary();
      setAdminSummary(summary);
      showToast("Database user counts refreshed.");
    } catch (err) {
      showToast(err.message || "Unable to fetch user counts.", "error");
    }
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="h-7 w-7 animate-spin text-violet-600" />
        <p className="text-sm font-medium">Restoring your session...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthPage onAuthSuccess={handleAuthSuccess} />;
  }

  const totalStars =
    rewards?.total_stars ?? tasks.reduce((sum, t) => sum + (t.stars_earned || 0), 0);

  return (
    <div className="min-h-screen">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        totalStars={totalStars}
        user={user}
        onLogout={handleLogout}
        canInstallApp={Boolean(installPromptEvent)}
        onInstallApp={handleInstallApp}
        mobileOpen={mobileOpen}
        onToggleMobile={() => setMobileOpen((prev) => !prev)}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        <div className="rounded-[32px] border border-white/90 bg-white/65 p-5 shadow-xl shadow-slate-900/5 backdrop-blur-xl sm:p-8">
          {toast && (
            <div
              role="status"
              aria-live="polite"
              className={`mb-5 flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium shadow-sm ${
                toast.type === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              {toast.type === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              )}
              <span>{toast.message}</span>
            </div>
          )}

          {loading ? (
            <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-600">
              <Loader2 className="h-7 w-7 animate-spin text-violet-600" />
              <p className="text-sm font-medium">Loading TaskFlow workspace...</p>
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-rose-900"
            >
              <h2 className="text-base font-bold">Backend Connection Error</h2>
              <p className="mt-1 text-sm text-rose-700">{loadError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  refreshAll()
                    .then(() => setLoadError(""))
                    .catch((e) => setLoadError(e.message))
                    .finally(() => setLoading(false));
                }}
                className="mt-4 rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"
              >
                Retry Connection
              </button>
            </div>
          ) : (
            <>
              {activePage === "dashboard" && (
                <DashboardPage
                  settings={settings}
                  tasks={tasks}
                  graph={graph}
                  schedule={schedule}
                  rewards={rewards}
                  focusTaskId={focusTaskId}
                  onSelectFocusTask={setFocusTaskId}
                  onOpenNewTask={() => {
                    setEditingTask(null);
                    setTaskModalOpen(true);
                  }}
                  onToggleTask={handleToggleTask}
                  onAutoCompleteTask={handleAutoCompleteTask}
                  onGenerateSchedule={handleGenerateSchedule}
                  onNavigate={setActivePage}
                  onNotify={(msg) => showToast(msg)}
                  busySchedule={busySchedule}
                />
              )}

              {activePage === "tasks" && (
                <TasksPage
                  tasks={tasks}
                  onOpenNewTask={() => {
                    setEditingTask(null);
                    setTaskModalOpen(true);
                  }}
                  onEditTask={(task) => {
                    setEditingTask(task);
                    setTaskModalOpen(true);
                  }}
                  onRequestDelete={(task) => setDeleteTarget(task)}
                  onToggleTask={handleToggleTask}
                />
              )}

              {activePage === "ai" && (
                <AIPlannerPage
                  settings={settings}
                  existingTasks={tasks}
                  onImportPlan={handleImportBridgePlan}
                  onNavigate={setActivePage}
                  onNotify={(msg) => showToast(msg)}
                />
              )}

              {activePage === "scheduler" && (
                <SchedulerPage
                  settings={settings}
                  tasks={tasks}
                  schedule={schedule}
                  focusTaskId={focusTaskId}
                  onSelectFocusTask={setFocusTaskId}
                  onGenerateSchedule={handleGenerateSchedule}
                  onToggleTask={handleToggleTask}
                  onAutoCompleteTask={handleAutoCompleteTask}
                  onNotify={(msg) => showToast(msg)}
                  busy={busySchedule}
                />
              )}

              {activePage === "graph" && (
                <GraphPage
                  graph={graph}
                  onToggleTask={handleToggleTask}
                  onConnectDependency={handleConnectDependency}
                  onRemoveDependency={handleRemoveDependency}
                  onOpenNewTask={() => {
                    setEditingTask(null);
                    setTaskModalOpen(true);
                  }}
                />
              )}

              {activePage === "rewards" && <RewardsPage rewards={rewards} />}

              {activePage === "analytics" && <AnalyticsPage analytics={analytics} />}

              {activePage === "settings" && (
                <SettingsPage
                  user={user}
                  settings={settings}
                  adminSummary={adminSummary}
                  canInstallApp={Boolean(installPromptEvent)}
                  onInstallApp={handleInstallApp}
                  onSaveSettings={handleSaveSettings}
                  onRefreshAdminSummary={handleRefreshAdminSummary}
                  onLogout={handleLogout}
                />
              )}
            </>
          )}
        </div>
      </main>

      <TaskModal
        open={taskModalOpen}
        editingTask={editingTask}
        allTasks={tasks}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTask(null);
        }}
        onSave={handleSaveTask}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Task"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}"? Any dependency links connected to it will also be removed.`
            : ""
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
        busy={deleting}
      />
    </div>
  );
}
