import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { HospitalFacilitySchema } from '@lunas/contracts'
import { describe, expect, it } from 'vitest'
import { loadFacilityRegistry } from '@/utilities/facilityRegistry'

/**
 * Integration tests against the committed artifacts (the production data
 * plane): the provenance chain and the registry contract over the full
 * dataset, the same rows the static site serves.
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
