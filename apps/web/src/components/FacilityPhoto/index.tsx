'use client'

import React, { useEffect, useState } from 'react'

/**
 * Facility photo tile for featured cards. When a Google Places API key is
 * configured at build time (referrer-restricted, public by design), the photo
 * is fetched client-side from Google's Places (New) API for the facility's
 * recorded name + municipality and never stored; without a key — or on any
 * Places error — the tile renders a designed initial-letter fallback. See
 * .env.example for key setup and the intent Amendment 4 for the policy.
 */

const photoCache = new Map<string, string | null>()

let placesLoaderPromise: Promise<unknown> | null = null

function loadPlacesLibrary(apiKey: string): Promise<unknown> {
  if (placesLoaderPromise === null) {
    placesLoaderPromise = (async () => {
      // google.maps.importLibrary loads the Places (New) API on demand.
      const globalWindow = window as unknown as {
        google?: { maps?: { importLibrary?: (library: string) => Promise<unknown> } }
      }
      if (!globalWindow.google?.maps?.importLibrary) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script')
          script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&loading=async`
          script.async = true
          script.onload = () => resolve()
          script.onerror = () => reject(new Error('Google Maps script failed to load'))
          document.head.append(script)
        })
      }
      const importLibrary = globalWindow.google?.maps?.importLibrary
      if (!importLibrary) {
        throw new Error('Google Maps importLibrary unavailable')
      }
      return importLibrary('places')
    })().catch((error: unknown) => {
      // A failed loader is retried on the next mount attempt.
      placesLoaderPromise = null
      throw error
    })
  }
  return placesLoaderPromise
}

async function fetchPhotoUrl(
  apiKey: string,
  facilityId: string,
  name: string,
  cityMunicipality: string,
): Promise<string | null> {
  const cached = photoCache.get(facilityId)
  if (cached !== undefined) {
    return cached
  }
  try {
    const places = (await loadPlacesLibrary(apiKey)) as {
      Place?: {
        searchByText?: (request: {
          textQuery: string
          fields: string[]
          pageSize?: number
        }) => Promise<{
          places?: Array<{ photos?: Array<{ getURI: (options: { maxHeight: number }) => string }> }>
        }>
      }
    }
    const response = await places.Place!.searchByText!({
      textQuery: `${name}, ${cityMunicipality}, Philippines`,
      fields: ['photos'],
      pageSize: 1,
    })
    const photo = response.places?.[0]?.photos?.[0]
    const url = photo ? photo.getURI({ maxHeight: 480 }) : null
    photoCache.set(facilityId, url)
    return url
  } catch {
    photoCache.set(facilityId, null)
    return null
  }
}

export interface FacilityPhotoProps {
  facilityId: string
  name: string
  cityMunicipality: string
  className?: string
}

export function FacilityPhoto({
  facilityId,
  name,
  cityMunicipality,
  className,
}: FacilityPhotoProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
  const [photoUrl, setPhotoUrl] = useState<string | null>(() =>
    apiKey ? (photoCache.get(facilityId) ?? null) : null,
  )

  useEffect(() => {
    if (!apiKey) {
      return
    }
    let cancelled = false
    void fetchPhotoUrl(apiKey, facilityId, name, cityMunicipality).then((url) => {
      if (!cancelled) {
        setPhotoUrl(url)
      }
    })
    return () => {
      cancelled = true
    }
  }, [apiKey, facilityId, name, cityMunicipality])

  if (photoUrl) {
    return (
      <figure className="flex w-12 shrink-0 flex-col gap-1">
        {/* eslint-disable-next-line @next/next/no-img-element -- remote Google
            media URL; next/image would need a remote pattern per request */}
        <img
          alt={name}
          className={`object-cover ${className ?? ''}`}
          loading="lazy"
          onError={() => setPhotoUrl(null)}
          referrerPolicy="no-referrer-when-downgrade"
          src={photoUrl}
        />
        <figcaption className="text-center text-xs text-muted-foreground">
          Photo via Google
        </figcaption>
      </figure>
    )
  }

  const initials = name
    .split(/\s+/)
    .filter((word) => /^[A-Za-z]/.test(word))
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('')

  return (
    <div
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center bg-primary/10 text-primary ${className ?? ''}`}
    >
      <span className="text-base font-semibold">{initials || '+'}</span>
    </div>
  )
}
