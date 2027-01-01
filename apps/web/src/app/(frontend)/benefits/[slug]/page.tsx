import {
  type Bilingual,
  CARE_GUIDES,
  careGuide,
  careNeed,
  GUIDE_WORDS,
  GUIDES_CHECKED,
} from '@lunas/care-guides'
import { Check, ChevronRight, TriangleAlert } from 'lucide-react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next/types'
import type { ReactNode } from 'react'
import { JsonLd } from '@/components/JsonLd'
import { ListenButton } from '@/components/ListenButton'
import { PageHead } from '@/components/PageHead'
import { Pictogram } from '@/components/Pictogram'
import { ShareButton } from '@/components/ShareButton'
import { SourceList } from '@/components/SourceList'
import { T } from '@/components/T'
import { buildBreadcrumbJsonLd, siteUrl } from '@/utilities/facilitySeo'
import { buildGuideJsonLd } from '@/utilities/guideSeo'

type Args = { params: Promise<{ slug: string }> }

const ASK_FIRST: Bilingual = {
  en: 'Rules can change. Ask the clinic or PhilHealth before you go.',
  fil: 'Puwedeng magbago ang patakaran. Magtanong muna sa clinic o PhilHealth bago pumunta.',
}

/** Nothing may say "ask before you go" where waiting is dangerous. */
const NOTES: Partial<Record<string, Bilingual>> = {
  'animal-bite': {
    en: 'Rules can change. Ask about the cost when you are there.',
    fil: 'Puwedeng magbago ang patakaran. Itanong ang bayad pagdating mo roon.',
  },
  'giving-birth': {
    en: 'Rules can change. Ask the clinic or PhilHealth early, before labor starts.',
    fil: 'Puwedeng magbago ang patakaran. Magtanong sa clinic o PhilHealth nang maaga, bago ka mag-labor.',
  },
}

export const dynamicParams = false

export function generateStaticParams() {
  return CARE_GUIDES.map(({ slug }) => ({ slug }))
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const guide = careGuide((await params).slug)
  if (!guide) return {}
  const { en, fil } = guide.title
  return {
    title: en === fil ? en : `${en} (${fil})`,
    description: guide.summary.en,
    alternates: {
      canonical: `/benefits/${guide.slug}`,
      types: { 'text/markdown': `/benefits/${guide.slug}.md` },
    },
  }
}

function Part({ title, children }: { title: Bilingual; children: ReactNode }) {
  return (
    <section className="mt-8" data-read="">
      <h2 className="mb-3 text-2xl">
        <T {...title} />
      </h2>
      {children}
    </section>
  )
}

function CheckList({ items }: { items: readonly Bilingual[] }) {
  return (
    <ul className="grid gap-3 text-lg">
      {items.map((item) => (
        <li className="flex items-start gap-3" key={item.en}>
          <Check
            aria-hidden="true"
            className="mt-1 size-6 shrink-0 text-need-ink"
            strokeWidth={3}
          />
          <span>
            <T {...item} />
          </span>
        </li>
      ))}
    </ul>
  )
}

export default async function GuidePage({ params }: Args) {
  const guide = careGuide((await params).slug)
  if (!guide) notFound()
  const need = careNeed(guide.need)

  return (
    <main className="pb-16">
      <JsonLd data={buildGuideJsonLd(guide, siteUrl())} />
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'Free help', path: '/benefits' },
            { name: guide.title.en, path: `/benefits/${guide.slug}` },
          ],
          siteUrl(),
        )}
      />
      <PageHead
        back={{ href: '/benefits', label: <T en="All free help" fil="Lahat ng libreng tulong" /> }}
        hue={guide.hue}
        sign={guide.sign}
        title={<T {...guide.title} />}
      >
        <span data-read="">
          <T {...guide.summary} />
        </span>
      </PageHead>

      <div className="container pt-5" data-hue={guide.hue}>
        <div className="max-w-3xl">
          {guide.urgent ? (
            <div
              className="mb-5 flex items-start gap-3 rounded-xl border-2 border-destructive bg-card p-4 text-lg"
              data-read=""
            >
              <TriangleAlert
                aria-hidden="true"
                className="mt-0.5 size-7 shrink-0 text-destructive"
              />
              <p>
                <strong className="block text-destructive">
                  <T {...GUIDE_WORDS.first} />
                </strong>
                <T {...guide.urgent} />
              </p>
            </div>
          ) : null}

          <div className="grid gap-3 sm:flex sm:flex-wrap">
            {need ? (
              <a
                className="flex min-h-14 items-center gap-3 rounded-xl bg-need px-4 text-lg font-bold text-white hover:brightness-110"
                data-no-print=""
                href={`/?category=${need.slug}`}
              >
                <Pictogram className="size-9" sign={need.sign} />
                <span className="flex-1">
                  <T en="Find a place near me" fil="Maghanap ng malapit sa akin" />
                </span>
                <ChevronRight aria-hidden="true" className="size-6 shrink-0" />
              </a>
            ) : null}
            {need?.also ? (
              <a
                className="flex min-h-14 items-center gap-3 rounded-xl border-2 border-need-ink bg-card px-4 text-lg font-bold text-need-ink hover:bg-need-soft"
                data-no-print=""
                href={`/?category=${need.also.need}`}
              >
                <Pictogram className="size-9" sign={careNeed(need.also.need)?.sign ?? 'hospital'} />
                <span className="flex-1">
                  <T {...need.also.label} />
                </span>
                <ChevronRight aria-hidden="true" className="size-6 shrink-0" />
              </a>
            ) : null}
            <ListenButton />
            <ShareButton title={guide.title} />
          </div>

          <Part title={GUIDE_WORDS.cost}>
            <p className="rounded-xl bg-need-soft p-4 text-xl font-bold leading-snug">
              <T {...guide.cost} />
            </p>
          </Part>
          <Part title={GUIDE_WORDS.get}>
            <CheckList items={guide.get} />
          </Part>
          <Part title={GUIDE_WORDS.who}>
            <p className="text-lg">
              <T {...guide.who} />
            </p>
          </Part>
          <Part title={GUIDE_WORDS.steps}>
            <ol className="grid gap-4 text-lg">
              {guide.steps.map((step, index) => (
                <li className="flex items-start gap-3" key={step.en}>
                  <span
                    aria-hidden="true"
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-need font-extrabold text-white"
                  >
                    {index + 1}
                  </span>
                  <span className="pt-1">
                    <T {...step} />
                  </span>
                </li>
              ))}
            </ol>
          </Part>
          <Part title={GUIDE_WORDS.bring}>
            <CheckList items={guide.bring} />
          </Part>
          {guide.know.length > 0 ? (
            <Part title={GUIDE_WORDS.know}>
              <ul className="grid list-disc gap-2 pl-6 text-lg marker:text-need-ink">
                {guide.know.map((item) => (
                  <li key={item.en}>
                    <T {...item} />
                  </li>
                ))}
              </ul>
            </Part>
          ) : null}
          <SourceList
            checked={GUIDES_CHECKED}
            heading={GUIDE_WORDS.sources}
            note={NOTES[guide.slug] ?? ASK_FIRST}
            sources={guide.sources}
          />
        </div>
      </div>
    </main>
  )
}
