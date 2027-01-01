import {
  DANGER_SIGNS,
  EMERGENCY_NUMBER,
  EMERGENCY_RIGHTS,
  GUIDE_WORDS,
  GUIDES_CHECKED,
  HOTLINES,
} from '@lunas/care-guides'
import { ChevronRight, Phone } from 'lucide-react'
import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { ListenButton } from '@/components/ListenButton'
import { Pictogram } from '@/components/Pictogram'
import { ShareButton } from '@/components/ShareButton'
import { SourceList } from '@/components/SourceList'
import { T } from '@/components/T'
import { siteUrl } from '@/utilities/facilitySeo'
import { buildEmergencyJsonLd } from '@/utilities/guideSeo'

const sources = [
  ...DANGER_SIGNS.flatMap((group) => group.sources),
  EMERGENCY_RIGHTS.source,
  ...HOTLINES.map((line) => line.source),
].filter((source, index, all) => all.findIndex((other) => other.url === source.url) === index)

export default function EmergencyPage() {
  return (
    <main className="pb-16">
      <JsonLd data={buildEmergencyJsonLd(siteUrl())} />
      <div className="bg-need text-white" data-hue="red">
        <div className="container pb-6 pt-5 sm:pb-10 sm:pt-10">
          <h1 className="text-[1.75rem] font-extrabold sm:text-5xl">Emergency</h1>
          <a
            className="mt-4 flex min-h-24 max-w-3xl items-center justify-center gap-4 rounded-2xl bg-white px-4 text-3xl font-extrabold text-need focus-visible:outline-white sm:min-h-32 sm:text-5xl"
            href={`tel:${EMERGENCY_NUMBER}`}
          >
            <Phone aria-hidden="true" className="size-10 shrink-0 sm:size-14" />
            <span>
              <T en={`Call ${EMERGENCY_NUMBER}`} fil={`Tumawag sa ${EMERGENCY_NUMBER}`} />
            </span>
          </a>
          <p className="mt-4 max-w-prose text-lg sm:text-xl">
            <T
              en="The call is free. Say where you are first, then what happened."
              fil="Libre ang tawag. Sabihin muna kung nasaan ka, tapos kung ano ang nangyari."
            />
          </p>
        </div>
      </div>

      <div className="container pt-5">
        <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
          <a
            className="flex min-h-16 items-center gap-3 rounded-xl bg-need px-4 text-lg font-bold text-white hover:brightness-110"
            data-hue="blue"
            href="/?category=hospital"
          >
            <Pictogram className="size-10" sign="hospital" />
            <span className="flex-1">
              <T en="Find a hospital near me" fil="Maghanap ng malapit na ospital" />
            </span>
            <ChevronRight aria-hidden="true" className="size-6 shrink-0" />
          </a>
          <a
            className="flex min-h-16 items-center gap-3 rounded-xl bg-need px-4 text-lg font-bold text-white hover:brightness-110"
            data-hue="orange"
            href="/benefits/animal-bite"
          >
            <Pictogram className="size-10" sign="dog" />
            <span className="flex-1">
              <T en="Bitten by a dog or cat" fil="Nakagat ng aso o pusa" />
            </span>
            <ChevronRight aria-hidden="true" className="size-6 shrink-0" />
          </a>
        </div>

        <section aria-labelledby="danger-heading" className="mt-10" data-read="">
          <h2 className="text-2xl sm:text-3xl" id="danger-heading">
            <T
              en="Go to an emergency room now if you see any of these"
              fil="Pumunta agad sa emergency room kung may kahit isa sa mga ito"
            />
          </h2>
          <div className="mt-4 grid items-start gap-4 md:grid-cols-2">
            {DANGER_SIGNS.map((group) => (
              <div
                className="rounded-xl border-2 border-need bg-card p-4"
                data-hue="red"
                key={group.id}
              >
                <h3 className="flex items-center gap-3 text-xl text-need-ink">
                  <Pictogram className="size-10" sign={group.sign} />
                  <span>
                    <T {...group.title} />
                  </span>
                </h3>
                <ul className="mt-3 divide-y divide-border text-lg leading-snug">
                  {group.signs.map((sign) => (
                    <li className="py-2.5" key={sign.en}>
                      <T {...sign} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-4 max-w-prose text-lg">
            <T
              en="Not on the list but you are worried? Go, or call 911."
              fil="Wala sa listahan pero nag-aalala ka? Pumunta na, o tumawag sa 911."
            />
          </p>
        </section>

        <section aria-labelledby="rights-heading" className="mt-10" data-read="">
          <h2 className="text-2xl sm:text-3xl" id="rights-heading">
            <T
              en="No deposit is needed in an emergency"
              fil="Bawal humingi ng deposito kapag emergency"
            />
          </h2>
          <ul className="mt-3 grid max-w-prose list-disc gap-2 pl-6 text-lg marker:text-primary">
            {EMERGENCY_RIGHTS.points.map((point) => (
              <li key={point.en}>
                <T {...point} />
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="numbers-heading" className="mt-10">
          <h2 className="text-2xl sm:text-3xl" id="numbers-heading">
            <T en="Other numbers" fil="Iba pang numero" />
          </h2>
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {HOTLINES.filter((line) => line.id !== EMERGENCY_NUMBER).map((line) => (
              <li className="rounded-xl border border-border bg-card p-4" key={line.id}>
                <h3 className="text-xl">
                  <T {...line.name} />
                </h3>
                <p className="mt-0.5 text-muted-foreground">
                  <T {...line.use} />
                </p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {line.numbers.map((number) => (
                    <li key={number.tel}>
                      <a
                        className="inline-flex min-h-12 items-center gap-2 rounded-xl border-2 border-primary px-4 text-lg font-bold text-primary hover:bg-accent"
                        href={`tel:${number.tel}`}
                      >
                        <Phone aria-hidden="true" className="size-5 shrink-0" />
                        {number.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-8 flex flex-wrap gap-3">
          <ListenButton />
          <ShareButton title={{ en: 'Emergency numbers', fil: 'Mga numero sa emergency' }} />
        </div>

        <SourceList
          checked={GUIDES_CHECKED}
          heading={GUIDE_WORDS.sources}
          note={{
            en: 'This page is not medical advice. It repeats what these sources say.',
            fil: 'Hindi ito payo ng doktor. Inuulit lang nito ang sinasabi ng mga pinagkunan.',
          }}
          sources={sources}
        />
      </div>
    </main>
  )
}

export function generateMetadata(): Metadata {
  return {
    title: 'Emergency numbers and danger signs',
    description:
      'Call 911 free in the Philippines. Danger signs for adults, children, pregnancy and dengue, your rights in an emergency room, and other hotlines. English and Filipino.',
    alternates: {
      canonical: '/emergency',
      types: { 'text/markdown': '/emergency.md' },
    },
  }
}
