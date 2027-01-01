// Lunas Remote MCP Server (Cloudflare Workers + D1).
//
// Implements the Model Context Protocol Streamable HTTP transport
// (JSON-RPC 2.0 over POST /mcp) with zero runtime dependencies, backed by
// Cloudflare D1 seeded from receipted DOH NHFR and PhilHealth registry
// artifacts. Every tool is read-only, idempotent, public, and annotated for
// ChatGPT App Directory, Claude Connectors Directory, Gemini Extensions, and
// the Official MCP Registry.
//
// Provenance invariant: served facility fields mirror the official registry
// verbatim — no fabricated hours, coordinates, or current-accreditation
// claims. Every facility result includes its canonical Lunas citation URL.

import {
  CARE_GUIDES,
  careGuide,
  careNeed,
  EMERGENCY_NUMBER,
  emergencyMarkdown,
  emergencyNeed,
  facilityPhones,
  GUIDES_CHECKED,
  guideMarkdown,
  type Language,
  matchEmergency,
  matchNeed,
  plainWords,
} from '@lunas/care-guides'
import {
  buildCategoryUrl,
  buildFacilityUrl,
  buildGoogleMapsUrl,
  buildRegionUrl,
  buildResultsUrl,
  buildServerCard,
  CANONICAL_REGIONS,
  CATEGORY_GROUPS,
  CATEGORY_SLUGS,
  categoryLabel,
  citiesInside,
  FACILITY_CATEGORIES,
  FALSE_FRIENDS,
  misspelledRegionsFor,
  normalizeSiteUrl,
  PLACE_ABBREVIATIONS,
  type PlaceName,
  type RegionSpec,
  readPlaces,
  readSearchPlaces,
  regionNamedAsPlace,
  resolveCanonicalRegion,
  resolveCategorySlugs,
  type SearchArgs,
} from './catalog'

export interface Env {
  REGISTRY: D1Database
  SITE_URL?: string
  MCP_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

const SUPPORTED_PROTOCOL_VERSIONS = new Set(['2024-11-05', '2025-03-26', '2025-06-18'])
const LATEST_PROTOCOL_VERSION = '2025-06-18'

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=604800',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'access-control-allow-headers': 'content-type, accept, mcp-session-id, mcp-protocol-version',
  'access-control-allow-methods': 'POST, GET, OPTIONS',
  'access-control-expose-headers': 'mcp-session-id, mcp-protocol-version',
}

/** Said before any list of hospitals, and again in the tool descriptions,
 * because some clients never show a model the server instructions. */
const EMERGENCY_FIRST = `If someone may be in danger, first tell them to call ${EMERGENCY_NUMBER} (free in the Philippines) or go to the nearest emergency room.`

const SERVER_INSTRUCTIONS =
  `If someone may be in danger (trouble breathing, chest pain, heavy bleeding, a seizure, a danger sign in pregnancy or in a child), first tell them to call ${EMERGENCY_NUMBER}, which is free in the Philippines, or to go to the nearest emergency room. get_care_guide with topic "emergency" lists the danger signs and other hotlines. ` +
  'Many people who ask are sick, worried or do not know what they are entitled to. Answer in their language with short plain sentences: what to do first, where to go, what number to call, what it costs and what to bring. ' +
  'To find a place, call search_facilities with category for the kind of care and cityMunicipality or province for the place. Ask for the city if you do not know it. When a result has doFirst, say that first. ' +
  'Call get_care_guide before you explain costs or PhilHealth benefits such as medicine (GAMOT), check-ups (YAKAP), hospital bills, dialysis, childbirth or animal bites. The guides are in English and Filipino, and they cite the official rules. They are summaries by Lunas, not medical advice. ' +
  'Give the person a phone number and a link: facilityUrl (https://lunas.sammatuba.com/facilities/{facilityId}) for each facility you name, resultsUrl for the whole list. ' +
  'The records hold no opening hours, prices, free beds or stock. When asked if a place is open, say that Lunas does not know and give the number to call. ' +
  'Lunas queries official Philippine DOH National Health Facility Registry (NHFR) and PhilHealth accredited-facility records verbatim. ' +
  'Where both record the same facility, its fields hold the DOH values and secondaryRecord holds what PhilHealth lists; secondaryRecord.filledFields names the fields DOH leaves blank and PhilHealth supplies. Mention it when the two disagree. ' +
  'secondaryRecord.accreditationExpiries holds the validity dates PhilHealth recorded; when one has passed, say it may have been renewed since this snapshot. ' +
  'Never invent operating hours, coordinates, or current accreditation guarantees beyond the captured snapshot.'

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  })
}

function jsonRpcResult(id: unknown, result: unknown, protocolVersion?: string): Response {
  return jsonResponse(
    { jsonrpc: '2.0', id, result },
    200,
    protocolVersion ? { 'mcp-protocol-version': protocolVersion } : {},
  )
}

function jsonRpcError(id: unknown, code: number, message: string): Response {
  return jsonResponse({ jsonrpc: '2.0', id, error: { code, message } }, 200)
}

function toolResult(id: unknown, payload: unknown, isError = false): Response {
  return jsonRpcResult(id, {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent:
      !isError && typeof payload === 'object' && payload !== null ? payload : undefined,
    isError,
  })
}

const FACILITY_FIELDS = [
  'facilityId',
  'name',
  'facilityType',
  'ownership',
  'region',
  'province',
  'cityMunicipality',
  'barangay',
  'address',
  'latitude',
  'longitude',
  'coordinatePrecision',
  'phone',
  'email',
  'website',
  'serviceCapability',
  'bedCapacity',
  'categories',
  'sourceUrl',
  'secondaryRecord',
] as const

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

export const TOOLS = [
  {
    name: 'search_facilities',
    title: 'Search Philippine Health Facilities',
    description: `Find a hospital, clinic, pharmacy or other health facility in the Philippines, with its phone number, address and link: 15,100+ official DOH NHFR and PhilHealth records in 26 care categories. Pass category for the kind of care and cityMunicipality or province for the place; use query only for a facility name. ${EMERGENCY_FIRST} Records hold no opening hours or prices, so tell the person to call before going. Give a number from callNumbers, best first: it can be dialled in the Philippines. phone is only as recorded, so it may be old or lack an area code.`,
    annotations: {
      title: 'Search Philippine Health Facilities',
      ...READ_ONLY_ANNOTATIONS,
    },
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description:
            'Words in a facility name or address; every word must match. For a kind of care or a place, use the other arguments.',
        },
        category: {
          type: 'string',
          enum: [...CATEGORY_SLUGS],
          description:
            'Kind of care: animal-bite (dog or cat bite, rabies shots), yakap (check-up, doctor, clinic), gamot (medicine), maternity (giving birth), tb-dots (TB, long cough), hospital (serious illness or injury). list_categories explains the rest.',
        },
        region: {
          type: 'string',
          description:
            'Region name, number or alias (e.g. "NCR", "Metro Manila", "CALABARZON", "Region 7")',
        },
        province: {
          type: 'string',
          description:
            'Province (e.g. "Cebu", "Laguna"). It includes the independent cities inside it.',
        },
        cityMunicipality: {
          type: 'string',
          description:
            'City or municipality (e.g. "Quezon City", "Dasmariñas", "City of Tagum"). Add province when towns share the name, such as San Fernando.',
        },
        ownership: {
          type: 'string',
          enum: ['Government', 'Private'],
          description: 'Recorded owner. Some hospitals record none, and this filter hides them.',
        },
        serviceCapability: {
          type: 'string',
          description: 'Recorded hospital level: "Level 1", "Level 2", "Level 3" or "Infirmary"',
        },
        limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
        offset: { type: 'integer', minimum: 0, maximum: 100, default: 0 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_facility',
    title: 'Get Health Facility Record',
    description:
      'Fetch the complete registry record for one facility by the facilityId that search_facilities or find_facilities_near returned: phone, address, owner, hospital level, beds, its Lunas link, a Google Maps directions link when coordinates are recorded, and secondaryRecord with what PhilHealth lists when both sources record it. No source records opening hours, so this cannot tell if a place is open now: give the phone number.',
    annotations: {
      title: 'Get Health Facility Record',
      ...READ_ONLY_ANNOTATIONS,
    },
    inputSchema: {
      type: 'object',
      properties: {
        facilityId: {
          type: 'string',
          minLength: 1,
          description: 'The facilityId of a result (starts with DOH or PH), not a name',
        },
      },
      required: ['facilityId'],
      additionalProperties: false,
    },
  },
  {
    name: 'find_facilities_near',
    title: 'Find Nearest Health Facilities',
    description: `Rank facilities by straight-line distance from a latitude/longitude. Use it only when you have coordinates; for a city name use search_facilities. Most clinics and pharmacies record no coordinates and cannot match, so also run search_facilities with cityMunicipality, and do not promise that the first result is the nearest. ${EMERGENCY_FIRST}`,
    annotations: {
      title: 'Find Nearest Health Facilities',
      ...READ_ONLY_ANNOTATIONS,
    },
    inputSchema: {
      type: 'object',
      properties: {
        latitude: { type: 'number', minimum: 4, maximum: 22 },
        longitude: { type: 'number', minimum: 116, maximum: 127 },
        radiusKm: { type: 'number', minimum: 0.5, maximum: 200, default: 25 },
        category: {
          type: 'string',
          enum: [...CATEGORY_SLUGS],
          description: 'Kind of care, as in search_facilities (e.g. hospital, animal-bite)',
        },
        ownership: {
          type: 'string',
          enum: ['Government', 'Private'],
        },
        limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
      },
      required: ['latitude', 'longitude'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_categories',
    title: 'List Care Categories',
    description:
      'List all 7 care groups and 26 valid category slugs in Lunas with their plain English and Filipino names, the everyday words that mean them (such as "kagat ng aso" for animal-bite), live facility counts, the matching care guide and canonical directory URLs. Use it when the category list in search_facilities does not make the right slug clear.',
    annotations: {
      title: 'List Care Categories',
      ...READ_ONLY_ANNOTATIONS,
    },
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'get_care_guide',
    title: 'Get Benefit or Emergency Guide',
    description:
      'Get a plain-language guide to a Philippine health benefit: what it gives, what it costs, who can use it, the steps, what to bring, limits and official sources. Use it for "I cannot afford my medicine" (free-medicine), check-ups and lab tests (free-checkup), a hospital bill, PhilHealth without contributions, childbirth, dialysis, TB, HIV, dental care, animal bites and senior or PWD discounts. For chest pain or any other danger sign, topic "emergency" returns 911, other hotlines, danger signs and patient rights. Leave topic out to list every guide.',
    annotations: {
      title: 'Get Benefit or Emergency Guide',
      ...READ_ONLY_ANNOTATIONS,
    },
    inputSchema: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          enum: ['emergency', ...CARE_GUIDES.map((guide) => guide.slug)],
          description: 'Guide to return. Leave it out to list them all.',
        },
        language: {
          type: 'string',
          enum: ['en', 'fil'],
          default: 'en',
          description: 'en for English, fil for Filipino (Tagalog)',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'registry_summary',
    title: 'Get Registry Summary & Provenance',
    description:
      'Return Lunas registry totals, coordinate coverage, per-category counts, canonical Philippine region counts with directory URLs, artifact build timestamp, and contributing official DOH/PhilHealth source receipts.',
    annotations: {
      title: 'Get Registry Summary & Provenance',
      ...READ_ONLY_ANNOTATIONS,
    },
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
] as const

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`)
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = Math.PI / 180
  const dLat = (lat2 - lat1) * toRad
  const dLng = (lng2 - lng1) * toRad
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(a))
}

function enrichFacilityRow(row: Record<string, unknown>, siteUrl: string): Record<string, unknown> {
  const facilityId = typeof row.facilityId === 'string' ? row.facilityId : ''
  const categoryList = resolveCategorySlugs(
    typeof row.categories === 'string' ? row.categories : null,
    typeof row.facilityType === 'string' ? row.facilityType : null,
  )
  const latitude = typeof row.latitude === 'number' ? row.latitude : null
  const longitude = typeof row.longitude === 'number' ? row.longitude : null
  const text = (value: unknown) => (typeof value === 'string' ? value : null)
  const secondaryRecord =
    typeof row.secondaryRecord === 'string'
      ? (JSON.parse(row.secondaryRecord) as { phone: string | null })
      : null
  return {
    ...row,
    // Records mix old, partial and mistyped numbers. These are ready to dial.
    callNumbers: facilityPhones({
      region: text(row.region),
      phone: text(row.phone),
      secondaryRecord,
    }).flatMap((phone) => (phone.local ? [] : [phone.tel])),
    secondaryRecord,
    categoryList,
    categoryLabels: categoryList.map((slug) => categoryLabel(slug)),
    facilityUrl: buildFacilityUrl(siteUrl, facilityId),
    googleMapsUrl: buildGoogleMapsUrl(latitude, longitude),
  }
}

/** A value PhilHealth records for a facility whose own columns follow DOH. */
function secondarySql(field: 'address' | 'cityMunicipality' | 'province'): string {
  return `COALESCE(json_extract(secondaryRecord, '$.${field}'), '')`
}

/** Lowercase with "ñ" as "n" (the only accented letter recorded), so
 * "Paranaque" finds "PARAÑAQUE". SQLite's lower() leaves "Ñ" alone. */
function foldSql(expression: string): string {
  const swaps = ["'Ñ', 'n'", "'ñ', 'n'", "'''', ''", "'’', ''", "'.', ''"]
  return swaps.reduce((sql, swap) => `replace(${sql}, ${swap})`, `lower(${expression})`)
}

/** The LIKE pattern for a word anywhere in a `foldSql` value. D1 refuses
 * patterns over 50 bytes, so a very long word matches by its start. */
function containsPattern(text: string): string {
  const folded = text
    .normalize('NFD')
    .replace(/[\p{M}'’.]/gu, '')
    .toLowerCase()
  return `%${escapeLike(folded.slice(0, 24))}%`
}

function categoryMatchSql(column: string): string {
  return `('|' || COALESCE(${column}, '') || '|') LIKE ? ESCAPE '\\'`
}

/** One condition of a search, named after the argument it comes from. */
interface Filter {
  arg: keyof SearchArgs
  sql: string
  binds: unknown[]
}

function categoryFilter(category: string): Filter {
  const recordedType = { hospital: 'hospital', 'animal-bite': 'animal bite treatment center' }[
    category
  ]
  const match = categoryMatchSql('categories')
  return {
    arg: 'category',
    sql: recordedType ? `(${match} OR lower(trim(facilityType)) = '${recordedType}')` : match,
    binds: [`%|${escapeLike(category)}|%`],
  }
}

type Condition = Pick<Filter, 'sql' | 'binds'>

function joinConditions(parts: Condition[], operator: 'AND' | 'OR'): Condition {
  return {
    sql: `(${parts.map(({ sql }) => sql).join(` ${operator} `)})`,
    binds: parts.flatMap(({ binds }) => binds),
  }
}

type PlaceColumn = 'cityMunicipality' | 'province' | 'secondaryProvince'

/** Recorded places joined for matching `text`, spelled as `readPlaces` spells
 * it, with a space around every word: "TAGUM" must not find "GITAGUM". Every
 * row runs this, so it only opens the spellings that `text` can meet. */
function placeSql(columns: PlaceColumn[], text: string): string {
  const recorded = columns
    .map((column) => (column === 'secondaryProvince' ? secondarySql('province') : column))
    .join(` || ' | ' || `)
  const swaps: Array<readonly [string, string]> = [
    [',', ' ,'],
    ['(', '( '],
  ]
  if (text.includes('n')) swaps.push(['Ñ', 'n'], ['ñ', 'n'])
  if (text.includes(' ')) swaps.push(['-', ' '])
  const opened = PLACE_ABBREVIATIONS.filter(([, long]) => text.includes(long))
  if (opened.length > 0) swaps.push(['. ', ' '])
  for (const [short, long] of opened) swaps.push([` ${short} `, ` ${long} `])
  return swaps.reduce(
    (sql, [from, to]) => `replace(${sql}, '${from}', '${to}')`,
    `lower(' ' || ${recorded} || ' ')`,
  )
}

const holds = (sql: string, text: string): Condition => ({
  sql: `instr(${sql}, ?) > 0`,
  binds: [text],
})

/** "Tagum City" is recorded as "CITY OF TAGUM (Capital)" and as "TAGUM". */
function namedCity(columns: PlaceColumn[], text: string): Condition[] {
  const sql = placeSql(columns, text)
  return [holds(sql, ` ${text} city `), holds(sql, ` city of ${text} `)]
}

function cityCondition(place: PlaceName, provinceKnown: boolean): Condition {
  const { text, city, home, isProvince } = place
  const columns: PlaceColumn[] = ['cityMunicipality', 'province']
  if (city) {
    const spellings = namedCity(columns, text)
    if (!home || provinceKnown) {
      const alone = `${placeSql(['cityMunicipality'], text)} || '('`
      spellings.push({ sql: `instr(${alone}, ?) = 1`, binds: [` ${text} (`] })
    }
    return joinConditions(spellings, 'OR')
  }
  // "Siquijor, Siquijor" is the town, but "Cebu" alone may be the whole province.
  return joinConditions(
    provinceKnown
      ? [holds(placeSql(['cityMunicipality'], text), ` ${text}`), ...namedCity(['province'], text)]
      : [
          holds(placeSql(columns, text), ` ${text}`),
          ...(isProvince ? citiesInside(text) : []).flatMap((name) =>
            namedCity(['province'], name),
          ),
        ],
    'OR',
  )
}

function regionIs(values: readonly string[]): Condition {
  return { sql: `region IN (${values.map(() => '?').join(', ')})`, binds: [...values] }
}

/** PhilHealth files these under a neighbouring regional office. A search in
 * either region finds them, as on the website. */
const FILED_ELSEWHERE: Readonly<Record<string, string>> = {
  calabarzon: "province IN ('BATANGAS', 'RIZAL')",
  'armm-barmm': "province LIKE 'COTABATO CITY%'",
}

function insideRegion({ slug, recordedValues }: RegionSpec): Condition {
  const recorded = regionIs(recordedValues)
  const filed = FILED_ELSEWHERE[slug]
  return filed ? joinConditions([recorded, { sql: filed, binds: [] }], 'OR') : recorded
}

function provinceCondition(place: PlaceName): Condition {
  const { text } = place
  const region = regionNamedAsPlace(place)
  if (region) return insideRegion(region)
  if (place.city) return cityCondition(place, false)
  if (!place.isProvince) {
    // "Davao" or "Cotabato": part of several names, or a city given as a province.
    return holds(placeSql(['cityMunicipality', 'province', 'secondaryProvince'], text), ` ${text}`)
  }
  // The whole name: "Samar" is not Eastern Samar, and Rizal has many towns.
  const recorded = `'|' || ${placeSql(['province', 'secondaryProvince'], text)}`
  const other = FALSE_FRIENDS[text]
  const named = other ? `replace(${recorded}, ' ${other} ', '')` : recorded
  return joinConditions(
    [
      holds(named, `| ${text} `),
      // "COTABATO (NORTH COTABATO)"
      holds(recorded, `( ${text})`),
      ...citiesInside(text).flatMap((city) => namedCity(['province'], city)),
    ],
    'OR',
  )
}

const NAME_AND_PLACE_SQL = foldSql(
  `name || ' ' || cityMunicipality || ' ' || province || ' ' || region || ' ' || address || ' ' || facilityType || ' ' || COALESCE(categories, '') || ' ' || ${secondarySql('cityMunicipality')} || ' ' || ${secondarySql('province')} || ' ' || ${secondarySql('address')}`,
)

function wordCondition(word: string): Condition {
  const match = {
    sql: `${NAME_AND_PLACE_SQL} LIKE ? ESCAPE '\\'`,
    binds: [containsPattern(word)],
  }
  const regions = misspelledRegionsFor(word)
  return regions.length === 0 ? match : joinConditions([match, regionIs(regions)], 'OR')
}

/** Cheap conditions come first: SQLite stops at the first one that fails. */
function filtersOf(args: SearchArgs): Filter[] {
  const filters: Filter[] = []
  const add = (arg: keyof SearchArgs, parts: Condition[]) => {
    if (parts.length > 0) filters.push({ arg, ...joinConditions(parts, 'AND') })
  }
  if (args.category) filters.push(categoryFilter(args.category))
  if (args.ownership) {
    add('ownership', [{ sql: 'lower(ownership) = ?', binds: [args.ownership.toLowerCase()] }])
  }
  if (args.serviceCapability) {
    add('serviceCapability', [
      holds("lower(COALESCE(serviceCapability, ''))", args.serviceCapability.toLowerCase()),
    ])
  }
  if (args.region) {
    const region = resolveCanonicalRegion(args.region)
    const written = holds('lower(region)', args.region.toLowerCase())
    // "Cebu" is a province, but people call it a region too.
    const places = readPlaces(args.region).map(provinceCondition)
    add('region', [
      region
        ? insideRegion(region)
        : joinConditions([written, ...(places[0] ? [joinConditions(places, 'AND')] : [])], 'OR'),
    ])
  }
  const { city, around } = readSearchPlaces(args)
  const wider = around.map(provinceCondition)
  const own = city ? [cityCondition(city, around.length > 0)] : []
  // Without a province argument the wider places came from "Dasmariñas, Cavite".
  add('cityMunicipality', args.province ? own : [...own, ...wider])
  if (args.province) add('province', wider)
  const words = (args.query ?? '').split(/[\s,;]+/).filter(Boolean)
  add('query', words.slice(0, 8).map(wordCondition))
  return filters
}

const OWNERS = new Map<string, SearchArgs['ownership']>([
  ...['government', 'govt', 'gov', 'public', 'gobyerno', 'pampubliko'].map(
    (word) => [word, 'Government'] as const,
  ),
  ...['private', 'pribado'].map((word) => [word, 'Private'] as const),
])

/** Words that call for a hospital when a phrase names no other need. */
const DANGER = new Set(
  'chest stroke seizure convulsion breathe breathing bleeding unconscious fainted choking poison poisoned accident dibdib huminga makahinga paghinga atake kombulsyon kinukumbulsyon nahimatay dumudugo pagdurugo lason nalason aksidente'.split(
    ' ',
  ),
)

/** Words that name neither a place nor a facility. */
const NOISE = new Set(
  'a an the in at on near nearest nearby close closest around within by from with without and or of to for me my our his her i we he she am is are was has have had got need needs want find looking where which who that there any some can cannot cant could not please help best good cheap free open now today hours owned phone number numbers contact clinic clinics center centers centre facility facilities pain heart attack trouble father mother son daughter child wife husband sa ng ang mga na nang para po ho ako ko akong kami siya niya si ni yung ba saan nasaan may meron mayroon malapit pinakamalapit dito bukas ngayon libre libreng murang tatay nanay anak asawa lolo lola kapatid sakit masakit hirap hindi puso walang malay'.split(
    ' ',
  ),
)

interface Phrase {
  category?: string
  /** The words describe an emergency, which decides the kind of care. */
  urgent: boolean
  ownership?: SearchArgs['ownership']
  /** What is left: a place, a facility name, or nothing. */
  rest: string
}

/** Reads "nakagat ako ng aso sa Cebu" as a kind of care and a place. */
function readPhrase(text: string): Phrase {
  // "fever and seizure" is about the seizure, not about a check-up.
  const left = matchEmergency(text)
  const said = left ? left.join(' ') : text
  const match = matchNeed(said)
  const all = plainWords(said)
  const known = new Set(
    match ? plainWords([match.need.name.en, ...match.need.terms].join(' ')) : [],
  )
  const words = match?.rest ?? all
  return {
    category: left
      ? emergencyNeed(text)
      : (match?.need.slug ?? (all.some((word) => DANGER.has(word)) ? 'hospital' : undefined)),
    urgent: left !== null,
    ownership: words.map((word) => OWNERS.get(word)).find(Boolean),
    rest: words
      .filter((word) => ![known, NOISE, DANGER, OWNERS].some((group) => group.has(word)))
      // "natuklaw ng ahas" says it twice.
      .filter((word) => left === null || matchEmergency(word) === null)
      .join(' '),
  }
}

/** Accepts what people and models write for a category, or says what to use. */
function readCategory(text: string): { category?: string } | { error: string } {
  const wanted = text.toLowerCase()
  if (wanted === 'any' || wanted === 'all') return {}
  const listed = FACILITY_CATEGORIES.find(
    ({ slug, label }) => slug === wanted || label.toLowerCase() === wanted,
  )
  if (listed) return { category: listed.slug }
  const { category, rest } = readPhrase(text)
  if (category && !rest) return { category }
  return {
    error: `Unknown category "${text.slice(0, 60)}". For a doctor or a general clinic use yakap. All categories: ${CATEGORY_SLUGS.join(', ')}.`,
  }
}

/** Cleans the filters of a call. A filter that would be dropped or match
 * nothing is an error the assistant can fix, never a wrong list. */
function readSearchArgs(
  tool: string,
  raw: Record<string, unknown>,
): { args: SearchArgs } | { error: string } {
  const accepted = Object.keys(
    TOOLS.find(({ name }) => name === tool)?.inputSchema.properties ?? {},
  )
  const unknown = Object.keys(raw).find((key) => raw[key] != null && !accepted.includes(key))
  if (unknown) {
    return {
      error: `Unknown argument "${unknown.slice(0, 60)}". ${tool} accepts: ${accepted.join(', ')}.`,
    }
  }
  const text = (key: keyof SearchArgs) => {
    const value = raw[key]
    return typeof value === 'string' && value.trim() ? value.trim().slice(0, 160) : undefined
  }
  const args: SearchArgs = {
    query: text('query'),
    region: text('region'),
    province: text('province'),
    cityMunicipality: text('cityMunicipality'),
  }
  const category = text('category')
  if (category) {
    const read = readCategory(category)
    if ('error' in read) return read
    args.category = read.category
  }
  const owner = text('ownership')
  if (owner) {
    args.ownership = plainWords(owner)
      .map((word) => OWNERS.get(word))
      .find(Boolean)
    if (!args.ownership) return { error: 'ownership must be "Government" or "Private".' }
  }
  const capability = text('serviceCapability')
  if (capability) {
    const level = capability.match(/^(?:level|lvl)?\s*([123]|i{1,3})\b/i)?.[1]
    args.serviceCapability = level
      ? `Level ${level.toLowerCase().startsWith('i') ? level.length : level}`
      : /infirm|dispens/i.test(capability)
        ? 'INF/DISP'
        : capability
  }
  return { args }
}

const describeArgs = (args: SearchArgs) =>
  Object.entries(args)
    .filter(([, value]) => value)
    .map(([name, value]) => `${name} "${value}"`)
    .join(', ')

interface Found {
  args: SearchArgs
  total: number
  rows: Record<string, unknown>[]
}

async function findFacilities(
  env: Env,
  args: SearchArgs,
  limit: number,
  offset: number,
): Promise<Found> {
  const filters = filtersOf(args)
  const clause = filters.length > 0 ? `WHERE ${filters.map(({ sql }) => sql).join(' AND ')}` : ''
  const binds = filters.flatMap((filter) => filter.binds)
  const counted = await env.REGISTRY.prepare(`SELECT COUNT(*) AS total FROM facilities ${clause}`)
    .bind(...binds)
    .first<{ total: number }>()
  const total = counted?.total ?? 0
  // An empty search skips this scan and spends it on finding out why.
  if (total === 0) return { args, total, rows: [] }
  const page = await env.REGISTRY.prepare(
    `SELECT ${FACILITY_FIELDS.join(', ')} FROM facilities ${clause} ORDER BY name ASC, facilityId ASC LIMIT ? OFFSET ?`,
  )
    .bind(...binds, limit, offset)
    .all<Record<string, unknown>>()
  return { args, total, rows: page.results ?? [] }
}

/** Says which filter emptied a list, counted in one scan. */
async function explainEmpty(env: Env, args: SearchArgs): Promise<string> {
  const filters = filtersOf(args)
  const others = (skipped: number) =>
    filters.flatMap((_, index) => (index === skipped ? [] : [`f${index}`])).join(' AND ')
  // Another kind of care is no answer, so the category always stays.
  const removable = filters.flatMap(({ arg }, index) =>
    arg === 'category' || filters.length < 2 ? [] : [{ arg, index }],
  )
  const counts = removable.length
    ? await env.REGISTRY.prepare(
        // Without MATERIALIZED, SQLite works out every condition again for each sum.
        `WITH checked AS MATERIALIZED (SELECT ${filters.map(({ sql }, index) => `${sql} AS f${index}`).join(', ')} FROM facilities) SELECT ${removable.map(({ arg, index }) => `SUM(${others(index)}) AS ${arg}`).join(', ')} FROM checked`,
      )
        .bind(...filters.flatMap(({ binds }) => binds))
        .first<Record<string, number | null>>()
    : null
  const wider = removable.flatMap(({ arg }) =>
    counts?.[arg] ? [`without ${arg}: ${counts[arg]}`] : [],
  )
  return `No record matches ${describeArgs(args)}. ${
    wider.length > 0
      ? `Matches ${wider.join('; ')}. Search again without one of these or with the wider province or region, and tell the person what you changed.`
      : 'Check the spelling, or search by category with a province or region.'
  }`
}

/** What to say before a list, and the guide that explains the cost. */
function firstStep(category?: string, urgent = false): { doFirst?: string; guideTopic?: string } {
  const guide = careGuide(careNeed(category)?.guide)
  const general = !category || category === 'hospital' || category === 'ambulance'
  const doFirst = [urgent || general ? EMERGENCY_FIRST : '', general ? '' : guide?.urgent?.en]
    .filter(Boolean)
    .join(' ')
  return { ...(doFirst ? { doFirst } : {}), ...(guide ? { guideTopic: guide.slug } : {}) }
}

async function runTool(
  env: Env,
  rpcId: unknown,
  name: string,
  args: Record<string, unknown>,
): Promise<Response> {
  const siteUrl = normalizeSiteUrl(env.SITE_URL)
  const provenanceUrl = `${siteUrl}/about`

  switch (name) {
    case 'search_facilities': {
      const read = readSearchArgs(name, args)
      if ('error' in read) return toolResult(rpcId, read, true)
      const limit = Math.min(Math.max(Math.floor(Number(args.limit ?? 10) || 10), 1), 20)
      const offset = Number(args.offset ?? 0)
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100) {
        return toolResult(
          rpcId,
          {
            error:
              'Narrow the search by category, name or place. offset is 0 to 100; resultsUrl from the first page opens the list for the person.',
          },
          true,
        )
      }

      const { query, ...filters } = read.args
      const phrase = query ? readPhrase(query) : null
      // No facility is named after an emergency: "ahas" would find Barangay Maahas.
      let found: Found = phrase?.urgent
        ? { args: read.args, total: 0, rows: [] }
        : await findFacilities(env, read.args, limit, offset)
      let suggestion: string | undefined
      if (found.total === 0 && phrase) {
        // "dog bite cebu" matches no record text, but it names a need and a place.
        const { rest } = phrase
        const meant = {
          ...filters,
          // "snake bite" asked as an animal bite still needs a hospital. A caller
          // who chose hospitals or ambulances has already understood.
          category:
            phrase.urgent && phrase.category === 'hospital' && filters.category !== 'ambulance'
              ? 'hospital'
              : (filters.category ?? phrase.category),
          ownership: filters.ownership ?? phrase.ownership,
        }
        const attempts: SearchArgs[] = [
          ...(rest && !filters.cityMunicipality ? [{ ...meant, cityMunicipality: rest }] : []),
          ...(rest ? [{ ...meant, query: rest }] : meant.category ? [meant] : []),
          // In an emergency, hospitals in the place matter more than every word.
          ...(rest &&
          phrase.urgent &&
          (filters.cityMunicipality || filters.province || filters.region)
            ? [meant]
            : []),
        ]
        for (const attempt of attempts) {
          const next = await findFacilities(env, attempt, limit, offset)
          if (next.total === 0) continue
          found = next
          suggestion = `No record has all of these words. This list is for ${describeArgs(attempt)}.`
          break
        }
        if (found.total === 0 && attempts[0]) found = { ...found, args: attempts[0] }
      } else if (phrase?.category && phrase.category !== 'hospital' && !filters.category) {
        suggestion = `This list only matches the words. For every place that lists this care, use category "${phrase.category}".`
      }
      if (found.total === 0) suggestion = await explainEmpty(env, found.args)

      return toolResult(rpcId, {
        total: found.total,
        offset,
        limit,
        ...firstStep(found.args.category, phrase?.urgent),
        ...(suggestion ? { suggestion } : {}),
        resultsUrl: buildResultsUrl(siteUrl, found.args),
        citation: {
          source: 'Lunas — Official DOH NHFR & PhilHealth Registry',
          siteUrl,
          provenanceUrl,
        },
        facilities: found.rows.map((row) => enrichFacilityRow(row, siteUrl)),
      })
    }

    case 'get_facility': {
      // A facility link works too, and ids are uppercase.
      const facilityId =
        typeof args.facilityId === 'string'
          ? (args.facilityId.trim().split(/[?#]/)[0].split('/').filter(Boolean).at(-1) ?? '')
              .toUpperCase()
              .slice(0, 64)
          : ''
      const useSearch = 'Call search_facilities with the name as query to get the facilityId.'
      if (!facilityId) {
        return toolResult(rpcId, { error: `facilityId is required. ${useSearch}` }, true)
      }
      const select = `SELECT ${FACILITY_FIELDS.join(', ')} FROM facilities WHERE`
      const lookUp = (condition: string) =>
        env.REGISTRY.prepare(`${select} ${condition} = ?`)
          .bind(facilityId)
          .first<Record<string, unknown>>()
      const row =
        (await lookUp('facilityId')) ??
        // Merged into a DOH record, which keeps the PhilHealth id.
        (facilityId.startsWith('PH')
          ? await lookUp("json_extract(secondaryRecord, '$.facilityId')")
          : null)
      if (!row) {
        return toolResult(
          rpcId,
          { error: `No facility recorded with id ${facilityId}. ${useSearch}` },
          true,
        )
      }
      const facility = enrichFacilityRow(row, siteUrl)
      const callable = Array.isArray(facility.callNumbers) && facility.callNumbers.length > 0
      return toolResult(rpcId, {
        ...facility,
        note: `Not recorded: opening hours, prices, free beds and stock. ${callable ? 'Call one of callNumbers to ask before going.' : 'No complete phone number is recorded either.'} A passed accreditation date may have been renewed since this snapshot.`,
        provenanceUrl,
      })
    }

    case 'find_facilities_near': {
      const read = readSearchArgs(name, args)
      if ('error' in read) return toolResult(rpcId, read, true)
      const { category, ownership } = read.args
      const latitude = Number(args.latitude)
      const longitude = Number(args.longitude)
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return toolResult(
          rpcId,
          {
            error:
              'latitude and longitude are required numbers. If you only know the city, call search_facilities with cityMunicipality.',
          },
          true,
        )
      }
      if (latitude < 4 || latitude > 22 || longitude < 116 || longitude > 127) {
        return toolResult(
          rpcId,
          {
            error:
              'Coordinates must fall within Philippine bounds (lat 4..22, lng 116..127). Check that they are not swapped, or call search_facilities with cityMunicipality.',
          },
          true,
        )
      }
      const radiusKm = Math.min(Math.max(Number(args.radiusKm ?? 25) || 25, 0.5), 200)
      const limit = Math.min(Math.max(Math.floor(Number(args.limit ?? 10) || 10), 1), 20)
      const latDelta = radiusKm / 111
      const lngDelta = radiusKm / Math.max(111 * Math.cos((latitude * Math.PI) / 180), 1)
      const where: string[] = [
        'latitude IS NOT NULL',
        'longitude IS NOT NULL',
        'latitude BETWEEN ? AND ?',
        'longitude BETWEEN ? AND ?',
      ]
      const binds: unknown[] = [
        latitude - latDelta,
        latitude + latDelta,
        longitude - lngDelta,
        longitude + lngDelta,
      ]
      for (const filter of filtersOf({ category, ownership })) {
        where.push(filter.sql)
        binds.push(...filter.binds)
      }
      const candidates = await env.REGISTRY.prepare(
        `SELECT ${FACILITY_FIELDS.join(', ')} FROM facilities WHERE ${where.join(' AND ')}`,
      )
        .bind(...binds)
        .all<Record<string, unknown>>()
      const ranked = (candidates.results ?? [])
        .map((row) => ({
          row,
          distanceKm: haversineKm(latitude, longitude, Number(row.latitude), Number(row.longitude)),
        }))
        .filter((entry) => entry.distanceKm <= radiusKm)
        .sort((a, b) => a.distanceKm - b.distanceKm)
        .slice(0, limit)
      return toolResult(rpcId, {
        origin: { latitude, longitude },
        radiusKm,
        matches: ranked.length,
        ...firstStep(category),
        note: `${ranked.length === 0 ? 'Nothing within this radius: raise radiusKm (up to 200). ' : ''}Distance queries match coordinate-bearing DOH NHFR facilities only, so a closer place may be missing. Run search_facilities with cityMunicipality or province to include PhilHealth-only clinics that publish no coordinates.`,
        ...(category ? { resultsUrl: buildResultsUrl(siteUrl, { category, ownership }) } : {}),
        provenanceUrl,
        facilities: ranked.map((entry) => ({
          ...enrichFacilityRow(entry.row, siteUrl),
          distanceKm: Math.round(entry.distanceKm * 100) / 100,
        })),
      })
    }

    case 'list_categories': {
      const rows = await env.REGISTRY.prepare(
        'SELECT categories, facilityType, COUNT(*) AS count FROM facilities GROUP BY categories, facilityType',
      ).all<{ categories: string | null; facilityType: string; count: number }>()
      const counts = new Map<string, number>()
      for (const row of rows.results ?? []) {
        for (const slug of resolveCategorySlugs(row.categories, row.facilityType)) {
          counts.set(slug, (counts.get(slug) ?? 0) + row.count)
        }
      }
      const groups = CATEGORY_GROUPS.map((group) => ({
        id: group.id,
        label: group.label,
        description: group.description,
        categories: FACILITY_CATEGORIES.filter((c) => c.group === group.id).map((category) => {
          const need = careNeed(category.slug)
          return {
            slug: category.slug,
            label: category.label,
            plainName: need?.name,
            alsoCalled: need?.terms,
            guideTopic: need?.guide,
            count: counts.get(category.slug) ?? 0,
            url: buildCategoryUrl(siteUrl, category.slug),
          }
        }),
      }))
      return toolResult(rpcId, {
        totalCategories: FACILITY_CATEGORIES.length,
        groups,
        siteUrl,
      })
    }

    case 'get_care_guide': {
      const language: Language = /^(?:fil|tl|tagalog)/i.test(String(args.language)) ? 'fil' : 'en'
      // The page opens in the language of the answer.
      const inLanguage = language === 'fil' ? '?lang=fil' : ''
      const topic = typeof args.topic === 'string' ? args.topic.trim().toLowerCase() : ''
      if (!topic) {
        return toolResult(rpcId, {
          checked: GUIDES_CHECKED,
          guides: [
            {
              topic: 'emergency',
              title: `Emergency: ${EMERGENCY_NUMBER}`,
              url: `${siteUrl}/emergency${inLanguage}`,
            },
            ...CARE_GUIDES.map((guide) => ({
              topic: guide.slug,
              title: guide.title[language],
              summary: guide.summary[language],
              url: `${siteUrl}/benefits/${guide.slug}${inLanguage}`,
            })),
          ],
        })
      }
      // An "emergency room bill" is about the bill, so only the whole topic counts.
      const danger = matchEmergency(topic) !== null && emergencyNeed(topic) === 'hospital'
      if (danger || /^(?:emergency(?: (?:room|number|hotline)s?)?|er|911)$/.test(topic)) {
        return toolResult(rpcId, {
          topic: 'emergency',
          language,
          checked: GUIDES_CHECKED,
          url: `${siteUrl}/emergency${inLanguage}`,
          markdown: emergencyMarkdown(siteUrl, language),
        })
      }
      // A category slug or everyday words, such as "gamot", name a guide too.
      const guide = careGuide(topic) ?? careGuide(matchNeed(topic)?.need.guide)
      if (!guide) {
        return toolResult(
          rpcId,
          {
            error: `Unknown topic. For chest pain, stroke or any other danger sign use emergency. Other topics: ${CARE_GUIDES.map((entry) => entry.slug).join(', ')}.`,
          },
          true,
        )
      }
      return toolResult(rpcId, {
        topic: guide.slug,
        language,
        title: guide.title[language],
        checked: GUIDES_CHECKED,
        url: `${siteUrl}/benefits/${guide.slug}${inLanguage}`,
        category: guide.need ?? null,
        resultsUrl: guide.need
          ? buildResultsUrl(siteUrl, { category: guide.need }, language)
          : null,
        sources: guide.sources,
        markdown: guideMarkdown(guide, siteUrl, language),
      })
    }

    case 'registry_summary': {
      const [totals, categoryRows, regionRows, metaRows] = await Promise.all([
        env.REGISTRY.prepare(
          'SELECT COUNT(*) AS facilities, SUM(latitude IS NOT NULL) AS withCoordinates FROM facilities',
        ).first<{ facilities: number; withCoordinates: number | null }>(),
        env.REGISTRY.prepare(
          'SELECT categories, facilityType, COUNT(*) AS count FROM facilities GROUP BY categories, facilityType',
        ).all<{ categories: string | null; facilityType: string; count: number }>(),
        env.REGISTRY.prepare(
          'SELECT region, COUNT(*) AS count FROM facilities WHERE length(region) > 0 GROUP BY region',
        ).all<{ region: string; count: number }>(),
        env.REGISTRY.prepare('SELECT key, value FROM meta').all<{ key: string; value: string }>(),
      ])

      const categoryCounts: Record<string, number> = {}
      for (const row of categoryRows.results ?? []) {
        for (const slug of resolveCategorySlugs(row.categories, row.facilityType)) {
          categoryCounts[slug] = (categoryCounts[slug] ?? 0) + row.count
        }
      }

      const canonicalRegionCounts = new Map<string, number>()
      for (const row of regionRows.results ?? []) {
        const canonical = resolveCanonicalRegion(row.region)
        const key = canonical ? canonical.slug : row.region
        canonicalRegionCounts.set(key, (canonicalRegionCounts.get(key) ?? 0) + row.count)
      }
      const regions = CANONICAL_REGIONS.map((region) => ({
        slug: region.slug,
        label: region.label,
        count: canonicalRegionCounts.get(region.slug) ?? 0,
        url: buildRegionUrl(siteUrl, region.slug),
      })).filter((region) => region.count > 0)

      const meta = Object.fromEntries((metaRows.results ?? []).map((row) => [row.key, row.value]))
      const sources: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(meta)) {
        if (key.startsWith('source:')) {
          try {
            sources[key.slice('source:'.length)] = JSON.parse(value)
          } catch {
            sources[key.slice('source:'.length)] = value
          }
        }
      }

      return toolResult(rpcId, {
        name: 'Lunas',
        siteUrl,
        provenanceUrl,
        facilities: totals?.facilities ?? 0,
        withCoordinates: totals?.withCoordinates ?? 0,
        categoryCounts,
        regions,
        builtAt: meta.builtAt ?? null,
        sources,
      })
    }

    default:
      return toolResult(
        rpcId,
        { error: `Unknown tool: ${name}. Tools: ${TOOLS.map((tool) => tool.name).join(', ')}.` },
        true,
      )
  }
}

export async function handleRpc(env: Env, message: Record<string, unknown>): Promise<Response> {
  const { id, method, params } = message as {
    id?: unknown
    method?: string
    params?: Record<string, unknown>
  }
  const siteUrl = normalizeSiteUrl(env.SITE_URL)
  switch (method) {
    case 'initialize': {
      const negotiated =
        typeof params?.protocolVersion === 'string' &&
        SUPPORTED_PROTOCOL_VERSIONS.has(params.protocolVersion)
          ? params.protocolVersion
          : LATEST_PROTOCOL_VERSION
      return jsonRpcResult(
        id,
        {
          protocolVersion: negotiated,
          capabilities: { tools: { listChanged: false } },
          serverInfo: {
            name: 'lunas',
            title: 'Lunas — Philippine Health Facility Directory',
            version: '1.0.0',
            websiteUrl: siteUrl,
          },
          instructions: SERVER_INSTRUCTIONS,
        },
        negotiated,
      )
    }
    case 'ping':
      return jsonRpcResult(id, {})
    case 'tools/list':
      return jsonRpcResult(id, { tools: TOOLS })
    case 'tools/call': {
      const name = typeof params?.name === 'string' ? params.name : ''
      const args = (params?.arguments as Record<string, unknown> | undefined) ?? {}
      return runTool(env, id, name, args).catch(() =>
        toolResult(
          id,
          {
            error: `Directory temporarily unavailable. Try once more, or send the person to ${siteUrl}/. ${EMERGENCY_FIRST}`,
          },
          true,
        ),
      )
    }
    default:
      if (id === undefined || id === null) {
        return new Response(null, { status: 202, headers: CORS_HEADERS })
      }
      return jsonRpcError(id, -32601, `Method not supported: ${method}`)
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    const siteUrl = normalizeSiteUrl(env.SITE_URL)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS })
    }

    if (url.pathname === '/health' || url.pathname === '/mcp/health') {
      return jsonResponse({
        status: 'ok',
        service: 'lunas-mcp',
        version: '1.0.0',
        endpoint: `${siteUrl}/mcp`,
      })
    }

    if (url.pathname === '/.well-known/mcp/server-card.json') {
      return jsonResponse(buildServerCard(siteUrl), 200, {
        'cache-control': 'public, max-age=3600',
      })
    }

    const isMcpRoute = url.pathname === '/mcp' || url.pathname === '/'
    if (!isMcpRoute) {
      return new Response('Not found — the Lunas MCP endpoint is /mcp', {
        status: 404,
        headers: CORS_HEADERS,
      })
    }

    if (request.method === 'GET') {
      return new Response('Lunas MCP endpoint accepts POST (Streamable HTTP JSON-RPC) only', {
        status: 405,
        headers: { allow: 'POST, OPTIONS', ...CORS_HEADERS },
      })
    }
    if (request.method !== 'POST') {
      return new Response('Method not allowed', {
        status: 405,
        headers: { allow: 'POST, OPTIONS', ...CORS_HEADERS },
      })
    }

    if (env.MCP_LIMIT) {
      const key = request.headers.get('cf-connecting-ip') ?? 'unknown'
      if (!(await env.MCP_LIMIT.limit({ key })).success) {
        return new Response(null, {
          status: 429,
          headers: { ...CORS_HEADERS, 'retry-after': '60' },
        })
      }
    }
    const reader = request.body?.getReader()
    if (!reader) return jsonRpcError(null, -32700, 'Parse error')
    let payload: unknown
    try {
      const bytes = new Uint8Array(32768)
      let size = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (size + value.byteLength > bytes.length) {
          await reader.cancel()
          return new Response(null, { status: 413, headers: CORS_HEADERS })
        }
        bytes.set(value, size)
        size += value.byteLength
      }
      payload = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)),
      )
    } catch {
      return jsonRpcError(null, -32700, 'Parse error')
    } finally {
      reader.releaseLock()
    }

    const messages = Array.isArray(payload) ? payload : [payload]
    if (messages.length === 0 || messages.length > 4) {
      return jsonRpcError(null, -32600, 'Send one to four requests at a time')
    }
    const answers: Response[] = []
    let sawRequest = false
    for (const message of messages) {
      if (
        typeof message !== 'object' ||
        message === null ||
        (message as Record<string, unknown>).jsonrpc !== '2.0'
      ) {
        answers.push(jsonRpcError(null, -32600, 'Invalid request'))
        sawRequest = true
        continue
      }
      const isNotification =
        (message as Record<string, unknown>).id === undefined ||
        (message as Record<string, unknown>).id === null
      if (isNotification) {
        continue
      }
      sawRequest = true
      answers.push(await handleRpc(env, message as Record<string, unknown>))
    }

    if (!sawRequest || answers.length === 0) {
      return new Response(null, { status: 202, headers: CORS_HEADERS })
    }
    if (answers.length === 1) {
      return answers[0]
    }
    const bodies = await Promise.all(answers.map((answer) => answer.json()))
    return jsonResponse(bodies)
  },
} satisfies ExportedHandler<Env>
