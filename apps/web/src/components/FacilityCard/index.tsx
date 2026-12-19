'use client'

import { formatDistance, type GeoOrigin } from '@lunas/maps/geo'
import { googleMapsDirectionsUrl, SAKAY_APP_URL } from '@lunas/maps/navigation'
import {
  BedDouble,
  CircleCheck,
  ExternalLink,
  MoreHorizontal,
  Navigation,
  Phone,
  TrainFront,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { categoryLabel, categorySlugsOf } from '@/utilities/categories'

/**
 * The structural subset of a facility record the card renders. Both the full
 * contract record (server pages) and the compact index entry (the discovery
 * client) satisfy it, so one card serves every surface.
 */
export interface FacilityCardFacility {
  facilityId: string
  name: string
  facilityType: string
  categories?: string | null
  ownership?: string | null
  cityMunicipality: string
  province: string
  serviceCapability?: string | null
  bedCapacity?: number | null
  latitude: number | null
  longitude: number | null
  phone?: string | null
}

export interface FacilityCardProps {
  facility: FacilityCardFacility
  /** Present when ranked from the visitor's in-browser location. */
  distanceKm?: number
  isSelected?: boolean
  /** When provided, the card body becomes a selection button (client consumers). */
  onSelect?: (facilityId: string) => void
  /** Show Navigate/Commute/sakay hand-offs (requires recorded coordinates). */
  showNavigation?: boolean
  /** The visitor's in-browser location, included in hand-offs only when given. */
  origin?: GeoOrigin | null
  /** Optional photo/fallback tile (featured cards); rendered beside the body. */
  photo?: React.ReactNode
}

/** Emergency categories keep their warning-state chip wherever they appear. */
const EMERGENCY_CATEGORY_PATTERN = /animal-bite/

export function FacilityCard({
  facility,
  distanceKm,
  isSelected = false,
  onSelect,
  showNavigation = false,
  origin = null,
  photo,
}: FacilityCardProps) {
  const hasCoordinates = facility.latitude !== null && facility.longitude !== null
  const detailHref = `/facilities/${encodeURIComponent(facility.facilityId)}`
  const categorySlugs = categorySlugsOf(facility).slice(0, 3)
  const hiddenCategoryCount = Math.max(0, categorySlugsOf(facility).length - categorySlugs.length)

  const actionButtonClass = 'min-h-9'

  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="font-semibold leading-snug">{facility.name}</span>
        {isSelected ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            <CircleCheck aria-hidden="true" className="size-3.5" />
            Selected
          </span>
        ) : null}
      </span>
      <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {/* Category chips are token states (VISUAL-STANDARD rules 1/8): the
            accent hue for the primary category, the warning state when an
            emergency category (animal bite) is present. */}
        {categorySlugs.map((slug) =>
          EMERGENCY_CATEGORY_PATTERN.test(slug) ? (
            <span
              className="inline-flex items-center rounded-md border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning"
              key={slug}
            >
              {categoryLabel(slug)}
            </span>
          ) : (
            <span
              className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
              key={slug}
            >
              {categoryLabel(slug)}
            </span>
          ),
        )}
        {hiddenCategoryCount > 0 ? (
          <span className="inline-flex items-center rounded-md border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground">
            +{hiddenCategoryCount}
          </span>
        ) : null}
        {facility.ownership ? (
          <span className="inline-flex items-center rounded-md border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground">
            {facility.ownership}
          </span>
        ) : null}
        <span className="text-sm text-muted-foreground">
          {facility.cityMunicipality}, {facility.province}
        </span>
      </span>
      <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {facility.serviceCapability !== null ? (
          <span className="inline-flex items-center rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            {facility.serviceCapability}
          </span>
        ) : null}
        {facility.bedCapacity !== null ? (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <BedDouble aria-hidden="true" className="size-4" />
            {facility.bedCapacity} beds
          </span>
        ) : null}
        {distanceKm !== undefined ? (
          <span className="inline-flex items-center gap-1 font-medium">
            <Navigation aria-hidden="true" className="size-4" />
            {formatDistance(distanceKm)} away
          </span>
        ) : null}
      </span>
    </>
  )

  return (
    <article
      className={`rounded-lg border bg-card shadow-xs transition-[border-color,box-shadow,transform] duration-200 ${
        isSelected
          ? 'border-transparent ring-2 ring-ring ring-offset-2 ring-offset-background'
          : 'border-border hover:-translate-y-0.5 hover:border-input hover:shadow-sm'
      }`}
    >
      {onSelect ? (
        <button
          className="flex w-full items-stretch gap-3 rounded-t-lg px-4 py-4 text-left"
          onClick={() => onSelect(facility.facilityId)}
          type="button"
        >
          {photo}
          <span className="min-w-0 flex-1">{body}</span>
        </button>
      ) : (
        <div className={`flex items-stretch gap-3 px-4 py-4 ${photo ? '' : 'py-4'}`}>
          {photo}
          <div className="min-w-0 flex-1">{body}</div>
        </div>
      )}
      <div className="flex flex-wrap gap-2 px-4 pb-4 pt-1">
        <Button asChild className={actionButtonClass} size="sm">
          {/* Plain anchor: internal navigation is a document load on this
              prerendered site (no client router, no RSC payload fetches). */}
          <a href={detailHref}>View details</a>
        </Button>
        {showNavigation && hasCoordinates ? (
          <>
            <Button asChild className={actionButtonClass} size="sm" variant="outline">
              <a
                href={googleMapsDirectionsUrl({
                  destination: {
                    latitude: facility.latitude ?? 0,
                    longitude: facility.longitude ?? 0,
                  },
                  origin,
                  travelmode: 'driving',
                })}
                rel="noopener noreferrer"
                target="_blank"
              >
                <Navigation aria-hidden="true" />
                Navigate
              </a>
            </Button>
            {facility.phone ? (
              <Button asChild className={actionButtonClass} size="sm" variant="outline">
                <a href={`tel:${facility.phone.replace(/\s+/g, '')}`}>
                  <Phone aria-hidden="true" />
                  Call
                </a>
              </Button>
            ) : null}
            {/* The rarer external hand-offs collapse into an overflow menu:
                one tap for the emergency actions, two for the alternatives. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  aria-label="More actions"
                  className={actionButtonClass}
                  size="sm"
                  variant="ghost"
                >
                  <MoreHorizontal aria-hidden="true" />
                  More
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem asChild>
                  <a
                    href={googleMapsDirectionsUrl({
                      destination: {
                        latitude: facility.latitude ?? 0,
                        longitude: facility.longitude ?? 0,
                      },
                      origin,
                      travelmode: 'transit',
                    })}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <TrainFront aria-hidden="true" />
                    Commute
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={SAKAY_APP_URL} rel="noopener noreferrer" target="_blank">
                    <ExternalLink aria-hidden="true" />
                    Plan on sakay.ph
                  </a>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        ) : null}
      </div>
    </article>
  )
}
