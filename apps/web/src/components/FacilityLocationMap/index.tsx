'use client'

import { MapIcon } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MapLoading, MapUnavailable } from '@/components/MapUnavailable'
import { T } from '@/components/T'
import { useLanguage } from '@/providers/Language'
import { basemapUrl } from '@/utilities/mapArtifacts'

const FacilityMap = dynamic(
  () =>
    import('@lunas/maps/client').then(
      (m) => m.FacilityMap,
      () => MapUnavailable,
    ),
  { loading: MapLoading, ssr: false },
)

export interface FacilityLocationMapProps {
  facilityId: string
  latitude: number
  longitude: number
  name: string
}

interface SingleFeatureCollection {
  type: 'FeatureCollection'
  features: Array<{
    type: 'Feature'
    geometry: { type: 'Point'; coordinates: [number, number] }
    properties: { facilityId: string; name: string }
  }>
}

function detectWebGLSupport(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}

const viewForThisBrowser = () => (detectWebGLSupport() ? 'open' : 'unsupported')

/**
 * One facility on the map. The map is a large download: a wide screen gets it
 * at once, a phone only after a tap.
 */
export function FacilityLocationMap({
  facilityId,
  latitude,
  longitude,
  name,
}: FacilityLocationMapProps) {
  const { t } = useLanguage()
  const [view, setView] = useState<'closed' | 'open' | 'unsupported'>('closed')
  const [facilitiesUrl, setFacilitiesUrl] = useState<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const tappedRef = useRef(false)
  const focusCenter = useMemo(() => ({ latitude, longitude, zoom: 15 }), [latitude, longitude])

  useEffect(() => {
    const wide = window.matchMedia('(min-width: 64rem)')
    const openIfWide = () => {
      if (wide.matches) setView(viewForThisBrowser())
    }
    openIfWide()
    wide.addEventListener('change', openIfWide)
    return () => wide.removeEventListener('change', openIfWide)
  }, [])

  // The tapped button is gone, so move to the map that replaced it.
  useEffect(() => {
    if (view !== 'closed' && tappedRef.current) boxRef.current?.focus()
  }, [view])

  useEffect(() => {
    if (view !== 'open') {
      return
    }
    const collection: SingleFeatureCollection = {
      features: [
        {
          geometry: { coordinates: [longitude, latitude], type: 'Point' },
          properties: { facilityId, name },
          type: 'Feature',
        },
      ],
      type: 'FeatureCollection',
    }
    const blob = new Blob([JSON.stringify(collection)], { type: 'application/geo+json' })
    const url = URL.createObjectURL(blob)
    setFacilitiesUrl(url)
    return () => {
      URL.revokeObjectURL(url)
    }
  }, [facilityId, latitude, longitude, name, view])

  if (view === 'unsupported') {
    return (
      <p
        className="rounded-lg border border-border bg-card p-4 text-muted-foreground"
        ref={boxRef}
        tabIndex={-1}
      >
        <T
          en="This browser cannot show the map. Use Directions instead."
          fil="Hindi maipakita ng browser na ito ang mapa. Gamitin ang Direksyon."
        />
      </p>
    )
  }

  if (view === 'closed') {
    return (
      <>
        <button
          className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl border-2 border-primary bg-card px-4 py-2 text-lg font-bold text-primary hover:bg-accent lg:hidden"
          onClick={() => {
            tappedRef.current = true
            setView(viewForThisBrowser())
          }}
          type="button"
        >
          <MapIcon aria-hidden="true" className="size-6" />
          <T en="Show the map" fil="Ipakita ang mapa" />
        </button>
        <div className="h-[320px] rounded-xl border border-border bg-card max-lg:hidden">
          <MapLoading />
        </div>
      </>
    )
  }

  return (
    <div
      aria-label={t({ en: 'Map', fil: 'Mapa' })}
      className="h-[320px] overflow-hidden rounded-xl border border-border bg-card shadow-xs"
      ref={boxRef}
      role="region"
      tabIndex={-1}
    >
      {facilitiesUrl ? (
        <FacilityMap
          basemapUrl={basemapUrl()}
          facilitiesUrl={facilitiesUrl}
          focusCenter={focusCenter}
          selectedFacilityId={facilityId}
        />
      ) : (
        <MapLoading />
      )}
    </div>
  )
}
