/* Athar Al-Quran Service Worker (MIT License — custom lightweight zero-dep SW) */
const CACHE_PREFIX = "athar-pwa-";
const SHELL_CACHE = `${CACHE_PREFIX}shell-v3`;
const MUSHAF_CACHE = `${CACHE_PREFIX}mushaf-v3`;
const ASSET_CACHE = `${CACHE_PREFIX}assets-v3`;
const STUDY_CACHE = `${CACHE_PREFIX}study-v1`;
// User-downloaded offline audio uses OFFLINE_AUDIO_CACHE ("athar-offline-audio-v1")
// outside CACHE_PREFIX so cache version bumps never delete downloaded audio packs.

const PRECACHE_URLS = [
  "/offline",
  "/fonts/uthmanic-hafs.woff2",
  "/brand/favicon.png",
  "/brand/icon-192.png",
  "/brand/icon-512.png",
  "/brand/logo-navbar.png",
];

const NEVER_CACHE_PATH_PREFIXES = [
  "/admin",
  "/dashboard",
  "/learn",
  "/orders",
  "/teacher",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/auth",
  "/certificates",
  "/api/admin",
  "/api/media",
  "/api/webhooks",
  "/api/checkout",
  "/api/cron",
  "/api/health",
  "/api/mushaf/search",
  "/api/mushaf/audio",
  "/api/pwa",
];

function isDeniedUrl(url) {
  const { pathname, search } = url;
  for (const prefix of NEVER_CACHE_PATH_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return true;
    }
  }
  // Never cache signed URLs or ephemeral tokens
  if (
    /token=|signature=|x-amz-|expires=/i.test(search) ||
    pathname.includes("/storage/v1/object/sign/")
  ) {
    return true;
  }
  return false;
}

function isResponseCacheSafe(response, request, allowDynamicMushafNav = false) {
  if (!response || response.status !== 200 || response.type === "error") {
    return false;
  }
  if (response.headers.has("Set-Cookie")) {
    return false;
  }
  if (request.headers.get("Authorization")) {
    return false;
  }
  // Server marks authenticated views so personalized bookmarks/notes HTML isn't cached
  if (response.headers.get("X-Athar-Auth") === "1") {
    return false;
  }
  if (!allowDynamicMushafNav) {
    const cc = (response.headers.get("Cache-Control") || "").toLowerCase();
    if (cc.includes("private") || cc.includes("no-store")) {
      return false;
    }
  }
  return true;
}

async function runKillSwitch() {
  const keys = await caches.keys();
  await Promise.all(keys.map((k) => caches.delete(k)));
  await self.registration.unregister();
  const windowClients = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  for (const client of windowClients) {
    client.postMessage({ type: "PWA_KILLED" });
  }
}

async function checkRemoteKillSwitch() {
  try {
    const res = await fetch("/api/pwa/config", { cache: "no-store" });
    if (!res.ok) return false;
    const cfg = await res.json();
    if (cfg.pwaKillSwitch === true || cfg.pwaEnabled === false) {
      await runKillSwitch();
      return true;
    }
  } catch {
    // Offline — keep existing valid caches
  }
  return false;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      // Cache /offline first as mandatory shell fallback
      await cache.add("/offline");
      await Promise.allSettled(
        PRECACHE_URLS.filter((u) => u !== "/offline").map((u) => cache.add(u))
      );
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const killed = await checkRemoteKillSwitch();
      if (killed) return;

      const validCaches = new Set([
        SHELL_CACHE,
        MUSHAF_CACHE,
        ASSET_CACHE,
        STUDY_CACHE,
      ]);
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && !validCaches.has(k))
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;
  if (msg.type === "SKIP_WAITING") {
    void self.skipWaiting();
  } else if (msg.type === "KILL_SWITCH") {
    event.waitUntil(runKillSwitch());
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    // Allow read-only offline caching for public edition fonts, KFGQPC V2 .woff2,
    // and immutable static study/riwaya JSON chunks from Supabase Storage.
    if (
      (url.pathname.includes("/storage/v1/object/public/mushaf-fonts/") &&
        url.pathname.endsWith(".woff2")) ||
      (url.pathname.includes("/storage/v1/object/public/study-chunks/") &&
        url.pathname.endsWith(".json"))
    ) {
      const targetCache = url.pathname.includes("/study-chunks/")
        ? STUDY_CACHE
        : ASSET_CACHE;
      event.respondWith(
        caches.open(targetCache).then(async (cache) => {
          const cached = await cache.match(request, { ignoreVary: true });
          if (cached) return cached;
          try {
            const net = await fetch(request);
            if (isResponseCacheSafe(net, request)) {
              await cache.put(request, net.clone());
            }
            return net;
          } catch {
            return Response.error();
          }
        })
      );
    }
    return;
  }

  if (isDeniedUrl(url)) {
    return;
  }

  // 1a) Immutable KFGQPC V2 per-page WOFF2 glyph fonts: cache-first for instant offline turns
  if (
    url.pathname.startsWith("/fonts/qpc-v2/") &&
    url.pathname.endsWith(".woff2")
  ) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request, { ignoreVary: true });
        if (cached) return cached;
        try {
          const net = await fetch(request);
          if (isResponseCacheSafe(net, request)) {
            await cache.put(request, net.clone());
          }
          return net;
        } catch {
          return Response.error();
        }
      })
    );
    return;
  }

  // 1) Public static assets, offline search index/chunks/worker, study catalog & KFGQPC / riwayat fonts
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/fonts/") ||
    url.pathname.startsWith("/brand/") ||
    url.pathname.startsWith("/data/search/") ||
    url.pathname.startsWith("/data/study/") ||
    url.pathname.startsWith("/workers/")
  ) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const netPromise = fetch(request)
          .then(async (net) => {
            if (isResponseCacheSafe(net, request)) {
              await cache.put(request, net.clone());
            }
            return net;
          })
          .catch(() => null);
        return (
          (await cache.match(request, { ignoreVary: true })) ||
          (await netPromise) ||
          Response.error()
        );
      })
    );
    return;
  }

  // 2) Public Mushaf page API & edition pack API (stale-while-revalidate keyed by full query)
  if (
    url.pathname === "/api/mushaf/page" ||
    url.pathname === "/api/mushaf/edition-pack"
  ) {
    event.respondWith(
      caches.open(MUSHAF_CACHE).then(async (cache) => {
        const netPromise = fetch(request)
          .then(async (net) => {
            if (isResponseCacheSafe(net, request)) {
              await cache.put(request, net.clone());
            }
            return net;
          })
          .catch(() => null);
        return (
          (await cache.match(request, { ignoreVary: true })) ||
          (await netPromise) ||
          Response.error()
        );
      })
    );
    return;
  }

  // 3) Mushaf public page navigations: NETWORK-FIRST, cache fallback ONLY when the network fails.
  // Never cache authenticated responses (X-Athar-Auth: 1 or Set-Cookie).
  if (
    request.mode === "navigate" &&
    (url.pathname === "/mushaf" || url.pathname === "/offline")
  ) {
    event.respondWith(
      caches.open(MUSHAF_CACHE).then(async (cache) => {
        const cacheKey = `${url.origin}${url.pathname}${url.search}`;
        try {
          const net = await fetch(request);
          if (isResponseCacheSafe(net, request, true)) {
            await cache.put(cacheKey, net.clone());
          } else if (net.headers.get("X-Athar-Auth") === "1") {
            await cache.delete(cacheKey);
          }
          return net;
        } catch {
          const cached =
            (await cache.match(cacheKey, { ignoreVary: true })) ||
            (await cache.match(request, { ignoreVary: true }));
          if (cached) return cached;
          const offlineFallback = await caches.match("/offline", {
            ignoreVary: true,
          });
          return offlineFallback || Response.error();
        }
      })
    );
    return;
  }

  // 4) Other public navigations: strictly network-first, NEVER cached, offline page on network loss
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const offlineFallback = await caches.match("/offline");
        return offlineFallback || Response.error();
      })
    );
  }
});
