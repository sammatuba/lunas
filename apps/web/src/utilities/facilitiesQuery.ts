// Shared pure search and ranking functions. Only the search Worker opens the
// registry index. The browser receives one page of cards at a time.
import { misspelledRegionsFor, resolveRegion } from './regions'

/** A facility as the discovery list, map and suggestions use it. */
export interface FacilityRow {
  facilityId: string
  name: string
  facilityType: string
  ownership: string | null
  region: string
  province: string
  cityMunicipality: string
  latitude: number | null
  longitude: number | null
  phone: string | null
  serviceCapability: string | null
  bedCapacity: number | null
  categoriesResolved: string
  distanceKm?: number
}

/** Lowercase without accents, so "Paranaque" finds "PARAÑAQUE". */
function foldText(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** A row plus the values only filters and text search read. */
export interface IndexedFacility extends FacilityRow {
  secondaryProvince: string | null
  searchText: string
}

type Column = Array<string | number | null> | { values: string[]; rows: number[] }

export interface FacilityIndexFile {
  count: number
  columns: Record<string, Column>
}

/** Result ordering. Near-me always ranks by distance: that is its point. */
export type SortOption = 'name-asc' | 'name-desc' | 'beds-desc'

export interface FacilityFilters {
  query?: string | null
  /** One specific category slug. */
  category?: string | null
  /** Any-of category slugs (a category group); rows matching one qualify. */
  categoryAny?: string[] | null
  /** Canonical region slug, or any recorded spelling of the region. */
  region?: string | null
  province?: string | null
  /** A recorded value, or '~unrecorded' for rows that record none. */
  serviceCapability?: string | null
  /** 'Government' / 'Private', or '~unrecorded' for rows that record none. */
  ownership?: string | null
}

export interface SearchParams extends FacilityFilters {
  offset?: number
  sort?: SortOption
  limit?: number
}

export interface NearbyParams extends FacilityFilters {
  latitude: number
  longitude: number
  offset?: number
}

export interface SearchResultPage {
  /** The matches for this page, in order. */
  rows: FacilityRow[]
  /** How many facilities match in all. */
  total: number
  mappedTotal: number
  /** Only the loaded cards with coordinates. */
  mapped: FacilityRow[]
}

const SEARCHED_COLUMNS = [
  'name',
  'cityMunicipality',
  'province',
  'region',
  'address',
  'barangay',
  'categoriesResolved',
  'secondaryCityMunicipality',
  'secondaryProvince',
  'secondaryAddress',
]

/** Turns the column file back into rows. Exported for the tests. */
export function decodeIndex(file: FacilityIndexFile): IndexedFacility[] {
  const read = (name: string): ((row: number) => string | number | null) => {
    const column = file.columns[name]
    if (!column) {
      throw new Error(`facility index has no ${name} column`)
    }
    if (Array.isArray(column)) {
      return (row) => column[row] ?? null
    }
    return (row) => column.values[column.rows[row] ?? -1] ?? null
  }
  const text = (name: string) => read(name) as (row: number) => string
  const optionalText = (name: string) => read(name) as (row: number) => string | null
  const optionalNumber = (name: string) => read(name) as (row: number) => number | null

  const facilityId = text('facilityId')
  const name = text('name')
  const facilityType = text('facilityType')
  const ownership = optionalText('ownership')
  const region = text('region')
  const province = text('province')
  const cityMunicipality = text('cityMunicipality')
  const latitude = optionalNumber('latitude')
  const longitude = optionalNumber('longitude')
  const phone = optionalText('phone')
  const serviceCapability = optionalText('serviceCapability')
  const bedCapacity = optionalNumber('bedCapacity')
  const categoriesResolved = text('categoriesResolved')
  const secondaryProvince = optionalText('secondaryProvince')
  const searched = SEARCHED_COLUMNS.map(read)

  return Array.from({ length: file.count }, (_, row) => ({
    facilityId: facilityId(row),
    name: name(row),
    facilityType: facilityType(row),
    ownership: ownership(row),
    region: region(row),
    province: province(row),
    cityMunicipality: cityMunicipality(row),
    latitude: latitude(row),
    longitude: longitude(row),
    phone: phone(row),
    serviceCapability: serviceCapability(row),
    bedCapacity: bedCapacity(row),
    categoriesResolved: categoriesResolved(row),
    secondaryProvince: secondaryProvince(row),
    searchText: foldText(
      searched
        .map((value) => value(row))
        .filter((value) => value !== null)
        .join(' '),
    ),
  }))
}

type Predicate = (facility: IndexedFacility) => boolean

function recordedAs(field: 'serviceCapability' | 'ownership', value: string): Predicate {
  return value === '~unrecorded'
    ? (facility) => facility[field] === null
    : (facility) => facility[field] === value
}

function hasCategory(slugs: string[]): Predicate {
  const wanted = new Set(slugs)
  return (facility) => facility.categoriesResolved.split('|').some((slug) => wanted.has(slug))
}

/** Every word must appear, in any order. */
function matchesQuery(query: string): Predicate[] {
  return foldText(query)
    .trim()
    .split(/\s+/)
    .slice(0, 8)
    .filter((word) => word.length > 0)
    .map((word) => {
      const regions = misspelledRegionsFor(word)
      return (facility) => facility.searchText.includes(word) || regions.includes(facility.region)
    })
}

/** The facilities every given filter accepts, in index order. List, map and
 * near-me all go through here, so they always agree. */
export function filterFacilities(
  facilities: IndexedFacility[],
  filters: FacilityFilters,
): IndexedFacility[] {
  const predicates = matchesQuery(filters.query ?? '')
  if (filters.category) {
    predicates.push(hasCategory([filters.category]))
  }
  if (filters.categoryAny && filters.categoryAny.length > 0) {
    predicates.push(hasCategory(filters.categoryAny))
  }
  if (filters.region) {
    // Every recorded spelling counts, so a filter always equals its region hub.
    const recorded = resolveRegion(filters.region)?.recordedValues ?? [filters.region]
    predicates.push((facility) => recorded.includes(facility.region))
  }
  if (filters.province) {
    // DOH and PhilHealth name some places differently ("CEBU" vs "CEBU CITY").
    const { province } = filters
    predicates.push(
      (facility) => facility.province === province || facility.secondaryProvince === province,
    )
  }
  if (filters.serviceCapability) {
    predicates.push(recordedAs('serviceCapability', filters.serviceCapability))
  }
  if (filters.ownership) {
    predicates.push(recordedAs('ownership', filters.ownership))
  }
  return facilities.filter((facility) => predicates.every((accepts) => accepts(facility)))
}

/** Sorts matches that are in index (name) order. Unrecorded bed capacity
 * never outranks a recorded one, and ties keep the name order. */
export function sortFacilities<T extends FacilityRow>(matches: T[], sort?: SortOption): T[] {
  if (sort === 'name-desc') {
    return [...matches].reverse()
  }
  if (sort === 'beds-desc') {
    return [...matches].sort((a, b) => (b.bedCapacity ?? -1) - (a.bedCapacity ?? -1))
  }
  return matches
}

const EARTH_RADIUS_KM = 6371
const radians = (degrees: number) => (degrees * Math.PI) / 180

export function distanceKm(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
): number {
  const chord =
    Math.sin(radians(to.latitude - from.latitude) / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(radians(to.longitude - from.longitude) / 2) ** 2
  return EARTH_RADIUS_KM * 2 * Math.asin(Math.sqrt(Math.min(1, chord)))
}

/** Facilities with coordinates, nearest first. */
export function rankByDistance(
  matches: FacilityRow[],
  origin: { latitude: number; longitude: number },
): FacilityRow[] {
  return matches
    .flatMap((facility) => {
      const { latitude, longitude } = facility
      return latitude === null || longitude === null
        ? []
        : [{ ...facility, distanceKm: distanceKm(origin, { latitude, longitude }) }]
    })
    .sort((a, b) => a.distanceKm - b.distanceKm)
}

/** The recorded values a filter can offer, sorted. */
export function distinctValues(
  facilities: IndexedFacility[],
  field: 'province' | 'serviceCapability' | 'ownership',
): string[] {
  const values = new Set<string>()
  for (const facility of facilities) {
    for (const value of field === 'province'
      ? [facility.province, facility.secondaryProvince]
      : [facility[field]]) {
      if (value) values.add(value)
    }
  }
  return [...values].sort()
}

export const PAGE_SIZE = 24
export const MAX_RESULTS = PAGE_SIZE * 5
export const SEARCH_PATH = '/api/directory'

/** The bounds of a group of public facilities. These do not describe a visitor. */
export interface Area {
  id: number
  latitude: number
  longitude: number
  radius: number
  count: number
}

export interface FilterOptions {
  provinces: string[]
  capabilities: string[]
  ownerships: string[]
}

export class DirectoryBusy extends Error {}

async function query<T>(body: object, signal?: AbortSignal): Promise<T> {
  const options = {
    method: 'POST',
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  } as const
  const response = await fetch(SEARCH_PATH, options)
  if (response.status === 429) throw new DirectoryBusy()
  if (!response.ok) throw new Error('Directory request failed')
  return response.json() as Promise<T>
}

export function filterOptions(region: string | null, signal: AbortSignal): Promise<FilterOptions> {
  return query({ action: 'options', region }, signal)
}

// Explicit fields only. Never serialize the caller's location, even on retries.
function publicFilters(params: FacilityFilters): FacilityFilters {
  const { query, category, categoryAny, region, province, serviceCapability, ownership } = params
  return { query, category, categoryAny, region, province, serviceCapability, ownership }
}

export async function searchFacilities(
  params: SearchParams,
  signal?: AbortSignal,
): Promise<SearchResultPage> {
  const { rows, total, mappedTotal } = await query<{
    rows: FacilityRow[]
    total: number
    mappedTotal: number
  }>(
    {
      action: 'search',
      ...publicFilters(params),
      sort: params.sort,
      offset: params.offset,
      limit: params.limit,
    },
    signal,
  )
  return {
    rows,
    total,
    mappedTotal,
    mapped: rows.filter((r) => r.latitude !== null && r.longitude !== null),
  }
}

// The Worker supplies only group bounds and counts. The browser can exclude
// an area once its closest possible point is farther away than the last card.
// This gives an exact nearest-first result without uploading a GPS position.
export async function nearbyFacilities(
  params: NearbyParams,
  signal?: AbortSignal,
): Promise<SearchResultPage> {
  const filters = publicFilters(params)
  const areas = await query<Area[]>({ action: 'areas', ...filters }, signal)
  const total = areas.reduce((count, area) => count + area.count, 0)
  const offset = params.offset ?? 0
  const take = Math.min(offset + PAGE_SIZE, MAX_RESULTS, total)
  const candidates = areas
    .map((area) => ({
      id: area.id,
      lower: Math.max(0, distanceKm(params, area) - area.radius),
    }))
    .sort((a, b) => a.lower - b.lower)
  type Point = { slot: number; latitude: number; longitude: number }
  let best: { slot: number; distanceKm: number }[] = []
  for (let i = 0; i < candidates.length && take > 0; i += 3) {
    const last = best[take - 1]?.distanceKm ?? Infinity
    if (candidates[i]!.lower > last) break
    const group = candidates.slice(i, i + 3).filter((area) => area.lower <= last)
    const rows = await Promise.all(
      group.map(({ id }) => query<Point[]>({ action: 'area', id, ...filters }, signal)),
    )
    const points = rows
      .flat()
      .map((point) => ({ slot: point.slot, distanceKm: distanceKm(params, point) }))
    best = [...best, ...points]
      .sort((a, b) => a.distanceKm - b.distanceKm || a.slot - b.slot)
      .slice(0, take)
  }
  // Do not send the distance order or the user's position. Only request
  // cards for the next page, even when several groups overlap the search.
  const slots = best
    .slice(offset)
    .map((point) => point.slot)
    .sort((a, b) => a - b)
  const cards = slots.length ? await query<FacilityRow[]>({ action: 'nearby', slots }, signal) : []
  const rows = rankByDistance(cards, params)
  return { rows, total, mappedTotal: total, mapped: rows }
}
