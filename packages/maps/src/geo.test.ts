import { describe, expect, it } from 'vitest'

import { boundsOfPoints, formatDistance, haversineKm, nearestFacilities } from './geo'

const MANILA = { latitude: 14.5995, longitude: 120.9842 }
const CEBU = { latitude: 10.3157, longitude: 123.8854 }

describe('haversineKm', () => {
  it('returns zero for identical points', () => {
    expect(haversineKm(MANILA, MANILA)).toBe(0)
  })

  it('matches the known Manila–Cebu great-circle distance', () => {
    // ~575 km between the two cities; assert a generous band for the
    // spherical model rather than pinning a survey value.
    const distance = haversineKm(MANILA, CEBU)
    expect(distance).toBeGreaterThan(540)
    expect(distance).toBeLessThan(610)
  })

  it('is symmetric', () => {
    expect(haversineKm(MANILA, CEBU)).toBeCloseTo(haversineKm(CEBU, MANILA), 9)
  })
})

describe('formatDistance', () => {
  it('formats meters under 1 km and kilometers above', () => {
    expect(formatDistance(0.464)).toBe('464 m')
    expect(formatDistance(2.14)).toBe('2.1 km')
    expect(formatDistance(63.4)).toBe('63 km')
  })
})

describe('boundsOfPoints', () => {
  it('frames the usable points and ignores nulls', () => {
    const bounds = boundsOfPoints([MANILA, null, CEBU, undefined])
    expect(bounds).toEqual({
      southWest: { latitude: 10.3157, longitude: 120.9842 },
      northEast: { latitude: 14.5995, longitude: 123.8854 },
    })
  })

  it('returns null when nothing is usable', () => {
    expect(boundsOfPoints([null, undefined])).toBeNull()
  })
})

describe('nearestFacilities', () => {
  const facilities = [
    { facilityId: 'far', latitude: CEBU.latitude, longitude: CEBU.longitude },
    { facilityId: 'near', latitude: 14.6042, longitude: 120.9822 },
    { facilityId: 'unmapped', latitude: null, longitude: null },
  ]

  it('ranks mapped facilities by distance and skips unmapped ones', () => {
    const ranked = nearestFacilities(facilities, MANILA, 5)
    expect(ranked.map((entry) => entry.facility.facilityId)).toEqual(['near', 'far'])
    expect(ranked[0]?.distanceKm).toBeLessThan(1)
  })

  it('tiebreaks equal distances deterministically by facilityId', () => {
    const tied = [
      { facilityId: 'b', latitude: 14.6042, longitude: 120.9822 },
      { facilityId: 'a', latitude: 14.6042, longitude: 120.9822 },
    ]
    expect(nearestFacilities(tied, MANILA, 5).map((entry) => entry.facility.facilityId)).toEqual([
      'a',
      'b',
    ])
  })
})
