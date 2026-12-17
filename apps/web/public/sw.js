const CACHE_VERSION = "omniplay-v1";
const CACHE_PREFIX = "omniplay-";

const CORE_SHELL_URLS = [
  "/",
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

const IMMUTABLE_ASSET_EXT_RE =
  /\.(?:png|jpg|jpeg|svg|webp|ico|woff2?|ttf|otf|mp3|wav|ogg)$/i;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_VERSION);
      await Promise.allSettled(
        CORE_SHELL_URLS.map((url) =>
          cache.add(new Request(url, { cache: "reload" }))
        )
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter(
            (name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_VERSION
          )
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

function shouldBypassRequest(request, url) {
  if (request.method !== "GET") {
    return true;
  }

  if (request.headers.get("upgrade") === "websocket") {
    return true;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return true;
  }

  // Strictly ignore all cross-origin requests (including Render multiplayer host)
  if (url.origin !== self.location.origin) {
    return true;
  }

  const pathname = url.pathname;
  if (
    pathname === "/ws" ||
    pathname.startsWith("/ws/") ||
    pathname === "/health" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_vercel/") ||
    pathname === "/opengraph-image" ||
    pathname.endsWith("/opengraph-image")
  ) {
    return true;
  }

  return false;
}

function isImmutableAsset(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    IMMUTABLE_ASSET_EXT_RE.test(pathname)
  );
}

function isCacheableResponse(response) {
  return Boolean(response && response.status === 200 && response.type === "basic");
}

async function handleCacheFirst(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }

  try {
    const networkResponse = await fetch(request);
    if (isCacheableResponse(networkResponse)) {
      await cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

async function handleNavigationNetworkFirst(request, url) {
  const cache = await caches.open(CACHE_VERSION);

  try {
    const networkResponse = await fetch(request);
    if (isCacheableResponse(networkResponse)) {
      await cache.put(request, networkResponse.clone());
      if (url.search) {
        await cache.put(url.pathname, networkResponse.clone());
      }
    }
    return networkResponse;
  } catch {
    const exactMatch = await cache.match(request);
    if (exactMatch) {
      return exactMatch;
    }

    if (url.search) {
      const pathMatch = await cache.match(url.pathname);
      if (pathMatch) {
        return pathMatch;
      }
    }

    const rootMatch = await cache.match("/");
    if (rootMatch) {
      return rootMatch;
    }

    return new Response(
      "<!doctype html><html><body style='background:#f7f6f2;color:#1c1917;font-family:system-ui;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0'><p>OmniPlay is offline. Open a previously visited game or reconnect.</p></body></html>",
      {
        status: 503,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }
    );
  }
}

async function handleStaleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request);

  const networkPromise = fetch(request)
    .then(async (networkResponse) => {
      if (isCacheableResponse(networkResponse)) {
        await cache.put(request, networkResponse.clone());
      }
      return networkResponse;
    })
    .catch(() => null);

  if (cached) {
    return cached;
  }

  const networkResponse = await networkPromise;
  if (networkResponse) {
    return networkResponse;
  }

  return new Response("", { status: 503, statusText: "Offline" });
}

self.addEventListener("fetch", (event) => {
  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  if (shouldBypassRequest(event.request, url)) {
    return;
  }

  if (isImmutableAsset(url.pathname)) {
    event.respondWith(handleCacheFirst(event.request));
    return;
  }

  if (event.request.mode === "navigate") {
    event.respondWith(handleNavigationNetworkFirst(event.request, url));
    return;
  }

  event.respondWith(handleStaleWhileRevalidate(event.request));
});
