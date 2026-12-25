// OG image production worker (distribution phase 3 — accepted intent:
// docs/intents/health-facility-finder/OG-CARDS-PRODUCTION-INTENT.md,
// promoted from the rubric-#2 POC). Per-facility social/AI preview cards
// served dynamically from a Worker + D1, so a card per facility cost ZERO files
// against the 20,000 free-plan asset cap (static per-facility images are
// impossible on the current plan — see Amendment 5).
//
// GET /og/facilities/{facilityId} → 1200×630 PNG: a hand-built SVG card
// rasterized with resvg-wasm. Registry strings are XML-escaped before they
// enter the SVG (official-source strings may contain anything), the font is
// a stand-in (DejaVu Sans, free license) until a brand font is chosen, and
// the card text asserts only recorded fields. The D1 binding is the shared
// seeded production registry; the worker executes only parameterized
// SELECTs.
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import resvgWasm from '@resvg/resvg-wasm/index_bg.wasm?module'
import { cardSvg, fontData } from './card'

interface Env {
  REGISTRY: D1Database
}

let wasmReady: Promise<void> | null = null
function ensureWasm(): Promise<void> {
  if (wasmReady === null) {
    wasmReady = initWasm(resvgWasm)
  }
  return wasmReady
}

async function renderCard(name: string, subtitle: string): Promise<Uint8Array> {
  await ensureWasm()
  const resvg = new Resvg(cardSvg(name, subtitle), {
    fitTo: { mode: 'width', value: 1200 },
    font: { fontBuffers: [fontData()], defaultFontFamily: 'DejaVu Sans' },
  })
  return resvg.render().asPng()
}

export default {
  async fetch(request, env): Promise<Response> {
    const headers = {
      'x-content-type-options': 'nosniff',
      'strict-transport-security': 'max-age=604800',
      'referrer-policy': 'no-referrer',
      'cross-origin-resource-policy': 'cross-origin',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { ...headers, allow: 'GET, HEAD' } })
    }
    const url = new URL(request.url)
    const match = /^\/og\/facilities\/(.+)$/.exec(url.pathname)
    if (!match || match[1].length > 256) {
      return new Response('Not found — OG cards live at /og/facilities/{facilityId}', {
        status: 404,
        headers,
      })
    }
    // Scraper-supplied URLs can carry malformed percent-escapes; a decode
    // failure is a bad request shaped as a missing facility (404, not 500).
    let facilityId: string
    try {
      facilityId = decodeURIComponent(match[1])
    } catch {
      return new Response('Facility not found', { status: 404, headers })
    }
    const facility = await env.REGISTRY.prepare(
      'SELECT name, facilityType, cityMunicipality, province FROM facilities WHERE facilityId = ?',
    )
      .bind(facilityId)
      .first<{ name: string; facilityType: string; cityMunicipality: string; province: string }>()
    if (!facility) {
      return new Response('Facility not found', { status: 404, headers })
    }
    const location = [facility.cityMunicipality, facility.province].filter(Boolean).join(', ')
    const subtitle = [facility.facilityType, location].filter(Boolean).join(' · ')
    const png = request.method === 'HEAD' ? null : await renderCard(facility.name, subtitle)
    return new Response(png, {
      headers: {
        ...headers,
        'content-type': 'image/png',
        'cache-control': 'public, max-age=86400',
      },
    })
  },
} satisfies ExportedHandler<Env>
