// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { directory } from '../../cf-worker/directory'
import index from '../../deployed-artifacts/facilities-index.json'
import {
  decodeIndex,
  type FacilityIndexFile,
  filterFacilities,
  nearbyFacilities,
  rankByDistance,
} from '../../src/utilities/facilitiesQuery'

const endpoint = 'https://example.test/api/directory'
function post(body: unknown) {
  return new Request(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: new URL(endpoint).origin },
    body: JSON.stringify(body),
  })
}

describe('bounded directory', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('only returns display fields, limits list windows and refuses bulk requests', async () => {
    const response = await directory(post({ action: 'search', query: 'hospital' }))
    expect(response.headers.get('cache-control')).toContain('no-store')
    const result = (await response.json()) as { rows: object[]; total: number }
    expect(result.total).toBeGreaterThan(24)
    expect(result.rows).toHaveLength(24)
    expect(JSON.stringify(result)).not.toMatch(/searchText|secondary|columns|sourceUrl|score/)
    for (const args of [{ offset: 97 }, { limit: 25 }, { latitude: 12 }, { limit: -2 }]) {
      expect((await directory(post({ action: 'search', ...args }))).status).toBe(400)
    }
    expect((await directory(post({ action: 'search', query: 'q'.repeat(5000) }))).status).toBe(413)
    const limited = await directory(post({ action: 'options' }), {
      limit: async () => ({ success: false }),
    })
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('60')
  })

  it('budgets nearby pages together across groups and limits a page to 24 cards', async () => {
    let pages = 0
    const nearby = { limit: async () => ({ success: ++pages <= 5 }) }
    const slots = Array.from({ length: 24 }, (_, i) => i)
    expect((await directory(post({ action: 'nearby', slots: [...slots, 24] }))).status).toBe(400)
    for (let page = 0; page < 5; page++) {
      const response = await directory(
        post({ action: 'nearby', slots: slots.map((n) => n + page * 24) }),
        undefined,
        nearby,
      )
      expect(await response.json()).toHaveLength(24)
    }
    const blocked = await directory(post({ action: 'nearby', slots: [120] }), undefined, nearby)
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('retry-after')).toBe('60')
  })

  it('computes the true nearest cards without serializing GPS coordinates', async () => {
    const records = decodeIndex(index as FacilityIndexFile)
    const areaSizes: number[] = []
    const areaBodies: unknown[] = []
    const pages: number[][] = []
    vi.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
      if (typeof init.body !== 'string') throw new Error('Expected a JSON request body')
      const payload = JSON.parse(init.body) as { action: string; slots?: number[] }
      expect(init.body).not.toMatch(/latitude|longitude|distanceKm/)
      if (payload.slots) pages.push(payload.slots)
      const response = await directory(post(payload))
      if (payload.action === 'area') {
        const rows = (await response.clone().json()) as unknown[]
        areaSizes.push(rows.length)
        areaBodies.push(rows)
      }
      return response
    })
    for (const origin of [
      { latitude: 10.7202, longitude: 122.5621 },
      { latitude: 14.5995, longitude: 120.9842 },
      { latitude: 7.1907, longitude: 125.4553 },
    ]) {
      for (const filters of [{}, { ownership: 'Government' }, { category: 'animal-bite' }]) {
        const expected = rankByDistance(filterFacilities(records, filters), origin)
        const result = await nearbyFacilities({ ...origin, ...filters })
        expect(result.total).toEqual(expected.length)
        expect(result.rows.map((row) => row.distanceKm)).toEqual(
          expected.slice(0, 24).map((row) => row.distanceKm),
        )
        const next = await nearbyFacilities({ ...origin, ...filters, offset: 24 })
        expect(next.rows.map((row) => row.distanceKm)).toEqual(
          expected.slice(24, 48).map((row) => row.distanceKm),
        )
        const combined = [...result.rows, ...next.rows]
        expect(new Set(combined.map((row) => row.facilityId)).size).toBe(combined.length)
      }
    }
    expect(areaSizes.length).toBeGreaterThan(0)
    expect(Math.max(...areaSizes)).toBeLessThanOrEqual(48)
    expect(JSON.stringify(areaBodies)).not.toMatch(/facilityId|name|phone|ownership/)
    expect(pages.length).toBeGreaterThan(0)
    for (const slots of pages) {
      expect(slots).toEqual([...slots].sort((a, b) => a - b))
      expect(slots.length).toBeLessThanOrEqual(24)
    }
  })
})
