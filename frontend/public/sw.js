const CACHE_NAME = "taskflow-pwa-v2";
const APP_SHELL_URLS = [
  "/",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/icon.svg",
];

let pomodoroTimerId = null;

function clearScheduledPomodoro() {
  if (pomodoroTimerId !== null) {
    clearTimeout(pomodoroTimerId);
    pomodoroTimerId = null;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "CANCEL_POMODORO") {
    clearScheduledPomodoro();
    return;
  }

  if (data.type === "SCHEDULE_POMODORO" && typeof data.endAtMs === "number") {
    clearScheduledPomodoro();
    const delayMs = Math.max(0, data.endAtMs - Date.now());
    const isFocus = data.mode === "focus";
    const title = isFocus
      ? "TaskFlow — 25-Min Focus Complete!"
      : "TaskFlow — Break Over!";
    const body = isFocus
      ? `${data.taskTitle ? `"${data.taskTitle}" — ` : ""}Time for your 5-minute break.`
      : "Ready for your next 25-minute focus session?";

    pomodoroTimerId = setTimeout(() => {
      pomodoroTimerId = null;
      self.registration
        .showNotification(title, {
          body,
          icon: "/icons/icon-192.png",
          badge: "/icons/icon-192.png",
          tag: "taskflow-pomodoro",
          renotify: true,
          requireInteraction: true,
          vibrate: [250, 120, 250, 120, 350],
        })
        .catch(() => {});
    }, delayMs);
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow("/");
      }
      return undefined;
    })
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Never cache live API responses
  if (url.pathname.startsWith("/api/") || url.origin !== self.location.origin) {
    return;
  }

  // Navigation requests: network-first with cached shell fallback
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match("/"))
    );
    return;
  }

  // Static assets: cache-first, falling back to network + cache update
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
