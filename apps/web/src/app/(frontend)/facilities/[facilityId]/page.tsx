import { googleMapsDirectionsUrl, SAKAY_APP_URL } from '@lunas/maps/navigation'
import {
  ArrowLeft,
  ChevronDown,
  Globe,
  Mail,
  MapPin,
  Navigation,
  Phone,
  ShieldCheck,
  Syringe,
  TrainFront,
} from 'lucide-react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next/types'
import React from 'react'
import { FacilityLocationMap } from '@/components/FacilityLocationMap'
import { JsonLd } from '@/components/JsonLd'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { categoryLabel, categorySlugsOf } from '@/utilities/categories'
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

// Amendment 4: the site is a static export — every facility page is
// prerendered at build time from the committed registry artifact.
export async function generateStaticParams(): Promise<Array<{ facilityId: string }>> {
  const registry = await loadFacilityRegistry()
  return registry.facilities.map((facility) => ({ facilityId: facility.facilityId }))
}

const captureDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'UTC' })

function captured(instant?: string) {
  if (!instant) return null
  return (
    <>
      {' (captured '}
      <time dateTime={instant}>{captureDate.format(new Date(instant))}</time> UTC)
    </>
  )
}

function precisionNote(precision: 'approximate' | 'exact' | 'unknown'): string {
  switch (precision) {
    case 'exact':
      return 'Coordinates are recorded as precise in the registry.'
    case 'approximate':
      return 'Coordinates are approximate; the marker may be offset from the exact building.'
    default:
      return 'The registry does not state how precise these coordinates are.'
  }
}

/**
 * Parse the recorded 'slug YYYY-MM-DD; slug YYYY-MM-DD' accreditation validity
 * string into display pairs. Unknown shapes render verbatim instead.
 */
function parseAccreditations(value: string | null | undefined): Array<{
  label: string
  expiry: string
}> {
  if (!value) {
    return []
  }
  const pairs: Array<{ label: string; expiry: string }> = []
  for (const part of value.split(';')) {
    const match = part.trim().match(/^(\S+)\s+(\d{4}-\d{2}-\d{2})$/)
    if (match) {
      pairs.push({ expiry: match[2], label: categoryLabel(match[1]) })
    } else {
      pairs.push({ expiry: part.trim(), label: 'Recorded' })
    }
  }
  return pairs
}

function PhilHealthNote({ children }: { children: string | null }) {
  return children ? (
    <span className="mt-0.5 block text-xs text-muted-foreground">{children}</span>
  ) : null
}

function googleMapsSearchUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { facilityId: rawFacilityId } = await params
  let decodedFacilityId = rawFacilityId
  try {
    decodedFacilityId = decodeURIComponent(rawFacilityId)
  } catch {
    return {}
  }
  const registry = await loadFacilityRegistry()
  const facility = registry.facilities.find(
    (candidate) => candidate.facilityId === decodedFacilityId,
  )
  if (!facility) {
    return {}
  }
  // Amendment 5: honest description + canonical derived from the record only
  // (title picks up the root layout's brand template).
  return buildFacilityMetadata(facility)
}

export default async function FacilityDetailPage({ params }: Args) {
  const { facilityId: rawFacilityId } = await params
  let decodedFacilityId = rawFacilityId
  try {
    decodedFacilityId = decodeURIComponent(rawFacilityId)
  } catch {
    notFound()
  }

  const registry = await loadFacilityRegistry()
  const facility = registry.facilities.find(
    (candidate) => candidate.facilityId === decodedFacilityId,
  )

  if (!facility) {
    notFound()
  }

  const latitude = facility.latitude
  const longitude = facility.longitude
  const hasCoordinates = latitude !== null && longitude !== null
  const categorySlugs = categorySlugsOf(facility)
  const accreditations = parseAccreditations(facility.accreditationExpiries)
  const canonicalRegion = regionForRecordedValue(facility.region)
  const base = siteUrl()

  // Site-provided editorial profile (intent criterion 9): joined by
  // facilityId from the committed profile artifact, never a registry source,
  // rendered only with attribution.
  const profile = loadFacilityProfiles().get(decodedFacilityId) ?? null

  return (
    <main className="container pb-24 pt-8">
      <JsonLd data={buildFacilityJsonLd(facility, base)} />
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            ...(canonicalRegion
              ? [
                  {
                    name: canonicalRegion.shortLabel,
                    path: `/regions/${encodeURIComponent(canonicalRegion.slug)}`,
                  },
                ]
              : []),
            {
              name: facility.name,
              path: `/facilities/${encodeURIComponent(facility.facilityId)}`,
            },
          ],
          base,
        )}
      />
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1">
        <Button asChild size="sm" variant="ghost">
          <a href="/">
            <ArrowLeft aria-hidden="true" />
            All facilities
          </a>
        </Button>
        {canonicalRegion ? (
          <Button asChild size="sm" variant="ghost">
            <a href={`/regions/${encodeURIComponent(canonicalRegion.slug)}`}>
              {canonicalRegion.shortLabel}
            </a>
          </Button>
        ) : null}
      </nav>

      <header className="mb-8 mt-4">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {/* Category chips link to their SEO hub pages for crawlability. */}
          {categorySlugs.map((slug) =>
            slug === 'animal-bite' ? (
              <a
                className="inline-flex items-center rounded-md border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning hover:bg-warning/15"
                href={`/categories/${encodeURIComponent(slug)}`}
                key={slug}
              >
                <Syringe aria-hidden="true" className="mr-1 size-3" />
                {categoryLabel(slug)}
              </a>
            ) : (
              <a
                className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary hover:bg-primary/15"
                href={`/categories/${encodeURIComponent(slug)}`}
                key={slug}
              >
                {categoryLabel(slug)}
              </a>
            ),
          )}
          {facility.ownership ? (
            <span className="inline-flex items-center rounded-md border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {facility.ownership}
            </span>
          ) : null}
          {facility.region ? (
            <span className="inline-flex items-center rounded-md border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground">
              <MapPin aria-hidden="true" className="mr-1 size-3" />
              {facility.region}
            </span>
          ) : null}
        </div>
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{facility.name}</h1>
        <p className="mt-2 text-muted-foreground">
          {facility.cityMunicipality}
          {facility.cityMunicipality && facility.province ? ', ' : ''}
          {facility.province}
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="facility-details-heading">
          <h2 className="mb-3 text-lg font-semibold" id="facility-details-heading">
            Registry record
          </h2>
          {/* Headline facts first; the complete record — every row, verbatim
              (VISUAL-STANDARD rule 13) — sits one disclosure away. Registry
              values can be long unbreakable strings (emails, addresses); let
              them wrap instead of overflowing the viewport. */}
          {facility.serviceCapability !== null ||
          facility.bedCapacity !== null ||
          facility.phone ? (
            <dl className="grid gap-x-4 gap-y-3 rounded-lg border border-border bg-card p-5 text-sm shadow-xs [&_dd]:min-w-0 [&_dd]:break-words">
              {facility.serviceCapability !== null ? (
                <div className="grid grid-cols-[9rem_1fr] gap-2">
                  <dt className="text-muted-foreground">Service capability</dt>
                  <dd>
                    {facility.serviceCapability}
                    <PhilHealthNote>{philHealthNote(facility, 'serviceCapability')}</PhilHealthNote>
                  </dd>
                </div>
              ) : null}
              {facility.bedCapacity !== null ? (
                <div className="grid grid-cols-[9rem_1fr] gap-2">
                  <dt className="text-muted-foreground">Bed capacity</dt>
                  <dd>
                    {facility.bedCapacity}
                    <PhilHealthNote>{philHealthNote(facility, 'bedCapacity')}</PhilHealthNote>
                  </dd>
                </div>
              ) : null}
              {facility.phone ? (
                <div className="grid grid-cols-[9rem_1fr] gap-2">
                  <dt className="text-muted-foreground">Phone</dt>
                  <dd>
                    <a
                      className="inline-flex items-center gap-1.5 font-medium text-primary underline underline-offset-4 hover:no-underline"
                      href={`tel:${facility.phone}`}
                    >
                      <Phone aria-hidden="true" className="size-4" />
                      {facility.phone}
                    </a>
                    <PhilHealthNote>{philHealthNote(facility, 'phone')}</PhilHealthNote>
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}
          {accreditations.length > 0 ? (
            <div className="mt-3 rounded-lg border border-border bg-card p-5 text-sm shadow-xs">
              <h3 className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck aria-hidden="true" className="size-4 text-primary" />
                PhilHealth accreditation
              </h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {accreditations.map((accreditation) => (
                  <li
                    className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1"
                    key={`${accreditation.label}-${accreditation.expiry}`}
                  >
                    <span className="font-medium">{accreditation.label}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      through {accreditation.expiry}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">
                Categories and validity dates are recorded in the official PhilHealth accredited
                facility lists. A date that has passed may have been renewed since our copy; confirm
                with the facility.
              </p>
            </div>
          ) : null}
          <Collapsible className="mt-3">
            <CollapsibleTrigger className="group inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
              Full registry record
              <ChevronDown
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180"
              />
            </CollapsibleTrigger>
            <CollapsibleContent className="data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-1">
              <dl className="mt-2 grid gap-x-4 gap-y-3 rounded-lg border border-border bg-card p-5 text-sm shadow-xs [&_dd]:min-w-0 [&_dd]:break-words">
                {facility.serviceCapability !== null ? (
                  <div className="grid grid-cols-[9rem_1fr] gap-2">
                    <dt className="text-muted-foreground">Service capability</dt>
                    <dd>
                      {facility.serviceCapability}
                      <PhilHealthNote>
                        {philHealthNote(facility, 'serviceCapability')}
                      </PhilHealthNote>
                    </dd>
                  </div>
                ) : null}
                {facility.bedCapacity !== null ? (
                  <div className="grid grid-cols-[9rem_1fr] gap-2">
                    <dt className="text-muted-foreground">Bed capacity</dt>
                    <dd>
                      {facility.bedCapacity}
                      <PhilHealthNote>{philHealthNote(facility, 'bedCapacity')}</PhilHealthNote>
                    </dd>
                  </div>
                ) : null}
                <div className="grid grid-cols-[9rem_1fr] gap-2">
                  <dt className="text-muted-foreground">Address</dt>
                  <dd>
                    {facility.address || 'Not recorded'}
                    <PhilHealthNote>{philHealthNote(facility, 'address')}</PhilHealthNote>
                  </dd>
                </div>
                <div className="grid grid-cols-[9rem_1fr] gap-2">
                  <dt className="text-muted-foreground">Barangay</dt>
                  <dd>{facility.barangay || 'Not recorded'}</dd>
                </div>
                <div className="grid grid-cols-[9rem_1fr] gap-2">
                  <dt className="text-muted-foreground">City / Municipality</dt>
                  <dd>
                    {facility.cityMunicipality || 'Not recorded'}
                    <PhilHealthNote>{philHealthNote(facility, 'cityMunicipality')}</PhilHealthNote>
                  </dd>
                </div>
                <div className="grid grid-cols-[9rem_1fr] gap-2">
                  <dt className="text-muted-foreground">Province</dt>
                  <dd>
                    {facility.province || 'Not recorded'}
                    <PhilHealthNote>{philHealthNote(facility, 'province')}</PhilHealthNote>
                  </dd>
                </div>
                <div className="grid grid-cols-[9rem_1fr] gap-2">
                  <dt className="text-muted-foreground">Region</dt>
                  <dd>{facility.region || 'Not recorded'}</dd>
                </div>
                {facility.phone ? (
                  <div className="grid grid-cols-[9rem_1fr] gap-2">
                    <dt className="text-muted-foreground">Phone</dt>
                    <dd>
                      <a
                        className="inline-flex items-center gap-1.5 font-medium text-primary underline underline-offset-4 hover:no-underline"
                        href={`tel:${facility.phone}`}
                      >
                        <Phone aria-hidden="true" className="size-4" />
                        {facility.phone}
                      </a>
                      <PhilHealthNote>{philHealthNote(facility, 'phone')}</PhilHealthNote>
                    </dd>
                  </div>
                ) : null}
                {facility.email ? (
                  <div className="grid grid-cols-[9rem_1fr] gap-2">
                    <dt className="text-muted-foreground">Email</dt>
                    <dd>
                      <a
                        className="inline-flex items-center gap-1.5 font-medium text-primary underline underline-offset-4 hover:no-underline"
                        href={`mailto:${facility.email}`}
                        rel="nofollow"
                      >
                        <Mail aria-hidden="true" className="size-4" />
                        {facility.email}
                      </a>
                      <PhilHealthNote>{philHealthNote(facility, 'email')}</PhilHealthNote>
                    </dd>
                  </div>
                ) : null}
                {facility.website ? (
                  <div className="grid grid-cols-[9rem_1fr] gap-2">
                    <dt className="text-muted-foreground">Website</dt>
                    <dd>
                      <a
                        className="inline-flex items-center gap-1.5 font-medium text-primary underline underline-offset-4 hover:no-underline"
                        href={facility.website}
                        rel="nofollow noreferrer"
                        target="_blank"
                      >
                        <Globe aria-hidden="true" className="size-4" />
                        {facility.website}
                      </a>
                    </dd>
                  </div>
                ) : null}
                {facility.accreditationExpiries ? (
                  <div className="grid grid-cols-[9rem_1fr] gap-2">
                    <dt className="text-muted-foreground">Accreditation validity</dt>
                    <dd>{facility.accreditationExpiries}</dd>
                  </div>
                ) : null}
              </dl>
            </CollapsibleContent>
          </Collapsible>

          <div className="mt-4 flex max-w-prose items-start gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <p>
              <a
                className="underline underline-offset-4"
                href={facility.sourceUrl}
                rel="nofollow"
                target="_blank"
              >
                {facility.secondaryRecord ? 'DOH source' : 'This facility\u2019s source'}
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
                    PhilHealth source
                  </a>
                  {captured(
                    registry.capturedAtBySource.get(facility.secondaryRecord.sourceId ?? ''),
                  )}
                </>
              ) : null}
              {' · '}
              <a className="underline underline-offset-4" href="/about">
                Full data provenance
              </a>
              . Contact the facility to confirm details before traveling.
              {facility.secondaryRecord ? (
                <span className="mt-2 block">
                  DOH and PhilHealth both record this facility (PhilHealth list entry{' '}
                  {facility.secondaryRecord.facilityId}). DOH values come first; PhilHealth supplies{' '}
                  {new Intl.ListFormat('en-PH').format(philHealthFilledLabels(facility))}.
                </span>
              ) : null}
            </p>
          </div>
        </section>

        <section aria-labelledby="facility-map-heading">
          <h2 className="mb-3 text-lg font-semibold" id="facility-map-heading">
            Location
          </h2>
          {hasCoordinates && latitude !== null && longitude !== null ? (
            <FacilityLocationMap
              facilityId={facility.facilityId}
              latitude={latitude}
              longitude={longitude}
              name={facility.name}
            />
          ) : (
            <p className="flex items-start gap-2 rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              Map location unavailable &mdash; the registry records no coordinates for this
              facility. Use the address in the registry record to find it.
            </p>
          )}
          {hasCoordinates ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {precisionNote(facility.coordinatePrecision)}
            </p>
          ) : null}
          {!hasCoordinates ? (
            <div className="mt-4">
              <h3 className="text-sm font-semibold">Find it</h3>
              <div className="mt-2">
                <Button asChild size="lg" variant="outline">
                  <a
                    href={googleMapsSearchUrl(
                      `${facility.name}, ${facility.cityMunicipality}, ${facility.province}`,
                    )}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <MapPin aria-hidden="true" />
                    Search on Google Maps
                  </a>
                </Button>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Opens a Google Maps search for the facility&rsquo;s recorded name and address. This
                is not a coordinate hand-off &mdash; the registry records no coordinates for this
                facility, and Google&rsquo;s results are not verified against the registry.
              </p>
            </div>
          ) : null}
          {hasCoordinates ? (
            <div className="mt-4">
              <h3 className="text-sm font-semibold">Navigate</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button asChild size="lg">
                  <a
                    href={googleMapsDirectionsUrl({
                      destination: { latitude: latitude ?? 0, longitude: longitude ?? 0 },
                      travelmode: 'driving',
                    })}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <Navigation aria-hidden="true" />
                    Navigate (driving)
                  </a>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <a
                    href={googleMapsDirectionsUrl({
                      destination: { latitude: latitude ?? 0, longitude: longitude ?? 0 },
                      travelmode: 'transit',
                    })}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <TrainFront aria-hidden="true" />
                    Commute directions
                  </a>
                </Button>
                <Button asChild size="lg" variant="ghost">
                  <a href={SAKAY_APP_URL} rel="noopener noreferrer" target="_blank">
                    Plan on sakay.ph
                  </a>
                </Button>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Links open Google Maps with the recorded coordinates as destination; Google Maps
                supplies directions from wherever you are.
              </p>
            </div>
          ) : null}
          {hasCoordinates ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Basemap &copy; Protomaps &middot; Map data &copy; OpenStreetMap contributors
            </p>
          ) : null}
        </section>
      </div>

      {profile ? (
        <section aria-labelledby="profile-heading" className="mt-12">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-xl font-semibold" id="profile-heading">
              About this facility
            </h2>
            <p className="text-xs text-muted-foreground">
              Provided by this site&rsquo;s administrators &mdash; not part of the official DOH
              registry record.
            </p>
          </div>
          {profile.description ? (
            <p className="mt-3 max-w-prose leading-relaxed text-muted-foreground">
              {profile.description}
            </p>
          ) : null}
          {(profile.services.length > 0 || profile.facilities.length > 0) && (
            <div className="mt-6 grid gap-6 md:grid-cols-2">
              {profile.services.length > 0 ? (
                <div>
                  <h3 className="text-sm font-semibold">Services</h3>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {profile.services.map((service) => (
                      <li
                        className="rounded-full border border-border bg-card px-3 py-1 text-sm shadow-xs"
                        key={service}
                      >
                        {service}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {profile.facilities.length > 0 ? (
                <div>
                  <h3 className="text-sm font-semibold">Facilities</h3>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {profile.facilities.map((entry) => (
                      <li
                        className="rounded-full border border-border bg-card px-3 py-1 text-sm shadow-xs"
                        key={entry}
                      >
                        {entry}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : null}
    </main>
  )
}
