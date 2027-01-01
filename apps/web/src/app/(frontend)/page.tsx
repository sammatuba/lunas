import { careGuide, careNeed, HOTLINES, MAIN_NEEDS } from '@lunas/care-guides'
import { ChevronRight, Phone, ShieldCheck } from 'lucide-react'
import type { Metadata } from 'next/types'
import { EmergencyStrip } from '@/components/EmergencyStrip'
import { FacilityDiscovery } from '@/components/FacilityDiscovery'
import { GuideCard } from '@/components/GuideCard'
import { JsonLd } from '@/components/JsonLd'
import { NeedTile } from '@/components/NeedTile'
import { T } from '@/components/T'
import { buildWebsiteJsonLd, siteUrl } from '@/utilities/facilitySeo'
import { loadRegistrySummary } from '@/utilities/registrySummary'

const FIRST_GUIDES = ['free-medicine', 'free-checkup', 'hospital-bill', 'no-contributions']

const moreLinkClass =
  'mt-4 flex min-h-14 items-center justify-between gap-3 rounded-xl border-2 border-primary bg-card px-4 text-lg font-bold text-primary hover:bg-accent'

function buildDate(builtAt: string, language: 'en-PH' | 'fil-PH'): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(builtAt),
  )
}

export default function HomePage() {
  const summary = loadRegistrySummary()
  const count = (summary?.totals.facilities ?? 0).toLocaleString('en-PH')
  const philhealth = HOTLINES.find((line) => line.id === 'philhealth')

  return (
    <main className="pb-16">
      {/* A link to a search shows the search at once, not the home page first. */}
      <script
        dangerouslySetInnerHTML={{
          __html:
            "if(/[?&](category|region|q)=/.test(location.search))document.documentElement.dataset.view='results'",
        }}
      />
      <JsonLd data={buildWebsiteJsonLd(siteUrl())} />
      <div data-home="">
        <EmergencyStrip />
      </div>
      <div className="container pt-4 sm:pt-8" id="directory">
        <FacilityDiscovery
          hero={
            <h1 className="mb-3 text-[1.75rem] font-extrabold sm:mb-5 sm:text-5xl">
              <T en="Where can I get care?" fil="Saan puwedeng magpagamot?" />
            </h1>
          }
        >
          <section aria-labelledby="needs-heading" className="mt-6">
            <h2 className="mb-3 text-xl sm:text-2xl" id="needs-heading">
              <T en="Tap what you need" fil="Pindutin ang kailangan mo" />
            </h2>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {MAIN_NEEDS.map((slug) => {
                const need = careNeed(slug)
                return need ? (
                  <li key={slug}>
                    <NeedTile need={need} />
                  </li>
                ) : null
              })}
            </ul>
            <a className={moreLinkClass} href="/categories">
              <T
                en="More: eyeglasses, HIV, family planning, lab tests"
                fil="Iba pa: salamin sa mata, HIV, family planning, lab test"
              />
              <ChevronRight aria-hidden="true" className="size-6 shrink-0" />
            </a>
          </section>

          <section aria-labelledby="help-heading" className="mt-10">
            <h2 className="text-2xl sm:text-3xl" id="help-heading">
              <T en="You may not have to pay" fil="Baka wala kang babayaran" />
            </h2>
            <p className="mt-1 max-w-prose text-lg text-muted-foreground">
              <T
                en="Every Filipino can use PhilHealth. See what is free and how to get it."
                fil="Puwedeng gumamit ng PhilHealth ang bawat Pilipino. Tingnan kung ano ang libre at paano ito makukuha."
              />
            </p>
            <ul className="mt-4 grid gap-3 md:grid-cols-2">
              {FIRST_GUIDES.map((slug) => {
                const guide = careGuide(slug)
                return guide ? (
                  <li key={slug}>
                    <GuideCard guide={guide} />
                  </li>
                ) : null
              })}
            </ul>
            <a className={moreLinkClass} href="/benefits">
              <T en="See all free help" fil="Tingnan ang lahat ng libreng tulong" />
              <ChevronRight aria-hidden="true" className="size-6 shrink-0" />
            </a>
            {philhealth?.numbers[0] ? (
              <a
                className="mt-3 flex min-h-14 items-center gap-3 rounded-xl px-4 text-lg hover:bg-accent"
                href={`tel:${philhealth.numbers[0].tel}`}
              >
                <Phone aria-hidden="true" className="size-6 shrink-0 text-primary" />
                <span>
                  <T
                    en="Ask PhilHealth, open 24 hours:"
                    fil="Magtanong sa PhilHealth, bukas 24 oras:"
                  />{' '}
                  <strong className="whitespace-nowrap">{philhealth.numbers[0].label}</strong>
                </span>
              </a>
            ) : null}
          </section>

          <p className="mt-10 flex max-w-prose items-start gap-3 text-muted-foreground">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-primary" />
            <span>
              {summary ? (
                <T
                  en={`${count} hospitals and clinics, from the official lists of the Department of Health and PhilHealth. Our copy: ${buildDate(summary.builtAt, 'en-PH')}.`}
                  fil={`${count} ospital at clinic, mula sa opisyal na listahan ng Department of Health at PhilHealth. Petsa ng kopya namin: ${buildDate(summary.builtAt, 'fil-PH')}.`}
                />
              ) : null}{' '}
              <a className="font-bold underline underline-offset-4" href="/about">
                <T en="Where the data comes from" fil="Saan galing ang datos" />
              </a>
            </span>
          </p>
        </FacilityDiscovery>
      </div>
    </main>
  )
}

export function generateMetadata(): Metadata {
  return {
    // Absolute: the title template must not add the brand twice.
    title: { absolute: 'Lunas: find a hospital or clinic in the Philippines' },
    description:
      'Find a hospital, animal bite center, free check-up, free medicine, dialysis or birthing home near you in the Philippines, and see what PhilHealth pays. English and Filipino.',
    alternates: {
      canonical: '/',
    },
  }
}
