// Shows notifications when Catalogs is closed, and keeps photos you've already seen on this
// phone. It touches no other requests.
const KEPT = "photos-1";
const PHOTOS = "/storage/v1/object/sign/post-media/";
const MOST = 400;
const WEEK = 7 * 24 * 60 * 60 * 1000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== KEPT) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.destination !== "image") return;
  const url = new URL(request.url);
  if (!url.pathname.startsWith(PHOTOS)) return;
  event.respondWith(photo(url, event).catch(() => fetch(request)));
});

/** A photo never changes, only its link does. So it's kept by name, without the link's key. */
async function photo(url, event) {
  const name = url.origin + url.pathname;
  const kept = await caches.open(KEPT);
  const found = await kept.match(name);
  if (found && Date.now() - Number(found.headers.get("x-kept") ?? 0) < WEEK) return found;
  const fresh = await fetch(url.href, { mode: "cors", credentials: "omit" });
  if (fresh.ok) {
    const copy = fresh.clone();
    event.waitUntil(
      (async () => {
        const headers = new Headers(copy.headers);
        headers.set("x-kept", String(Date.now()));
        await kept.put(name, new Response(await copy.blob(), { headers }));
        const names = await kept.keys();
        // Oldest first.
        for (const old of names.slice(0, Math.max(0, names.length - MOST))) await kept.delete(old);
      })().catch(() => {}),
    );
  }
  return fresh;
}

self.addEventListener("push", (event) => {
  let news = {};
  try {
    news = event.data?.json() ?? {};
  } catch {}
  event.waitUntil(
    (async () => {
      const url = news.url || "/notifications";
      await self.registration.showNotification(news.title || "Catalogs", {
        body: news.body || "Something new",
        icon: "/icon-192.png",
        badge: "/badge.png",
        tag: news.tag,
        renotify: Boolean(news.tag),
        requireInteraction: Boolean(news.call),
        vibrate: news.call ? [300, 150, 300, 150, 300] : [60],
        data: { url },
      });
      // Already looking at it? Browsers insist something is shown, so take it straight down.
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (open.some((client) => client.focused && new URL(client.url).pathname === url)) {
        for (const shown of await self.registration.getNotifications({ tag: news.tag })) shown.close();
      }
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  event.waitUntil(
    (async () => {
      if (url.origin !== self.location.origin) return;
      const [client] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (!client) return self.clients.openWindow(url.href);
      await client.focus();
      return client.navigate(url.href).catch(() => self.clients.openWindow(url.href));
    })(),
  );
});
