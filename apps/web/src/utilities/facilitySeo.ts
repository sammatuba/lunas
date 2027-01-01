import type { HospitalFacility } from '@lunas/contracts'
import type { Metadata } from 'next/types'
import { categoryLabel } from './categories'
import type { RegistryProvenance } from './facilityRegistry'
import { getServerSideURL } from './getURL'
import { mergeOpenGraph } from './mergeOpenGraph'

// Per-facility OG cards are rendered on demand by the dedicated Lunas OG
// worker (`apps/og`), routed at `https://lunas.sammatuba.com/og/*`.
export const OG_CARD_BASE_URL = 'https://lunas.sammatuba.com'

/**
 * SEO/AEO surface (intent cycle 2, Amendment 5): canonical URLs, per-facility
 * metadata, and schema.org JSON-LD derived strictly from recorded registry
 * fields. The claims-do-not-exceed-registry-fields invariant applies here in
 * prose form — a description may state what a source list records, never a
 * current-state guarantee ("PhilHealth lists this facility for X", never
 * "is accredited"), and a field absent from the record omits its JSON-LD
 * property entirely.
 */

export const SITE_NAME = 'Lunas'
export const MCP_ENDPOINT_URL = 'https://lunas.sammatuba.com/mcp'

/** Hard cap so composed descriptions never push past SERP display budgets. */
const MAX_DESCRIPTION_LENGTH = 160

/** Canonical path form matches the postbuild sitemaps exactly (no trailing
 * slash; the facility id URL-encoded the same way). */
export function facilityCanonicalPath(facilityId: string): string {
  return `/facilities/${encodeURIComponent(facilityId)}`
}

export function siteUrl(): string {
  return getServerSideURL().replace(/\/$/, '')
}

/** Maps a recorded facilityType onto a schema.org type. Known values get
 * their precise type; unknown or future values degrade to MedicalClinic
 * rather than guessing. */
export function schemaTypeFor(facilityType: string): string {
  switch (facilityType.trim()) {
    case 'Hospital':
      return 'Hospital'
    case 'Clinical Laboratory':
      return 'MedicalLab'
    case 'Ambulance Service Provider':
      return 'MedicalBusiness'
    default:
      return 'MedicalClinic'
  }
}

function indefiniteArticle(phrase: string): string {
  return /^[aeiou]/i.test(phrase) ? 'An' : 'A'
}

/**
 * One- or two-sentence description composed only of recorded fields:
 * ownership modifier (only for the exact recorded values, since grammar
 * cannot be guessed for future ones), type, location, and — only when the
 * row carries recorded accreditation categories — the "PhilHealth lists"
 * sentence, phrased as what the captured lists record rather than a
 * current-state claim.
 */
export function buildFacilityDescription(facility: HospitalFacility): string {
  const typeLower = facility.facilityType.trim().toLowerCase()
  const ownershipModifier =
    facility.ownership === 'Government'
      ? 'government-run '
      : facility.ownership === 'Private'
        ? 'private '
        : ''
  const subject = `${ownershipModifier}${typeLower}`
  const location = [facility.cityMunicipality, facility.province].filter(Boolean).join(', ')
  let description = `${indefiniteArticle(subject)} ${subject}${location ? ` in ${location}` : ''}.`
  const listedSlugs = (facility.categories ?? '')
    .split('|')
    .filter(Boolean)
    .map((slug) => categoryLabel(slug))
  if (listedSlugs.length > 0) {
    description += ` PhilHealth lists this facility for: ${listedSlugs.join(', ')}.`
  }
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    const cut = description.slice(0, MAX_DESCRIPTION_LENGTH)
    const lastSpace = cut.lastIndexOf(' ')
    description = `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
  }
  return description
}

export type JsonLdObject = Record<string, unknown>

/**
 * Serialize JSON-LD for embedding in a <script type="application/ld+json">
 * tag. Registry values are untrusted-ish (official sources, arbitrary
 * strings): escaping `<` guarantees a value like `x</script>` cannot close
 * the tag early. `>` is escaped too so payloads never contain a literal
 * script-tag closer in any form.
 */
export function serializeJsonLd(value: JsonLdObject): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')
}

/** Full-record JSON-LD for a facility profile page. Only recorded fields
 * produce properties; nulls omit the property entirely (never `null`). */
export function buildFacilityJsonLd(facility: HospitalFacility, baseUrl: string): JsonLdObject {
  const base = baseUrl.replace(/\/$/, '')
  const jsonLd: JsonLdObject = {
    '@context': 'https://schema.org',
    '@type': schemaTypeFor(facility.facilityType),
    name: facility.name,
    url: `${base}${facilityCanonicalPath(facility.facilityId)}`,
  }
  const address: JsonLdObject = {
    // The registry is the DOH national registry — every record is Philippine.
    '@type': 'PostalAddress',
    addressCountry: 'PH',
  }
  if (facility.address) {
    address.streetAddress = facility.address
  }
  if (facility.cityMunicipality) {
    address.addressLocality = facility.cityMunicipality
  }
  if (facility.province) {
    address.addressRegion = facility.province
  }
  jsonLd.address = address
  if (facility.phone) {
    jsonLd.telephone = facility.phone
  }
  if (facility.email) {
    jsonLd.email = facility.email
  }
  if (facility.website && /^https?:\/\//i.test(facility.website)) {
    jsonLd.sameAs = [facility.website]
  }
  if (facility.latitude !== null && facility.longitude !== null) {
    jsonLd.geo = {
      '@type': 'GeoCoordinates',
      latitude: facility.latitude,
      longitude: facility.longitude,
    }
  }
  return jsonLd
}

/** Landing-page entity: the site itself, with its publisher organization. */
export function buildWebsiteJsonLd(baseUrl: string): JsonLdObject {
  const base = baseUrl.replace(/\/$/, '')
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    inLanguage: ['en', 'fil'],
    url: `${base}/`,
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${base}/?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: `${base}/`,
    },
  }
}

/**
 * Dataset schema for the provenance page: describes the registry as a
 * citable dataset (Google Dataset Search, answer engines). The public
 * reuse notes are prose, so they live in the
 * description instead of the schema.org `license` property.
 */
export function buildDatasetJsonLd(provenance: RegistryProvenance, baseUrl: string): JsonLdObject {
  const base = baseUrl.replace(/\/$/, '')
  const licenses = [
    ...new Set(
      provenance.sources
        .map((source) => source.license)
        .filter((value): value is string => Boolean(value)),
    ),
  ]
  const description =
    `A public directory of Philippine health facilities mirroring official ` +
    `DOH NHFR and PhilHealth accredited-facility records. Every source is captured ` +
    `with a provenance receipt (URL, retrieval timestamp, SHA-256)` +
    (licenses.length > 0 ? `. Reuse notes: ${licenses.join(' ')}` : '.')
  const jsonLd: JsonLdObject = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: 'Philippine health facility registry snapshot',
    description,
    url: `${base}/about`,
    isAccessibleForFree: true,
    creator: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: `${base}/`,
    },
    keywords: [
      'hospitals',
      'animal bite treatment',
      'PhilHealth accreditation',
      'DOH NHFR',
      'Philippines',
      'health facilities',
    ],
    usageInfo: `${base}/terms`,
  }
  if (provenance.builtAt) {
    jsonLd.dateModified = provenance.builtAt
  }
  return jsonLd
}

/** Metadata for a facility profile page: branded title (via the root title
 * template), honest description, canonical URL, and OpenGraph passthrough. */
export function buildFacilityMetadata(facility: HospitalFacility): Metadata {
  const description = buildFacilityDescription(facility)
  const canonicalPath = facilityCanonicalPath(facility.facilityId)
  return {
    title: facility.name,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: mergeOpenGraph({
      title: facility.name,
      description,
      url: canonicalPath,
      // Per-facility social/AI preview card, rendered on demand by the OG
      // worker (`apps/og`) routed at `https://lunas.sammatuba.com/og/*`.
      images: [
        {
          url: `${OG_CARD_BASE_URL}/og/facilities/${encodeURIComponent(facility.facilityId)}`,
          width: 1200,
          height: 630,
        },
      ],
    }),
  }
}

export function buildBreadcrumbJsonLd(
  items: ReadonlyArray<{ name: string; path: string }>,
  baseUrl: string,
): JsonLdObject {
  const base = baseUrl.replace(/\/$/, '')
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.path === '/' ? `${base}/` : `${base}${item.path}`,
    })),
  }
}

export function buildCollectionPageJsonLd(args: {
  title: string
  description: string
  path: string
  facilities: ReadonlyArray<HospitalFacility>
  totalCount: number
  baseUrl: string
}): JsonLdObject {
  const base = args.baseUrl.replace(/\/$/, '')
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: args.title,
    description: args.description,
    url: `${base}${args.path}`,
    isPartOf: {
      '@type': 'WebSite',
      name: SITE_NAME,
      url: `${base}/`,
    },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: args.totalCount,
      itemListElement: args.facilities.map((facility, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: facility.name,
        url: `${base}${facilityCanonicalPath(facility.facilityId)}`,
      })),
    },
  }
}
