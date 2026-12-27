// Use the network when there is one so updates show up; fall back to the saved copy offline.
const CACHE = "memorize-v1";
const FILES = ["./", "index.html", "style.css", "app.js", "decks.js", "icon.png", "manifest.webmanifest"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(fetch(e.request).then(res => {
    const copy = res.clone();
    if (res.ok || res.type === "opaque") e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy)));
    return res;
  }).catch(async () => (await caches.match(e.request)) || Response.error()));
});
