// Offline cache.
//   /assets/   immutable art pack  -> cache-first
//   /data/     region JSON         -> stale-while-revalidate (plays offline)
//   everything else, including JS  -> network-first, cache only as offline fallback
// Code must never be cache-first: a stale chunk hides every deploy (v1 did that).
const CACHE = "aow-v2";
const ART = /^\/assets\//;
const DATA = /^\/data\//;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;

  if (ART.test(url.pathname)) {
    e.respondWith(
      caches.open(CACHE).then(async (cache) => (await cache.match(e.request)) ?? fetchAndCache(cache, e.request)),
    );
    return;
  }

  if (DATA.test(url.pathname)) {
    e.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(e.request);
        const fresh = fetchAndCache(cache, e.request).catch(() => hit);
        return hit ?? fresh;
      }),
    );
    return;
  }

  e.respondWith(
    (async () => {
      try {
        return await fetch(e.request);
      } catch (err) {
        const hit = await caches.match(e.request);
        if (hit) return hit;
        throw err;
      }
    })(),
  );
});

async function fetchAndCache(cache, request) {
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone()).catch(() => {});
  return res;
}
