import {
  Activity,
  ChevronDown,
  Cross,
  HeartPulse,
  Landmark,
  MapPin,
  ShieldCheck,
  Syringe,
} from 'lucide-react'
import type { Metadata } from 'next/types'
import { FacilityDiscovery } from '@/components/FacilityDiscovery'
import { FeaturedFacilities } from '@/components/FeaturedFacilities'
import { JsonLd } from '@/components/JsonLd'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { FACILITY_CATEGORIES } from '@/utilities/categories'
import { buildWebsiteJsonLd, siteUrl } from '@/utilities/facilitySeo'
import { canonicalRegionCounts } from '@/utilities/regions'
import { loadRegistrySummary } from '@/utilities/registrySummary'

// Authored general guidance about the Philippine hospital level-of-care
// classification. These are NOT per-facility claims; per-facility truth is only
// what the NHFR record states (serviceCapability, bedCapacity, etc.).
const LEVEL_GUIDANCE = [
  {
    description:
      'Provides basic inpatient care: emergency treatment, primary care, and routine services, typically with general medicine wards.',
    icon: Cross,
    title: 'Level 1 — Primary care',
  },
  {
    description:
      'Adds non-departmentalized structured hospital services: ICU, neonatal care, and specialist physicians alongside primary services.',
    icon: Activity,
    title: 'Level 2 — Secondary care',
  },
  {
    description:
      'Fully departmentalized teaching hospitals with specialty and subspecialty care, advanced diagnostics, and intensive care units.',
    icon: HeartPulse,
    title: 'Level 3 — Tertiary care',
  },
] as const

// The landing is fully static (Amendment 4): the shell — hero, counts from
// the loader, guidance — is prerendered at build time; the browser fetches
// the queryable data artifacts (see FacilityDiscovery). Region deep links
// resolve client-side.

const disclosureTriggerClass =
  'group inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'

const chevronClass =
  'size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180'

export default async function LandingPage() {
  const summary = loadRegistrySummary()
  const totals = summary?.totals
  const hasRegistry = (totals?.facilities ?? 0) > 0

  return (
    <main className="pb-24">
      {/* Head start for the registry fetch: the browser pulls the artifact at
          HTML-parse time instead of after hydration. Low priority so it never
          competes with the critical path — and note React 19 replays this
          preload when other pages prefetch the home route, which is what
          makes the logo hand-off back to discovery instant. */}
      <link as="fetch" fetchPriority="low" href="/data/summary.json" rel="preload" />
      <JsonLd data={buildWebsiteJsonLd(siteUrl())} />

      <section className="border-b border-border/60 bg-primary/5 dark:bg-primary/10">
        <div className="container pb-10 pt-12">
          <div className="max-w-3xl">
            <p className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Landmark aria-hidden="true" className="size-3.5" />
              Official DOH registry + PhilHealth accreditation lists
            </p>
            <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-5xl">
              Find the right health facility, anywhere in the Philippines
            </h1>
            <p className="mt-4 max-w-prose text-lg leading-relaxed text-muted-foreground">
              Every hospital in the Department of Health&rsquo;s official registry, plus facilities
              accredited across {FACILITY_CATEGORIES.length} PhilHealth program categories &mdash;
              dialysis, animal bite treatment, TB-DOTS, maternity care, and more. Search by name,
              browse by what you need, or rank the nearest to you.
            </p>

            {hasRegistry ? (
              <dl className="mt-6 grid grid-cols-3 gap-3 sm:max-w-xl">
                <div className="rounded-lg border border-border bg-card px-4 py-3 shadow-xs">
                  <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <HeartPulse aria-hidden="true" className="size-3.5 text-primary" />
                    Facilities
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums">
                    {(totals?.facilities ?? 0).toLocaleString('en-PH')}
                  </dd>
                </div>
                <div className="rounded-lg border border-border bg-card px-4 py-3 shadow-xs">
                  <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Syringe aria-hidden="true" className="size-3.5 text-primary" />
                    Categories
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums">
                    {(totals?.categories ?? 0).toLocaleString('en-PH')}
                  </dd>
                </div>
                <div className="rounded-lg border border-border bg-card px-4 py-3 shadow-xs">
                  <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <MapPin aria-hidden="true" className="size-3.5 text-primary" />
                    Regions
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums">
                    {canonicalRegionCounts(summary?.regions ?? []).length.toLocaleString('en-PH')}
                  </dd>
                </div>
              </dl>
            ) : null}

            <div className="mt-4 flex max-w-prose flex-col gap-1">
              <Collapsible>
                <CollapsibleTrigger className={disclosureTriggerClass}>
                  What the registry shows
                  <ChevronDown aria-hidden="true" className={chevronClass} />
                </CollapsibleTrigger>
                <CollapsibleContent className="data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-1">
                  <p className="px-2 pb-1 pt-2 text-sm leading-relaxed text-muted-foreground">
                    It shows you exactly what the registry records: where a facility is, how it is
                    classified, what capability and bed capacity it is accredited for, and how to
                    contact it. Registry values render verbatim from the official data &mdash; the
                    site never adds claims the registry does not make.
                  </p>
                </CollapsibleContent>
              </Collapsible>
              <p className="flex items-start gap-1.5 px-2 text-sm text-muted-foreground">
                <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>
                  No accounts, no booking, no personal data &mdash; your location, when you share
                  it, is used only inside your browser and never sent to this site.{' '}
                  <a className="underline underline-offset-4" href="/about">
                    Where our data comes from
                  </a>
                  .
                </span>
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="container pt-10">
        {!hasRegistry ? (
          <p className="mb-12 rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            Registry data has not been built yet. Run the app data lane to publish the captured
            artifacts.
          </p>
        ) : (
          <>
            <FacilityDiscovery registryBuiltAt={summary?.builtAt ?? null} summary={summary} />

            <FeaturedFacilities />
          </>
        )}

        {hasRegistry ? (
          <section aria-labelledby="levels-heading" className="mt-14">
            <Collapsible>
              <h2 className="text-xl font-semibold" id="levels-heading">
                <CollapsibleTrigger className={`${disclosureTriggerClass} -mx-2 text-xl`}>
                  What do hospital levels mean?
                  <ChevronDown aria-hidden="true" className={chevronClass} />
                </CollapsibleTrigger>
              </h2>
              <CollapsibleContent className="data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-1">
                <p className="mb-4 mt-2 max-w-prose px-2 text-sm leading-relaxed text-muted-foreground">
                  Philippine hospitals are classified by level of service capability. The general
                  orientation below is our own plain-language guidance to help you read registry
                  levels &mdash; it is not a claim about any specific facility. For a given
                  hospital, trust only the level recorded in its registry entry.
                </p>
                <div className="grid gap-4 md:grid-cols-3">
                  {LEVEL_GUIDANCE.map((level) => (
                    <div
                      className="rounded-lg border border-border bg-card p-5 shadow-xs"
                      key={level.title}
                    >
                      <div className="mb-3 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <level.icon aria-hidden="true" className="size-5" />
                      </div>
                      <h3 className="mb-1 font-semibold">{level.title}</h3>
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {level.description}
                      </p>
                    </div>
                  ))}
                </div>
              </CollapsibleContent>
            </Collapsible>
          </section>
        ) : null}
      </div>
    </main>
  )
}

export function generateMetadata(): Metadata {
  return {
    // Absolute: the root layout's title template must not double-suffix the
    // landing page's own brand title.
    title: { absolute: 'Lunas' },
    description:
      'Lunas — search and explore every hospital in the official DOH registry plus PhilHealth-accredited facilities across dialysis, animal bite treatment, TB-DOTS, maternity care, and more — on an interactive map or ranked by distance from you.',
    alternates: {
      canonical: '/',
    },
  }
}
