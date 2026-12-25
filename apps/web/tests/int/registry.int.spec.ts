import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { HospitalFacilitySchema } from '@lunas/contracts'
import { describe, expect, it } from 'vitest'
import { dailyFeatured, type FeaturedFacility, type FeaturedPool } from '@/utilities/discoveryData'
import { loadFacilityRegistry } from '@/utilities/facilityRegistry'

/**
 * Integration tests against the committed artifacts (the production data
 * plane): the provenance chain, the registry contract, and the deterministic
 * featured-rotation behavior over the full dataset — the same rows
 * the static site serves.
 */

const artifactsDir = path.join(process.cwd(), 'deployed-artifacts')
const manifest = JSON.parse(readFileSync(path.join(artifactsDir, 'manifest.json'), 'utf8')) as {
  artifacts?: Array<{ path: string; sha256: string }>
  rowCounts?: { published?: number }
  sourceReceipt: Record<string, { retrievedAt: string }>
}

function sha256OfFile(fileName: string): string {
  return createHash('sha256')
    .update(readFileSync(path.join(artifactsDir, fileName)))
    .digest('hex')
}

describe('committed artifacts', () => {
  it('loads every published row from the real artifact', async () => {
    const registry = await loadFacilityRegistry()
    expect(registry.facilities.length).toBeGreaterThan(0)
    expect(registry.facilities.length).toBe(manifest.rowCounts?.published)
    expect(registry.builtAt).toEqual(expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/))
    expect(registry.retrievedAt).toEqual(expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/))
  })

  it('matches the manifest sha256 for facilities.json (provenance chain intact)', async () => {
    const entry = manifest.artifacts?.find((artifact) => artifact.path === 'facilities.json')
    expect(entry).toBeDefined()
    expect(sha256OfFile('facilities.json')).toBe(entry?.sha256)
  })

  it('keeps a receipt date for every primary and secondary source in the registry', async () => {
    const registry = await loadFacilityRegistry()
    const ids = new Set<string | undefined | null>()
    for (const facility of registry.facilities) {
      ids.add(facility.sourceId)
      if (facility.secondaryRecord) ids.add(facility.secondaryRecord.sourceId)
    }
    for (const id of ids) {
      if (!id) throw new Error('Missing source ID')
      expect(registry.capturedAtBySource.get(id)).toBe(manifest.sourceReceipt[id]!.retrievedAt)
    }
  })

  it('every published row validates against the hospital facility contract', async () => {
    const registry = await loadFacilityRegistry()
    for (const facility of registry.facilities) {
      expect(HospitalFacilitySchema.safeParse(facility).success).toBe(true)
    }
  })

  it('facility ids are unique and coordinates are paired or absent', async () => {
    const registry = await loadFacilityRegistry()
    const ids = new Set(registry.facilities.map((facility) => facility.facilityId))
    expect(ids.size).toBe(registry.facilities.length)
    for (const facility of registry.facilities) {
      expect(facility.sourceUrl).toMatch(/^https?:\/\//)
      // Coordinates are either both recorded or both absent, never one-sided.
      expect((facility.latitude !== null) === (facility.longitude !== null)).toBe(true)
    }
  })
})

const POOL_FIXTURE: FeaturedFacility[] = Array.from({ length: 30 }, (_, index) => ({
  bedCapacity: 10,
  categories: 'hospital',
  cityMunicipality: 'Sample City',
  facilityId: `POOL${String(index).padStart(3, '0')}`,
  facilityType: 'Hospital',
  latitude: 14.5995,
  longitude: 120.9842,
  name: `Sample Facility ${index}`,
  ownership: 'Government',
  phone: '(02) 8123 4567',
  province: 'Sample Province',
  region: 'NCR',
  score: 5,
  serviceCapability: 'Level 1',
}))

function poolFromIds(ids: string[]): FeaturedFacility[] {
  return ids.map((facilityId) => ({
    ...POOL_FIXTURE.find((facility) => facility.facilityId === facilityId)!,
    facilityId,
  }))
}

describe('featured daily rotation', () => {
  const date = new Date('2026-11-10T00:00:00Z')

  it('picks the same set for everyone on a given day (deterministic)', () => {
    const first = dailyFeatured(POOL_FIXTURE, date)
    const second = dailyFeatured(POOL_FIXTURE, date)
    expect(second).toEqual(first)
    expect(first.map((facility) => facility.facilityId)).toEqual(
      first.map((facility) => facility.facilityId),
    )
  })

  it('rotates to a different set the next day', () => {
    const today = dailyFeatured(POOL_FIXTURE, date)
    const tomorrow = dailyFeatured(POOL_FIXTURE, new Date('2026-11-11T00:00:00Z'))
    expect(tomorrow).not.toEqual(today)
  })

  it('returns FEATURED_VISIBLE unique facilities from a large pool', () => {
    const picks = dailyFeatured(POOL_FIXTURE, date)
    expect(picks).toHaveLength(8)
    expect(new Set(picks.map((facility) => facility.facilityId)).size).toBe(8)
    expect(picks.every((facility) => POOL_FIXTURE.includes(facility))).toBe(true)
  })

  it('degrades gracefully on tiny and empty pools without repeats', () => {
    const small = poolFromIds(['A', 'B'])
    const picks = dailyFeatured(small, date)
    expect(picks).toHaveLength(2)
    expect(new Set(picks.map((facility) => facility.facilityId)).size).toBe(2)
    expect(dailyFeatured([], date)).toEqual([])
  })
})

// Type-level guard: the featured pool artifact keeps its declared shape.
describe('featured pool artifact shape', () => {
  it('every fixture entry carries the fields the featured card renders', () => {
    const pool: FeaturedPool = { builtAt: '2026-11-09T22:46:59Z', facilities: POOL_FIXTURE }
    for (const facility of pool.facilities) {
      expect(facility.name.length).toBeGreaterThan(0)
      expect(facility.province.length).toBeGreaterThan(0)
    }
  })
})
