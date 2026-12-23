import { useEffect, useState } from "react";
import { Download, LogOut, RefreshCw, Save, Shield, Smartphone, Users } from "lucide-react";

export default function SettingsPage({
  user,
  settings,
  adminSummary,
  canInstallApp,
  onInstallApp,
  onSaveSettings,
  onRefreshAdminSummary,
  onLogout,
}) {
  const [displayName, setDisplayName] = useState(settings.display_name || "Student");
  const [defaultHours, setDefaultHours] = useState(
    String(settings.default_available_hours ?? 6.0)
  );
  const [startHour, setStartHour] = useState(String(settings.workday_start_hour ?? 9));
  const [saving, setSaving] = useState(false);
  const [refreshingStats, setRefreshingStats] = useState(false);

  useEffect(() => {
    setDisplayName(settings.display_name || "Student");
    setDefaultHours(String(settings.default_available_hours ?? 6.0));
    setStartHour(String(settings.workday_start_hour ?? 9));
  }, [settings]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        display_name: displayName.trim() || "Student",
        default_available_hours: Number(defaultHours),
        workday_start_hour: Number(startHour),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshCounts = async () => {
    if (!onRefreshAdminSummary) return;
    setRefreshingStats(true);
    try {
      await onRefreshAdminSummary();
    } finally {
      setRefreshingStats(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Settings</h2>
        <p className="mt-1 text-sm text-slate-500">
          Configure your personal productivity profile and default daily scheduling window.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-3xl border border-white bg-white p-6 shadow-xs"
      >
        <div>
          <label htmlFor="pref-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Display Name
          </label>
          <input
            id="pref-name"
            type="text"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pref-hours" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Default Available Hours / Day
            </label>
            <input
              id="pref-hours"
              type="number"
              step="0.5"
              min="0.5"
              max="24"
              required
              value={defaultHours}
              onChange={(e) => setDefaultHours(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="pref-start" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Workday Start Hour (0–23)
            </label>
            <input
              id="pref-start"
              type="number"
              min="0"
              max="23"
              required
              value={startHour}
              onChange={(e) => setStartHour(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
          >
            <Save className="h-4 w-4 text-amber-300" />
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>

      {/* Owner-Only User Count Summary (never shown to regular users, zero credentials/tasks) */}
      {user?.is_admin && adminSummary && (
        <section
          aria-label="Owner Database User Counts"
          className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-[#eef2ff] via-[#f5f3ff] to-[#fffbeb] p-6 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-xs">
                <Shield className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Owner Database Overview
                </h3>
                <p className="text-[11px] font-medium text-slate-500">
                  Aggregate user counts only — credentials &amp; personal tasks are never exposed.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleRefreshCounts}
              disabled={refreshingStats}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshingStats ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-[#ffd859] p-4 text-slate-900">
              <p className="flex items-center gap-1.5 text-xs font-bold">
                <Users className="h-4 w-4" /> Total Registered Users
              </p>
              <p className="mt-1 text-3xl font-extrabold">{adminSummary.total_users}</p>
            </div>

            <div className="rounded-2xl bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">New Signups (Last 7 Days)</p>
              <p className="mt-1 text-3xl font-extrabold text-indigo-600">
                {adminSummary.recent_signups_7d}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Mobile PWA Install Card */}
      <section className="rounded-3xl border border-white bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-600">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Install on Mobile (PWA)</h3>
              <p className="mt-1 text-xs text-slate-500">
                On Android Chrome, tap <strong>Install App</strong> (or browser menu → Add to Home screen). On iPhone/iPad Safari, tap <strong>Share → Add to Home Screen</strong>.
              </p>
            </div>
          </div>
          {canInstallApp && (
            <button
              type="button"
              onClick={onInstallApp}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5 text-amber-300" />
              Install App
            </button>
          )}
        </div>
      </section>

      {/* Account & Sign Out Card */}
      {user && (
        <section className="rounded-3xl border border-white bg-white p-6 shadow-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Account &amp; Session</h3>
              <p className="mt-1 text-xs text-slate-500">
                Signed in as <strong>{user.display_name}</strong>
                {user.email ? ` (${user.email})` : ""}. You stay signed in until you sign out.
              </p>
            </div>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
