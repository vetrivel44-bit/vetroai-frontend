// Serves the VetroAI page when the browser is offline, instead of Chrome's
// plain "You're offline" screen. Only this shell is cached. The app itself
// still loads fresh.
const CACHE = "vetro-offline-v1";
const SHELL = ["/offline.html", "/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match("/offline.html")) || Response.error();
  }));
});
