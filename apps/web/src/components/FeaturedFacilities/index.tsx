'use client'

import { Camera } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { FacilityCard } from '@/components/FacilityCard'
import { FacilityPhoto } from '@/components/FacilityPhoto'
import { dailyFeatured, type FeaturedFacility, fetchFeatured } from '@/utilities/discoveryData'

/**
 * The landing's featured section (intent Amendment 4): a deterministic daily
 * rotation of well-documented registry facilities — the "front door" that
 * makes the site feel alive without a wall of cards, with Google Places
 * photos when a key is configured and designed fallback tiles when not.
 */
export function FeaturedFacilities() {
  const [featured, setFeatured] = useState<FeaturedFacility[] | null>(null)

  useEffect(() => {
    let cancelled = false
    void fetchFeatured()
      .then((pool) => {
        if (!cancelled) {
          setFeatured(dailyFeatured(pool.facilities))
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFeatured([])
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section aria-labelledby="featured-heading" className="mt-12">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-semibold" id="featured-heading">
          Featured facilities
        </h2>
        <p className="text-xs text-muted-foreground">
          A rotating pick of well-documented registry entries
        </p>
      </div>
      {featured === null ? (
        <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              className="h-40 animate-pulse rounded-lg border border-border bg-muted/40"
              key={index}
            />
          ))}
        </div>
      ) : featured.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-card p-4 text-sm text-muted-foreground">
          Featured facilities are unavailable right now — every facility remains searchable below.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {featured.map((facility) => (
            <li key={facility.facilityId}>
              <FacilityCard
                facility={facility}
                photo={
                  <FacilityPhoto
                    cityMunicipality={facility.cityMunicipality}
                    className="h-24 w-full sm:h-20 sm:w-auto sm:self-stretch"
                    facilityId={facility.facilityId}
                    name={facility.name}
                  />
                }
                showNavigation={false}
              />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Camera aria-hidden="true" className="size-3.5" />
        Photos, when shown, come from Google at run time and are never stored by this site.
      </p>
    </section>
  )
}
