import { type HospitalFacility } from '@lunas/contracts'
import { formatDistance, haversineKm, nearestFacilities } from '@lunas/maps/geo'
import { describe, expect, it } from 'vitest'

const baseRow = {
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

function hospital(overrides: Partial<HospitalFacility>): HospitalFacility {
  return { ...baseRow, ...overrides } as HospitalFacility
}

describe('haversineKm', () => {
  it('measures one degree of latitude as about 111.2 km', () => {
    expect(
      haversineKm({ latitude: 10, longitude: 121 }, { latitude: 11, longitude: 121 }),
    ).toBeCloseTo(111.195, 1)
  })

  it('returns zero for identical points and is symmetric', () => {
    const a = { latitude: 14.5995, longitude: 120.9842 }
    expect(haversineKm(a, a)).toBe(0)
    const b = { latitude: 10.3157, longitude: 123.8854 }
    expect(haversineKm(a, b)).toBeCloseTo(haversineKm(b, a), 6)
  })

  it('grows monotonically with separation', () => {
    const origin = { latitude: 14.0, longitude: 121.0 }
    const near = haversineKm(origin, { latitude: 14.1, longitude: 121.0 })
    const far = haversineKm(origin, { latitude: 15.5, longitude: 121.0 })
    expect(far).toBeGreaterThan(near)
  })
})

describe('nearestFacilities', () => {
  const origin = { latitude: 14.0, longitude: 121.0 }

  it('orders mapped facilities closest first and honors the limit', () => {
    const facilities = [
      hospital({ facilityId: 'DOH0003', latitude: 15.5, longitude: 121.0 }),
      hospital({ facilityId: 'DOH0002', latitude: 14.1, longitude: 121.0 }),
      hospital({ facilityId: 'DOH0004', latitude: 14.05, longitude: 121.0 }),
    ]
    const ranked = nearestFacilities(facilities, origin, 2)
    expect(ranked.map((entry) => entry.facility.facilityId)).toEqual(['DOH0004', 'DOH0002'])
    expect(ranked[0]?.distanceKm).toBeLessThan(ranked[1]?.distanceKm ?? 0)
  })

  it('excludes facilities without coordinates', () => {
    const facilities = [
      hospital({ facilityId: 'DOH0002', latitude: null, longitude: null }),
      hospital({ facilityId: 'DOH0003', latitude: 14.1, longitude: 121.0 }),
    ]
    const ranked = nearestFacilities(facilities, origin)
    expect(ranked).toHaveLength(1)
    expect(ranked[0]?.facility.facilityId).toBe('DOH0003')
  })

  it('tiebreaks equal distances by facilityId for deterministic output', () => {
    const facilities = [
      hospital({ facilityId: 'DOH0002', latitude: 14.1, longitude: 121.0 }),
      hospital({ facilityId: 'DOH0001', latitude: 13.9, longitude: 121.0 }),
    ]
    const ranked = nearestFacilities(facilities, origin)
    expect(ranked.map((entry) => entry.facility.facilityId)).toEqual(['DOH0001', 'DOH0002'])
  })
})

describe('formatDistance', () => {
  it('formats meters below one kilometer', () => {
    expect(formatDistance(0.35)).toBe('350 m')
  })

  it('formats one decimal place below ten kilometers', () => {
    expect(formatDistance(1.23)).toBe('1.2 km')
  })

  it('formats whole kilometers above ten', () => {
    expect(formatDistance(12.34)).toBe('12 km')
  })
})
