/**
 * Replaces the three pre-Lunas workers.dev services with permanent redirects
 * to the same path on Lunas. 308 keeps an MCP client's POST and its body.
 *
 * From the repository root, for health-facility-finder, hff-registry-mcp and
 * hff-og-cards:
 *   mise exec -- apps/mcp/node_modules/.bin/wrangler deploy \
 *     scripts/legacy-redirects.js --name <service> --compatibility-date 2026-11-01
 */

// Browsers refuse a redirected service-worker script, so returning visitors
// would keep the old site's worker and its caches. This one removes both.
const RETIRE_SERVICE_WORKER = `self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key)
      await self.registration.unregister()
    })(),
  )
})
`

export default {
  fetch(request) {
    const { pathname, search } = new URL(request.url)
    if (pathname === '/sw.js') {
      return new Response(RETIRE_SERVICE_WORKER, {
        headers: { 'content-type': 'text/javascript', 'cache-control': 'no-store' },
      })
    }
    const target = new URL('https://lunas.sammatuba.com')
    target.pathname = pathname
    target.search = search
    return new Response(null, { status: 308, headers: { location: target.href } })
  },
}
