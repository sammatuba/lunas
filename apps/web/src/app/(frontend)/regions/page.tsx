import { ChevronRight } from 'lucide-react'
import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { PageHead } from '@/components/PageHead'
import { T } from '@/components/T'
import { loadFacilityRegistry } from '@/utilities/facilityRegistry'
import { buildBreadcrumbJsonLd, siteUrl } from '@/utilities/facilitySeo'
import { canonicalRegionCounts } from '@/utilities/regions'

export default async function RegionsIndexPage() {
  const { facilities } = await loadFacilityRegistry()
  return (
    <main className="pb-16">
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'Regions', path: '/regions' },
          ],
          siteUrl(),
        )}
      />
      <PageHead sign="hospital" title={<T en="Choose your region" fil="Piliin ang rehiyon mo" />} />
      <div className="container pt-6">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {canonicalRegionCounts(facilities.map((row) => ({ region: row.region, count: 1 }))).map(
            ({ region, count }) => (
              <li key={region.slug}>
                <a
                  className="flex h-full min-h-20 items-center gap-3 rounded-xl border border-border bg-card p-4 hover:border-primary"
                  href={`/regions/${encodeURIComponent(region.slug)}`}
                >
                  <span className="flex-1">
                    <span className="block text-xl font-bold">{region.label}</span>
                    <span className="text-muted-foreground">
                      <T
                        en={`${count.toLocaleString('en-PH')} hospitals and clinics`}
                        fil={`${count.toLocaleString('en-PH')} ospital at clinic`}
                      />
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-primary" />
                </a>
              </li>
            ),
          )}
        </ul>
      </div>
    </main>
  )
}

export function generateMetadata(): Metadata {
  return {
    title: 'Hospitals and clinics by region',
    description:
      'Find hospitals, animal bite centers, birthing homes, dialysis and free check-up clinics in each of the 17 regions of the Philippines, from DOH and PhilHealth records.',
    alternates: {
      canonical: '/regions',
    },
  }
}
