import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

// Amendment 4 (2026-11-10): the site is a fully static export — every page
// (including all 17,627 facility detail pages) is prerendered at build time
// and served from Cloudflare's edge as files. There is no server runtime:
// no Payload, no database, no API routes. Client-side data comes from
// committed static artifacts (facilities.parquet queried by DuckDB-WASM).
const nextConfig: NextConfig = {
  output: 'export',
  images: {
    // Static export has no image-optimization server; the site ships no
    // raster content anyway (facility photos, when a Places key is present,
    // load directly from Google's CDN client-side).
    unoptimized: true,
  },
  reactStrictMode: true,
  turbopack: {
    root: path.resolve(dirname, '../..'),
  },
}

export default nextConfig
