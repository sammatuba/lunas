/* Lunas service worker (static PWA).
 *
 * Strategy summary:
 *  - Precache the app shell (/ /about /offline.html /manifest.webmanifest).
 *  - Cache-first for immutable/static assets and data artifacts: hashed
 *    /_next/static bundles, the MapLibre worker, PWA install icons, and the
 *    versioned search index (/data/facilities-index.json?v=…).
 *  - Stale-while-revalidate for the other data files so a fresh registry shows
 *    up on the visit after it publishes.
 *  - Network-first for navigations, offline.html as the last resort.
 *
 * INVARIANT (repository safety rules): PMTiles byte ranges and ALL 206
 * responses bypass service-worker caches. Basemap requests under /basemap/
 * are passed straight through — this worker never calls respondWith for
 * them — and range requests are always handed to the network untouched.
 */

const VERSION = 'lunas-static-v2'
const SHELL_CACHE = `${VERSION}-shell`
const ASSET_CACHE = `${VERSION}-assets`
const DATA_CACHE = `${VERSION}-data`

const PRECACHE_URLS = ['/', '/about', '/offline', '/manifest.webmanifest']

const ASSET_PREFIXES = ['/_next/static/', '/maplibre/', '/media/', '/icons/']
const DATA_PREFIXES = ['/data/']

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      // addAll fails the install if any shell file is missing; individual
      // adds keep the SW usable even if one shell page 404s.
      await Promise.all(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {}),
        ),
      )
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter(
            (key) =>
              (key.startsWith('lunas-') || key.startsWith('hff-')) && !key.startsWith(VERSION),
          )
          .map((key) => caches.delete(key)),
      )
      await self.clients.claim()
    })(),
  )
})

function isAsset(url) {
  return ASSET_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))
}

function isDataArtifact(url) {
  return DATA_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))
}

self.addEventListener('fetch', (event) => {
  const request = event.request

  // Invariant guard 1: range requests (PMTiles reads the archive via
  // HTTP 206 ranges) are never intercepted — no respondWith, no cache.
  if (request.headers.has('range')) {
    return
  }

  // Only handle same-origin GETs; everything else passes through.
  if (request.method !== 'GET') {
    return
  }
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) {
    return
  }

  // Invariant guard 2: the basemap archive (local parity path and the
  // worker range-proxy route share the /basemap/ prefix) bypasses the SW.
  if (url.pathname.startsWith('/basemap/')) {
    return
  }

  if (isAsset(url)) {
    event.respondWith(cacheFirst(request, ASSET_CACHE))
    return
  }

  if (isDataArtifact(url) && url.searchParams.has('v')) {
    event.respondWith(cacheFirstVersioned(request, url))
    return
  }

  if (isDataArtifact(url)) {
    // Stale-while-revalidate: instant paint from cache, fresh copy for next
    // visit. The parquet is fetched whole (no ranges) so this is safe.
    event.respondWith(staleWhileRevalidate(request, DATA_CACHE))
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request))
  }
})

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(request)
  if (hit) {
    return hit
  }
  const response = await fetch(request)
  if (response.ok) {
    cache.put(request, response.clone()).catch(() => {})
  }
  return response
}

// The version in the URL names the content, so a cached copy is never stale.
// Storing a new version drops the earlier ones.
async function cacheFirstVersioned(request, url) {
  const response = await cacheFirst(request, DATA_CACHE)
  if (response.ok) {
    const cache = await caches.open(DATA_CACHE)
    for (const stored of await cache.keys()) {
      const other = new URL(stored.url)
      if (other.pathname === url.pathname && other.search !== url.search) {
        await cache.delete(stored)
      }
    }
  }
  return response
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(request)
  const network = fetch(request)
    .then((response) => {
      if (response.ok) {
        cache.put(request, response.clone()).catch(() => {})
      }
      return response
    })
    .catch(() => null)
  if (hit) {
    // Drain the revalidation without blocking the response.
    network.catch(() => {})
    return hit
  }
  const fresh = await network
  if (fresh) {
    return fresh
  }
  return new Response(JSON.stringify({ error: 'offline' }), {
    status: 503,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function networkFirstNavigation(request) {
  try {
    const response = await fetch(request)
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE)
      cache.put(request, response.clone()).catch(() => {})
    }
    return response
  } catch {
    const cache = await caches.open(SHELL_CACHE)
    return (
      (await cache.match(request)) ??
      (await cache.match(new URL(request.url).pathname)) ??
      (await cache.match('/offline')) ??
      new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })
    )
  }
}
