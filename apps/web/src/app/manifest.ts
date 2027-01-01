import type { MetadataRoute } from 'next'

// Force-static: required for output: 'export' (Amendment 4). The manifest is
// the PWA install surface for the offline-capable static site.
export const dynamic = 'force-static'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Lunas: find care in the Philippines',
    short_name: 'Lunas',
    description:
      'Find a hospital or clinic near you, see what PhilHealth pays, and call 911. English and Filipino.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f4f8f8',
    theme_color: '#0d6565',
    // A long press on the icon opens these without passing the home page.
    shortcuts: [
      { name: 'Emergency 911', url: '/emergency' },
      { name: 'Free help / Libreng tulong', url: '/benefits' },
    ],
    icons: [
      {
        src: '/favicon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
      // Raster install icons (scripts/generate-icons.mjs): Android/Chrome
      // install prompts want PNGs; the maskable variant survives launcher
      // shape crops.
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  }
}
