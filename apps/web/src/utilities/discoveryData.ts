// The landing embeds aggregate counts and requests only today's featured cards.

export interface SummaryCategory {
  slug: string
  label: string
  count: number
}

export interface SummaryGroup {
  slug: string
  label: string
  count: number
  categories: SummaryCategory[]
}

export interface RegistrySummary {
  builtAt: string
  /** Content version of facilities-index.json. */
  indexVersion: string
  totals: {
    facilities: number
    withCoordinates: number
    categories: number
    regions: number
  }
  groups: SummaryGroup[]
  regions: Array<{ region: string; count: number }>
}

export interface FeaturedFacility {
  facilityId: string
  name: string
  facilityType: string
  /** '|'-joined category slugs; null when the source records none. */
  categories: string | null
  cityMunicipality: string
  province: string
  region: string
  ownership: string
  serviceCapability: string | null
  bedCapacity: number | null
  phone: string
  latitude: number | null
  longitude: number | null
  score?: number
}

export interface FeaturedPool {
  builtAt: string
  facilities: FeaturedFacility[]
}

export async function fetchFeatured(): Promise<FeaturedPool> {
  const options = {
    method: 'POST',
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'featured' }),
  } as const
  const response = await fetch('/api/directory', options)
  if (!response.ok) {
    throw new Error(`featured fetch failed: HTTP ${response.status}`)
  }
  return (await response.json()) as FeaturedPool
}

const FEATURED_VISIBLE = 8

/**
 * Deterministic daily rotation: the same 8 facilities for everyone on a given
 * day (cacheable, testable), a different set tomorrow. The pool itself is
 * built deterministically by the artifact script; this only permutes it.
 */
export function dailyFeatured(pool: FeaturedFacility[], date = new Date()): FeaturedFacility[] {
  if (pool.length === 0) {
    return []
  }
  const dayStamp = Number(
    `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(
      date.getUTCDate(),
    ).padStart(2, '0')}`,
  )
  const rotated: FeaturedFacility[] = []
  const taken = new Set<number>()
  let cursor = dayStamp % pool.length
  while (rotated.length < Math.min(FEATURED_VISIBLE, pool.length)) {
    while (taken.has(cursor)) {
      cursor = (cursor + 1) % pool.length
    }
    taken.add(cursor)
    rotated.push(pool[cursor]!)
    cursor = (cursor + (dayStamp % 7) + 3) % pool.length
  }
  return rotated
}
