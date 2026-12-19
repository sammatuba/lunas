import { ArrowRight, Layers, MapPin, Terminal } from 'lucide-react'
import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { Button } from '@/components/ui/button'
import { CATEGORY_GROUPS, FACILITY_CATEGORIES } from '@/utilities/categories'
import { buildBreadcrumbJsonLd, siteUrl } from '@/utilities/facilitySeo'
import { loadRegistrySummary } from '@/utilities/registrySummary'

export default function CategoriesIndexPage() {
  const summary = loadRegistrySummary()
  const countBySlug = new Map<string, number>()
  for (const group of summary?.groups ?? []) {
    for (const cat of group.categories) {
      countBySlug.set(cat.slug, cat.count)
    }
  }
  const base = siteUrl()

  return (
    <main className="pb-24">
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'Categories', path: '/categories' },
          ],
          base,
        )}
      />

      <section className="border-b border-border/60 bg-primary/5 dark:bg-primary/10">
        <div className="container pb-10 pt-12">
          <div className="max-w-3xl">
            <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Layers aria-hidden="true" className="size-3.5" />
              {FACILITY_CATEGORIES.length} official care categories
            </p>
            <h1 className="text-4xl font-semibold tracking-tight">
              Browse Philippine health facilities by care category
            </h1>
            <p className="mt-4 max-w-prose text-lg leading-relaxed text-muted-foreground">
              Every category below mirrors official DOH National Health Facility Registry (NHFR)
              classifications and PhilHealth accredited-facility lists. One facility may appear in
              several categories when recorded on multiple lists.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild size="sm">
                <a href="/">
                  Open interactive map &amp; search
                  <ArrowRight aria-hidden="true" />
                </a>
              </Button>
              <Button asChild size="sm" variant="outline">
                <a href="/regions">
                  <MapPin aria-hidden="true" />
                  Browse by region
                </a>
              </Button>
              <Button asChild size="sm" variant="outline">
                <a href="/mcp-server">
                  <Terminal aria-hidden="true" />
                  Query via MCP
                </a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className="container space-y-12 pt-10">
        {CATEGORY_GROUPS.map((group) => {
          const items = FACILITY_CATEGORIES.filter((cat) => cat.group === group.id)
          const groupCount = summary?.groups.find((entry) => entry.slug === group.id)?.count ?? 0
          return (
            <section aria-labelledby={`group-${group.id}`} key={group.id}>
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-2xl font-semibold tracking-tight" id={`group-${group.id}`}>
                    {group.label}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">{group.description}</p>
                </div>
                {groupCount > 0 ? (
                  <span className="text-sm font-medium tabular-nums text-muted-foreground">
                    {groupCount.toLocaleString('en-PH')} facilities
                  </span>
                ) : null}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((category) => {
                  const count = countBySlug.get(category.slug) ?? 0
                  return (
                    <a
                      className="group flex items-center justify-between gap-4 rounded-lg border border-border bg-card p-4 shadow-xs transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                      href={`/categories/${encodeURIComponent(category.slug)}`}
                      key={category.slug}
                    >
                      <div>
                        <span className="font-semibold group-hover:text-primary">
                          {category.label}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          Slug: <code className="font-mono">{category.slug}</code>
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums text-muted-foreground">
                        {count.toLocaleString('en-PH')}
                        <ArrowRight
                          aria-hidden="true"
                          className="size-4 transition-transform group-hover:translate-x-0.5"
                        />
                      </span>
                    </a>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </main>
  )
}

export function generateMetadata(): Metadata {
  return {
    title: 'Care categories',
    description:
      'Browse all 26 Philippine health facility categories in Lunas — hospitals, animal bite treatment centers, dialysis, maternity, TB-DOTS, YAKAP, GAMOT, laboratories, and more.',
    alternates: {
      canonical: '/categories',
    },
  }
}
