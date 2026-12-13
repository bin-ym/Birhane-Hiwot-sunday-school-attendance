// Cleanup service worker: removes legacy offline caches and unregisters itself
// so the web app operates strictly online-only.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("bh-attendance-"))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll())
      .then((clients) => {
        clients.forEach((client) => {
          if ("navigate" in client) {
            client.navigate(client.url).catch(() => {});
          }
        });
      }),
  );
});
