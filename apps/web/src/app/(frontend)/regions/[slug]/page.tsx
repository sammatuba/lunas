import { careNeed, MAIN_NEEDS } from '@lunas/care-guides'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next/types'
import { FacilityCard } from '@/components/FacilityCard'
import { JsonLd } from '@/components/JsonLd'
import { NeedTile } from '@/components/NeedTile'
import { PageHead } from '@/components/PageHead'
import { T } from '@/components/T'
import { categorySlugsOf } from '@/utilities/categories'
import { loadFacilityRegistry } from '@/utilities/facilityRegistry'
import { buildBreadcrumbJsonLd, buildCollectionPageJsonLd, siteUrl } from '@/utilities/facilitySeo'
import { buildPlaces } from '@/utilities/places'
import {
  CANONICAL_REGIONS,
  facilitiesInRegion,
  regionBySlug,
  sortHubFacilities,
} from '@/utilities/regions'

type Args = {
  params: Promise<{ slug: string }>
}

const PREVIEW_LIMIT = 24
const CITY_LIMIT = 40

export function generateStaticParams(): Array<{ slug: string }> {
  return CANONICAL_REGIONS.map((region) => ({ slug: region.slug }))
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const region = regionBySlug((await params).slug)
  if (!region) return {}
  const { facilities } = await loadFacilityRegistry()
  const count = facilitiesInRegion(facilities, region).length
  return {
    title: `Hospitals and clinics in ${region.label}`,
    description: `${count.toLocaleString('en-PH')} hospitals, animal bite centers, birthing homes and clinics in ${region.label}, from official DOH and PhilHealth records, with phone numbers and addresses.`,
    alternates: {
      canonical: `/regions/${encodeURIComponent(region.slug)}`,
    },
  }
}

export default async function RegionHubPage({ params }: Args) {
  const region = regionBySlug((await params).slug)
  if (!region) notFound()

  const { facilities } = await loadFacilityRegistry()
  const matched = facilitiesInRegion(facilities, region)
  const preview = sortHubFacilities(matched).slice(0, PREVIEW_LIMIT)
  const available = new Set(matched.flatMap((facility) => categorySlugsOf(facility)))
  // Place ids are unique across the whole registry, so read all of it.
  const { places } = buildPlaces(facilities)
  const inside = new Set(
    places.flatMap((place) => (place.wider === region.slug ? [place.id] : [])),
  ).add(region.slug)
  const cities = places
    .filter((place) => place.kind === 'city' && place.wider && inside.has(place.wider))
    .slice(0, CITY_LIMIT)
  const count = matched.length.toLocaleString('en-PH')
  const path = `/regions/${encodeURIComponent(region.slug)}`

  return (
    <main className="pb-16">
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'Regions', path: '/regions' },
            { name: region.shortLabel, path },
          ],
          siteUrl(),
        )}
      />
      <JsonLd
        data={buildCollectionPageJsonLd({
          title: `Hospitals and clinics in ${region.label}`,
          description: `${count} health facilities in ${region.label} in official DOH and PhilHealth records.`,
          path,
          facilities: preview,
          totalCount: matched.length,
          baseUrl: siteUrl(),
        })}
      />
      <PageHead
        back={{ href: '/regions', label: <T en="All regions" fil="Lahat ng rehiyon" /> }}
        sign="hospital"
        title={region.label}
      >
        <T en={`${count} hospitals and clinics.`} fil={`${count} ospital at clinic.`} />
      </PageHead>

      <div className="container pt-6">
        <section aria-labelledby="needs-heading">
          <h2 className="mb-3 text-2xl" id="needs-heading">
            <T en="Tap what you need" fil="Pindutin ang kailangan mo" />
          </h2>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {MAIN_NEEDS.filter((slug) => available.has(slug)).map((slug) => {
              const need = careNeed(slug)
              return need ? (
                <li key={slug}>
                  <NeedTile href={`/?category=${slug}&place=${region.slug}`} need={need} />
                </li>
              ) : null
            })}
          </ul>
        </section>

        <section aria-labelledby="cities-heading" className="mt-10" data-requires-js="">
          <h2 className="mb-3 text-2xl" id="cities-heading">
            <T en="Or choose a city or town" fil="O pumili ng lungsod o bayan" />
          </h2>
          <ul className="flex flex-wrap gap-2">
            {cities.map((city) => (
              <li key={city.id}>
                <a
                  className="inline-flex min-h-11 items-center rounded-full border border-input bg-card px-4 font-bold hover:border-primary hover:text-primary"
                  href={`/?place=${city.id}`}
                >
                  {city.name}
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="list-heading" className="mt-10">
          <h2 className="mb-3 text-2xl" id="list-heading">
            <T
              en={`${preview.length} of the ${count} places`}
              fil={`${preview.length} sa ${count} na lugar`}
            />
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {preview.map((facility) => (
              <li key={facility.facilityId}>
                <FacilityCard facility={facility} />
              </li>
            ))}
          </ul>
          <p className="mt-5 max-w-prose text-muted-foreground">
            <T
              en="From the official lists of DOH and PhilHealth. Call before you go."
              fil="Mula sa opisyal na listahan ng DOH at PhilHealth. Tumawag muna bago pumunta."
            />{' '}
            <a className="font-bold underline underline-offset-4" href="/about">
              <T en="Where the data comes from" fil="Saan galing ang datos" />
            </a>
          </p>
        </section>
      </div>
    </main>
  )
}
