import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

// Amendment 4 (2026-11-10): the site is a fully static export — every page
// (including all facility detail pages) is prerendered at build time
// and served from Cloudflare’s edge as files. Search requests go to the separate
// Worker handler, with the same handler mounted locally for development.
const nextConfig: NextConfig = {
  output: 'export',
  // Next stamps this id into every page. Its default is random, which made every
  // deploy upload all 15,000 pages again; with a fixed id, most unchanged pages
  // keep their bytes and are skipped. About one in eight still differs, because
  // Next writes the same content in a different order from build to build.
  // Scripts and styles still carry their own content hashes.
  generateBuildId: () => 'lunas',
  images: {
    // Static export has no image-optimization server; the site ships no
    // raster content anyway (facility photos, when a Places key is present,
    // load directly from Google's CDN client-side).
    unoptimized: true,
  },
  reactStrictMode: true,
  // app/global-not-found.tsx: a dead link still gets the header, both languages
  // and the way to 911.
  experimental: { globalNotFound: true },
  turbopack: {
    root: path.resolve(dirname, '../..'),
  },
}

export default nextConfig
