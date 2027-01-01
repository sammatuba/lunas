'use client'

import { boundsOfPoints, type GeoOrigin } from '@lunas/maps/geo'
import { X } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useEffect, useMemo, useRef, useState } from 'react'
import { FacilityCard } from '@/components/FacilityCard'
import { MapLoading, MapUnavailable } from '@/components/MapUnavailable'
import { T } from '@/components/T'
import { useLanguage } from '@/providers/Language'
import type { FacilityRow } from '@/utilities/facilitiesQuery'
import { basemapUrl } from '@/utilities/mapArtifacts'

// The map needs WebGL, so it loads only in the browser and only when shown.
const FacilityMap = dynamic(
  () =>
    import('@lunas/maps/client').then(
      (m) => m.FacilityMap,
      () => MapUnavailable,
    ),
  { loading: MapLoading, ssr: false },
)

function detectWebGLSupport(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}

const pointOf = (row: FacilityRow) => ({
  latitude: row.latitude ?? 0,
  longitude: row.longitude ?? 0,
})

/** The loaded results that have map coordinates in the registry. */
export function ResultsMap({
  rows,
  origin,
  mappedTotal,
  total,
}: {
  rows: readonly FacilityRow[]
  origin: GeoOrigin | null
  mappedTotal: number
  total: number
}) {
  const { t } = useLanguage()
  const [supported, setSupported] = useState<boolean | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dataUrl, setDataUrl] = useState<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const selected = rows.find((row) => row.facilityId === selectedId) ?? null

  useEffect(() => setSupported(detectWebGLSupport()), [])

  // On a phone the map takes the list's place, often below the screen.
  useEffect(() => {
    if (window.matchMedia('(min-width: 64rem)').matches) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    boxRef.current?.scrollIntoView({ behavior: still ? 'instant' : 'smooth', block: 'start' })
  }, [])

  const json = useMemo(
    () =>
      JSON.stringify({
        type: 'FeatureCollection',
        features: rows.map((row) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [row.longitude, row.latitude] },
          properties: { facilityId: row.facilityId, name: row.name },
        })),
      }),
    [rows],
  )
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/geo+json' }))
    setDataUrl(url)
    // Give MapLibre time to finish reading a replaced file.
    return () => {
      setTimeout(() => URL.revokeObjectURL(url), 30_000)
    }
  }, [json])

  const bounds = useMemo(() => {
    const points = rows.map(pointOf)
    return points.length > 0 ? boundsOfPoints(origin ? [origin, ...points] : points) : null
  }, [rows, origin])
  const center = useMemo(() => (selected ? { ...pointOf(selected), zoom: 13 } : null), [selected])

  if (supported === false) {
    return (
      <p className="rounded-xl border border-border bg-card p-4">
        <T
          en="This browser cannot show the map. The list has every place."
          fil="Hindi maipakita ng browser na ito ang mapa. Nasa listahan ang lahat ng lugar."
        />
      </p>
    )
  }
  return (
    // Room for the "Show the list" button above; the page's own scroll padding
    // already clears the header.
    <div className="relative scroll-mt-14" ref={boxRef}>
      <div className="h-[28rem] overflow-hidden rounded-xl border border-border bg-card">
        {supported && dataUrl ? (
          <FacilityMap
            basemapUrl={basemapUrl()}
            cluster
            facilitiesUrl={dataUrl}
            focusBounds={bounds}
            focusCenter={center}
            onSelectFacility={setSelectedId}
            selectedFacilityId={selectedId}
            userLocation={origin}
            userLocationLabel={t({ en: 'You', fil: 'Ikaw' })}
          />
        ) : (
          <MapLoading />
        )}
      </div>
      {selected ? (
        <div
          aria-label={t({ en: 'Selected place', fil: 'Napiling lugar' })}
          className="relative mt-3"
          role="region"
        >
          <button
            aria-label={t({ en: 'Close', fil: 'Isara' })}
            className="absolute -top-3 right-2 z-10 flex size-11 items-center justify-center rounded-full border border-input bg-card shadow-md hover:bg-accent"
            onClick={() => setSelectedId(null)}
            type="button"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
          <FacilityCard distanceKm={selected.distanceKm} facility={selected} />
        </div>
      ) : null}
      <p className="mt-2 text-sm text-muted-foreground">
        <T
          en={`The official lists give a map location for ${mappedTotal.toLocaleString('en-PH')} of these ${total.toLocaleString('en-PH')} places.`}
          fil={`Sa ${total.toLocaleString('en-PH')} lugar na ito, ${mappedTotal.toLocaleString('en-PH')} ang may lokasyon sa mapa sa opisyal na listahan.`}
        />{' '}
        {rows.length < mappedTotal ? (
          <>
            <T
              en={`The map shows ${rows.length} places now. Tap “Show more” in the list to add others.`}
              fil={`${rows.length} lugar muna ang nasa mapa. Pindutin ang “Ipakita pa ang iba” sa listahan para madagdagan.`}
            />{' '}
          </>
        ) : null}
        Basemap © Protomaps · Map data © OpenStreetMap contributors
      </p>
    </div>
  )
}
