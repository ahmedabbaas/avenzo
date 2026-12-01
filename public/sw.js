const CACHE_PREFIX = "avenzo-static-v1";
const STATIC_CACHE = `${CACHE_PREFIX}-assets`;
const OFFLINE_CACHE = `${CACHE_PREFIX}-offline`;
const OFFLINE_URL = "/offline.html";
const STATIC_PREFIXES = ["/_next/static/", "/icons/", "/fonts/"];
const STATIC_FILES = [OFFLINE_URL, "/avenzo-logo-premium.png", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(OFFLINE_CACHE);
    await cache.addAll(STATIC_FILES);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== STATIC_CACHE && key !== OFFLINE_CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // Never cache authenticated HTML or user data. Only use a generic offline fallback.
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(OFFLINE_CACHE);
      return (await cache.match(OFFLINE_URL)) || Response.error();
    }));
    return;
  }

  if (STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix)) || STATIC_FILES.includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC_CACHE);
      const cached = await cache.match(request);
      if (cached) {
        event.waitUntil(fetch(request).then((response) => {
          if (response.ok) return cache.put(request, response.clone());
        }).catch(() => {}));
        return cached;
      }
      const response = await fetch(request);
      if (response.ok && (response.type === "basic" || response.type === "cors")) await cache.put(request, response.clone());
      return response;
    })());
  }
});
