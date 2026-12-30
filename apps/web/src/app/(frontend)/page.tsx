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

// The landing embeds aggregate counts at build time. Region links and
// searches resolve in the browser through the bounded directory endpoint.

const statCardClass =
  'min-[26rem]:rounded-lg min-[26rem]:border min-[26rem]:bg-card min-[26rem]:p-4 min-[26rem]:shadow-xs'

const statLabelClass =
  'flex items-center text-xs font-medium text-muted-foreground max-[26rem]:justify-center min-[26rem]:gap-1.5'

const disclosureTriggerClass =
  'inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-md px-2 py-1.5 font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'

const chevronClass =
  'size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180'

const directoryIntro = (
  <>
    Search hospitals and clinics listed by the Department of Health and PhilHealth. Browse{' '}
    {FACILITY_CATEGORIES.length} categories, including dialysis, animal bite treatment, TB-DOTS and
    maternity care. Sort facilities with map locations by distance.
  </>
)

export default async function LandingPage() {
  const summary = loadRegistrySummary()
  const totals = summary?.totals
  const hasRegistry = (totals?.facilities ?? 0) > 0

  return (
    <main className="pb-24">
      <JsonLd data={buildWebsiteJsonLd(siteUrl())} />

      <section className="border-b border-border/60 bg-primary/5 dark:bg-primary/10">
        <div className="container py-4 sm:pb-10 sm:pt-12">
          <div className="max-w-3xl">
            <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary sm:mb-4">
              <Landmark aria-hidden="true" className="size-3.5 shrink-0" />
              Official DOH registry + PhilHealth accreditation lists
            </p>
            <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-5xl">
              Find the right health facility, anywhere in the Philippines
            </h1>
            <p className="mt-4 hidden max-w-prose text-lg leading-relaxed text-muted-foreground sm:block">
              {directoryIntro}
            </p>

            {hasRegistry ? (
              <dl className="mt-4 grid grid-cols-3 max-[26rem]:divide-x max-[26rem]:rounded-lg max-[26rem]:border max-[26rem]:bg-card max-[26rem]:py-4 max-[26rem]:text-center max-[26rem]:shadow-xs min-[26rem]:gap-3 sm:mt-6 sm:max-w-xl">
                <div className={statCardClass}>
                  <dt className={statLabelClass}>
                    <HeartPulse
                      aria-hidden="true"
                      className="size-3.5 text-primary max-[26rem]:hidden"
                    />
                    Facilities
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums">
                    {(totals?.facilities ?? 0).toLocaleString('en-PH')}
                  </dd>
                </div>
                <div className={statCardClass}>
                  <dt className={statLabelClass}>
                    <Syringe
                      aria-hidden="true"
                      className="size-3.5 text-primary max-[26rem]:hidden"
                    />
                    Categories
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums">
                    {(totals?.categories ?? 0).toLocaleString('en-PH')}
                  </dd>
                </div>
                <div className={statCardClass}>
                  <dt className={statLabelClass}>
                    <MapPin
                      aria-hidden="true"
                      className="size-3.5 text-primary max-[26rem]:hidden"
                    />
                    Regions
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums">
                    {canonicalRegionCounts(summary?.regions ?? []).length.toLocaleString('en-PH')}
                  </dd>
                </div>
              </dl>
            ) : null}

            <div className="mt-2 flex max-w-prose flex-col gap-1 sm:mt-4">
              <details className="group">
                <summary className={disclosureTriggerClass}>
                  What the registry shows
                  <ChevronDown aria-hidden="true" className={chevronClass} />
                </summary>
                <div>
                  <p className="px-2 pt-2 text-sm leading-relaxed text-muted-foreground sm:hidden">
                    {directoryIntro}
                  </p>
                  <p className="px-2 pb-1 pt-2 text-sm leading-relaxed text-muted-foreground">
                    It shows you exactly what the registry records: where a facility is, how it is
                    classified, its recorded service capability and bed capacity, and how to contact
                    it. Registry values render verbatim from the official data &mdash; the site
                    never adds claims the registry does not make.
                  </p>
                </div>
              </details>
              <p className="flex items-start gap-1.5 px-2 text-sm text-muted-foreground">
                <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>
                  No account needed. Lunas receives your search terms and filters. Your GPS
                  coordinates stay on your device.{' '}
                  <a className="whitespace-nowrap underline underline-offset-4" href="/about">
                    Data sources
                  </a>
                  .
                </span>
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="container pt-4 sm:pt-10">
        {!hasRegistry ? (
          <p className="mb-12 rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            Registry data has not been built yet. Run the app data lane to publish the captured
            artifacts.
          </p>
        ) : (
          <>
            <noscript>
              <p className="rounded-lg border border-border bg-card p-4">
                Search and maps need JavaScript. Browse facilities by{' '}
                <a className="underline underline-offset-4" href="/categories">
                  category
                </a>{' '}
                or{' '}
                <a className="underline underline-offset-4" href="/regions">
                  region
                </a>
                .
              </p>
            </noscript>
            <div className="scroll-mt-20" data-requires-js="" id="directory">
              <FacilityDiscovery registryBuiltAt={summary?.builtAt ?? null} summary={summary} />
              <FeaturedFacilities />
            </div>
          </>
        )}

        {hasRegistry ? (
          <section aria-labelledby="levels-heading" className="mt-14">
            <details className="group">
              <summary className={disclosureTriggerClass}>
                <h2
                  className="inline-flex items-center gap-1.5 text-xl font-semibold"
                  id="levels-heading"
                >
                  What do hospital levels mean?
                  <ChevronDown aria-hidden="true" className={chevronClass} />
                </h2>
              </summary>
              <div>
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
              </div>
            </details>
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
      'Search Philippine hospitals and clinics listed by DOH and PhilHealth. Find dialysis, animal bite treatment, TB-DOTS and maternity care by name or location.',
    alternates: {
      canonical: '/',
    },
  }
}
