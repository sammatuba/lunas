// @vitest-environment node

import { facilityPhones, recordedPhones } from '@lunas/care-guides'
import { describe, expect, it } from 'vitest'
import registry from '../../deployed-artifacts/facilities.json'

const dial = (value: string) => recordedPhones(value).map((phone) => phone.tel)

describe('recorded phone numbers', () => {
  it.each([
    ['0917 325 7885/(034)273-1056', ['09173257885', '0342731056']],
    ['+63 567215457', ['0567215457']],
    ['+639171234567', ['09171234567']],
    ['(82) 553-2474', ['0825532474']],
    ['(02) 8123 4567 loc. 102', ['0281234567']],
    ['09171234567 09181234567', ['09171234567', '09181234567']],
    ['0917-123-4567, 0917 123 4567', ['09171234567']],
    // Extensions written without a space, and the last digits of a range.
    ['047 237 1275 loc1118', ['0472371275']],
    ['(046)416-3010loc. 102', ['0464163010']],
    ['044 940 7726/7990/7136 loc130', ['0449407726']],
    ['471-1881-85', ['4711881']],
  ])('%s dials %j', (recorded, expected) => {
    expect(dial(recorded)).toEqual(expected)
  })

  it('never guesses a missing digit or area code', () => {
    // A Metro Manila number from before the eighth digit was added in 2019.
    expect(dial('+63 023250725')).toEqual([])
    expect(dial('N/A')).toEqual([])
    expect(recordedPhones(null)).toEqual([])
    expect(recordedPhones('553-2474')).toEqual([
      { text: '553-2474', tel: '5532474', mobile: false, local: true },
    ])
  })

  it('never dials a number that a spreadsheet or a country code broke', () => {
    expect(dial('6.39388E+11')).toEqual([])
    // Seven digits after +63: the area code is missing, and 063 is another city.
    expect(recordedPhones('+63 2113700')).toMatchObject([{ tel: '2113700', local: true }])
  })

  it('offers the number that has its area code first', () => {
    const first = (phone: string) => facilityPhones({ phone })[0]?.tel
    expect(first('553-2474 / (082) 553-2475')).toBe('0825532475')
    expect(first('553-2474')).toBe('5532474')
    expect(first('N/A')).toBeUndefined()
  })

  it('knows that Metro Manila has eight digits and one area code', () => {
    const region = 'NATIONAL CAPITAL REGION (NCR)'
    expect(facilityPhones({ region, phone: '8523-7123' })).toMatchObject([
      { text: '8523-7123', tel: '0285237123', local: false },
    ])
    expect(facilityPhones({ region, phone: '523-7123' })).toEqual([])
    // One digit too many: 082 is Davao, and this hospital is in Quezon City.
    expect(facilityPhones({ region, phone: '8246-21111' })).toEqual([])
  })

  it('makes the Philippine General Hospital callable, from the PhilHealth list', () => {
    const pgh = registry.find((row) => row.name === 'UP-PHILIPPINE GENERAL HOSPITAL')
    expect(recordedPhones(pgh?.phone)).toEqual([])
    expect(facilityPhones(pgh ?? {}).map((phone) => phone.tel)).toEqual([
      '0285237123',
      '0285548400',
    ])
  })

  it('never adds the area code of another province in Metro Manila', () => {
    const added = registry
      .filter((row) => row.region.includes('(NCR)') && row.province !== 'RIZAL')
      .flatMap((row) => {
        const recorded = `${row.phone} ${row.secondaryRecord?.phone}`.replace(/[^\d/,]/g, '')
        return facilityPhones(row)
          .filter(({ tel, mobile }) => !mobile && /^0[3-8]/.test(tel) && !recorded.includes(tel))
          .map(({ tel }) => `${row.name}: ${tel}`)
      })
    expect(added).toEqual([])
  })

  it('gives nearly every recorded number a working Call button', () => {
    const recorded = registry.flatMap((row) => (row.phone ? [recordedPhones(row.phone)] : []))
    const callable = recorded.filter((phones) => phones.length > 0)
    expect(callable.length / recorded.length).toBeGreaterThan(0.97)
    for (const phone of callable.flat()) expect(phone.tel).toMatch(/^\d{7,13}$/)
  })
})
