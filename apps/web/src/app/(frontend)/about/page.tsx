import { ShieldCheck } from 'lucide-react'
import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { loadRegistryProvenance } from '@/utilities/facilityRegistry'
import { buildDatasetJsonLd, siteUrl } from '@/utilities/facilitySeo'

// Fully static (Amendment 4): provenance only changes when the data lane
// rebuilds, which is exactly when the site is rebuilt and redeployed.
// SOURCE_LABELS gains the PhilHealth entry (source ids come from the
// manifest; this map keeps them human-readable).

function formatDate(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp)
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp
  }
  return new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'UTC' }).format(parsed)
}

const SOURCE_LABELS: Record<string, string> = {
  'nhfr-animal-bite-center': 'Animal bite centers (name-variant keyword filter)',
  'nhfr-abtc': 'Animal bite treatment centers (facility-type filter)',
  'nhfr-hospital': 'Hospitals (nationwide hospital layer)',
  'philhealth-accredited': 'PhilHealth accredited facilities (26 list PDFs)',
}

const ROW_COUNT_LABELS: Array<{ key: string; label: string }> = [
  { key: 'input', label: 'Rows read from captured sources' },
  { key: 'equivalentDuplicates', label: 'Equivalent duplicate rows collapsed' },
  { key: 'merged', label: 'DOH and PhilHealth records merged' },
  { key: 'rejected', label: 'Rows rejected (missing fields or out-of-range coordinates)' },
  { key: 'unmapped', label: 'Rows published without coordinates' },
  { key: 'published', label: 'Facilities published to the directory' },
]

export default async function AboutPage() {
  const provenance = await loadRegistryProvenance()
  const rowCounts = provenance.rowCounts ?? {}

  return (
    <main className="pb-24">
      {/* Dataset markup (Amendment 5): the registry as a citable, provenance-
          backed dataset for Dataset Search and answer engines. */}
      <JsonLd data={buildDatasetJsonLd(provenance, siteUrl())} />
      <section className="border-b border-border/60 bg-primary/5 dark:bg-primary/10">
        <div className="container pb-8 pt-12">
          <div className="max-w-3xl">
            <h1 className="text-4xl font-semibold tracking-tight">Where our data comes from</h1>
            <p className="mt-4 max-w-prose text-lg leading-relaxed text-muted-foreground">
              Every facility here mirrors official records: the Department of Health&rsquo;s
              National Health Facility Registry (NHFR) and PhilHealth&rsquo;s accredited-facility
              lists. For each source, this page shows when we captured it, under what license, and
              its content hash, so anyone can re-check it.
            </p>
          </div>
        </div>
      </section>

      <div className="container pt-10">
        <section aria-labelledby="policy-heading" className="mb-12 max-w-3xl">
          <h2 className="mb-3 text-xl font-semibold" id="policy-heading">
            What we publish, and what we never publish
          </h2>
          <ul className="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
            <li className="flex items-start gap-2">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>
                Facility facts are exactly what the registries record. We never add claims they do
                not make: no operating hours, affiliations, or accessibility attributes. One repair:
                DOH&rsquo;s export lost the letter &Ntilde;, and we restore it in the words that had
                it, such as Para&ntilde;aque.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>
                Published files are hash-verified against each source&rsquo;s capture receipt; a
                provenance or quality failure blocks publication.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>
                Invalid rows are counted and reported, never silently dropped; conflicting
                duplicates stop the build.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>
                Where DOH and PhilHealth record the same facility, DOH values lead, PhilHealth fills
                the blanks, and differing values are shown side by side.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>
                Site-provided descriptions are labeled as such and never part of the registry
                record.
              </span>
            </li>
          </ul>
        </section>

        <section aria-labelledby="counts-heading" className="mb-12">
          <h2 className="mb-3 text-xl font-semibold" id="counts-heading">
            Current registry snapshot
          </h2>
          {provenance.builtAt ? (
            <p className="mb-4 text-sm text-muted-foreground">
              Artifacts built {formatDate(provenance.builtAt)} (UTC).
            </p>
          ) : null}
          {provenance.rowCounts ? (
            <dl className="grid gap-x-6 gap-y-2 rounded-lg border border-border bg-card p-5 text-sm shadow-xs sm:grid-cols-2">
              {ROW_COUNT_LABELS.map((entry) => {
                const value =
                  entry.key in rowCounts
                    ? Number(rowCounts[entry.key as keyof typeof rowCounts])
                    : null
                if (value === null || Number.isNaN(value)) {
                  return null
                }
                return (
                  <div className="flex items-baseline justify-between gap-4" key={entry.key}>
                    <dt className="text-muted-foreground">{entry.label}</dt>
                    <dd className="font-semibold tabular-nums">{value.toLocaleString('en-PH')}</dd>
                  </div>
                )
              })}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              Registry artifacts have not been built yet.
            </p>
          )}
        </section>

        <section aria-labelledby="sources-heading">
          <h2 className="mb-3 text-xl font-semibold" id="sources-heading">
            Captured sources
          </h2>
          {provenance.sources.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No sources recorded in the manifest yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-4">
              {provenance.sources.map((source) => (
                <li
                  className="rounded-lg border border-border bg-card p-5 shadow-xs"
                  key={source.sourceId}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h3 className="font-semibold">
                      {SOURCE_LABELS[source.sourceId] ?? source.sourceId}
                    </h3>
                    <span className="font-mono text-xs text-muted-foreground">
                      {source.sourceId}
                    </span>
                  </div>
                  <dl className="mt-3 grid gap-x-4 gap-y-2 text-sm [&_dd]:min-w-0 [&_dd]:break-words">
                    <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                      <dt className="text-muted-foreground">Source</dt>
                      <dd>
                        {source.sourceUrl ? (
                          <a
                            className="font-medium text-primary underline underline-offset-4 hover:no-underline"
                            href={source.sourceUrl}
                            rel="nofollow noreferrer"
                            target="_blank"
                          >
                            {source.sourceUrl}
                          </a>
                        ) : (
                          'Not recorded'
                        )}
                      </dd>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                      <dt className="text-muted-foreground">Captured</dt>
                      <dd>
                        {source.retrievedAt
                          ? `${formatDate(source.retrievedAt)} (UTC)`
                          : 'Not recorded'}
                      </dd>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                      <dt className="text-muted-foreground">License</dt>
                      <dd>{source.license ?? 'Not recorded'}</dd>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                      <dt className="text-muted-foreground">SHA-256 (capture)</dt>
                      <dd className="break-all font-mono text-xs">
                        {source.sha256 ?? 'Not recorded'}
                      </dd>
                    </div>
                    {source.notes ? (
                      <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                        <dt className="text-muted-foreground">Capture notes</dt>
                        <dd className="text-muted-foreground">{source.notes}</dd>
                      </div>
                    ) : null}
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  )
}

export function generateMetadata(): Metadata {
  return {
    title: 'Data provenance',
    description:
      'Full provenance for the Lunas Philippine health facility registry: captured official DOH and PhilHealth sources, retrieval dates, licenses, content hashes, and quality counts.',
    alternates: {
      canonical: '/about',
    },
  }
}
