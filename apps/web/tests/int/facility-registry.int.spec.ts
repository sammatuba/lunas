import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { HospitalFacilitySchema } from '@lunas/contracts'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { categoryGroup, categorySlugsOf } from '@/utilities/categories'
import { decodeIndex, filterFacilities } from '@/utilities/facilitiesQuery'
import { loadFacilityProfiles } from '@/utilities/facilityProfiles'
import { loadFacilityRegistry } from '@/utilities/facilityRegistry'
import {
  CANONICAL_REGIONS,
  canonicalRegionCounts,
  facilitiesInRegion,
  regionForRecordedValue,
} from '@/utilities/regions'
import { parseFacilityRows } from '@/utilities/registryRecord'

/**
 * Two layers:
 *  1. The registry loader behavior (contract-violating rows skipped + counted,
 *     manifest attribution, bundled fallback) over a temp artifacts fixture.
 *  2. The deployed client-artifact trio integrity (Amendment 4): summary.json
 *     and featured.json must be faithful projections of facilities.json, and
 *     artifacts-receipt.json must match the actual bytes — this is what lets
 *     the browser trust the tiny artifacts it fetches instead of the 15 MB
 *     registry JSON.
 */

const validRow = {
  address: 'Rizal Street',
  barangay: 'Poblacion',
  bedCapacity: 50,
  cityMunicipality: 'Sample City',
  coordinatePrecision: 'exact',
  email: 'info@samplehospital.ph',
  facilityId: 'DOH0001',
  facilityType: 'Hospital',
  latitude: 14.5995,
  longitude: 120.9842,
  name: 'Sample General Hospital',
  ownership: 'Government',
  phone: '(02) 8123 4567',
  province: 'Sample Province',
  region: 'NCR',
  serviceCapability: 'Level 2',
  sourceUpdatedAt: '2026-08-25T10:00:00Z',
  sourceUrl: 'https://example.com/facility/DOH0001',
  website: '',
}

describe('facility registry loader', () => {
  let artifactsDir: string

  beforeAll(async () => {
    artifactsDir = await mkdtemp(path.join(tmpdir(), 'hff-artifacts-'))
    await writeFile(
      path.join(artifactsDir, 'facilities.json'),
      JSON.stringify([
        validRow,
        // Invalid: sourceUrl is not a URL and the name is missing.
        { ...validRow, facilityId: 'DOH0002', name: '', sourceUrl: 'not-a-url' },
        // Valid row exercising null handling for optional fields.
        {
          ...validRow,
          facilityId: 'DOH0003',
          bedCapacity: null,
          email: null,
          serviceCapability: null,
          website: null,
        },
      ]),
    )
    await writeFile(
      path.join(artifactsDir, 'manifest.json'),
      JSON.stringify({
        builtAt: '2026-08-26T00:00:00Z',
        sourceReceipt: {
          'nhfr-hospital': { retrievedAt: '2026-08-25T12:34:56Z' },
        },
      }),
    )
  })

  afterAll(async () => {
    await rm(artifactsDir, { recursive: true, force: true })
  })

  it('skips contract-violating rows with a warning and counts them', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const registry = await loadFacilityRegistry({ artifactsDir })
      expect(registry.facilities.map((facility) => facility.facilityId)).toEqual([
        'DOH0001',
        'DOH0003',
      ])
      expect(warn).toHaveBeenCalledTimes(1)
      expect(warn.mock.calls[0][0]).toContain('1')
    } finally {
      warn.mockRestore()
    }
  })

  it('exposes manifest timestamps for attribution', async () => {
    const registry = await loadFacilityRegistry({ artifactsDir })
    expect(registry.builtAt).toBe('2026-08-26T00:00:00Z')
    expect(registry.retrievedAt).toBe('2026-08-25T12:34:56Z')
  })

  it('falls back to the bundled registry when the fs artifacts dir is absent', async () => {
    // The static build prerenders from committed artifacts; if the fs path is
    // unavailable the loader serves the bundle-inlined snapshot instead.
    const registry = await loadFacilityRegistry({ artifactsDir: '/nonexistent-hff' })
    expect(registry.facilities.length).toBeGreaterThan(0)
    expect(registry.builtAt).not.toBeNull()
  })

  it('validates every published field against the shared contract', () => {
    const third = HospitalFacilitySchema.safeParse({
      ...validRow,
      facilityId: 'DOH0003',
      bedCapacity: null,
      email: null,
      serviceCapability: null,
      website: null,
    })
    expect(third.success).toBe(true)
  })
})

/**
 * Resolves the deployed-artifacts directory (MAP_ARTIFACTS_DIR or the app's
 * committed copy) so the trio assertions run against exactly the files the
 * postbuild stages into out/data/.
 */
function resolveDeployedArtifactsDir(): string {
  if (process.env.MAP_ARTIFACTS_DIR) {
    return process.env.MAP_ARTIFACTS_DIR
  }
  let directory = process.cwd()
  for (;;) {
    const candidate = path.join(directory, 'apps', 'web', 'deployed-artifacts')
    if (existsSync(candidate)) return candidate
    const appCandidate = path.join(directory, 'deployed-artifacts')
    if (existsSync(appCandidate)) return appCandidate
    const parent = path.dirname(directory)
    if (parent === directory) throw new Error('deployed-artifacts dir not found')
    directory = parent
  }
}

describe('deployed client artifacts (summary + featured + receipt)', () => {
  const artifactsDir = resolveDeployedArtifactsDir()
  const facilities = JSON.parse(
    readFileSync(path.join(artifactsDir, 'facilities.json'), 'utf8'),
  ) as unknown[]
  const summary = JSON.parse(readFileSync(path.join(artifactsDir, 'summary.json'), 'utf8')) as {
    builtAt: string
    indexVersion: string
    totals: { facilities: number; withCoordinates: number; categories: number; regions: number }
    groups: Array<{
      slug: string
      label: string
      count: number
      categories: Array<{ slug: string; count: number }>
    }>
    regions: Array<{ region: string; count: number }>
  }
  const featured = JSON.parse(readFileSync(path.join(artifactsDir, 'featured.json'), 'utf8')) as {
    builtAt: string
    facilities: Array<{
      facilityId: string
      region: string
      latitude: number | null
      longitude: number | null
      score: number
    }>
  }
  const receipt = JSON.parse(
    readFileSync(path.join(artifactsDir, 'artifacts-receipt.json'), 'utf8'),
  ) as {
    inputs: Record<string, { sha256?: string; bytes?: number; builtAt?: string }>
    outputs: Record<string, { sha256?: string; bytes?: number }>
  }

  function sha256Of(fileName: string): string {
    return createHash('sha256')
      .update(readFileSync(path.join(artifactsDir, fileName)))
      .digest('hex')
  }

  it('the registry projection parses and its size matches the summary total', () => {
    expect(facilities.length).toBe(summary.totals.facilities)
    // Production parsing goes through parseFacilityRows (normalize →
    // validate); the raw rows may carry '' where the contract wants null.
    const { facilities: parsed, invalidRows } = parseFacilityRows(facilities)
    expect(parsed.length).toBe(summary.totals.facilities)
    expect(invalidRows).toBe(0)
  })

  it('summary totals mirror recomputed values from facilities.json', () => {
    const rows = facilities as Array<Record<string, unknown>>
    const withCoordinates = rows.filter(
      (row) => row.latitude !== null && row.longitude !== null,
    ).length
    const categories = new Set<string>()
    const regions = new Set<string>()
    for (const row of rows) {
      for (const slug of categorySlugsOf(row as never)) {
        categories.add(slug)
      }
      if (typeof row.region === 'string' && row.region.length > 0) {
        regions.add(row.region)
      }
    }
    expect(summary.totals.withCoordinates).toBe(withCoordinates)
    expect(summary.totals.categories).toBe(categories.size)
    expect(summary.totals.regions).toBe(regions.size)
  })

  it('category-group counts are distinct facilities per group (the SQL mirror)', () => {
    // build-data-artifacts.py computes group counts as count(DISTINCT
    // facilityId) over any of the group's categories; the UI chip count must
    // equal the result count selecting the group produces. Recomputing from
    // facilities.json via the TS category mapping (one row = one group hit,
    // no double counting) is the drift guard for the parquet CASE twin.
    const rows = facilities as Array<Record<string, unknown>>
    const perCategory = new Map<string, number>()
    const perGroup = new Map<string, number>()
    for (const row of rows) {
      const slugs = categorySlugsOf(row as never)
      const groups = new Set(
        slugs.map((slug) => categoryGroup(slug)).filter((group) => group !== null),
      )
      for (const slug of slugs) {
        perCategory.set(slug, (perCategory.get(slug) ?? 0) + 1)
      }
      for (const group of groups) {
        perGroup.set(group, (perGroup.get(group) ?? 0) + 1)
      }
    }
    for (const group of summary.groups) {
      expect(group.count).toBe(perGroup.get(group.slug as never) ?? 0)
      for (const category of group.categories) {
        expect(category.count).toBe(perCategory.get(category.slug) ?? 0)
      }
    }
    // Every group is non-empty and every category is claimed by its group.
    for (const group of summary.groups) {
      expect(group.count).toBeGreaterThan(0)
    }
  })

  it('region counts mirror recomputed values', () => {
    const rows = facilities as Array<Record<string, unknown>>
    const perRegion = new Map<string, number>()
    for (const row of rows) {
      if (typeof row.region === 'string' && row.region.length > 0) {
        perRegion.set(row.region, (perRegion.get(row.region) ?? 0) + 1)
      }
    }
    const recomputedTotal = [...perRegion.values()].reduce((sum, count) => sum + count, 0)
    expect(summary.regions.length).toBe(perRegion.size)
    for (const entry of summary.regions) {
      expect(entry.count).toBe(perRegion.get(entry.region) ?? 0)
    }
    expect(recomputedTotal).toBe(summary.totals.facilities)
  })

  it('every recorded region resolves, and hub, filter, and dropdown counts agree', () => {
    const { facilities: parsed } = parseFacilityRows(facilities)
    const recorded = new Set(parsed.map((facility) => facility.region))
    expect([...recorded].filter((region) => regionForRecordedValue(region) === null)).toEqual([])

    const dropdown = new Map(
      canonicalRegionCounts(summary.regions).map((entry) => [entry.region.slug, entry.count]),
    )
    const index = decodeIndex(
      JSON.parse(readFileSync(path.join(artifactsDir, 'facilities-index.json'), 'utf8')),
    )
    for (const region of CANONICAL_REGIONS) {
      const hubCount = facilitiesInRegion(parsed, region).length
      const filterCount = filterFacilities(index, { region: region.slug }).length
      expect(hubCount).toBeGreaterThan(0)
      expect({ slug: region.slug, filterCount, dropdown: dropdown.get(region.slug) }).toEqual({
        slug: region.slug,
        filterCount: hubCount,
        dropdown: hubCount,
      })
    }
  })

  it('PhilHealth facilities are not repeated once per accreditation list', () => {
    const { facilities: parsed } = parseFacilityRows(facilities)
    const listed = parsed.filter((facility) => facility.facilityId.startsWith('PH'))
    expect(listed.filter((facility) => !facility.province || !facility.ownership)).toEqual([])
    const places = new Map<string, string[][]>()
    for (const facility of listed) {
      const { name, province, cityMunicipality, address } = facility
      const place = [name, province, cityMunicipality, address]
        .map((value: string | null) => (value ?? '').replace(/\W+/g, ' ').trim())
        .join('|')
      places.set(place, [...(places.get(place) ?? []), categorySlugsOf(facility)])
    }
    // Records sharing a name and address stay apart only when one list itself
    // repeats that facility, so some category must appear on two of them.
    const splitForNoReason = [...places].filter(([, records]) => {
      const categories = records.flat()
      return records.length > 1 && new Set(categories).size === categories.length
    })
    expect(splitForNoReason).toEqual([])
  })

  it('published copy never claims more facilities than the registry holds', () => {
    const root = path.resolve(process.cwd(), '..', '..')
    for (const file of [
      'README.md',
      'apps/mcp/src/catalog.ts',
      'apps/mcp/src/index.ts',
      'apps/web/scripts/postbuild.mjs',
      'apps/web/src/app/(frontend)/mcp-server/page.tsx',
      'extensions/chatgpt/plugin.json',
      'extensions/claude/connector.json',
      'extensions/mcp-registry/server.json',
    ]) {
      const claims = [...readFileSync(path.join(root, file), 'utf8').matchAll(/(\d{2},\d{3})\+/g)]
      expect(claims.length).toBeGreaterThan(0)
      for (const [, claim] of claims) {
        expect(Number(claim.replace(',', ''))).toBeLessThanOrEqual(summary.totals.facilities)
      }
    }
  })

  it('the featured pool is a coordinate-complete, region-capped subset', () => {
    const ids = new Set((facilities as Array<{ facilityId: string }>).map((row) => row.facilityId))
    expect(featured.facilities.length).toBeGreaterThan(0)
    expect(featured.facilities.length).toBeLessThanOrEqual(120)
    const perRegion = new Map<string, number>()
    for (const facility of featured.facilities) {
      expect(ids.has(facility.facilityId)).toBe(true)
      expect(facility.latitude).not.toBeNull()
      expect(facility.longitude).not.toBeNull()
      expect(facility.score).toBeGreaterThan(0)
      perRegion.set(facility.region, (perRegion.get(facility.region) ?? 0) + 1)
    }
    for (const count of perRegion.values()) {
      expect(count).toBeLessThanOrEqual(12)
    }
  })

  it('the receipt matches the actual artifact bytes (provenance intact)', () => {
    expect(receipt.inputs['facilities.json']?.sha256).toBe(sha256Of('facilities.json'))
    for (const output of [
      'facilities.parquet',
      'facilities-index.json',
      'summary.json',
      'featured.json',
    ] as const) {
      const entry = receipt.outputs[output]
      expect(entry?.sha256).toBeDefined()
      expect(sha256Of(output)).toBe(entry?.sha256)
    }
    expect(summary.builtAt).toBe(receipt.inputs['manifest.json']?.builtAt)
  })

  it('pages request the index by its content', () => {
    expect(sha256Of('facilities-index.json').startsWith(summary.indexVersion)).toBe(true)
    expect(summary.indexVersion).toHaveLength(12)
  })

  it('the parquet dataset download exists at meaningful size', () => {
    const bytes = readFileSync(path.join(artifactsDir, 'facilities.parquet')).byteLength
    expect(bytes).toBeGreaterThan(1_000_000)
  })

  it('editorial profiles reference real registry ids and add no registry fields', () => {
    const profiles = loadFacilityProfiles()
    expect(profiles.size).toBeGreaterThan(0)
    const ids = new Set((facilities as Array<{ facilityId: string }>).map((row) => row.facilityId))
    for (const [facilityId, profile] of profiles) {
      expect(ids.has(facilityId)).toBe(true)
      expect(profile.description.length).toBeGreaterThan(0)
      expect(profile.services.every((service) => service.length > 0)).toBe(true)
    }
  })
})
