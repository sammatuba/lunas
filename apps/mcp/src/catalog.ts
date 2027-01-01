/**
 * Pure domain catalog helpers for the Lunas MCP server:
 *  - 7 care groups & 26 valid category slugs (mirroring apps/web)
 *  - 17 canonical Philippine regions with alias resolution and recorded
 *    source variants (including DOH NHFR names published with a stray space,
 *    so queries like "CALABARZON" or "CAR" never miss rows)
 *  - Canonical citation URL builders and MCP server-card metadata
 */

import type { Language } from '@lunas/care-guides'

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
    description: 'DOH-registered hospitals and PhilHealth-listed infirmaries',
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
    aliases: [
      'ncr',
      'metro manila',
      'national capital region',
      'manila metro',
      'mm',
      'kalakhang maynila',
    ],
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

function lookUpRegion(input: string): RegionSpec | null {
  const key = normalizeKey(input)
  if (!key) return null
  return REGION_LOOKUP.get(key) ?? REGION_LOOKUP.get(key.replace(/\s+/g, '')) ?? null
}

/** Reads the whole text first, then each half of "Region 7 (Central Visayas)". */
export function resolveCanonicalRegion(input: string): RegionSpec | null {
  const whole = lookUpRegion(input)
  if (whole) return whole
  for (const part of input.split(/[(),/]|\s-\s/)) {
    const region = lookUpRegion(part)
    if (region) return region
  }
  return null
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

/** Short forms and second spellings in recorded and typed place names:
 * "STA. ROSA", "Gen. Trias", "OZAMIS CITY". */
export const PLACE_ABBREVIATIONS: ReadonlyArray<readonly [short: string, long: string]> = [
  ['sta', 'santa'],
  ['sto', 'santo'],
  ['gen', 'general'],
  ['pres', 'president'],
  ['sen', 'senator'],
  ['ozamis', 'ozamiz'],
  ['pozorubio', 'pozorrubio'],
]

const PLACE_ALIASES: Record<string, string> = {
  'science muñoz city': 'Muñoz City',
  qc: 'Quezon City',
  cdo: 'Cagayan de Oro City',
  gensan: 'General Santos City',
  maynila: 'Manila',
  sugbo: 'Cebu',
  dabaw: 'Davao',
  'compostela valley': 'Davao de Oro',
  'western samar': 'Samar',
}

/** Lowercase, and without the word "Province" that Mountain Province has. */
const PROVINCES = new Set(
  `abra, agusan del norte, agusan del sur, aklan, albay, antique, apayao, aurora, basilan, bataan,
  batanes, batangas, benguet, biliran, bohol, bukidnon, bulacan, cagayan, camarines norte,
  camarines sur, camiguin, capiz, catanduanes, cavite, cebu, davao de oro, davao del norte,
  davao del sur, davao occidental, davao oriental, dinagat islands, eastern samar, guimaras, ifugao,
  ilocos norte, ilocos sur, iloilo, isabela, kalinga, la union, laguna, lanao del norte,
  lanao del sur, leyte, maguindanao, marinduque, masbate, misamis occidental, misamis oriental,
  mountain, negros occidental, negros oriental, north cotabato, northern samar, nueva ecija,
  nueva vizcaya, occidental mindoro, oriental mindoro, palawan, pampanga, pangasinan, quezon,
  quirino, rizal, romblon, samar, sarangani, siquijor, sorsogon, south cotabato, southern leyte,
  sultan kudarat, sulu, surigao del norte, surigao del sur, tarlac, tawi tawi, zambales,
  zamboanga del norte, zamboanga del sur, zamboanga sibugay`.split(/,\s+/),
)

/** A province whose name also starts the name of a city far away from it. */
export const FALSE_FRIENDS: Readonly<Record<string, string>> = {
  cagayan: 'cagayan de',
  quezon: 'quezon city',
}

/** Every record of these cities says "City", and the plain name is a province
 * or another town: "Quezon" in Bukidnon, "Roxas" in Palawan. PhilHealth files
 * most of them as their own province ("DAVAO CITY"), so a search in the
 * province around them must add them. */
const HOME_OF_CITY: Readonly<Record<string, string>> = {
  angeles: 'pampanga',
  bacolod: 'negros occidental',
  baguio: 'benguet',
  batangas: 'batangas',
  'cagayan de oro': 'misamis oriental',
  cavite: 'cavite',
  cebu: 'cebu',
  cotabato: 'maguindanao',
  dagupan: 'pangasinan',
  danao: 'cebu',
  davao: 'davao del sur',
  iligan: 'lanao del norte',
  iloilo: 'iloilo',
  'lapu lapu': 'cebu',
  lucena: 'quezon',
  mandaue: 'cebu',
  naga: 'camarines sur',
  olongapo: 'zambales',
  ormoc: 'leyte',
  ozamiz: 'misamis occidental',
  'puerto princesa': 'palawan',
  roxas: 'capiz',
  'san pablo': 'laguna',
  santiago: 'isabela',
  tacloban: 'leyte',
  zamboanga: 'zamboanga del sur',
  ...Object.fromEntries(
    `caloocan, las pinas, makati, malabon, mandaluyong, manila, marikina, muntinlupa, navotas,
    paranaque, pasay, pasig, quezon, san juan, taguig, valenzuela`
      .split(/,\s+/)
      .map((city) => [city, 'ncr']),
  ),
}

/** Cities to add to a search in the province around them. */
export function citiesInside(province: string): string[] {
  const cities = Object.keys(HOME_OF_CITY).filter((city) => HOME_OF_CITY[city] === province)
  // Not in the table: Basilan's own records also say "ISABELA" alone.
  return province === 'basilan' ? ['isabela'] : cities
}

export interface PlaceName {
  /** For matching, lowercase and without "City": "tagum". */
  text: string
  /** For links: "Tagum". */
  label: string
  /** The caller said "City", so "Cebu City" is not all of Cebu. */
  city: boolean
  /** Where a city that is always recorded as "City" lies: a province or "ncr". */
  home?: string
  /** The name is exactly one province. */
  isProvince: boolean
}

const BEFORE_PLACE =
  /^(?:(?:(?:malapit )?sa(?: may)?|near|in|the)\s+)*(?:((?:science |island garden )?city of|lungsod (?:ng|sa)|si?yudad (?:ng|sa))|municipality of|province of|bayan ng|munisipyo ng|lalawigan ng|probinsi?ya ng)?\s*/i
const NOT_A_PLACE = /^(?:brgy|barangay|philippines|pilipinas)\b/i

/** Reads "Dasmariñas, Cavite", "City of Tagum" or "Lungsod ng Quezon" the way
 * a person means it. Recorded spellings are opened the same way in SQL. */
export function readPlaces(input: string): PlaceName[] {
  const names = input.split(/[,;]/).flatMap((part) => {
    const typed = part
      .replace(/\(.*?\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (!typed || NOT_A_PLACE.test(typed)) return []
    const name = PLACE_ALIASES[typed.toLowerCase()] ?? typed
    const before = name.match(BEFORE_PLACE)
    const rest = name.slice(before?.[0].length ?? 0)
    const label = rest.replace(/\s+(?:city|municipality|province)$/i, '').trim()
    let text = label
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/-/g, ' ')
      .replace(/\.(?:\s|$)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    for (const [short, long] of PLACE_ABBREVIATIONS) {
      text = text.replace(new RegExp(`\\b${short}\\b`, 'g'), long)
    }
    if (!text) return []
    const city = before?.[1] !== undefined || /\scity$/i.test(rest)
    return [{ text, label, city, home: HOME_OF_CITY[text], isProvince: PROVINCES.has(text) }]
  })
  // City, province, region. D1 also limits how many values one query may bind.
  return names.slice(0, 3)
}

/** The place of a search: at most one city, and the places around it.
 * "Davao" in Davao del Sur and "Quezon" in Metro Manila mean the city. */
export function readSearchPlaces(args: SearchArgs): {
  city: PlaceName | null
  around: PlaceName[]
} {
  const [first, ...rest] = readPlaces(args.cityMunicipality ?? '')
  const around = [...rest, ...readPlaces(args.province ?? '')]
  // "Metro Manila" is no city. "Caraga" is one, although a region shares its name.
  if (first && regionNamedAsPlace(first)?.slug === 'ncr') {
    return { city: null, around: [first, ...around] }
  }
  if (!first) return { city: null, around }
  const homes = around.map((place) => regionNamedAsPlace(place)?.slug ?? place.text)
  if (args.region) homes.push(resolveCanonicalRegion(args.region)?.slug ?? '')
  const atHome = first.home !== undefined && homes.includes(first.home)
  return { city: { ...first, city: first.city || atHome }, around }
}

/** "Metro Manila" or "Bicol" where a province was asked for. "Davao" and
 * "Ilocos" stay names, because provinces carry them too. */
export function regionNamedAsPlace(place: PlaceName): RegionSpec | null {
  if (place.city || ['davao', 'ilocos', 'zamboanga'].includes(place.text)) return null
  return lookUpRegion(place.label)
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

export interface SearchArgs {
  query?: string
  category?: string
  region?: string
  province?: string
  cityMunicipality?: string
  ownership?: 'Government' | 'Private'
  serviceCapability?: string
}

const kebab = (text: string) => text.replace(/[^a-z0-9]+/g, '-')

/** Place ids of the website (apps/web/src/utilities/places.ts), which depend on
 * names only. Other cities may share a name, so they travel as search words. */
function cityPlaceId({ text, city, home }: PlaceName, around: PlaceName[]): string | undefined {
  if (!city || !home) return undefined
  const elsewhere = around.some((place) => place.isProvince && place.text !== home)
  if (elsewhere) return undefined
  if (text === 'manila') return 'manila'
  return text === 'naga' ? 'naga-city-camarines-sur' : `${kebab(text)}-city`
}

function provincePlaceId({ text, city, isProvince }: PlaceName): string | undefined {
  if (city || !isProvince) return undefined
  return text === 'mountain' ? 'mountain-province-province' : `${kebab(text)}-province`
}

/** The website finds only words that are in the record. "Santa Rosa" is also
 * recorded as "STA. ROSA", so the link carries the word both share. */
function linkWords({ label }: PlaceName): string {
  const short = PLACE_ABBREVIATIONS.flat().join('|')
  return label.replace(new RegExp(`\\b(?:${short})\\b\\.?\\s+(?=\\S)`, 'gi'), '')
}

/** The same search on the website, for a person to open. */
export function buildResultsUrl(siteUrl: string, args: SearchArgs, language?: Language): string {
  const region = args.region ? resolveCanonicalRegion(args.region) : null
  const { city, around } = readSearchPlaces(args)
  if (args.region && !region) around.push(...readPlaces(args.region))
  const words = [args.query ?? '']
  // The narrowest place wins; what it already says is not repeated as words.
  let place = city ? cityPlaceId(city, around) : undefined
  if (!place) {
    // "Quezon" alone may be the city or the province, so it stays a word.
    const alone = city && around.length === 0 && !(city.text in FALSE_FRIENDS)
    place = alone ? provincePlaceId(city) : undefined
    if (city && !place) words.push(linkWords(city))
    for (const wide of around) {
      const id = provincePlaceId(wide) ?? regionNamedAsPlace(wide)?.slug
      if (id && !place) place = id
      else if (!id) words.push(linkWords(wide))
    }
  }
  place ??= region?.slug
  const query = words.join(' ').replace(/[,;]/g, ' ').replace(/\s+/g, ' ').trim()
  const level = args.serviceCapability?.match(/level ([123])/i)?.[1]
  const params = new URLSearchParams()
  if (args.category) params.set('category', args.category)
  // A place or an owner alone does not open the list.
  else if (!query && (place || args.ownership || level)) params.set('category', 'any')
  if (place) params.set('place', place)
  if (query) params.set('q', query)
  if (args.ownership) params.set('owner', args.ownership)
  if (level) params.set('level', `Level ${level}`)
  if (language === 'fil') params.set('lang', 'fil')
  const search = params.toString()
  return `${normalizeSiteUrl(siteUrl)}/${search ? `?${search}` : ''}`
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
      'Public, read-only MCP reference server querying 15,100+ official Philippine DOH NHFR hospitals, animal bite treatment centers, and PhilHealth-listed health facilities across 26 care categories, with sourced plain-language guides to PhilHealth benefits and emergencies in English and Filipino.',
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
