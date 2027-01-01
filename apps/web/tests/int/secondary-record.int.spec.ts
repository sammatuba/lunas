import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { HospitalFacility } from '@lunas/contracts'
import { describe, expect, it } from 'vitest'
import { categorySlugsOf } from '@/utilities/categories'
import { loadFacilityRegistry } from '@/utilities/facilityRegistry'
import { philHealthFilledLabels, philHealthNote } from '@/utilities/secondaryRecord'

const { facilities } = await loadFacilityRegistry()
const merged = facilities.filter((facility) => facility.secondaryRecord)
const crosswalk = readFileSync(
  path.join(process.cwd(), 'data', 'doh-philhealth-crosswalk.csv'),
  'utf8',
)
  .trim()
  .split('\n')
  .slice(1)
  .map((line) => line.split(',', 2).join(' '))

describe('facilities both DOH and PhilHealth record', () => {
  it('merges exactly the reviewed pairs and leaves no second copy behind', () => {
    const pairs = merged.map((f) => `${f.facilityId} ${f.secondaryRecord?.facilityId}`)
    expect(pairs.sort()).toEqual(crosswalk.sort())
    const published = new Set(facilities.map((facility) => facility.facilityId))
    expect(merged.filter((f) => published.has(f.secondaryRecord?.facilityId ?? ''))).toEqual([])
  })

  it('keeps DOH identity and coordinates, and gains only PhilHealth facts', () => {
    expect(facilities.filter((facility) => facility.latitude !== null)).toHaveLength(1406)
    for (const facility of merged) {
      expect(facility.facilityId).toMatch(/^DOH/)
      expect(facility.ownership).not.toBe('')
      expect(facility.accreditationExpiries).not.toBeNull()
      expect(categorySlugsOf(facility)).toContain(
        facility.facilityType === 'Hospital' ? 'hospital' : 'animal-bite',
      )
      const filled = (['address', 'email', 'phone', 'serviceCapability'] as const).filter((field) =>
        facility.secondaryRecord?.filledFields.includes(field),
      )
      expect(filled.map((field) => facility[field])).toEqual(
        filled.map((field) => facility.secondaryRecord?.[field]),
      )
      // A PhilHealth list date must never date a DOH record.
      expect(facility.sourceUpdatedAt).toBeNull()
    }
  })
})

describe('PhilHealth notes beside DOH values', () => {
  const base = merged[0]
  const facility = (own: Partial<HospitalFacility>, listed: object): HospitalFacility => ({
    ...base,
    ...own,
    secondaryRecord: { ...base.secondaryRecord!, filledFields: [], ...listed },
  })

  it('stays silent when only the formatting differs', () => {
    const same = facility(
      { address: 'Taft Avenue', phone: '+63 285548400', serviceCapability: 'Level 3' },
      { address: 'TAFT AVENUE,', phone: '(02) 8554-8400', serviceCapability: 'LEVEL 3' },
    )
    expect(philHealthNote(same, 'address')).toBeNull()
    expect(philHealthNote(same, 'phone')).toBeNull()
    expect(philHealthNote(same, 'serviceCapability')).toBeNull()
  })

  it('ignores official city titles but shows a more specific place', () => {
    const city = (own: string, listed: string) =>
      philHealthNote(
        facility({ cityMunicipality: own }, { cityMunicipality: listed }),
        'cityMunicipality',
      )
    expect(city('CEBU CITY (Capital)', 'CEBU CITY')).toBeNull()
    expect(city('CITY OF SANTIAGO', 'SANTIAGO CITY')).toBeNull()
    expect(city('CITY OF MANILA', 'ERMITA, MANILA')?.en).toBe('PhilHealth lists ERMITA, MANILA')
  })

  it('shows a differing value, including against a recorded zero', () => {
    const differs = facility(
      { bedCapacity: 0, phone: '8554-8400' },
      { bedCapacity: 45, phone: '8554-8400 / 8523-7123' },
    )
    expect(philHealthNote(differs, 'bedCapacity')).toMatchObject({ en: 'PhilHealth lists 45' })
    expect(philHealthNote(differs, 'phone')).toMatchObject({
      en: 'PhilHealth lists 8554-8400 / 8523-7123',
    })
  })

  it('attributes a filled value and says nothing for single-source records', () => {
    const filled = facility({ phone: '123-4567' }, { phone: '123-4567', filledFields: ['phone'] })
    expect(philHealthNote(filled, 'phone')).toMatchObject({
      en: 'From PhilHealth; DOH records none.',
    })
    expect(philHealthFilledLabels(filled)).toEqual([{ en: 'phone', fil: 'telepono' }])
    expect(philHealthNote({ ...filled, secondaryRecord: null }, 'phone')).toBeNull()
  })
})
