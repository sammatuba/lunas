import { describe, expect, it } from 'vitest'
import { categorySlugsOf } from '@/utilities/categories'
import { filterConditions, sortClause } from '@/utilities/facilitiesQuery'
import { resolveRegion } from '@/utilities/regions'

/**
 * Deterministic query-construction tests for the ported ownership filter and
 * beds-desc sort (retired dhf/abc features). The SQL builders are pure, so
 * these pin the semantics without booting DuckDB-WASM; the browser e2e suite
 * exercises the same builders against the real parquet.
 */

describe('ownership filter conditions', () => {
  it('adds no condition when ownership is absent or empty', () => {
    expect(filterConditions({})).toEqual([])
    expect(filterConditions({ ownership: null })).toEqual([])
    expect(filterConditions({ ownership: '' })).toEqual([])
  })

  it('matches recorded ownership by equality with single-quoted literals', () => {
    expect(filterConditions({ ownership: 'Government' })).toEqual(["ownership = 'Government'"])
    expect(filterConditions({ ownership: 'Private' })).toEqual(["ownership = 'Private'"])
  })

  it('escapes quotes in ownership literals (DuckDB reads double quotes as identifiers)', () => {
    expect(filterConditions({ ownership: "O'Brien" })).toEqual(["ownership = 'O''Brien'"])
  })

  it('degrades gracefully: ~unrecorded reaches rows with no recorded ownership', () => {
    expect(filterConditions({ ownership: '~unrecorded' })).toEqual(['ownership IS NULL'])
  })

  it('combines with the other filters under the same shared semantics', () => {
    expect(
      filterConditions({ region: 'NCR', ownership: 'Government', serviceCapability: 'Level 1' }),
    ).toEqual(["region = 'NCR'", "serviceCapability = 'Level 1'", "ownership = 'Government'"])
  })
})

describe('province filter conditions', () => {
  it('matches the province either source records', () => {
    expect(filterConditions({ province: 'CEBU CITY' })).toEqual([
      "(province = 'CEBU CITY' OR secondaryProvince = 'CEBU CITY')",
    ])
  })
})

describe('region filter conditions', () => {
  it('matches every recorded spelling for a slug or any recorded name', () => {
    const expected = ["region IN ('REGION IV-A (CALABARZON)', 'REGION IV-A (CALABAR ZON)')"]
    expect(filterConditions({ region: 'calabarzon' })).toEqual(expected)
    // Links published before slugs were used carry a recorded name.
    expect(filterConditions({ region: 'REGION IV-A (CALABARZON)' })).toEqual(expected)
    expect(filterConditions({ region: 'REGION IV-A (CALABAR ZON)' })).toEqual(expected)
  })

  it('uses plain equality for a region with one recorded spelling', () => {
    expect(filterConditions({ region: 'ncr' })).toEqual([
      "region = 'NATIONAL CAPITAL REGION (NCR)'",
    ])
  })

  it('typed region words also reach rows that misspell the region', () => {
    expect(filterConditions({ query: 'Calabarzon' })).toEqual([
      "((searchText LIKE '%calabarzon%' ESCAPE '\\' OR region IN ('REGION IV-A (CALABAR ZON)')))",
    ])
    expect(filterConditions({ query: 'clinic' })).toEqual([
      "(searchText LIKE '%clinic%' ESCAPE '\\')",
    ])
  })

  it('resolves nothing for blank or unknown names', () => {
    expect(resolveRegion(null)).toBeNull()
    expect(resolveRegion('')).toBeNull()
    expect(resolveRegion('atlantis')).toBeNull()
  })
})

describe('sort clauses', () => {
  it('defaults to the stable name ordering', () => {
    expect(sortClause()).toBe('name ASC, facilityId ASC')
    expect(sortClause('name-asc')).toBe('name ASC, facilityId ASC')
  })

  it('reverses name and tie-break together for name-desc', () => {
    expect(sortClause('name-desc')).toBe('name DESC, facilityId DESC')
  })

  it('ranks recorded bed capacity first, unrecorded last, name as tie-break', () => {
    expect(sortClause('beds-desc')).toBe('bedCapacity DESC NULLS LAST, name ASC, facilityId ASC')
  })

  it('falls back to the default ordering for unknown values', () => {
    expect(sortClause('bogus' as never)).toBe('name ASC, facilityId ASC')
  })
})

describe('category resolution for discovery rows', () => {
  // Discovery cards receive parquet rows, which carry categoriesResolved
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
