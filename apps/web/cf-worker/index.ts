// Cloudflare worker for the static PWA (Amendment 4). Static assets in out/
// are matched BEFORE this script runs; only unmatched requests land here —
// in practice just /basemap/*, the PMTiles byte-range lane backed by R2.
//
// Repository invariant: PMTiles reads and all 206 responses bypass
// service-worker caches, so the origin must answer Range requests directly
// with `cache-control: no-store` — the browser re-requests ranges every
// session and the archive never hides behind an intermediary cache.

interface Env {
  // Present once the account's R2 is enabled and the hff-basemap binding
  // deploys; until then the basemap route answers 503 (see HANDOFF owner
  // follow-ups).
  BASEMAP?: R2Bucket
  ASSETS: Fetcher
}

const BASEMAP_PREFIX = '/basemap/'

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname.startsWith(BASEMAP_PREFIX)) {
      if (!env.BASEMAP) {
        return new Response('Basemap lane pending R2 enablement on this account', {
          status: 503,
          headers: { 'cache-control': 'no-store' },
        })
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', { status: 405 })
      }
      const key = decodeURIComponent(url.pathname.slice(BASEMAP_PREFIX.length))
      let object: R2ObjectBody | null = null
      try {
        object = await env.BASEMAP.get(key, { range: request.headers })
      } catch {
        // An unsatisfiable range throws; the runtime turns the error into a
        // client-visible failure below via the null check.
        object = null
      }
      if (!object) {
        return new Response('Basemap archive not found', { status: 404 })
      }
      const headers = new Headers()
      object.writeHttpMetadata(headers)
      headers.set('etag', object.httpEtag)
      headers.set('accept-ranges', 'bytes')
      headers.set('cache-control', 'no-store')
      let status: number = 200
      // R2Range is a union ({offset,end} | {offset,length} | {start}) —
      // 2026-11-18 production smoke: R2 answered a bytes=0-16383 request
      // with the correctly sliced body but the offset/end-only check
      // left the status at 200 with no content-range, breaking the
      // repository 206 invariant (and pmtiles.js range reads).
      const range = object.range as
        | { offset?: number; length?: number; end?: number; start?: number }
        | undefined
      if (range) {
        const offset = range.offset ?? range.start
        if (offset !== undefined) {
          let endInclusive: number
          if (range.end !== undefined) {
            endInclusive = range.end - 1 // R2 end is exclusive (verified live)
          } else if (range.length !== undefined) {
            endInclusive = offset + range.length - 1
          } else {
            endInclusive = object.size - 1 // {start} shape: open-ended suffix
          }
          status = 206
          headers.set('content-range', `bytes ${offset}-${endInclusive}/${object.size}`)
        }
      }
      return new Response(object.body, { status, headers })
    }

    // Everything else (including misses) falls through to the asset lane,
    // which applies html_handling and the 404-page fallback. The export
    // strips per-page RSC payload files to fit the 20k asset cap, but no
    // client fetches target them: internal navigation is plain anchors
    // (a prerendered multi-page document set, no mounted client router).
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
