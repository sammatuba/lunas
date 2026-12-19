import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { Button } from '@/components/ui/button'
import { categoryLabel, categorySlugsOf, FACILITY_CATEGORIES } from '@/utilities/categories'
import { loadFacilityRegistry } from '@/utilities/facilityRegistry'
import {
  buildBreadcrumbJsonLd,
  buildCollectionPageJsonLd,
  facilityCanonicalPath,
  siteUrl,
} from '@/utilities/facilitySeo'
import {
  CANONICAL_REGIONS,
  facilitiesInRegion,
  regionBySlug,
  sortHubFacilities,
} from '@/utilities/regions'

type Args = {
  params: Promise<{ slug: string }>
}

const PREVIEW_LIMIT = 60

export function generateStaticParams(): Array<{ slug: string }> {
  return CANONICAL_REGIONS.map((region) => ({ slug: region.slug }))
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { slug } = await params
  const region = regionBySlug(slug)
  if (!region) return {}
  const registry = await loadFacilityRegistry()
  const count = facilitiesInRegion(registry.facilities, region).length
  return {
    title: `Health facilities in ${region.label}`,
    description: `Directory of ${count.toLocaleString('en-PH')} recorded hospitals, animal bite centers, and PhilHealth-accredited health facilities in ${region.label}, sourced from official DOH NHFR and PhilHealth lists.`,
    alternates: {
      canonical: `/regions/${encodeURIComponent(region.slug)}`,
    },
  }
}

export default async function RegionHubPage({ params }: Args) {
  const { slug } = await params
  const region = regionBySlug(slug)
  if (!region) {
    notFound()
  }

  const registry = await loadFacilityRegistry()
  const matched = facilitiesInRegion(registry.facilities, region)
  const sorted = sortHubFacilities(matched)
  const preview = sorted.slice(0, PREVIEW_LIMIT)
  const withCoords = matched.filter((f) => f.latitude !== null && f.longitude !== null).length

  const provinceCounts = new Map<string, number>()
  const categoryCounts = new Map<string, number>()
  for (const facility of matched) {
    if (facility.province) {
      provinceCounts.set(facility.province, (provinceCounts.get(facility.province) ?? 0) + 1)
    }
    for (const catSlug of categorySlugsOf(facility)) {
      categoryCounts.set(catSlug, (categoryCounts.get(catSlug) ?? 0) + 1)
    }
  }

  const provinces = [...provinceCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)

  const categories = FACILITY_CATEGORIES.map((category) => ({
    category,
    count: categoryCounts.get(category.slug) ?? 0,
  }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count)

  const base = siteUrl()
  const pagePath = `/regions/${encodeURIComponent(region.slug)}`
  const pageTitle = `Health facilities in ${region.label}`
  const pageDescription = `${matched.length.toLocaleString('en-PH')} recorded Philippine health facilities in ${region.label} across ${categories.length} care categories.`

  return (
    <main className="pb-24">
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'Regions', path: '/regions' },
            { name: region.shortLabel, path: pagePath },
          ],
          base,
        )}
      />
      <JsonLd
        data={buildCollectionPageJsonLd({
          title: pageTitle,
          description: pageDescription,
          path: pagePath,
          facilities: preview,
          totalCount: matched.length,
          baseUrl: base,
        })}
      />

      <section className="border-b border-border/60 bg-primary/5 dark:bg-primary/10">
        <div className="container pb-10 pt-8">
          <nav aria-label="Breadcrumb" className="mb-4">
            <Button asChild size="sm" variant="ghost">
              <a href="/regions">
                <ArrowLeft aria-hidden="true" />
                All regions
              </a>
            </Button>
          </nav>
          <div className="max-w-3xl">
            <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{pageTitle}</h1>
            <p className="mt-3 max-w-prose text-base leading-relaxed text-muted-foreground">
              Official DOH NHFR and PhilHealth records list{' '}
              <strong className="font-semibold text-foreground">
                {matched.length.toLocaleString('en-PH')}
              </strong>{' '}
              facilities in {region.label} ({withCoords.toLocaleString('en-PH')} with map
              coordinates) spanning {provinces.length.toLocaleString('en-PH')} recorded provinces or
              cities and {categories.length} care categories.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button asChild size="sm">
                <a href={`/?region=${encodeURIComponent(region.recordedValues[0])}`}>
                  Explore {region.shortLabel} on map
                  <ArrowRight aria-hidden="true" />
                </a>
              </Button>
              <Button asChild size="sm" variant="outline">
                <a href="/categories">Browse all care categories</a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className="container space-y-12 pt-10">
        <section aria-labelledby="region-categories-heading">
          <h2 className="mb-4 text-xl font-semibold" id="region-categories-heading">
            Care categories in {region.shortLabel}
          </h2>
          <div className="flex flex-wrap gap-2">
            {categories.map(({ category, count }) => (
              <a
                className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-sm shadow-xs transition-colors hover:border-primary/40 hover:bg-accent/40"
                href={`/categories/${encodeURIComponent(category.slug)}`}
                key={category.slug}
              >
                <span className="font-medium">{category.label}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {count.toLocaleString('en-PH')}
                </span>
              </a>
            ))}
          </div>
        </section>

        {provinces.length > 0 ? (
          <section aria-labelledby="region-provinces-heading">
            <h2 className="mb-4 text-xl font-semibold" id="region-provinces-heading">
              Recorded provinces &amp; cities
            </h2>
            <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {provinces.slice(0, 24).map((province) => (
                <div
                  className="flex items-baseline justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm"
                  key={province.name}
                >
                  <dt className="truncate font-medium">{province.name}</dt>
                  <dd className="shrink-0 font-semibold tabular-nums text-muted-foreground">
                    {province.count.toLocaleString('en-PH')}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        <section aria-labelledby="region-facilities-heading">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-semibold" id="region-facilities-heading">
              Recorded facilities in {region.shortLabel}
            </h2>
            <span className="text-sm text-muted-foreground">
              Showing {preview.length.toLocaleString('en-PH')} of{' '}
              {matched.length.toLocaleString('en-PH')}
            </span>
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {preview.map((facility) => {
              const slugs = categorySlugsOf(facility).slice(0, 3)
              return (
                <li
                  className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-card p-4 shadow-xs"
                  key={facility.facilityId}
                >
                  <div>
                    <a
                      className="font-semibold leading-snug text-foreground underline-offset-4 hover:text-primary hover:underline"
                      href={facilityCanonicalPath(facility.facilityId)}
                    >
                      {facility.name}
                    </a>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {[facility.cityMunicipality, facility.province].filter(Boolean).join(', ')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {slugs.map((catSlug) => (
                      <span
                        className="rounded-md bg-primary/10 px-2 py-0.5 font-medium text-primary"
                        key={catSlug}
                      >
                        {categoryLabel(catSlug)}
                      </span>
                    ))}
                    {facility.ownership ? (
                      <span className="rounded-md border border-border px-2 py-0.5 text-muted-foreground">
                        {facility.ownership}
                      </span>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              All listings reflect captured official DOH NHFR and PhilHealth records only.{' '}
              <a className="underline underline-offset-4" href="/about">
                View full data provenance
              </a>
              .
            </span>
          </p>
        </section>
      </div>
    </main>
  )
}
