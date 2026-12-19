'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import { basemapUrl } from '@/utilities/mapArtifacts'

const FacilityMap = dynamic(() => import('@lunas/maps/client').then((m) => m.FacilityMap), {
  ssr: false,
})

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

export function FacilityLocationMap({
  facilityId,
  latitude,
  longitude,
  name,
}: FacilityLocationMapProps) {
  const [webglSupported, setWebglSupported] = useState<boolean | null>(null)
  const [facilitiesUrl, setFacilitiesUrl] = useState<string | null>(null)

  useEffect(() => {
    setWebglSupported(detectWebGLSupport())
  }, [])

  useEffect(() => {
    if (webglSupported !== true) {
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
  }, [facilityId, latitude, longitude, name, webglSupported])

  if (webglSupported === false) {
    return (
      <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
        Map location unavailable
      </p>
    )
  }

  if (!facilitiesUrl) {
    return (
      <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
        Preparing map&hellip;
      </p>
    )
  }

  return (
    <div className="h-[320px] overflow-hidden rounded-xl border border-border shadow-xs">
      <FacilityMap
        basemapUrl={basemapUrl()}
        facilitiesUrl={facilitiesUrl}
        focusCenter={{ latitude, longitude, zoom: 15 }}
        selectedFacilityId={facilityId}
      />
    </div>
  )
}
