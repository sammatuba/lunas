import { careGuide, careNeed } from '@lunas/care-guides'
import { ChevronRight, MapPin } from 'lucide-react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next/types'
import { FacilityCard } from '@/components/FacilityCard'
import { GuideCard } from '@/components/GuideCard'
import { JsonLd } from '@/components/JsonLd'
import { PageHead } from '@/components/PageHead'
import { T } from '@/components/T'
import { categorySlugsOf, FACILITY_CATEGORIES } from '@/utilities/categories'
import { loadFacilityRegistry } from '@/utilities/facilityRegistry'
import { buildBreadcrumbJsonLd, buildCollectionPageJsonLd, siteUrl } from '@/utilities/facilitySeo'
import { buildPlaces } from '@/utilities/places'
import { CANONICAL_REGIONS, sortHubFacilities } from '@/utilities/regions'

type Args = {
  params: Promise<{ slug: string }>
}

const PREVIEW_LIMIT = 24

export function generateStaticParams(): Array<{ slug: string }> {
  return FACILITY_CATEGORIES.map((category) => ({ slug: category.slug }))
}

async function facilitiesFor(slug: string) {
  const { facilities } = await loadFacilityRegistry()
  return facilities.filter((facility) => categorySlugsOf(facility).includes(slug))
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const need = careNeed((await params).slug)
  if (!need) return {}
  const count = (await facilitiesFor(need.slug)).length
  return {
    title: `${need.places.en} in the Philippines`,
    description: `${count.toLocaleString('en-PH')} places listed for ${need.name.en.toLowerCase()} (${need.name.fil.toLowerCase()}) in official DOH and PhilHealth records, with phone numbers and addresses.`,
    alternates: {
      canonical: `/categories/${encodeURIComponent(need.slug)}`,
    },
  }
}

export default async function CategoryHubPage({ params }: Args) {
  const need = careNeed((await params).slug)
  if (!need) notFound()

  const matched = await facilitiesFor(need.slug)
  const preview = sortHubFacilities(matched).slice(0, PREVIEW_LIMIT)
  // Count what each link opens: the search also finds the provinces that
  // PhilHealth files under a neighbouring region.
  const { facilities } = await loadFacilityRegistry()
  const { rowsByPlace } = buildPlaces(facilities)
  const offers = new Set(matched)
  const regions = CANONICAL_REGIONS.flatMap((region) => {
    const rows = rowsByPlace.get(region.slug) ?? []
    const inRegion = rows.filter((row) => offers.has(facilities[row]!)).length
    return inRegion > 0 ? [{ region, count: inRegion }] : []
  })
  const guide = careGuide(need.guide)
  const count = matched.length.toLocaleString('en-PH')
  const path = `/categories/${encodeURIComponent(need.slug)}`
  const title = `${need.places.en} in the Philippines`

  return (
    <main className="pb-16">
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'All kinds of care', path: '/categories' },
            { name: need.places.en, path },
          ],
          siteUrl(),
        )}
      />
      <JsonLd
        data={buildCollectionPageJsonLd({
          title,
          description: `${count} places listed for ${need.name.en.toLowerCase()} in official DOH and PhilHealth records.`,
          path,
          facilities: preview,
          totalCount: matched.length,
          baseUrl: siteUrl(),
        })}
      />
      <PageHead
        back={{ href: '/categories', label: <T en="All kinds of care" fil="Lahat ng serbisyo" /> }}
        hue={need.hue}
        sign={need.sign}
        title={<T {...need.places} />}
      >
        <T
          en={`${need.hint.en}. ${count} places in the Philippines.`}
          fil={`${need.hint.fil}. ${count} lugar sa buong Pilipinas.`}
        />
      </PageHead>

      <div className="container pt-5" data-hue={need.hue}>
        <div className="grid max-w-3xl gap-3">
          <a
            className="flex min-h-16 items-center gap-3 rounded-xl bg-primary px-4 text-xl font-bold text-primary-foreground hover:bg-primary/90"
            data-requires-js=""
            href={`/?category=${need.slug}`}
          >
            <MapPin aria-hidden="true" className="size-7 shrink-0" />
            <span className="flex-1">
              <T en="Find one near me" fil="Maghanap ng malapit sa akin" />
            </span>
            <ChevronRight aria-hidden="true" className="size-6 shrink-0" />
          </a>
          {guide ? <GuideCard guide={guide} /> : null}
        </div>

        <section aria-labelledby="regions-heading" className="mt-8" data-requires-js="">
          <h2 className="mb-3 text-2xl" id="regions-heading">
            <T en="Or choose a region" fil="O pumili ng rehiyon" />
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {regions.map(({ region, count: inRegion }) => (
              <li key={region.slug}>
                <a
                  className="flex min-h-13 items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2 hover:border-need"
                  href={`/?category=${need.slug}&place=${region.slug}`}
                >
                  <span className="font-bold">{region.label}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {inRegion.toLocaleString('en-PH')}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="list-heading" className="mt-10">
          <h2 className="mb-3 text-2xl" id="list-heading">
            {matched.length > PREVIEW_LIMIT ? (
              <T
                en={`${preview.length} of the ${count} places`}
                fil={`${preview.length} sa ${count} na lugar`}
              />
            ) : (
              <T en={`All ${count} places`} fil={`Lahat ng ${count} lugar`} />
            )}
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {preview.map((facility) => (
              <li key={facility.facilityId}>
                <FacilityCard facility={facility} need={need.slug} />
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
