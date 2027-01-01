import { careNeed, facilityPhones } from '@lunas/care-guides'
import { formatDistance } from '@lunas/maps/geo'
import { ChevronRight, MapPin, Navigation, Phone } from 'lucide-react'
import { Pictogram } from '@/components/Pictogram'
import { T } from '@/components/T'
import { categorySlugsOf } from '@/utilities/categories'
import { directionsUrl } from '@/utilities/directions'

/** The part of a facility record a card shows. Registry pages and search
 * results both have it, so one card serves every list. */
export interface FacilityCardFacility {
  facilityId: string
  name: string
  facilityType: string
  categories?: string | null
  categoriesResolved?: string | null
  ownership?: string | null
  address?: string | null
  cityMunicipality: string
  province: string
  serviceCapability?: string | null
  bedCapacity?: number | null
  latitude: number | null
  longitude: number | null
  phone?: string | null
  altPhone?: string | null
  secondaryRecord?: { phone: string | null } | null
  region?: string | null
}

export interface FacilityCardProps {
  facility: FacilityCardFacility
  /** The category the visitor asked for; it leads the card. */
  need?: string | null
  /** Known only when the visitor shared a location. */
  distanceKm?: number
}

const actionClass =
  'flex min-h-16 flex-col items-center justify-center gap-1 px-1 py-2 text-center font-bold leading-tight hover:bg-accent focus-visible:-outline-offset-2'

const OWNERSHIP = {
  Government: { en: 'Government', fil: 'Gobyerno' },
  Private: { en: 'Private', fil: 'Pribado' },
} as const

export function OwnershipLabel({ value }: { value: string }) {
  return value === 'Government' || value === 'Private' ? <T {...OWNERSHIP[value]} /> : value
}

export function FacilityCard({ facility, need, distanceKm }: FacilityCardProps) {
  const slugs = categorySlugsOf(facility)
  const lead = careNeed(need && slugs.includes(need) ? need : slugs[0])
  const others = slugs.filter((slug) => slug !== lead?.slug)
  const [phone] = facilityPhones(facility)
  const hasLocation = facility.latitude !== null && facility.longitude !== null
  const detailHref = `/facilities/${encodeURIComponent(facility.facilityId)}`
  // "Call" alone means little in a screen reader's list of links.
  const forName = <span className="sr-only">{facility.name}</span>
  const place = [facility.address, facility.cityMunicipality, facility.province]
    .filter((part, index, parts) => part && parts.indexOf(part) === index)
    .join(', ')

  return (
    <article
      className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card"
      data-hue={lead?.hue ?? 'blue'}
    >
      <div className="flex items-start gap-3 p-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-need text-white">
          <Pictogram className="size-9" sign={lead?.sign ?? 'hospital'} />
        </span>
        <div className="min-w-0 flex-1 wrap-anywhere">
          <h3 className="text-lg leading-snug">
            <a className="underline-offset-4 hover:underline" href={detailHref}>
              {facility.name}
            </a>
          </h3>
          <p className="mt-1 flex flex-wrap gap-x-1.5 font-bold text-need-ink">
            {lead ? (
              <span>
                <T {...lead.name} />
              </span>
            ) : null}
            {facility.ownership ? (
              <span>
                · <OwnershipLabel value={facility.ownership} />
              </span>
            ) : null}
            {facility.bedCapacity ? (
              <span>
                · {facility.bedCapacity} <T en="beds" fil="kama" />
              </span>
            ) : null}
          </p>
          {distanceKm !== undefined ? (
            <p className="mt-1 flex items-center gap-1.5 font-bold">
              <Navigation aria-hidden="true" className="size-4 shrink-0" />
              <span>
                {formatDistance(distanceKm)} <T en="away" fil="ang layo" />
              </span>
            </p>
          ) : null}
          <p className="mt-1 text-muted-foreground">{place}</p>
          {others.length > 0 ? (
            <p className="mt-1 text-muted-foreground">
              <T en="Also:" fil="Mayroon din:" />{' '}
              {others.slice(0, 3).map((slug, index) => {
                const other = careNeed(slug)
                return other ? (
                  <span key={slug}>
                    {index > 0 ? ', ' : ''}
                    <T {...other.name} />
                  </span>
                ) : null
              })}
              {others.length > 3 ? ` +${others.length - 3}` : ''}
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-auto grid grid-cols-3 divide-x divide-border border-t border-border">
        {phone ? (
          <a className={`${actionClass} text-primary`} href={`tel:${phone.tel}`}>
            <Phone aria-hidden="true" className="size-6" />
            <span>
              <T en="Call" fil="Tawagan" /> {forName}
              {phone.local ? (
                <span className="block text-sm font-normal text-muted-foreground">
                  <T en="No area code listed" fil="Walang nakalistang area code" />
                </span>
              ) : null}
            </span>
          </a>
        ) : (
          <span className={`${actionClass} font-normal text-muted-foreground hover:bg-transparent`}>
            {facility.phone && !/\dE\+/i.test(facility.phone) ? (
              <span className="wrap-anywhere">{facility.phone}</span>
            ) : (
              <T en="No phone listed" fil="Walang numero" />
            )}
          </span>
        )}
        <a
          className={`${actionClass} text-primary`}
          href={directionsUrl(facility)}
          rel="noopener noreferrer"
          target="_blank"
        >
          <MapPin aria-hidden="true" className="size-6" />
          <span>
            {hasLocation ? (
              <T en="Directions" fil="Direksyon" />
            ) : (
              <T en="Find on map" fil="Hanapin sa mapa" />
            )}{' '}
            {forName}
          </span>
        </a>
        <a className={`${actionClass} text-primary`} href={detailHref}>
          <ChevronRight aria-hidden="true" className="size-6" />
          <span>
            <T en="Details" fil="Detalye" /> {forName}
          </span>
        </a>
      </div>
    </article>
  )
}
