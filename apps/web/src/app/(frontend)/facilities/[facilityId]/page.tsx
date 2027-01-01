import {
  type Bilingual,
  careGuide,
  careNeed,
  facilityPhones,
  type Language,
} from '@lunas/care-guides'
import type { HospitalFacility } from '@lunas/contracts'
import { SAKAY_APP_URL } from '@lunas/maps/navigation'
import {
  Bus,
  ChevronDown,
  ChevronRight,
  Clock,
  Globe,
  IdCard,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
} from 'lucide-react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next/types'
import type { ReactNode } from 'react'
import { OwnershipLabel } from '@/components/FacilityCard'
import { FacilityLocationMap } from '@/components/FacilityLocationMap'
import { JsonLd } from '@/components/JsonLd'
import { PageHead } from '@/components/PageHead'
import { Pictogram } from '@/components/Pictogram'
import { ShareButton } from '@/components/ShareButton'
import { T } from '@/components/T'
import { categoryLabel, categorySlugsOf } from '@/utilities/categories'
import { directionsUrl } from '@/utilities/directions'
import { loadFacilityProfiles } from '@/utilities/facilityProfiles'
import { loadFacilityRegistry } from '@/utilities/facilityRegistry'
import {
  buildBreadcrumbJsonLd,
  buildFacilityJsonLd,
  buildFacilityMetadata,
  siteUrl,
} from '@/utilities/facilitySeo'
import { regionForRecordedValue } from '@/utilities/regions'
import { philHealthFilledLabels, philHealthNote } from '@/utilities/secondaryRecord'

type Args = {
  params: Promise<{ facilityId: string }>
}

// Every facility page is prerendered from the committed registry artifact.
export async function generateStaticParams(): Promise<Array<{ facilityId: string }>> {
  const registry = await loadFacilityRegistry()
  return registry.facilities.map((facility) => ({ facilityId: facility.facilityId }))
}

async function findFacility(rawId: string) {
  const registry = await loadFacilityRegistry()
  try {
    const id = decodeURIComponent(rawId)
    return { registry, facility: registry.facilities.find((entry) => entry.facilityId === id) }
  } catch {
    return { registry, facility: undefined }
  }
}

const linkClass = 'text-primary underline underline-offset-4 hover:no-underline'
const mainActionClass =
  'flex min-h-16 items-center gap-3 rounded-xl px-4 py-2 text-xl font-bold leading-tight'
const sideActionClass = `${mainActionClass} border-2 border-primary bg-card text-primary hover:bg-accent`

function captured(instant?: string) {
  if (!instant) return null
  return (
    <>
      {' ('}
      <time dateTime={instant}>
        <T
          en={`copied ${longDate(instant, 'en-PH')}`}
          fil={`kinopya noong ${longDate(instant, 'fil-PH')}`}
        />
      </time>
      )
    </>
  )
}

const PRECISION_NOTES: Record<HospitalFacility['coordinatePrecision'], Bilingual> = {
  exact: {
    en: 'The registry records this location as precise.',
    fil: 'Eksakto ang lokasyong ito ayon sa listahan.',
  },
  approximate: {
    en: 'This location is approximate. The pin may be a little off.',
    fil: 'Tantiya lang ang lokasyong ito. Baka medyo lihis ang pin.',
  },
  unknown: {
    en: 'The registry does not say how exact this location is.',
    fil: 'Hindi sinasabi sa listahan kung gaano kaeksakto ang lokasyong ito.',
  },
}

/** What a recorded hospital level means. Other recorded values get no note. */
const LEVEL_NOTES: Record<string, Bilingual> = {
  'level 1': {
    en: 'Basic hospital: emergency treatment and routine care.',
    fil: 'Basic na ospital: emergency at karaniwang gamutan.',
  },
  'level 2': {
    en: 'Bigger hospital: also has specialist doctors and an ICU.',
    fil: 'Mas malaking ospital: may mga espesyalistang doktor at ICU rin.',
  },
  'level 3': {
    en: 'Most complete hospital: many specialties and advanced tests.',
    fil: 'Pinakakumpletong ospital: maraming uri ng espesyalista at mga advanced na test.',
  },
}

/** Reads the recorded "slug YYYY-MM-DD; slug YYYY-MM-DD" list and groups it by
 * date, since most services of one facility share theirs. A part with another
 * shape is shown as recorded. */
function parseAccreditations(value: string | null | undefined) {
  const byDate = new Map<string, string[]>()
  const other: string[] = []
  for (const part of (value ?? '').split(';').map((entry) => entry.trim())) {
    const match = part.match(/^(\S+)\s+(\d{4}-\d{2}-\d{2})$/)
    if (match?.[1] && match[2]) byDate.set(match[2], [...(byDate.get(match[2]) ?? []), match[1]])
    else if (part) other.push(part)
  }
  return { dates: [...byDate].map(([expiry, slugs]) => ({ expiry, slugs })), other }
}

function longDate(date: string, language: 'en-PH' | 'fil-PH'): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(date),
  )
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { facility } = await findFacility((await params).facilityId)
  return facility ? buildFacilityMetadata(facility) : {}
}

function RecordRow({
  label,
  note,
  children,
}: {
  label: Bilingual
  note?: Bilingual | null
  children: ReactNode
}) {
  return (
    <div className="grid gap-0.5 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-muted-foreground">
        <T {...label} />
      </dt>
      <dd>
        {children}
        {note ? (
          <span className="mt-0.5 block text-muted-foreground">
            <T {...note} />
          </span>
        ) : null}
      </dd>
    </div>
  )
}

export default async function FacilityDetailPage({ params }: Args) {
  const { registry, facility } = await findFacility((await params).facilityId)
  if (!facility) notFound()

  const { latitude, longitude } = facility
  const hasCoordinates = latitude !== null && longitude !== null
  const needs = categorySlugsOf(facility).flatMap((slug) => careNeed(slug) ?? [])
  const lead = needs[0]
  const phones = facilityPhones(facility)
  const accreditations = parseAccreditations(facility.accreditationExpiries)
  const region = regionForRecordedValue(facility.region)
  const level = LEVEL_NOTES[facility.serviceCapability?.trim().toLowerCase() ?? '']
  const base = siteUrl()
  const path = `/facilities/${encodeURIComponent(facility.facilityId)}`
  const notRecorded = <T en="Not recorded" fil="Walang nakalista" />
  const address = [facility.address, facility.cityMunicipality, facility.province]
    .filter((part, index, parts) => part && parts.indexOf(part) === index)
    .join(', ')

  const filled = (language: Language, locale: string) =>
    new Intl.ListFormat(locale).format(
      philHealthFilledLabels(facility).map((label) => label[language]),
    )

  // Our own description of a few facilities. It is never a registry source, so
  // it appears only with a line that says who wrote it.
  const profile = loadFacilityProfiles().get(facility.facilityId) ?? null

  return (
    <main className="wrap-anywhere pb-16">
      <JsonLd data={buildFacilityJsonLd(facility, base)} />
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            ...(region
              ? [{ name: region.shortLabel, path: `/regions/${encodeURIComponent(region.slug)}` }]
              : []),
            { name: facility.name, path },
          ],
          base,
        )}
      />
      <PageHead
        back={
          lead
            ? {
                href: `/?category=${lead.slug}`,
                label: <T en={`More: ${lead.places.en}`} fil={`Iba pa: ${lead.places.fil}`} />,
              }
            : undefined
        }
        hue={lead?.hue ?? 'teal'}
        sign={lead?.sign ?? 'hospital'}
        title={facility.name}
      >
        <span className="flex flex-wrap gap-x-1.5 font-bold">
          {lead ? (
            <span>
              <T {...lead.name} />
            </span>
          ) : null}
          {facility.ownership ? (
            <span>
              · <OwnershipLabel value={facility.ownership} />
            </span>
          ) : null}
        </span>
        <span className="block">{address}</span>
      </PageHead>

      <div className="container pt-5" data-hue={lead?.hue ?? 'teal'}>
        <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_26rem]">
          <div className="grid gap-8">
            <section aria-label="Contact" className="grid gap-3 sm:grid-cols-2">
              {phones.map((phone) => (
                <a
                  className={`${mainActionClass} bg-primary text-primary-foreground hover:bg-primary/90`}
                  href={`tel:${phone.tel}`}
                  key={phone.tel}
                >
                  <Phone aria-hidden="true" className="size-7 shrink-0" />
                  <span>
                    <T en="Call" fil="Tawagan" /> <span className="tabular-nums">{phone.text}</span>
                    {phone.local ? (
                      <span className="block text-base font-normal">
                        <T
                          en="From a mobile phone, add the area code."
                          fil="Kung cellphone ang gamit mo, idagdag ang area code."
                        />
                      </span>
                    ) : null}
                  </span>
                </a>
              ))}
              {phones.length === 0 ? (
                <p className="flex min-h-16 items-center rounded-xl border border-border bg-card px-4 py-2 text-lg">
                  {facility.phone ? (
                    <span>
                      <T en="Listed number:" fil="Numero sa listahan:" />{' '}
                      <strong className="whitespace-nowrap">{facility.phone}</strong>
                      <span className="block text-base text-muted-foreground">
                        <T
                          en="It looks incomplete, so it may not work."
                          fil="Mukhang kulang ito, kaya baka hindi gumana."
                        />
                      </span>
                    </span>
                  ) : (
                    <T
                      en="No phone number in the official lists."
                      fil="Walang phone number sa opisyal na listahan."
                    />
                  )}
                </p>
              ) : null}
              <a
                className={sideActionClass}
                href={directionsUrl(facility)}
                rel="noopener noreferrer"
                target="_blank"
              >
                <MapPin aria-hidden="true" className="size-7 shrink-0" />
                {hasCoordinates ? (
                  <T en="Directions" fil="Direksyon" />
                ) : (
                  <T en="Find on Google Maps" fil="Hanapin sa Google Maps" />
                )}
              </a>
              {hasCoordinates ? (
                <a
                  className={sideActionClass}
                  href={directionsUrl(facility, 'transit')}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <Bus aria-hidden="true" className="size-7 shrink-0" />
                  <T en="How to commute" fil="Paano mag-commute" />
                </a>
              ) : null}
              <ShareButton
                className="min-h-16 justify-start gap-3 text-xl [&_svg]:size-7"
                title={{ en: facility.name, fil: facility.name }}
              />
            </section>

            {needs.length > 0 ? (
              <section aria-labelledby="services-heading">
                <h2 className="mb-3 text-2xl" id="services-heading">
                  <T en="Services listed here" fil="Mga serbisyong nakalista rito" />
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {needs.map((need) => {
                    const guide = careGuide(need.guide)
                    return (
                      <li key={need.slug}>
                        <a
                          className="flex h-full items-center gap-3 rounded-xl border border-border bg-card p-3 hover:border-need"
                          data-hue={need.hue}
                          href={guide ? `/benefits/${guide.slug}` : `/categories/${need.slug}`}
                        >
                          <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-need text-white">
                            <Pictogram className="size-9" sign={need.sign} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-lg font-bold leading-snug">
                              <T {...need.name} />
                            </span>
                            <span className="block leading-snug text-muted-foreground">
                              {guide ? (
                                <T
                                  en="What it costs, what to bring"
                                  fil="Magkano at ano ang dadalhin"
                                />
                              ) : (
                                <T {...need.hint} />
                              )}
                            </span>
                          </span>
                          <ChevronRight
                            aria-hidden="true"
                            className="size-6 shrink-0 text-need-ink"
                          />
                        </a>
                      </li>
                    )
                  })}
                </ul>
                {facility.bedCapacity !== null || level ? (
                  <p className="mt-3 text-lg">
                    {facility.bedCapacity !== null ? (
                      <span className="font-bold">
                        {facility.bedCapacity} <T en="beds." fil="kama." />{' '}
                      </span>
                    ) : null}
                    {level ? <T {...level} /> : null}
                  </p>
                ) : null}
              </section>
            ) : null}

            <section aria-labelledby="before-heading">
              <h2 className="mb-3 text-2xl" id="before-heading">
                <T en="Before you go" fil="Bago pumunta" />
              </h2>
              <ul className="grid gap-3 text-lg">
                <li className="flex items-start gap-3">
                  <Clock aria-hidden="true" className="mt-0.5 size-7 shrink-0 text-need-ink" />
                  <span>
                    <T
                      en="Call first. The official lists do not say when it is open."
                      fil="Tumawag muna. Hindi sinasabi ng opisyal na listahan kung kailan ito bukas."
                    />
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <IdCard aria-hidden="true" className="mt-0.5 size-7 shrink-0 text-need-ink" />
                  <span>
                    <T
                      en="Bring an ID and your PhilHealth number, if you have them."
                      fil="Magdala ng ID at PhilHealth number, kung mayroon ka."
                    />{' '}
                    <a className={`font-bold ${linkClass}`} href="/benefits/no-contributions">
                      <T
                        en="No contributions? You can still use PhilHealth."
                        fil="Walang hulog? Magagamit mo pa rin ang PhilHealth."
                      />
                    </a>
                  </span>
                </li>
              </ul>
            </section>

            {accreditations.dates.length + accreditations.other.length > 0 ? (
              <section aria-labelledby="philhealth-heading">
                <h2 className="mb-3 text-2xl" id="philhealth-heading">
                  <T en="On the PhilHealth list" fil="Nasa listahan ng PhilHealth" />
                </h2>
                <ul className="divide-y divide-border rounded-xl border border-border bg-card px-4 text-lg">
                  {accreditations.dates.map(({ expiry, slugs }) => (
                    <li className="py-3" key={expiry}>
                      <span className="block font-bold">
                        <T
                          en={`Until ${longDate(expiry, 'en-PH')}`}
                          fil={`Hanggang ${longDate(expiry, 'fil-PH')}`}
                        />
                      </span>
                      {slugs.map((slug, index) => {
                        const need = careNeed(slug)
                        return (
                          <span key={slug}>
                            {index > 0 ? ', ' : ''}
                            {need ? <T {...need.name} /> : categoryLabel(slug)}
                          </span>
                        )
                      })}
                    </li>
                  ))}
                  {accreditations.other.map((part) => (
                    <li className="py-3" key={part}>
                      {part}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-muted-foreground">
                  <T
                    en="A date that has passed may have been renewed since our copy. Ask the facility."
                    fil="Kung lumipas na ang petsa, baka na-renew na ito mula nang kopyahin namin ang listahan. Magtanong sa pagamutan."
                  />
                </p>
              </section>
            ) : null}

            {profile ? (
              <section aria-labelledby="profile-heading">
                <h2 className="text-2xl" id="profile-heading">
                  <T en="About this facility" fil="Tungkol sa pagamutang ito" />
                </h2>
                <p className="mt-1 text-muted-foreground">
                  <T
                    en="Provided by this site’s administrators, not by the official DOH list."
                    fil="Galing sa namamahala ng website na ito, hindi sa opisyal na listahan ng DOH."
                  />
                </p>
                {profile.description ? (
                  <p className="mt-3 max-w-prose text-lg">{profile.description}</p>
                ) : null}
                {[
                  { heading: { en: 'Services', fil: 'Mga serbisyo' }, items: profile.services },
                  {
                    heading: { en: 'Facilities', fil: 'Mga pasilidad' },
                    items: profile.facilities,
                  },
                ].map(({ heading, items }) =>
                  items.length > 0 ? (
                    <div className="mt-4" key={heading.en}>
                      <h3 className="text-lg">
                        <T {...heading} />
                      </h3>
                      <ul className="mt-1 list-disc pl-6">
                        {items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null,
                )}
              </section>
            ) : null}
          </div>

          <section aria-labelledby="location-heading">
            <h2 className="mb-3 text-2xl" id="location-heading">
              <T en="Where it is" fil="Nasaan ito" />
            </h2>
            <p className="mb-3 text-lg">{address || notRecorded}</p>
            {hasCoordinates ? (
              <>
                <div data-no-print="" data-requires-js="">
                  <FacilityLocationMap
                    facilityId={facility.facilityId}
                    latitude={latitude}
                    longitude={longitude}
                    name={facility.name}
                  />
                </div>
                <p className="mt-2 text-muted-foreground">
                  <T {...PRECISION_NOTES[facility.coordinatePrecision]} />{' '}
                  <a
                    className={linkClass}
                    href={SAKAY_APP_URL}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <T en="Plan a commute on sakay.ph" fil="Magplano ng biyahe sa sakay.ph" />
                  </a>
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Basemap &copy; Protomaps &middot; Map data &copy; OpenStreetMap contributors
                </p>
              </>
            ) : (
              <p className="rounded-xl border border-border bg-card p-4">
                <T
                  en="The official lists give no map location. “Find on Google Maps” searches for the name and town. Check that the result is the right place."
                  fil="Walang lokasyon sa mapa sa opisyal na listahan. Pangalan at bayan ang hahanapin ng “Hanapin sa Google Maps”. Tingnan kung tamang lugar ang lumabas."
                />
              </p>
            )}
          </section>
        </div>

        <details className="group mt-10 rounded-xl border border-border bg-card">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 text-lg font-bold hover:bg-accent">
            <T en="Full official record" fil="Buong opisyal na record" />
            <ChevronDown
              aria-hidden="true"
              className="size-6 shrink-0 transition-transform group-open:rotate-180"
            />
          </summary>
          <dl className="divide-y divide-border border-t border-border px-4">
            <RecordRow label={{ en: 'Facility type', fil: 'Uri' }}>
              {facility.facilityType}
            </RecordRow>
            {facility.ownership ? (
              <RecordRow label={{ en: 'Ownership', fil: 'May-ari' }}>
                {facility.ownership}
              </RecordRow>
            ) : null}
            {facility.serviceCapability !== null ? (
              <RecordRow
                label={{ en: 'Service capability', fil: 'Level ng serbisyo' }}
                note={philHealthNote(facility, 'serviceCapability')}
              >
                {facility.serviceCapability}
              </RecordRow>
            ) : null}
            {facility.bedCapacity !== null ? (
              <RecordRow
                label={{ en: 'Bed capacity', fil: 'Bilang ng kama' }}
                note={philHealthNote(facility, 'bedCapacity')}
              >
                {facility.bedCapacity}
              </RecordRow>
            ) : null}
            <RecordRow
              label={{ en: 'Address', fil: 'Address' }}
              note={philHealthNote(facility, 'address')}
            >
              {facility.address || notRecorded}
            </RecordRow>
            <RecordRow label={{ en: 'Barangay', fil: 'Barangay' }}>
              {facility.barangay || notRecorded}
            </RecordRow>
            <RecordRow
              label={{ en: 'City / Municipality', fil: 'Lungsod / Bayan' }}
              note={philHealthNote(facility, 'cityMunicipality')}
            >
              {facility.cityMunicipality || notRecorded}
            </RecordRow>
            <RecordRow
              label={{ en: 'Province', fil: 'Probinsya' }}
              note={philHealthNote(facility, 'province')}
            >
              {facility.province || notRecorded}
            </RecordRow>
            <RecordRow label={{ en: 'Region', fil: 'Rehiyon' }}>
              {facility.region || notRecorded}
            </RecordRow>
            <RecordRow
              label={{ en: 'Phone', fil: 'Telepono' }}
              note={philHealthNote(facility, 'phone')}
            >
              {facility.phone || notRecorded}
            </RecordRow>
            {facility.email ? (
              <RecordRow
                label={{ en: 'Email', fil: 'Email' }}
                note={philHealthNote(facility, 'email')}
              >
                <a
                  className={`inline-flex max-w-full items-center gap-1.5 ${linkClass}`}
                  href={`mailto:${facility.email}`}
                  rel="nofollow"
                >
                  <Mail aria-hidden="true" className="size-4 shrink-0" />
                  {facility.email}
                </a>
              </RecordRow>
            ) : null}
            {facility.website ? (
              <RecordRow label={{ en: 'Website', fil: 'Website' }}>
                <a
                  className={`inline-flex max-w-full items-center gap-1.5 ${linkClass}`}
                  href={facility.website}
                  rel="nofollow noreferrer"
                  target="_blank"
                >
                  <Globe aria-hidden="true" className="size-4 shrink-0" />
                  {facility.website}
                </a>
              </RecordRow>
            ) : null}
            {facility.accreditationExpiries ? (
              <RecordRow
                label={{ en: 'Accreditation validity', fil: 'Hanggang kailan accredited' }}
              >
                {facility.accreditationExpiries}
              </RecordRow>
            ) : null}
          </dl>
        </details>

        <div className="mt-4 flex max-w-prose items-start gap-2 text-muted-foreground">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          <p>
            <a
              className="underline underline-offset-4"
              href={facility.sourceUrl}
              rel="nofollow"
              target="_blank"
            >
              {facility.secondaryRecord ? (
                <T en="DOH source" fil="Pinagkunan sa DOH" />
              ) : (
                <T en="This facility’s source" fil="Pinagkunan ng talang ito" />
              )}
            </a>
            {captured(registry.capturedAtBySource.get(facility.sourceId ?? ''))}
            {facility.secondaryRecord ? (
              <>
                {' · '}
                <a
                  className="underline underline-offset-4"
                  href={facility.secondaryRecord.sourceUrl}
                  rel="nofollow"
                  target="_blank"
                >
                  <T en="PhilHealth source" fil="Pinagkunan sa PhilHealth" />
                </a>
                {captured(registry.capturedAtBySource.get(facility.secondaryRecord.sourceId ?? ''))}
              </>
            ) : null}
            {' · '}
            <a className="underline underline-offset-4" href="/about">
              <T en="Where the data comes from" fil="Saan galing ang datos" />
            </a>
            {facility.secondaryRecord ? (
              <span className="mt-2 block">
                <T
                  en={`DOH and PhilHealth both record this facility (PhilHealth list entry ${facility.secondaryRecord.facilityId}). DOH values come first; PhilHealth supplies ${filled('en', 'en-PH')}.`}
                  fil={`Nasa listahan ng DOH at ng PhilHealth ang pagamutang ito (tala sa PhilHealth: ${facility.secondaryRecord.facilityId}). Nauuna ang tala ng DOH; galing sa PhilHealth ang ${filled('fil', 'fil-PH')}.`}
                />
              </span>
            ) : null}
          </p>
        </div>
      </div>
    </main>
  )
}
