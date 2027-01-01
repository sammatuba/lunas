import { CARE_GUIDES, HOTLINES } from '@lunas/care-guides'
import { Phone } from 'lucide-react'
import type { Metadata } from 'next/types'
import { GuideCard } from '@/components/GuideCard'
import { JsonLd } from '@/components/JsonLd'
import { PageHead } from '@/components/PageHead'
import { T } from '@/components/T'
import { buildBreadcrumbJsonLd, siteUrl } from '@/utilities/facilitySeo'

const philhealth = HOTLINES.find((line) => line.id === 'philhealth')

export default function BenefitsPage() {
  return (
    <main className="pb-16">
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'Free help', path: '/benefits' },
          ],
          siteUrl(),
        )}
      />
      <PageHead hue="green" sign="card" title={<T en="Free help" fil="Libreng tulong" />}>
        <T
          en="What PhilHealth and the law give you, what it costs, and what to bring."
          fil="Ano ang ibinibigay ng PhilHealth at ng batas, magkano ang babayaran, at ano ang dadalhin."
        />
      </PageHead>
      <div className="container pt-6">
        <ul className="grid gap-3 md:grid-cols-2">
          {CARE_GUIDES.map((guide) => (
            <li key={guide.slug}>
              <GuideCard guide={guide} />
            </li>
          ))}
        </ul>
        {philhealth ? (
          <section aria-labelledby="ask-heading" className="mt-10">
            <h2 className="text-2xl" id="ask-heading">
              <T en="Ask PhilHealth" fil="Magtanong sa PhilHealth" />
            </h2>
            <p className="mt-1 text-lg text-muted-foreground">
              <T {...philhealth.use} />
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {philhealth.numbers.map((number) => (
                <li key={number.tel}>
                  <a
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl border-2 border-primary bg-card px-4 text-lg font-bold text-primary hover:bg-accent"
                    href={`tel:${number.tel}`}
                  >
                    <Phone aria-hidden="true" className="size-5 shrink-0" />
                    {number.label}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="mt-8 max-w-prose text-muted-foreground">
          <T
            en="Lunas is not PhilHealth and not a government website. Each guide links to the official rules."
            fil="Hindi PhilHealth at hindi website ng gobyerno ang Lunas. May link sa opisyal na patakaran ang bawat gabay."
          />
        </p>
      </div>
    </main>
  )
}

export function generateMetadata(): Metadata {
  return {
    title: 'Free medicine, check-ups and PhilHealth help',
    description:
      'Free medicine (GAMOT), free check-ups (YAKAP), help with a hospital bill, dialysis, giving birth, animal bites and more: what PhilHealth pays and what to bring. English and Filipino.',
    alternates: { canonical: '/benefits' },
  }
}
