const envApiBase = (import.meta.env?.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
const API_BASE = envApiBase
  ? envApiBase.endsWith("/api")
    ? envApiBase
    : `${envApiBase}/api`
  : "/api";
const TOKEN_STORAGE_KEY = "taskflow_auth_token";
const LAST_EMAIL_STORAGE_KEY = "taskflow_last_email";
const DEFAULT_TIMEOUT_MS = 65000;

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export function getLastEmail() {
  try {
    return localStorage.getItem(LAST_EMAIL_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function setLastEmail(email) {
  try {
    if (email) {
      localStorage.setItem(LAST_EMAIL_STORAGE_KEY, email);
    } else {
      localStorage.removeItem(LAST_EMAIL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function isTokenExpired(token) {
  if (!token) return true;
  const parts = token.split(".");
  if (parts.length !== 3) return false; // Allow opaque/mock test tokens to hit server
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64));
    if (typeof payload.exp === "number") {
      return Date.now() >= payload.exp * 1000;
    }
    return false;
  } catch {
    return false;
  }
}

async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (token && !options.skipAuth) {
    headers.Authorization = `Bearer ${token}`;
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      signal: controller ? controller.signal : undefined,
    });
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error(
        "The server took too long to respond. If it is waking up from sleep, please wait a few seconds and try again."
      );
    }
    const rawMsg = err?.message || "";
    throw new Error(
      rawMsg === "Failed to fetch" || !rawMsg
        ? "Cannot connect to the TaskFlow backend right now. Please check your internet connection or try again in a moment."
        : rawMsg
    );
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (response.status === 204) {
    return null;
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && !options.skipAuth && unauthorizedHandler) {
      unauthorizedHandler();
    }
    const message =
      (data && (typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail))) ||
      `Request failed with status ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const api = {
  health: () => request("/health", { skipAuth: true }),

  // Auth
  register: (payload) =>
    request("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
      skipAuth: true,
    }),
  login: (payload) =>
    request("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
      skipAuth: true,
    }),
  me: () => request("/auth/me"),

  // Single-call workspace loader
  bootstrap: () => request("/bootstrap"),

  // Owner-only user count summary (no credentials or tasks)
  getAdminUsersSummary: () => request("/admin/users-summary"),

  // Tasks & Dependencies
  getTasks: () => request("/tasks"),
  createTask: (payload) =>
    request("/tasks", { method: "POST", body: JSON.stringify(payload) }),
  importBridgePlan: (payload) =>
    request("/tasks/import-plan", { method: "POST", body: JSON.stringify(payload) }),
  updateTask: (taskId, payload) =>
    request(`/tasks/${taskId}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteTask: (taskId) =>
    request(`/tasks/${taskId}`, { method: "DELETE" }),
  completeTask: (taskId) =>
    request(`/tasks/${taskId}/complete`, { method: "POST" }),
  addDependency: (prerequisiteId, dependentId) =>
    request("/dependencies", {
      method: "POST",
      body: JSON.stringify({
        prerequisite_id: prerequisiteId,
        dependent_id: dependentId,
      }),
    }),
  removeDependency: (prerequisiteId, dependentId) =>
    request(
      `/dependencies?prerequisite_id=${encodeURIComponent(
        prerequisiteId
      )}&dependent_id=${encodeURIComponent(dependentId)}`,
      { method: "DELETE" }
    ),

  // Graph
  getGraph: () => request("/graph"),

  // Schedule
  getTodaySchedule: () => request("/schedule/today"),
  generateSchedule: (payload) =>
    request("/schedule/generate", { method: "POST", body: JSON.stringify(payload) }),

  // Rewards & Analytics
  getRewards: () => request("/rewards"),
  getAnalytics: () => request("/analytics"),

  // Settings
  getSettings: () => request("/settings"),
  updateSettings: (payload) =>
    request("/settings", { method: "PUT", body: JSON.stringify(payload) }),
};
