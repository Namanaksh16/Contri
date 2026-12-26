// Contri service worker: offline shell + cached static assets.
const CACHE = "contri-v3";
const SHELL = ["/", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/icon.svg"];
// Only these public pages may be cached. Authenticated pages are never stored.
const PUBLIC_PAGES = new Set(["/", "/login", "/signup", "/forgot-password"]);

function isPublicPage(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
  return PUBLIC_PAGES.has(normalized);
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Never intercept or cache API responses.
  if (url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    if (isPublicPage(url.pathname)) {
      // Public pages: network first, cache only successful responses.
      event.respondWith(
        fetch(req)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => caches.match(req).then((hit) => hit || caches.match("/"))),
      );
      return;
    }

    // Authenticated or dynamic pages: network only, never cached or served from cache.
    event.respondWith(
      fetch(req).catch(
        () =>
          new Response("You are offline. Reconnect to load this page.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          }),
      ),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icon"))) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        }),
    ),
  );
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload = { title: "Contri", body: "Something happened on your trip!", url: "/dashboard", icon: "/icon.svg" };
  try {
    payload = { ...payload, ...event.data.json() };
  } catch {
    payload.body = event.data.text() || payload.body;
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon || "/icon.svg",
      badge: "/icon.svg",
      data: { url: payload.url || "/dashboard" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/dashboard";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }),
  );
});
