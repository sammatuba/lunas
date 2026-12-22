import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { HospitalFacility } from '@lunas/contracts'
import { describe, expect, it } from 'vitest'
import { categorySlugsOf } from '@/utilities/categories'
import {
  decodeIndex,
  distinctValues,
  type FacilityFilters,
  filterFacilities,
  rankByDistance,
  sortFacilities,
} from '@/utilities/facilitiesQuery'
import { resolveRegion } from '@/utilities/regions'

/**
 * The browser search, run over the committed index and checked against the
 * registry it is built from.
 */
const artifact = (name: string) =>
  JSON.parse(
    readFileSync(path.resolve(import.meta.dirname, '../../deployed-artifacts', name), 'utf8'),
  )
const registry: HospitalFacility[] = artifact('facilities.json')
const index = decodeIndex(artifact('facilities-index.json'))

const found = (filters: FacilityFilters) =>
  filterFacilities(index, filters)
    .map((facility) => facility.facilityId)
    .sort()
const recorded = (accepts: (facility: HospitalFacility) => boolean) =>
  registry
    .filter(accepts)
    .map((facility) => facility.facilityId)
    .sort()

describe('facility index', () => {
  it('carries every registry row with the values the cards show', () => {
    expect(index).toHaveLength(registry.length)
    const byId = new Map(index.map((facility) => [facility.facilityId, facility]))
    for (const facility of registry) {
      expect(byId.get(facility.facilityId)).toMatchObject({
        name: facility.name,
        facilityType: facility.facilityType,
        ownership: facility.ownership ?? null,
        region: facility.region,
        province: facility.province,
        cityMunicipality: facility.cityMunicipality,
        latitude: facility.latitude,
        longitude: facility.longitude,
        phone: facility.phone ?? null,
        serviceCapability: facility.serviceCapability ?? null,
        bedCapacity: facility.bedCapacity ?? null,
        categoriesResolved: categorySlugsOf(facility).join('|'),
        secondaryProvince: facility.secondaryRecord?.province ?? null,
      })
    }
  })

  it('is refused when a column is missing', () => {
    expect(() => decodeIndex({ count: 1, columns: {} })).toThrow('facility index has no')
  })
})

describe('filters', () => {
  it('returns everything when nothing is set', () => {
    expect(found({ query: '  ', region: null, ownership: '' })).toHaveLength(registry.length)
  })

  it('matches recorded ownership and keeps unrecorded rows reachable', () => {
    const government = found({ ownership: 'Government' })
    expect(government).toEqual(recorded((facility) => facility.ownership === 'Government'))
    expect(found({ ownership: '~unrecorded' })).toEqual(recorded((facility) => !facility.ownership))
    expect(government.length).toBeGreaterThan(0)
  })

  it('matches the province either source records', () => {
    const either = recorded(
      (facility) =>
        facility.province === 'CEBU CITY' || facility.secondaryRecord?.province === 'CEBU CITY',
    )
    expect(found({ province: 'CEBU CITY' })).toEqual(either)
    expect(either.length).toBeGreaterThan(
      recorded((facility) => facility.province === 'CEBU CITY').length,
    )
  })

  it('counts every recorded spelling of a region, by slug or recorded name', () => {
    const calabarzon = recorded((facility) =>
      /^REGION IV-A \(CALABAR ?ZON\)$/.test(facility.region),
    )
    for (const region of ['calabarzon', 'REGION IV-A (CALABARZON)', 'REGION IV-A (CALABAR ZON)']) {
      expect(found({ region })).toEqual(calabarzon)
    }
  })

  it('combines filters', () => {
    expect(
      found({ region: 'ncr', ownership: 'Government', categoryAny: ['hospital', 'dialysis'] }),
    ).toEqual(
      recorded(
        (facility) =>
          facility.region === 'NATIONAL CAPITAL REGION (NCR)' &&
          facility.ownership === 'Government' &&
          categorySlugsOf(facility).some((slug) => slug === 'hospital' || slug === 'dialysis'),
      ),
    )
  })

  it('resolves nothing for blank or unknown region names', () => {
    expect(resolveRegion(null)).toBeNull()
    expect(resolveRegion('')).toBeNull()
    expect(resolveRegion('atlantis')).toBeNull()
    expect(found({ region: 'atlantis' })).toEqual([])
  })
})

describe('text search', () => {
  it('needs every word, in any order and case', () => {
    const ids = found({ query: 'SOTTO vicente  cebu' })
    expect(ids).toContain('DOH000000000005937')
    expect(ids).toEqual(found({ query: 'cebu vicente sotto' }))
  })

  it('reads ñ and n as the same letter', () => {
    expect(found({ query: 'paranaque' }).length).toBeGreaterThan(90)
    expect(found({ query: 'Paranaque' })).toEqual(found({ query: 'PARAÑAQUE' }))
    expect(found({ query: 'las pinas doctors hospital' })).toContain('DOH000000000000614')
  })

  it('finds a merged facility by the address only PhilHealth records', () => {
    expect(found({ query: 'philippine general ermita' })).toContain('DOH000000000005032')
  })

  it('reaches rows that misspell the region', () => {
    expect(found({ query: 'calabarzon' })).toEqual(
      expect.arrayContaining(found({ region: 'calabarzon' })),
    )
  })

  it('treats pattern characters as plain text', () => {
    expect(found({ query: '%' }).length).toBeLessThan(registry.length)
    expect(found({ query: 'zz_zz' })).toEqual([])
  })
})

describe('ordering', () => {
  const names = (rows: Array<{ name: string }>) => rows.map((row) => row.name)

  it('stores name order, and reverses it for Z to A', () => {
    expect(names(index)).toEqual([...names(index)].sort())
    expect(names(sortFacilities(index, 'name-desc'))).toEqual(names(index).reverse())
  })

  it('ranks recorded bed capacity first, unrecorded last, then by name', () => {
    const beds = sortFacilities(index, 'beds-desc').map((facility) => facility.bedCapacity ?? -1)
    expect(beds).toEqual([...beds].sort((a, b) => b - a))
    expect(beds.at(-1)).toBe(-1)
  })

  it('ranks near-me by distance over every facility with coordinates', () => {
    const ranked = rankByDistance(index, { latitude: 14.5787, longitude: 120.985 })
    expect(ranked).toHaveLength(recorded((facility) => facility.latitude !== null).length)
    expect(ranked[0]?.facilityId).toBe('DOH000000000005032')
    const distances = ranked.map((facility) => facility.distanceKm ?? -1)
    expect(distances).toEqual([...distances].sort((a, b) => a - b))
  })
})

describe('filter options', () => {
  it('offers the provinces of both sources, sorted, without blanks', () => {
    const provinces = distinctValues(index, 'province')
    expect(provinces).toEqual([...provinces].sort())
    expect(provinces).toEqual(expect.arrayContaining(['CEBU', 'CEBU CITY']))
    expect(distinctValues(index, 'ownership')).toEqual(['Government', 'Private'])
  })
})

describe('category resolution for discovery rows', () => {
  // Discovery cards receive index rows, which carry categoriesResolved
  // instead of the raw categories column — the chips must still render.
  it('reads the resolved column when the raw column is absent', () => {
    expect(
      categorySlugsOf({
        facilityType: 'Animal Bite Package Provider',
        categoriesResolved: 'animal-bite|hospital',
      }),
    ).toEqual(['animal-bite', 'hospital'])
  })

  it('prefers recorded categories over the resolved column', () => {
    expect(
      categorySlugsOf({
        facilityType: 'Hospital',
        categories: 'dialysis',
        categoriesResolved: 'hospital',
      }),
    ).toEqual(['dialysis'])
  })

  it('keeps the facilityType fallback when neither column is present', () => {
    expect(categorySlugsOf({ facilityType: 'Animal Bite Treatment Center' })).toEqual([
      'animal-bite',
    ])
    expect(categorySlugsOf({ facilityType: 'Unknown Row' })).toEqual([])
  })
})
