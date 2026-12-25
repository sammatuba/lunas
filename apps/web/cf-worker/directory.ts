// Server-only. Wrangler bundles the projection in Worker code, outside out/.
// No file URL, client import, or API action exposes the private columns.
import { z } from 'zod'
import index from '../deployed-artifacts/facilities-index.json'
import featured from '../deployed-artifacts/featured.json'
import { dailyFeatured } from '../src/utilities/discoveryData'
import {
  type Area,
  decodeIndex,
  distanceKm,
  distinctValues,
  type FacilityIndexFile,
  type FacilityRow,
  filterFacilities,
  type IndexedFacility,
  MAX_RESULTS,
  PAGE_SIZE,
  sortFacilities,
} from '../src/utilities/facilitiesQuery'

const text = z.string().max(160).nullish()
const filters = {
  query: text,
  category: text,
  categoryAny: z.array(z.string().max(80)).max(26).nullish(),
  region: text,
  province: text,
  ownership: text,
  serviceCapability: text,
}
const input = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('featured') }),
  z.strictObject({ action: z.literal('options'), region: text }),
  z.strictObject({
    action: z.literal('search'),
    ...filters,
    sort: z.enum(['name-asc', 'name-desc', 'beds-desc']).optional(),
    offset: z
      .number()
      .int()
      .min(0)
      .max(MAX_RESULTS - PAGE_SIZE)
      .default(0),
    limit: z.number().int().min(1).max(PAGE_SIZE).default(PAGE_SIZE),
  }),
  z.strictObject({ action: z.literal('areas'), ...filters }),
  z.strictObject({ action: z.literal('area'), id: z.number().int().nonnegative(), ...filters }),
  z.strictObject({
    action: z.literal('nearby'),
    slots: z.array(z.number().int().nonnegative()).min(1).max(PAGE_SIZE),
  }),
])

// Keep the response independent of additions to the private registry schema.
function card(row: IndexedFacility): FacilityRow {
  const {
    facilityId,
    name,
    facilityType,
    ownership,
    region,
    province,
    cityMunicipality,
    latitude,
    longitude,
    phone,
    serviceCapability,
    bedCapacity,
    categoriesResolved,
  } = row
  return {
    facilityId,
    name,
    facilityType,
    ownership,
    region,
    province,
    cityMunicipality,
    latitude,
    longitude,
    phone,
    serviceCapability,
    bedCapacity,
    categoriesResolved,
  }
}

type Point = IndexedFacility & { latitude: number; longitude: number }
type Group = { bounds: Omit<Area, 'count'>; points: Point[] }

// Split on the longer axis. The bounding circle covers every facility even
// after rounding its centre. Filtering never changes the group or its bounds.
function partition(points: Point[], groups: Group[]) {
  if (!points.length) return
  let south = 90
  let north = -90
  let west = 180
  let east = -180
  for (const point of points) {
    south = Math.min(south, point.latitude)
    north = Math.max(north, point.latitude)
    east = Math.max(east, point.longitude)
    west = Math.min(west, point.longitude)
  }
  if (points.length > PAGE_SIZE * 2) {
    const axis = north - south > east - west ? 'latitude' : 'longitude'
    points.sort((a, b) => a[axis] - b[axis])
    const half = Math.floor(points.length / 2)
    partition(points.slice(0, half), groups)
    partition(points.slice(half), groups)
    return
  }
  const center = {
    latitude: Math.round(50 * (north + south)) / 100,
    longitude: Math.round(50 * (west + east)) / 100,
  }
  const radius = Math.ceil(Math.max(...points.map((point) => distanceKm(center, point))))
  groups.push({ bounds: { ...center, radius, id: groups.length }, points })
}

const facilities = decodeIndex(index as FacilityIndexFile)
const areas: Group[] = []
const mapped = facilities.filter((p): p is Point => p.latitude !== null && p.longitude !== null)
partition(mapped, areas)
// Group lookups supply only geometry. A separate page budget covers the
// named cards, regardless of how many areas the browser needed to rank them.
const slots = new Map<IndexedFacility, number>(mapped.map((point, slot) => [point, slot]))
const capabilities = distinctValues(facilities, 'serviceCapability')
const ownerships = distinctValues(facilities, 'ownership')

function run(request: z.infer<typeof input>): unknown {
  if (request.action === 'featured') {
    return {
      builtAt: featured.builtAt,
      facilities: dailyFeatured(featured.facilities).map((item) => ({
        facilityId: item.facilityId,
        name: item.name,
        facilityType: item.facilityType,
        categories: item.categories,
        cityMunicipality: item.cityMunicipality,
        province: item.province,
        region: item.region,
        ownership: item.ownership,
        serviceCapability: item.serviceCapability,
        bedCapacity: item.bedCapacity,
        phone: item.phone,
        latitude: item.latitude,
        longitude: item.longitude,
      })),
    }
  }
  if (request.action === 'options') {
    return {
      capabilities,
      ownerships,
      provinces: distinctValues(
        filterFacilities(facilities, { region: request.region }),
        'province',
      ),
    }
  }
  if (request.action === 'area') {
    return filterFacilities(areas[request.id]?.points ?? [], request).map((point) => ({
      slot: slots.get(point),
      latitude: point.latitude,
      longitude: point.longitude,
    }))
  }
  if (request.action === 'nearby') {
    return [...new Set(request.slots)].flatMap((slot) => (mapped[slot] ? [card(mapped[slot])] : []))
  }
  if (request.action === 'areas') {
    const matches = new Set(filterFacilities(facilities, request))
    return areas.flatMap(({ bounds, points }) => {
      const count = points.filter((point) => matches.has(point)).length
      return count ? [{ ...bounds, count }] : []
    })
  }
  const matches = filterFacilities(facilities, request)
  const sorted = sortFacilities(matches, request.sort)
  return {
    total: matches.length,
    mappedTotal: matches.filter((row) => row.latitude !== null && row.longitude !== null).length,
    rows: sorted.slice(request.offset, request.offset + request.limit).map(card),
  }
}

const headers = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'cross-origin-resource-policy': 'same-origin',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
  'strict-transport-security': 'max-age=604800',
}

export interface Budget {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

export async function directory(
  request: Request,
  budget?: Budget,
  nearbyBudget?: Budget,
): Promise<Response> {
  const fail = (status: number, extra: Record<string, string> = {}) =>
    new Response(null, { status, headers: { ...headers, ...extra } })

  if (request.method !== 'POST') return fail(405, { allow: 'POST' })
  const origin = request.headers.get('origin')
  if (origin && origin !== new URL(request.url).origin) return fail(403)
  if (request.headers.get('sec-fetch-site') === 'cross-site') return fail(403)
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') {
    return fail(415)
  }
  const key = request.headers.get('cf-connecting-ip') ?? 'unknown'
  if (budget) {
    const { success } = await budget.limit({ key })
    if (!success) return fail(429, { 'retry-after': '60' })
  }

  const reader = request.body?.getReader()
  if (!reader) return fail(400)
  let payload: unknown
  try {
    const bytes = new Uint8Array(4096)
    let length = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (length + value.byteLength > bytes.length) {
        await reader.cancel()
        return fail(413)
      }
      bytes.set(value, length)
      length += value.byteLength
    }
    payload = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)),
    )
  } catch {
    return fail(400)
  } finally {
    reader.releaseLock()
  }
  const parsed = input.safeParse(payload)
  if (!parsed.success) return fail(400)
  if (parsed.data.action === 'nearby' && nearbyBudget) {
    const { success } = await nearbyBudget.limit({ key })
    if (!success) return fail(429, { 'retry-after': '60' })
  }
  return Response.json(run(parsed.data), { headers })
}
