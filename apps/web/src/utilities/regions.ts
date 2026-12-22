import type { HospitalFacility } from '@lunas/contracts'

/**
 * Canonical Philippine region taxonomy for Lunas SEO hubs and navigation.
 *
 * The DOH NHFR hospital capture publishes three region names with a stray
 * space ("CALABAR ZON", "ADMINISTRA TIVE", "SOCCSKSA RGEN"). Grouping them
 * under their single canonical region slug keeps region directories, filters,
 * and counts accurate without mutating the verbatim recorded `facility.region`
 * string on records.
 */

export interface CanonicalRegion {
  readonly slug: string
  readonly label: string
  readonly shortLabel: string
  readonly recordedValues: readonly string[]
}

export const CANONICAL_REGIONS: readonly CanonicalRegion[] = [
  {
    slug: 'ncr',
    label: 'National Capital Region (NCR)',
    shortLabel: 'Metro Manila (NCR)',
    recordedValues: ['NATIONAL CAPITAL REGION (NCR)'],
  },
  {
    slug: 'car',
    label: 'Cordillera Administrative Region (CAR)',
    shortLabel: 'Cordillera (CAR)',
    recordedValues: [
      'CORDILLERA ADMINISTRATIVE REGION (CAR)',
      'CORDILLERA ADMINISTRA TIVE REGION (CAR)',
    ],
  },
  {
    slug: 'ilocos',
    label: 'Region I (Ilocos Region)',
    shortLabel: 'Ilocos Region',
    recordedValues: ['REGION I (ILOCOS REGION)'],
  },
  {
    slug: 'cagayan-valley',
    label: 'Region II (Cagayan Valley)',
    shortLabel: 'Cagayan Valley',
    recordedValues: ['REGION II (CAGAYAN VALLEY)'],
  },
  {
    slug: 'central-luzon',
    label: 'Region III (Central Luzon)',
    shortLabel: 'Central Luzon',
    recordedValues: ['REGION III (CENTRAL LUZON)'],
  },
  {
    slug: 'calabarzon',
    label: 'Region IV-A (CALABARZON)',
    shortLabel: 'CALABARZON',
    recordedValues: ['REGION IV-A (CALABARZON)', 'REGION IV-A (CALABAR ZON)'],
  },
  {
    slug: 'mimaropa',
    label: 'Region IV-B (MIMAROPA)',
    shortLabel: 'MIMAROPA',
    recordedValues: ['REGION IV-B (MIMAROPA)'],
  },
  {
    slug: 'bicol',
    label: 'Region V (Bicol Region)',
    shortLabel: 'Bicol Region',
    recordedValues: ['REGION V (BICOL REGION)'],
  },
  {
    slug: 'western-visayas',
    label: 'Region VI (Western Visayas)',
    shortLabel: 'Western Visayas',
    recordedValues: ['REGION VI (WESTERN VISAYAS)'],
  },
  {
    slug: 'central-visayas',
    label: 'Region VII (Central Visayas)',
    shortLabel: 'Central Visayas',
    recordedValues: ['REGION VII (CENTRAL VISAYAS)'],
  },
  {
    slug: 'eastern-visayas',
    label: 'Region VIII (Eastern Visayas)',
    shortLabel: 'Eastern Visayas',
    recordedValues: ['REGION VIII (EASTERN VISAYAS)'],
  },
  {
    slug: 'zamboanga-peninsula',
    label: 'Region IX (Zamboanga Peninsula)',
    shortLabel: 'Zamboanga Peninsula',
    recordedValues: ['REGION IX (ZAMBOANGA PENINSULA)'],
  },
  {
    slug: 'northern-mindanao',
    label: 'Region X (Northern Mindanao)',
    shortLabel: 'Northern Mindanao',
    recordedValues: ['REGION X (NORTHERN MINDANAO)'],
  },
  {
    slug: 'davao',
    label: 'Region XI (Davao Region)',
    shortLabel: 'Davao Region',
    recordedValues: ['REGION XI (DAVAO REGION)'],
  },
  {
    slug: 'soccsksargen',
    label: 'Region XII (SOCCSKSARGEN)',
    shortLabel: 'SOCCSKSARGEN',
    recordedValues: ['REGION XII (SOCCSKSARGEN)', 'REGION XII (SOCCSKSA RGEN)'],
  },
  {
    slug: 'caraga',
    label: 'Region XIII (Caraga)',
    shortLabel: 'Caraga',
    recordedValues: ['REGION XIII (CARAGA)'],
  },
  {
    slug: 'armm-barmm',
    label: 'ARMM / BARMM',
    shortLabel: 'ARMM / BARMM',
    recordedValues: ['AUTONOMOUS REGION IN MUSLIM MINDANAO (ARMM)'],
  },
] as const

const REGION_BY_SLUG = new Map(CANONICAL_REGIONS.map((region) => [region.slug, region]))
const REGION_BY_RECORDED = new Map<string, CanonicalRegion>()
for (const region of CANONICAL_REGIONS) {
  for (const raw of region.recordedValues) {
    REGION_BY_RECORDED.set(raw.toUpperCase(), region)
  }
}

export function regionBySlug(slug: string): CanonicalRegion | null {
  return REGION_BY_SLUG.get(slug) ?? null
}

export function regionForRecordedValue(
  recorded: string | null | undefined,
): CanonicalRegion | null {
  if (!recorded) return null
  return REGION_BY_RECORDED.get(recorded.trim().toUpperCase()) ?? null
}

/** Resolves a region slug or any recorded spelling to its canonical region. */
export function resolveRegion(value: string | null | undefined): CanonicalRegion | null {
  if (!value) return null
  return regionBySlug(value) ?? regionForRecordedValue(value)
}

/**
 * Recorded spellings a typed word would miss: the word appears in the region's
 * correct name but not in a misspelled variant ("calabarzon" vs "CALABAR ZON").
 */
export function misspelledRegionsFor(word: string): string[] {
  const needle = word.toLowerCase()
  return CANONICAL_REGIONS.flatMap(({ recordedValues: [correct, ...variants] }) =>
    correct.toLowerCase().includes(needle)
      ? variants.filter((variant) => !variant.toLowerCase().includes(needle))
      : [],
  )
}

/**
 * Collapses the summary artifact's per-spelling counts into one entry per
 * canonical region, in canonical order; regions with no records are omitted.
 */
export function canonicalRegionCounts(
  entries: ReadonlyArray<{ region: string; count: number }>,
): Array<{ region: CanonicalRegion; count: number }> {
  const counts = new Map<string, number>()
  for (const entry of entries) {
    const slug = regionForRecordedValue(entry.region)?.slug
    if (slug) counts.set(slug, (counts.get(slug) ?? 0) + entry.count)
  }
  return CANONICAL_REGIONS.flatMap((region) => {
    const count = counts.get(region.slug) ?? 0
    return count > 0 ? [{ region, count }] : []
  })
}

export function facilitiesInRegion(
  facilities: readonly HospitalFacility[],
  region: CanonicalRegion,
): HospitalFacility[] {
  const allowed = new Set(region.recordedValues.map((v) => v.toUpperCase()))
  return facilities.filter((facility) => allowed.has(facility.region.trim().toUpperCase()))
}

/**
 * Deterministic documentation-completeness ordering for directory hub previews:
 * surfaces coordinate-bearing, phone-bearing, higher-bed facilities first so
 * visitors and search crawlers see the most actionable records immediately.
 */
export function sortHubFacilities(facilities: readonly HospitalFacility[]): HospitalFacility[] {
  const score = (f: HospitalFacility): number =>
    (f.latitude !== null && f.longitude !== null ? 4 : 0) +
    (f.phone ? 2 : 0) +
    (f.serviceCapability ? 1 : 0) +
    (f.bedCapacity !== null && f.bedCapacity !== undefined && f.bedCapacity > 0 ? 1 : 0) +
    (f.address ? 1 : 0)

  return [...facilities].sort((a, b) => {
    const diff = score(b) - score(a)
    if (diff !== 0) return diff
    return a.name.localeCompare(b.name) || a.facilityId.localeCompare(b.facilityId)
  })
}
