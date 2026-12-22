/**
 * Pure domain catalog helpers for the Lunas MCP server:
 *  - 7 care groups & 26 valid category slugs (mirroring apps/web)
 *  - 17 canonical Philippine regions with alias resolution and recorded
 *    source variants (including DOH NHFR names published with a stray space,
 *    so queries like "CALABARZON" or "CAR" never miss rows)
 *  - Canonical citation URL builders and MCP server-card metadata
 */

export const DEFAULT_SITE_URL = 'https://lunas.sammatuba.com'

export interface CategoryGroupSpec {
  readonly id: string
  readonly label: string
  readonly description: string
}

export interface CategorySpec {
  readonly slug: string
  readonly label: string
  readonly group: string
}

export const CATEGORY_GROUPS: readonly CategoryGroupSpec[] = [
  {
    id: 'hospitals',
    label: 'Hospitals',
    description: 'DOH-registered hospitals and PhilHealth-accredited infirmaries',
  },
  {
    id: 'emergency',
    label: 'Animal bite & emergency',
    description: 'Anti-rabies vaccination providers and ambulance services',
  },
  {
    id: 'everyday',
    label: 'Everyday care',
    description: 'Primary care, medicine packages, dental and optometry',
  },
  {
    id: 'mother-child',
    label: 'Mother & child',
    description: 'Maternity, ultrasound, family planning and nutrition care',
  },
  {
    id: 'chronic',
    label: 'Dialysis & chronic care',
    description: 'Dialysis, cancer, HIV and substance-use treatment',
  },
  {
    id: 'infectious',
    label: 'Infectious disease',
    description: 'TB-DOTS, malaria, COVID-19 testing and isolation units',
  },
  {
    id: 'diagnostics',
    label: 'Lab, tests & procedures',
    description: 'Clinical laboratories, cancer screening and day surgery',
  },
] as const

export const FACILITY_CATEGORIES: readonly CategorySpec[] = [
  { slug: 'hospital', label: 'Hospital', group: 'hospitals' },
  { slug: 'animal-bite', label: 'Animal bite', group: 'emergency' },
  { slug: 'ambulance', label: 'Ambulance', group: 'emergency' },
  { slug: 'yakap', label: 'YAKAP primary care', group: 'everyday' },
  { slug: 'gamot', label: 'GAMOT medicine', group: 'everyday' },
  { slug: 'dental', label: 'Dental', group: 'everyday' },
  { slug: 'optometry', label: 'Optometry', group: 'everyday' },
  { slug: 'maternity', label: 'Maternity', group: 'mother-child' },
  { slug: 'postpartum', label: 'Postpartum ultrasound', group: 'mother-child' },
  { slug: 'antenatal', label: 'Antenatal ultrasound', group: 'mother-child' },
  { slug: 'transvaginal-ultrasound', label: 'Transvaginal ultrasound', group: 'mother-child' },
  { slug: 'pelvic-ultrasound', label: 'Pelvic ultrasound', group: 'mother-child' },
  { slug: 'family-planning', label: 'Family planning', group: 'mother-child' },
  { slug: 'malnutrition', label: 'Malnutrition care', group: 'mother-child' },
  { slug: 'dialysis', label: 'Dialysis', group: 'chronic' },
  { slug: 'cancer-treatment', label: 'Cancer treatment', group: 'chronic' },
  { slug: 'hiv-treatment', label: 'HIV treatment', group: 'chronic' },
  { slug: 'drug-rehab', label: 'Drug rehabilitation', group: 'chronic' },
  { slug: 'tb-dots', label: 'TB-DOTS', group: 'infectious' },
  { slug: 'malaria', label: 'Malaria', group: 'infectious' },
  { slug: 'covid-testing', label: 'COVID-19 testing', group: 'infectious' },
  { slug: 'community-isolation', label: 'Community isolation', group: 'infectious' },
  { slug: 'covid-home-care', label: 'COVID-19 home care', group: 'infectious' },
  { slug: 'clinical-laboratory', label: 'Clinical laboratory', group: 'diagnostics' },
  { slug: 'cancer-screening', label: 'Cancer screening', group: 'diagnostics' },
  { slug: 'ambulatory-surgery', label: 'Ambulatory surgery', group: 'diagnostics' },
] as const

export const CATEGORY_SLUGS: readonly string[] = FACILITY_CATEGORIES.map((c) => c.slug)
const CATEGORY_LABEL_MAP = new Map(FACILITY_CATEGORIES.map((c) => [c.slug, c.label]))

export interface RegionSpec {
  readonly slug: string
  readonly label: string
  readonly recordedValues: readonly string[]
  readonly aliases: readonly string[]
}

export const CANONICAL_REGIONS: readonly RegionSpec[] = [
  {
    slug: 'ncr',
    label: 'National Capital Region (NCR)',
    recordedValues: ['NATIONAL CAPITAL REGION (NCR)'],
    aliases: ['ncr', 'metro manila', 'national capital region', 'manila metro', 'mm'],
  },
  {
    slug: 'car',
    label: 'Cordillera Administrative Region (CAR)',
    recordedValues: [
      'CORDILLERA ADMINISTRATIVE REGION (CAR)',
      'CORDILLERA ADMINISTRA TIVE REGION (CAR)',
    ],
    aliases: ['car', 'cordillera', 'cordillera administrative region'],
  },
  {
    slug: 'ilocos',
    label: 'Region I (Ilocos Region)',
    recordedValues: ['REGION I (ILOCOS REGION)'],
    aliases: ['region i', 'region 1', 'ilocos', 'ilocos region', 'r1'],
  },
  {
    slug: 'cagayan-valley',
    label: 'Region II (Cagayan Valley)',
    recordedValues: ['REGION II (CAGAYAN VALLEY)'],
    aliases: ['region ii', 'region 2', 'cagayan valley', 'r2'],
  },
  {
    slug: 'central-luzon',
    label: 'Region III (Central Luzon)',
    recordedValues: ['REGION III (CENTRAL LUZON)'],
    aliases: ['region iii', 'region 3', 'central luzon', 'r3'],
  },
  {
    slug: 'calabarzon',
    label: 'Region IV-A (CALABARZON)',
    recordedValues: ['REGION IV-A (CALABARZON)', 'REGION IV-A (CALABAR ZON)'],
    aliases: ['region iv-a', 'region 4a', 'region 4-a', 'calabarzon', '4a', 'iv-a'],
  },
  {
    slug: 'mimaropa',
    label: 'Region IV-B (MIMAROPA)',
    recordedValues: ['REGION IV-B (MIMAROPA)'],
    aliases: ['region iv-b', 'region 4b', 'region 4-b', 'mimaropa', '4b', 'iv-b'],
  },
  {
    slug: 'bicol',
    label: 'Region V (Bicol Region)',
    recordedValues: ['REGION V (BICOL REGION)'],
    aliases: ['region v', 'region 5', 'bicol', 'bicol region', 'r5'],
  },
  {
    slug: 'western-visayas',
    label: 'Region VI (Western Visayas)',
    recordedValues: ['REGION VI (WESTERN VISAYAS)'],
    aliases: ['region vi', 'region 6', 'western visayas', 'r6'],
  },
  {
    slug: 'central-visayas',
    label: 'Region VII (Central Visayas)',
    recordedValues: ['REGION VII (CENTRAL VISAYAS)'],
    aliases: ['region vii', 'region 7', 'central visayas', 'r7'],
  },
  {
    slug: 'eastern-visayas',
    label: 'Region VIII (Eastern Visayas)',
    recordedValues: ['REGION VIII (EASTERN VISAYAS)'],
    aliases: ['region viii', 'region 8', 'eastern visayas', 'r8'],
  },
  {
    slug: 'zamboanga-peninsula',
    label: 'Region IX (Zamboanga Peninsula)',
    recordedValues: ['REGION IX (ZAMBOANGA PENINSULA)'],
    aliases: ['region ix', 'region 9', 'zamboanga peninsula', 'zamboanga', 'r9'],
  },
  {
    slug: 'northern-mindanao',
    label: 'Region X (Northern Mindanao)',
    recordedValues: ['REGION X (NORTHERN MINDANAO)'],
    aliases: ['region x', 'region 10', 'northern mindanao', 'r10'],
  },
  {
    slug: 'davao',
    label: 'Region XI (Davao Region)',
    recordedValues: ['REGION XI (DAVAO REGION)'],
    aliases: ['region xi', 'region 11', 'davao region', 'davao', 'r11'],
  },
  {
    slug: 'soccsksargen',
    label: 'Region XII (SOCCSKSARGEN)',
    recordedValues: ['REGION XII (SOCCSKSARGEN)', 'REGION XII (SOCCSKSA RGEN)'],
    aliases: ['region xii', 'region 12', 'soccsksargen', 'central mindanao', 'r12'],
  },
  {
    slug: 'caraga',
    label: 'Region XIII (Caraga)',
    recordedValues: ['REGION XIII (CARAGA)'],
    aliases: ['region xiii', 'region 13', 'caraga', 'r13'],
  },
  {
    slug: 'armm-barmm',
    label: 'ARMM / BARMM',
    recordedValues: ['AUTONOMOUS REGION IN MUSLIM MINDANAO (ARMM)'],
    aliases: [
      'armm',
      'barmm',
      'bangsamoro',
      'autonomous region in muslim mindanao',
      'bangsamoro autonomous region in muslim mindanao',
    ],
  },
] as const

function normalizeKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[().,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const REGION_LOOKUP = new Map<string, RegionSpec>()
for (const region of CANONICAL_REGIONS) {
  REGION_LOOKUP.set(normalizeKey(region.slug), region)
  REGION_LOOKUP.set(normalizeKey(region.label), region)
  for (const recorded of region.recordedValues) {
    REGION_LOOKUP.set(normalizeKey(recorded), region)
    REGION_LOOKUP.set(normalizeKey(recorded).replace(/\s+/g, ''), region)
  }
  for (const alias of region.aliases) {
    REGION_LOOKUP.set(normalizeKey(alias), region)
  }
}

export function resolveCanonicalRegion(input: string): RegionSpec | null {
  const key = normalizeKey(input)
  if (!key) return null
  return REGION_LOOKUP.get(key) ?? REGION_LOOKUP.get(key.replace(/\s+/g, '')) ?? null
}

/**
 * Resolves a caller-supplied region string (official string, slug, roman or
 * arabic numeral, or common alias like "NCR", "Metro Manila", "CALABARZON")
 * into all exact recorded DB values that represent that region.
 */
export function resolveRegionValues(input: string): string[] | null {
  const match = resolveCanonicalRegion(input)
  return match ? [...match.recordedValues] : null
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

export function categoryLabel(slug: string): string {
  return CATEGORY_LABEL_MAP.get(slug) ?? slug
}

export function resolveCategorySlugs(
  categories: string | null | undefined,
  facilityType: string | null | undefined,
): string[] {
  if (categories && categories.trim().length > 0) {
    return categories.split('|').filter(Boolean)
  }
  const normalized = (facilityType ?? '').trim().toLowerCase()
  if (normalized === 'hospital') return ['hospital']
  if (normalized === 'animal bite treatment center') return ['animal-bite']
  return []
}

export function normalizeSiteUrl(raw?: string | null): string {
  return (raw && raw.trim().length > 0 ? raw.trim() : DEFAULT_SITE_URL).replace(/\/$/, '')
}

export function buildFacilityUrl(siteUrl: string, facilityId: string): string {
  return `${normalizeSiteUrl(siteUrl)}/facilities/${encodeURIComponent(facilityId)}`
}

export function buildCategoryUrl(siteUrl: string, slug: string): string {
  return `${normalizeSiteUrl(siteUrl)}/categories/${encodeURIComponent(slug)}`
}

export function buildRegionUrl(siteUrl: string, slug: string): string {
  return `${normalizeSiteUrl(siteUrl)}/regions/${encodeURIComponent(slug)}`
}

export function buildGoogleMapsUrl(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): string | null {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return null
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`
}

export function buildServerCard(siteUrl: string): Record<string, unknown> {
  const base = normalizeSiteUrl(siteUrl)
  return {
    name: 'lunas',
    title: 'Lunas — Philippine Health Facility Directory',
    version: '1.0.0',
    description:
      'Public, read-only MCP reference server querying 15,100+ official Philippine DOH NHFR hospitals, animal bite treatment centers, and PhilHealth-accredited health facilities across 26 care categories.',
    homepageUrl: `${base}/`,
    documentationUrl: `${base}/mcp-server`,
    provenanceUrl: `${base}/about`,
    privacyPolicyUrl: `${base}/privacy`,
    termsOfServiceUrl: `${base}/terms`,
    transport: {
      type: 'streamable-http',
      endpoint: `${base}/mcp`,
    },
    authentication: {
      type: 'none',
    },
    capabilities: {
      tools: true,
      resources: false,
      prompts: false,
    },
  }
}
