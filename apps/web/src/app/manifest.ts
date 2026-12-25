import type { MetadataRoute } from 'next'

// Force-static: required for output: 'export' (Amendment 4). The manifest is
// the PWA install surface for the offline-capable static site.
export const dynamic = 'force-static'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Lunas — Philippine Health Facility Directory',
    short_name: 'Lunas',
    description:
      'Find hospitals and clinics in Philippine DOH and PhilHealth records. Search by facility name, type of care or location.',
    start_url: '/',
    display: 'standalone',
    background_color: '#fafaf9',
    theme_color: '#0d6565',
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
