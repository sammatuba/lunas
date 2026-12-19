import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadFacilityRegistry } from '@/utilities/facilityRegistry'

/**
 * Artifact/schema drift behavior: rows violating the published hospital
 * facility contract are skipped with a warning and counted (intent criterion
 * 6), and a drifted manifest degrades to null timestamps instead of throwing.
 */

const validRow: Record<string, unknown> = {
  address: 'Rizal Street',
  barangay: 'Poblacion',
  bedCapacity: 50,
  cityMunicipality: 'Sample City',
  coordinatePrecision: 'exact',
  email: null,
  facilityId: 'DOH0001',
  facilityType: 'Hospital',
  latitude: 14.5995,
  longitude: 120.9842,
  name: 'Sample General Hospital',
  ownership: null,
  phone: null,
  province: 'Sample Province',
  region: 'NCR',
  serviceCapability: 'Level 2',
  sourceUpdatedAt: '2026-08-25T10:00:00Z',
  sourceUrl: 'https://example.com/facility/DOH0001',
  website: null,
}

function variant(overrides: Record<string, unknown>): Record<string, unknown> {
  return { ...validRow, ...overrides }
}

const driftDirs: string[] = []

function driftDirWith(hospitals: unknown[], manifest?: unknown): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'dhf-drift-'))
  driftDirs.push(dir)
  writeFileSync(path.join(dir, 'facilities.json'), JSON.stringify(hospitals))
  if (manifest !== undefined) {
    writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest))
  }
  return dir
}

afterEach(() => {
  for (const dir of driftDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
  vi.restoreAllMocks()
})

describe('artifact rows that violate the contract', () => {
  it('are skipped and counted, and valid neighbors still render', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const dir = driftDirWith([
      variant({ facilityId: 'DOH0001' }),
      variant({ facilityId: 'DOH0002', latitude: 99.9 }),
      variant({ facilityId: 'DOH0003', bedCapacity: 98.5 }),
      {},
      42,
    ])

    const registry = await loadFacilityRegistry({ artifactsDir: dir })

    expect(registry.facilities.map((facility) => facility.facilityId)).toEqual(['DOH0001'])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]?.[0]).toContain('skipped 4 artifact row(s)')
  })

  it('invalid coordinatePrecision degrades to unknown rather than dropping the row', async () => {
    const dir = driftDirWith([variant({ coordinatePrecision: 'high-precision' })])
    const registry = await loadFacilityRegistry({ artifactsDir: dir })
    expect(registry.facilities).toHaveLength(1)
    expect(registry.facilities[0]?.coordinatePrecision).toBe('unknown')
  })
})

describe('a drifted or missing manifest', () => {
  it('degrades to null timestamps without dropping rows', async () => {
    const dir = driftDirWith([variant({ facilityId: 'DOH0001' })], {
      builtAt: 'not-a-date',
      sourceReceipt: { 'nhfr-hospital': { retrievedAt: 'also-bad' } },
    })
    const registry = await loadFacilityRegistry({ artifactsDir: dir })
    expect(registry.facilities).toHaveLength(1)
    expect(registry.builtAt).toBeNull()
    expect(registry.retrievedAt).toBeNull()
  })

  it('a manifest without a source receipt keeps builtAt and nulls retrievedAt', async () => {
    const dir = driftDirWith([variant({ facilityId: 'DOH0001' })], {
      builtAt: '2026-08-30T06:33:16Z',
    })
    const registry = await loadFacilityRegistry({ artifactsDir: dir })
    expect(registry.builtAt).toBe('2026-08-30T06:33:16Z')
    expect(registry.retrievedAt).toBeNull()
  })

  it('a missing artifacts directory falls back to the bundled registry, never throws', async () => {
    // On Cloudflare workerd the container filesystem is unavailable; the
    // loader serves the committed, bundle-inlined registry snapshot instead
    // of rendering an empty registry.
    const registry = await loadFacilityRegistry({ artifactsDir: '/nonexistent-dhf-artifacts' })
    expect(registry.facilities.length).toBeGreaterThan(0)
    expect(registry.builtAt).not.toBeNull()
  })
})
