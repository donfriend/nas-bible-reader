/* NAS Bible Reader on the web: offline support.
   The app shell is cached on install. Bible data (chapters, cross-references, words…) is cached as it is read,
   so chapters you have opened work offline. __VERSION__ is stamped by scripts/build.mjs. */
const VERSION = "nbr-web-__VERSION__";
const SHELL = "nbr-shell-" + VERSION, DATA = "nbr-data-v1";
const DATA_LIMIT = 400;   // recently read data files kept for offline use
const SHELL_FILES = __SHELL__;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k.startsWith("nbr-shell-") && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - DATA_LIMIT; i++) await cache.delete(keys[i]);
}

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  // Narrations stream straight from the network (range requests; not kept offline).
  if (url.pathname.startsWith("/audio/")) return;

  // Devotionals change between releases (new text, audio): network first, saved copy when offline.
  if (url.pathname.startsWith("/data/devotionals/")) {
    e.respondWith(fetch(req, { cache: "no-cache" }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(DATA).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { cacheName: DATA }).then((hit) => hit || Response.error())));
    return;
  }
  // Bible data never changes within a release: cache first, then the network (and keep a copy).
  // The big search files (all.json) are kept too, so search works offline after the first search.
  if (url.pathname.startsWith("/data/")) {
    e.respondWith(caches.open(DATA).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && (res.headers.get("content-type") || "").includes("json")) { c.put(req, res.clone()); trim(c); }
      return res;
    }));
    return;
  }
  // Pages: every route is the same app shell.
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/", { cacheName: SHELL })));
    return;
  }
  // App files: cache first (they are versioned by the cache name), falling back to the network.
  e.respondWith(caches.match(req, { ignoreSearch: true, cacheName: SHELL }).then((hit) => hit || fetch(req)));
});
