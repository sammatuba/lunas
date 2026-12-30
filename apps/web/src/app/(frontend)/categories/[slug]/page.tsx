import { ArrowLeft, MapPin, ShieldCheck } from 'lucide-react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next/types'
import { DirectorySearchLink } from '@/components/DirectorySearchLink'
import { JsonLd } from '@/components/JsonLd'
import { Button } from '@/components/ui/button'
import { CATEGORY_GROUPS, categorySlugsOf, FACILITY_CATEGORIES } from '@/utilities/categories'
import { loadFacilityRegistry } from '@/utilities/facilityRegistry'
import {
  buildBreadcrumbJsonLd,
  buildCollectionPageJsonLd,
  facilityCanonicalPath,
  siteUrl,
} from '@/utilities/facilitySeo'
import { CANONICAL_REGIONS, regionForRecordedValue, sortHubFacilities } from '@/utilities/regions'

type Args = {
  params: Promise<{ slug: string }>
}

const PREVIEW_LIMIT = 60

export function generateStaticParams(): Array<{ slug: string }> {
  return FACILITY_CATEGORIES.map((category) => ({ slug: category.slug }))
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { slug } = await params
  const category = FACILITY_CATEGORIES.find((entry) => entry.slug === slug)
  if (!category) return {}
  const registry = await loadFacilityRegistry()
  const count = registry.facilities.filter((facility) =>
    categorySlugsOf(facility).includes(category.slug),
  ).length
  const title = `${category.label} facilities in the Philippines`
  const description = `Directory of ${count.toLocaleString('en-PH')} recorded ${category.label.toLowerCase()} facilities across the Philippines from official DOH NHFR and PhilHealth lists, with locations, contacts, and provenance.`
  return {
    title,
    description,
    alternates: {
      canonical: `/categories/${encodeURIComponent(category.slug)}`,
    },
  }
}

export default async function CategoryHubPage({ params }: Args) {
  const { slug } = await params
  const category = FACILITY_CATEGORIES.find((entry) => entry.slug === slug)
  if (!category) {
    notFound()
  }

  const group = CATEGORY_GROUPS.find((entry) => entry.id === category.group)
  const registry = await loadFacilityRegistry()
  const matched = registry.facilities.filter((facility) =>
    categorySlugsOf(facility).includes(category.slug),
  )
  const sorted = sortHubFacilities(matched)
  const preview = sorted.slice(0, PREVIEW_LIMIT)
  const withCoords = matched.filter((f) => f.latitude !== null && f.longitude !== null).length

  // Regional distribution grouped into canonical regions
  const byRegion = new Map<string, number>()
  for (const facility of matched) {
    const canonical = regionForRecordedValue(facility.region)
    if (canonical) {
      byRegion.set(canonical.slug, (byRegion.get(canonical.slug) ?? 0) + 1)
    }
  }
  const regionBreakdown = CANONICAL_REGIONS.map((region) => ({
    region,
    count: byRegion.get(region.slug) ?? 0,
  }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count)

  const base = siteUrl()
  const pagePath = `/categories/${encodeURIComponent(category.slug)}`
  const pageTitle = `${category.label} facilities in the Philippines`
  const pageDescription = `${matched.length.toLocaleString('en-PH')} facilities listed under ${category.label} in the captured official DOH NHFR and PhilHealth records.`

  return (
    <main className="pb-24">
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'Categories', path: '/categories' },
            { name: category.label, path: pagePath },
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
              <a href="/categories">
                <ArrowLeft aria-hidden="true" />
                All categories
              </a>
            </Button>
          </nav>
          <div className="max-w-3xl">
            {group ? (
              <p className="mb-3 inline-flex items-center rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                {group.label}
              </p>
            ) : null}
            <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{pageTitle}</h1>
            <p className="mt-3 max-w-prose text-base leading-relaxed text-muted-foreground">
              Official DOH NHFR and PhilHealth records list{' '}
              <strong className="font-semibold text-foreground">
                {matched.length.toLocaleString('en-PH')}
              </strong>{' '}
              facilities under {category.label} across{' '}
              {regionBreakdown.length.toLocaleString('en-PH')} regions.{' '}
              {withCoords === 0
                ? 'None have recorded map coordinates.'
                : `The registry includes map coordinates for ${withCoords.toLocaleString('en-PH')} of them.`}{' '}
              Contact any facility directly to confirm current services and accreditation before
              traveling.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <DirectorySearchLink filter={{ by: 'category', slug: category.slug }} />
              <Button
                asChild
                className="h-auto min-h-11 whitespace-normal py-2"
                size="sm"
                variant="outline"
              >
                <a href="/mcp-server">Query category &ldquo;{category.slug}&rdquo; via MCP</a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className="container space-y-12 pt-10">
        {regionBreakdown.length > 0 ? (
          <section aria-labelledby="regions-breakdown-heading">
            <h2 className="mb-4 text-xl font-semibold" id="regions-breakdown-heading">
              By Philippine region
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {regionBreakdown.map(({ region, count }) => (
                <a
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm shadow-xs transition-colors hover:border-primary/40 hover:bg-accent/40"
                  href={`/regions/${encodeURIComponent(region.slug)}`}
                  key={region.slug}
                >
                  <span className="flex items-center gap-2 font-medium">
                    <MapPin aria-hidden="true" className="size-4 shrink-0 text-primary" />
                    {region.shortLabel}
                  </span>
                  <span className="font-semibold tabular-nums text-muted-foreground">
                    {count.toLocaleString('en-PH')}
                  </span>
                </a>
              ))}
            </div>
          </section>
        ) : null}

        <section aria-labelledby="facilities-list-heading">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-semibold" id="facilities-list-heading">
              Recorded {category.label.toLowerCase()} facilities
            </h2>
            <span className="text-sm text-muted-foreground">
              Showing {preview.length.toLocaleString('en-PH')} of{' '}
              {matched.length.toLocaleString('en-PH')} (ordered by record completeness)
            </span>
          </div>
          <ul className="grid grid-cols-1 gap-3 wrap-anywhere md:grid-cols-2">
            {preview.map((facility) => (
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
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {facility.ownership ? (
                    <span className="rounded-md border border-border px-2 py-0.5">
                      {facility.ownership}
                    </span>
                  ) : null}
                  {facility.serviceCapability ? (
                    <span className="rounded-md bg-primary/10 px-2 py-0.5 font-medium text-primary">
                      {facility.serviceCapability}
                    </span>
                  ) : null}
                  {facility.phone ? <span>{facility.phone}</span> : null}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              Listings reflect captured official DOH NHFR and PhilHealth records only.{' '}
              <a className="underline underline-offset-4" href="/about">
                Inspect source receipts and SHA-256 provenance
              </a>
              .
            </span>
          </p>
        </section>
      </div>
    </main>
  )
}
