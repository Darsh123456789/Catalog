// Shows notifications when Catalog is closed. It stores nothing and touches no requests.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let news = {};
  try {
    news = event.data?.json() ?? {};
  } catch {}
  event.waitUntil(
    (async () => {
      const url = news.url || "/notifications";
      await self.registration.showNotification(news.title || "Catalog", {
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
