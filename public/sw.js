// only one job: if a page can't load because the shop server is out of reach,
// show a "reconnecting" page instead of chrome's dinosaur. nothing else is cached.
const PAGE = "/offline.html";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open("yy-offline-1").then((c) => c.add(PAGE)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => caches.match(PAGE)));
});
