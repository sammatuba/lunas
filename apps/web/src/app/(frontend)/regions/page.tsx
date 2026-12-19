import { ArrowRight, MapPin } from 'lucide-react'
import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { Button } from '@/components/ui/button'
import { loadFacilityRegistry } from '@/utilities/facilityRegistry'
import { buildBreadcrumbJsonLd, siteUrl } from '@/utilities/facilitySeo'
import { CANONICAL_REGIONS, facilitiesInRegion } from '@/utilities/regions'

export default async function RegionsIndexPage() {
  const registry = await loadFacilityRegistry()
  const base = siteUrl()

  const summaries = CANONICAL_REGIONS.map((region) => {
    const rows = facilitiesInRegion(registry.facilities, region)
    const withCoordinates = rows.filter((f) => f.latitude !== null && f.longitude !== null).length
    return {
      region,
      total: rows.length,
      withCoordinates,
    }
  }).filter((entry) => entry.total > 0)

  return (
    <main className="pb-24">
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'Regions', path: '/regions' },
          ],
          base,
        )}
      />

      <section className="border-b border-border/60 bg-primary/5 dark:bg-primary/10">
        <div className="container pb-10 pt-12">
          <div className="max-w-3xl">
            <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <MapPin aria-hidden="true" className="size-3.5" />
              Nationwide coverage ({summaries.length} regions)
            </p>
            <h1 className="text-4xl font-semibold tracking-tight">
              Philippine health facilities by region
            </h1>
            <p className="mt-4 max-w-prose text-lg leading-relaxed text-muted-foreground">
              Explore hospitals, animal bite treatment centers, dialysis units, maternity clinics,
              and primary care facilities grouped by canonical Philippine region from official DOH
              NHFR and PhilHealth records.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild size="sm">
                <a href="/">
                  Search interactively on map
                  <ArrowRight aria-hidden="true" />
                </a>
              </Button>
              <Button asChild size="sm" variant="outline">
                <a href="/categories">Browse by care category</a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className="container pt-10">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {summaries.map(({ region, total, withCoordinates }) => (
            <a
              className="group flex flex-col justify-between gap-3 rounded-lg border border-border bg-card p-5 shadow-xs transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              href={`/regions/${encodeURIComponent(region.slug)}`}
              key={region.slug}
            >
              <div>
                <h2 className="font-semibold group-hover:text-primary">{region.label}</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {withCoordinates.toLocaleString('en-PH')} with map coordinates
                </p>
              </div>
              <div className="flex items-center justify-between text-sm font-semibold tabular-nums text-muted-foreground">
                <span>{total.toLocaleString('en-PH')} facilities</span>
                <ArrowRight
                  aria-hidden="true"
                  className="size-4 transition-transform group-hover:translate-x-0.5"
                />
              </div>
            </a>
          ))}
        </div>
      </div>
    </main>
  )
}

export function generateMetadata(): Metadata {
  return {
    title: 'Philippine regions',
    description:
      'Browse official DOH NHFR hospitals, animal bite centers, and PhilHealth-accredited facilities across all 17 Philippine regions on Lunas.',
    alternates: {
      canonical: '/regions',
    },
  }
}
