/* Lunas service worker (static PWA).
 *
 * Strategy summary:
 *  - Save what must work without a signal: the emergency page, the home page,
 *    the benefit guides, their pictograms and the offline page, each with the
 *    styles, scripts and font it names. No other page is saved, and never one
 *    opened with a search in its address: the copies are the same on every
 *    phone, so a shared phone does not show what someone looked up.
 *  - Cache-first for the hashed files in /_next/static, and only for those. A
 *    file without a hash, such as the MapLibre worker, must match this build.
 *  - Stale-while-revalidate for the pictograms, the aggregate summary and the
 *    place list. Directory requests always go to the network.
 *  - Network-first for navigations. A weak signal gets the saved copy after four
 *    seconds; a page that is not saved gets offline.html.
 *  - Storage that is full or blocked never stops what the network can give.
 *
 * INVARIANT (repository safety rules): PMTiles byte ranges and ALL 206
 * responses bypass service-worker caches. Basemap requests under /basemap/
 * are passed straight through — this worker never calls respondWith for
 * them — and range requests are always handed to the network untouched.
 */

const VERSION = 'lunas-static-v4'
const SHELL_CACHE = `${VERSION}-shell`
const ASSET_CACHE = `${VERSION}-assets`
const DATA_CACHE = `${VERSION}-data`

// The emergency page comes first: see install.
const PRECACHE_URLS = [
  '/emergency',
  '/',
  '/benefits',
  '/benefits/free-medicine',
  '/benefits/free-checkup',
  '/benefits/animal-bite',
  '/benefits/hospital-bill',
  '/benefits/no-contributions',
  '/benefits/giving-birth',
  '/benefits/dialysis',
  '/benefits/tb',
  '/benefits/hiv',
  '/benefits/dental-care',
  '/benefits/senior-pwd-discount',
  '/offline',
  '/pictograms.svg',
  '/manifest.webmanifest',
]
const PATIENCE_MS = 4000

const HASHED_PREFIX = '/_next/static/'
const HASHED_FILES = /\/_next\/static\/[\w./~-]+/g
const DATA_PATHS = new Set(['/data/summary.json', '/data/places.json'])

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const [emergency, ...others] = PRECACHE_URLS
      // If even this page cannot be saved, stop. The browser tries again when
      // the next page opens.
      await savePage(emergency)
      if (!(await find(SHELL_CACHE, emergency))) throw new Error('No emergency page yet')
      const saved = await Promise.allSettled(others.map((url) => savePage(url)))
      // Activation deletes the older copies, so an update must be complete. On a
      // first visit, most of the pages are better than none.
      if (self.registration.active && saved.some(({ status }) => status === 'rejected')) {
        throw new Error('The update is not complete')
      }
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

  if (url.pathname === '/pictograms.svg') {
    event.respondWith(staleWhileRevalidate(event, SHELL_CACHE))
  } else if (url.pathname.startsWith(HASHED_PREFIX)) {
    event.respondWith(cacheFirst(event))
  } else if (DATA_PATHS.has(url.pathname)) {
    event.respondWith(staleWhileRevalidate(event, DATA_CACHE))
  } else if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(event, url))
  }
})

async function find(cacheName, key) {
  try {
    return await (await caches.open(cacheName)).match(key)
  } catch {
    return undefined
  }
}

async function keep(cacheName, key, response) {
  if (!response.ok || response.status === 206) return
  try {
    await (await caches.open(cacheName)).put(key, response)
  } catch {
    // Storage is full or blocked.
  }
}

// The server marks even a missing hashed file as good for a year. Ask again past
// the browser's own cache, or one moment in the middle of a deploy lasts that long.
async function fetchHashed(request) {
  const response = await fetch(request)
  return response.ok ? response : fetch(request, { cache: 'reload' })
}

/** Saves a page after every file it names, so that a saved page always works.
 * Fails when the signal drops or the storage is full. */
async function savePage(url, response) {
  // 'no-cache' asks the server each time but downloads only what changed.
  const page = response ?? (await fetch(url, { cache: 'no-cache' }))
  // A page that is gone must not hold back the others.
  if (page.status === 404 || page.redirected) return
  if (!page.ok || page.status === 206) throw new Error(`${url}: ${page.status}`)
  const html = await page.clone().text()
  const assets = await caches.open(ASSET_CACHE)
  // A browser that has service workers never runs the noModule script.
  const files = html.replace(/<script[^>]* nomodule[^>]*>/gi, '').match(HASHED_FILES)
  await Promise.all(
    [...new Set(files)].map(async (file) => {
      if (await assets.match(file)) return
      // An older version may hold the same file, which saves a download.
      const asset = (await caches.match(file)) ?? (await fetchHashed(file))
      if (!asset.ok || asset.status === 206) throw new Error(`${file}: ${asset.status}`)
      await assets.put(file, asset)
    }),
  )
  await (await caches.open(SHELL_CACHE)).put(url, page)
}

async function cacheFirst(event) {
  const hit = await find(ASSET_CACHE, event.request)
  if (hit) return hit
  const response = await fetchHashed(event.request)
  event.waitUntil(keep(ASSET_CACHE, event.request, response.clone()))
  return response
}

/** A weak signal on the first visit can leave pages out, and the browser never
 * installs the same worker twice. Ask for them again while a page does load. */
let filling = false
async function fillGaps() {
  if (filling) return
  filling = true
  for (const url of PRECACHE_URLS) {
    if (!(await find(SHELL_CACHE, url))) await savePage(url).catch(() => {})
  }
}

/** Instant paint from the saved copy, and a fresh one for the next visit. */
async function staleWhileRevalidate(event, cacheName) {
  const network = fetch(event.request)
  event.waitUntil(
    network.then((response) => keep(cacheName, event.request, response.clone())).catch(() => {}),
  )
  return (await find(cacheName, event.request)) ?? network
}

async function networkFirstNavigation(event, { pathname, search }) {
  const network = fetch(event.request)
  event.waitUntil(network.then(fillGaps).catch(() => {}))
  if (!PRECACHE_URLS.includes(pathname)) return network.catch(offlinePage)
  // A saved response keeps its full address, so one with a search is not saved.
  if (!search) {
    event.waitUntil(
      network.then((response) => savePage(pathname, response.clone())).catch(() => {}),
    )
  }
  const saved = await find(SHELL_CACHE, pathname)
  if (!saved) return network.catch(offlinePage)
  // Wait for the whole page: a weak signal often stops half way.
  const whole = network.then(async (response) => {
    if (response.status >= 500) return saved
    await response.clone().arrayBuffer()
    return response
  })
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS, saved))
  return Promise.race([whole, late]).catch(() => saved)
}

async function offlinePage() {
  return (
    (await find(SHELL_CACHE, '/offline')) ??
    new Response(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Lunas</title><p style="font:1.5rem sans-serif">No connection. Walang koneksyon.</p><p style="font:bold 2rem sans-serif"><a href="tel:911">Emergency: 911</a></p></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    )
  )
}
