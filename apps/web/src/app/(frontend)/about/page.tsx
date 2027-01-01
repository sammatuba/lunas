import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { PageHead } from '@/components/PageHead'
import { T } from '@/components/T'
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
      <PageHead title={<T en="Where our data comes from" fil="Saan galing ang datos" />}>
        <T
          en="From two official lists: the health facility registry of the Department of Health, and PhilHealth’s list of accredited facilities. We copy them. We do not add guesses."
          fil="Mula sa dalawang opisyal na listahan: ang registry ng Department of Health at ang listahan ng PhilHealth ng mga accredited na pagamutan. Kinokopya namin ang mga ito. Hindi kami nanghuhula."
        />
      </PageHead>

      <div className="container pt-10" lang="en">
        <section aria-labelledby="policy-heading" className="mb-12 max-w-3xl">
          <h2 className="mb-3 text-2xl" id="policy-heading">
            How we check the records
          </h2>
          <ul className="list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground marker:text-primary">
            <li>
              We check file hashes against capture receipts and count rejected rows. A failed check
              or conflicting duplicate stops the build.
            </li>
            <li>
              When both registries list a facility, DOH takes priority. PhilHealth fills gaps. You
              can see conflicting values side by side.
            </li>
            <li>
              We restore missing letters in names such as Parañaque. We never infer hours,
              affiliations or accessibility. We label our own descriptions separately.
            </li>
            <li>
              The{' '}
              <a className="underline underline-offset-4" href="/benefits">
                benefit guides
              </a>{' '}
              are ours. We wrote them from PhilHealth circulars and Philippine laws. Each guide
              links to its sources and shows the day we last checked them.
            </li>
          </ul>
        </section>

        <section aria-labelledby="counts-heading" className="mb-12">
          <h2 className="mb-3 text-2xl" id="counts-heading">
            Current registry snapshot
          </h2>
          {provenance.builtAt ? (
            <p className="mb-4 text-muted-foreground">
              Directory built {formatDate(provenance.builtAt)} (UTC).
            </p>
          ) : null}
          {provenance.rowCounts ? (
            <dl className="grid gap-x-6 gap-y-2 rounded-xl border border-border bg-card p-5 sm:grid-cols-2">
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
            <p className="text-muted-foreground">Registry artifacts have not been built yet.</p>
          )}
        </section>

        <section aria-labelledby="sources-heading">
          <h2 className="mb-3 text-2xl" id="sources-heading">
            Captured sources
          </h2>
          {provenance.sources.length === 0 ? (
            <p className="text-muted-foreground">No sources recorded in the manifest yet.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {provenance.sources.map((source) => (
                <li className="rounded-lg border border-border bg-card p-5" key={source.sourceId}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h3 className="text-lg">{SOURCE_LABELS[source.sourceId] ?? source.sourceId}</h3>
                    <span className="font-mono text-xs text-muted-foreground">
                      {source.sourceId}
                    </span>
                  </div>
                  <dl className="mt-3 grid gap-x-4 gap-y-2 [&_dd]:min-w-0 [&_dd]:break-words">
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
                      <dt className="text-muted-foreground">Reuse</dt>
                      <dd className="max-w-prose leading-relaxed">
                        {source.license ?? 'Not recorded'}
                      </dd>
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
                        <dd className="max-w-prose leading-relaxed text-muted-foreground">
                          {source.notes}
                        </dd>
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
      'Check the DOH and PhilHealth sources, dates, reuse notes, file hashes and counts behind Lunas.',
    alternates: {
      canonical: '/about',
    },
  }
}
