// Cities, provinces and regions a visitor can choose. Only one facility in ten
// has map coordinates, but every facility records a city, so the city is what
// makes the whole registry reachable.
//
// The two registries spell one place several ways ("CITY OF TAGUM (Capital)"
// and "TAGUM"; Quezon City under three "provinces"). These rules group those
// spellings for search and for the picker's own labels. Records keep the
// recorded text (VISUAL-STANDARD rule 13).
import {
  CANONICAL_REGIONS,
  type CanonicalRegion,
  regionBySlug,
  regionForRecordedValue,
} from './regions'

export type PlaceKind = 'city' | 'province' | 'region'

export interface Place {
  id: string
  name: string
  kind: PlaceKind
  /** The province or region around it, for telling two San Juans apart. */
  within: string
  /** The next wider place to try when this one has no match. */
  wider: string | null
  count: number
  /** Middle of the recorded coordinates in a city, or null when none has any. */
  center: { latitude: number; longitude: number } | null
}

export interface PlaceSource {
  region: string
  province: string
  cityMunicipality: string
  latitude: number | null
  longitude: number | null
}

/** Lowercase without accents, so "Paranaque" finds "Parañaque". */
export function foldText(value: string): string {
  // Nearly every record is plain ASCII, and the Worker folds 15,000 at startup.
  if (/^[ -~]*$/.test(value)) return value.toLowerCase()
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function kebab(value: string): string {
  return foldText(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** 15,000 rows repeat about 1,700 names. The Worker reads them all at startup. */
function once(read: (value: string) => string): (value: string) => string {
  const seen = new Map<string, string>()
  return (value) => {
    const known = seen.get(value)
    if (known !== undefined) return known
    const result = read(value)
    seen.set(value, result)
    return result
  }
}

/** Recorded text without "(Capital)", "(HUC)" and other notes, abbreviations opened. */
const plainName = once((value) =>
  value
    .replace(/\(.*?\)/g, ' ')
    .replace(/\bSTO\b\.?/gi, 'SANTO')
    .replace(/\bSTA\b\.?/gi, 'SANTA')
    .replace(/\bGEN\b\./gi, 'GENERAL')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.-]+|[\s,.-]+$/g, ''),
)

const IS_CITY = /\bcity\b/i

/** Spellings no general rule can join, and the name each one gets. */
const CITY_ALIASES: Record<string, string> = {
  'island garden samal': 'samal',
  'p agadian': 'pagadian',
  ozamis: 'ozamiz',
  pangantocan: 'pangantucan',
  pozorubio: 'pozorrubio',
}

/** Names people type for a city: a short form, or a district known by itself. */
const TYPED_NAMES = new Map([
  ...Object.entries(CITY_ALIASES),
  ['sta', 'santa'],
  ['sto', 'santo'],
  ['qc', 'quezon city'],
  ['cdo', 'cagayan de oro city'],
  ['gensan', 'general santos city'],
  ['kalookan', 'caloocan city'],
  ['bgc', 'taguig city'],
  ['alabang', 'muntinlupa city'],
  ['batasan', 'quezon city'],
  ['cubao', 'quezon city'],
  ['diliman', 'quezon city'],
  ['fairview', 'quezon city'],
  ['novaliches', 'quezon city'],
  ['lahug', 'cebu city'],
  ['talamban', 'cebu city'],
])

/** Typed words as the place list writes them: "Sta. Rosa" is "Santa Rosa". */
export function placeWords(typed: string): string[] {
  const words = foldText(typed)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
  const named = words.flatMap((word) => TYPED_NAMES.get(word)?.split(' ') ?? word)
  // "Cubao, Quezon City" names one city, not two.
  return named.length > words.length ? [...new Set(named)] : named
}

/** "CITY OF TAGUM (Capital)" and "TAGUM" share one key. */
const cityKey = once((value) => {
  const key = foldText(plainName(value))
    .replace(/\bcity of\b|\bmunicipality of\b|\bcity\b|, manila$/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return CITY_ALIASES[key] ?? key
})

const MANILA = 'Manila'

const PROVINCE_ALIASES: Record<string, string> = {
  cotabato: 'North Cotabato',
  mountain: 'Mountain Province',
  'western samar': 'Samar',
  'maguindanao del norte': 'Maguindanao',
  'maguindanao del sur': 'Maguindanao',
}

/** PhilHealth files these under a neighbouring regional office. A search in
 * either region finds them; the region pages follow the recorded region. */
const HOME_REGIONS: Record<string, string> = {
  Batangas: 'calabarzon',
  Rizal: 'calabarzon',
  'cotabato city': 'armm-barmm',
}

const LOWERCASE_WORDS = new Set(['de', 'del', 'ng', 'y', 'of'])

const titleCase = once((value) =>
  value
    .toLowerCase()
    .split(' ')
    .map((word, index) =>
      index > 0 && LOWERCASE_WORDS.has(word)
        ? word
        : word.replace(
            /(^|[-/])(\p{L})/gu,
            (_, lead: string, letter: string) => lead + letter.toUpperCase(),
          ),
    )
    .join(' '),
)

/** "CITY OF TAGUM (Capital)" without the words that only say it is a city. */
const cityLabel = once((value) => {
  const name = plainName(value)
    .replace(/\bCITY OF\b|\bMUNICIPALITY OF\b|\bCITY\b|, MANILA$/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return CITY_ALIASES[foldText(name)] ?? name
})

/** The province a row belongs to, or null when the "province" is the city
 * itself or a Metro Manila district, as PhilHealth and DOH record them. */
function provinceName(row: PlaceSource, city: string): string | null {
  const recorded = plainName(row.province)
  // Manila's districts are recorded as cities; they belong to one Manila.
  if (/CITY OF MANILA/i.test(recorded)) return MANILA
  if (/^NCR\b/i.test(recorded) || IS_CITY.test(recorded)) return null
  if (cityKey(recorded) === city && row.region.includes('(NCR)')) return null
  return PROVINCE_ALIASES[foldText(recorded)] ?? titleCase(recorded)
}

/** The median ignores a stray pin; three decimals is about 100 metres. */
function middle(points: ReadonlyArray<[number, number]>): Place['center'] {
  if (points.length === 0) return null
  const median = (axis: 0 | 1) => {
    const values = points.map((point) => point[axis]).sort((a, b) => a - b)
    return Math.round((values[Math.floor(values.length / 2)] ?? 0) * 1000) / 1000
  }
  return { latitude: median(0), longitude: median(1) }
}

interface Group {
  region: CanonicalRegion
  province: string | null
  names: Map<string, number>
  isCity: boolean
  rows: number[]
  points: Array<[number, number]>
}

export interface PlaceIndex {
  places: Place[]
  /** Row numbers of the source that belong to each place. */
  rowsByPlace: Map<string, number[]>
}

/** Groups the rows of a registry into places. The ids depend only on names, so
 * a link such as /?place=quezon-city keeps working from build to build. */
export function buildPlaces(source: readonly PlaceSource[]): PlaceIndex {
  // First pass: which provinces does each city name appear under in a region?
  const provincesOf = new Map<string, Map<string, boolean>>()
  const readRow = (row: PlaceSource) => {
    const key = cityKey(row.cityMunicipality)
    const province = provinceName(row, key)
    const recorded = regionForRecordedValue(row.region)
    const isCity = IS_CITY.test(row.cityMunicipality)
    const home = HOME_REGIONS[province ?? (isCity ? `${key} city` : '')]
    const region = (home && regionBySlug(home)) || recorded
    const scope = `${region?.slug ?? ''}|${key}`
    if (province) {
      const seen = provincesOf.get(scope) ?? new Map<string, boolean>()
      seen.set(province, seen.get(province) || isCity)
      provincesOf.set(scope, seen)
    }
    const group: Group | null = null
    return {
      region,
      recorded,
      key,
      province,
      isCity,
      scope,
      name: cityLabel(row.cityMunicipality),
      group: group as Group | null,
    }
  }
  // 15,000 rows name about 3,000 different places: read each one once.
  const seenRows = new Map<string, Map<string, Map<string, ReturnType<typeof readRow>>>>()
  const inner = <T>(outer: Map<string, Map<string, T>>, key: string): Map<string, T> => {
    const known = outer.get(key)
    if (known) return known
    const made = new Map<string, T>()
    outer.set(key, made)
    return made
  }
  const read = source.map((row) => {
    const cities = inner(inner(seenRows, row.region), row.province)
    const entry = cities.get(row.cityMunicipality) ?? readRow(row)
    cities.set(row.cityMunicipality, entry)
    return entry
  })

  // Second pass: a row that names no real province joins the matching city.
  const groups = new Map<string, Group>()
  const groupOf = (entry: ReturnType<typeof readRow>, region: CanonicalRegion): Group => {
    let { province } = entry
    if (!province) {
      const known = [...(provincesOf.get(entry.scope) ?? [])]
      const match = known.length === 1 ? known[0] : known.find(([, named]) => named)
      province = match?.[0] ?? null
    }
    const id = `${entry.scope}|${province ?? ''}`
    const group: Group = groups.get(id) ?? {
      region,
      province,
      names: new Map(),
      isCity: false,
      rows: [],
      points: [],
    }
    groups.set(id, group)
    return group
  }
  source.forEach((row, index) => {
    const entry = read[index]
    if (!entry?.region || !entry.key) return
    entry.group ??= groupOf(entry, entry.region)
    const { group } = entry
    group.names.set(entry.name, (group.names.get(entry.name) ?? 0) + 1)
    group.isCity ||= entry.isCity
    group.rows.push(index)
    if (row.latitude !== null && row.longitude !== null) {
      group.points.push([row.latitude, row.longitude])
    }
  })

  const places: Place[] = []
  const rowsByPlace = new Map<string, number[]>()
  const add = (place: Omit<Place, 'count'>, rows: number[]) => {
    places.push({ ...place, count: rows.length })
    rowsByPlace.set(place.id, rows)
  }

  const cities = [...groups.values()].map((group) => {
    // Prefer a spelling that keeps its "ñ", then the most common one.
    const accented = (value: string) => Number(foldText(value) !== value.toLowerCase())
    const [name = ''] = [...group.names]
      .sort(([a, x], [b, y]) => accented(b) - accented(a) || y - x || a.localeCompare(b))
      .map(([spelling]) => spelling)
    return { group, name: `${titleCase(name)}${group.isCity ? ' City' : ''}` }
  })
  const uses = new Map<string, number>(CANONICAL_REGIONS.map(({ slug }) => [slug, 1]))
  for (const { name } of cities) uses.set(kebab(name), (uses.get(kebab(name)) ?? 0) + 1)

  const provinceId = (province: string) =>
    province === MANILA ? 'manila' : `${kebab(province)}-province`
  const provinces = new Map<string, Pick<Group, 'region' | 'rows' | 'points'>>()

  for (const { group, name } of cities) {
    const { province, region, rows, points } = group
    const within = province ?? region.shortLabel
    if (province) {
      const wide = provinces.get(province) ?? { region, rows: [], points: [] }
      wide.rows.push(...rows)
      wide.points.push(...points)
      provinces.set(province, wide)
    }
    // Rows that say only "City of Manila" count toward the whole city.
    if (province === MANILA && name.startsWith(MANILA)) continue
    const shared = province === MANILA || (uses.get(kebab(name)) ?? 0) > 1
    add(
      {
        id: shared ? `${kebab(name)}-${kebab(within)}` : kebab(name),
        name,
        kind: 'city',
        within,
        wider: province ? provinceId(province) : region.slug,
        center: province === MANILA ? null : middle(points),
      },
      rows,
    )
  }
  for (const [province, { region, rows, points }] of provinces) {
    add(
      {
        id: provinceId(province),
        name: province,
        kind: province === MANILA ? 'city' : 'province',
        within: region.shortLabel,
        wider: region.slug,
        center: province === MANILA ? middle(points) : null,
      },
      rows,
    )
  }
  const byRegion = new Map<CanonicalRegion, number[]>(
    CANONICAL_REGIONS.map((region) => [region, []]),
  )
  read.forEach((entry, index) => {
    if (entry.recorded) byRegion.get(entry.recorded)?.push(index)
    if (entry.region && entry.region !== entry.recorded) byRegion.get(entry.region)?.push(index)
  })
  for (const [region, rows] of byRegion) {
    if (rows.length === 0) continue
    add(
      {
        id: region.slug,
        name: region.shortLabel,
        kind: 'region',
        within: 'Philippines',
        wider: null,
        center: null,
      },
      rows,
    )
  }

  places.sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
  return { places, rowsByPlace }
}

/** Places whose name starts with the typed words, busiest first. */
export function matchPlaces(places: readonly Place[], typed: string, limit = 8): Place[] {
  const words = placeWords(typed)
  if (words.length === 0) return []
  const score = (place: Place): number => {
    const name = placeWords(place.name)
    const around = placeWords(place.within)
    const starts = (list: string[], word: string) => list.some((part) => part.startsWith(word))
    if (!words.every((word) => starts(name, word) || starts(around, word))) return -1
    return (name[0]?.startsWith(words[0]!) ? 2 : 0) + (starts(name, words[0]!) ? 1 : 0)
  }
  const found = places
    .map((place) => ({ place, points: score(place) }))
    .filter(({ points }) => points > 0)
    .sort((a, b) => b.points - a.points || b.place.count - a.place.count)
    .map(({ place }) => place)
  return (found.length > 0 ? found : closePlaces(places, typed)).slice(0, limit)
}

/** How many letters must change to turn one word into the other. */
function lettersApart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i]
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    row = next
  }
  return row[b.length] ?? 0
}

/** One letter away from a town: vaccine, molar, news, and a village in Muntinlupa. */
const NOT_PLACES = new Set(['bakuna', 'bagang', 'balita', 'bayanan'])

/** People mix up these first letters, and hardly any others. */
const firstSound = (word: string) =>
  (word[0] ?? '').replace(/[kvfz]/, (letter) => ({ k: 'c', v: 'b', f: 'p', z: 's' })[letter] ?? '')

/** Places spelled almost as typed ("dasmarinyas"), closest and busiest first. */
export function closePlaces(places: readonly Place[], typed: string): Place[] {
  const plain = (words: string[]) => words.filter((word) => word !== 'city').join('')
  const wanted = plain(placeWords(typed))
  // In a short name, one other letter is often another town.
  if (wanted.length < 6 || NOT_PLACES.has(wanted)) return []
  const allowed = wanted.length < 10 ? 1 : 2
  return (
    places
      .map((place) => ({ place, name: plain(placeWords(place.name)) }))
      // "Alabang" is not Malabang.
      .filter(({ name }) => firstSound(name) === firstSound(wanted))
      .map(({ place, name }) => ({ place, apart: lettersApart(wanted, name) }))
      .filter(({ apart }) => apart <= allowed)
      .sort((a, b) => a.apart - b.apart || b.place.count - a.place.count)
      .map(({ place }) => place)
  )
}

/** The city whose recorded facilities sit closest to a position. Runs in the
 * browser, so the position stays on the device. */
export function nearestCity(
  places: readonly Place[],
  origin: { latitude: number; longitude: number },
): Place | null {
  let best: Place | null = null
  let shortest = Number.POSITIVE_INFINITY
  const east = Math.cos((origin.latitude * Math.PI) / 180)
  for (const place of places) {
    if (place.kind !== 'city' || !place.center) continue
    const distance =
      (place.center.latitude - origin.latitude) ** 2 +
      ((place.center.longitude - origin.longitude) * east) ** 2
    if (distance < shortest) {
      shortest = distance
      best = place
    }
  }
  // About 60 km. Farther than that, the visitor is probably not in any of them.
  return shortest < 0.3 ? best : null
}
