import { describe, expect, it } from 'vitest'
import { FacilitySchema, HospitalFacilitySchema } from './index'

describe('Lunas facility contracts', () => {
  it('accepts mapped and unmapped facilities', () => {
    const base = {
      facilityId: 'facility-1',
      name: 'Example Facility',
      facilityType: 'Example Type',
      ownership: 'Public',
      region: 'Region',
      province: 'Province',
      cityMunicipality: 'City',
      barangay: 'Barangay',
      address: 'Address',
      coordinatePrecision: 'unknown',
      phone: null,
      sourceUpdatedAt: null,
      sourceUrl: 'https://example.test/source',
    }

    expect(FacilitySchema.parse({ ...base, latitude: null, longitude: null })).toBeTruthy()
    expect(
      FacilitySchema.parse({
        ...base,
        latitude: 14.6,
        longitude: 121.0,
        coordinatePrecision: 'exact',
      }),
    ).toBeTruthy()
  })

  it('accepts a full hospital facility row', () => {
    expect(
      HospitalFacilitySchema.parse({
        facilityId: 'hospital-1',
        name: 'Example General Hospital',
        facilityType: 'General Hospital',
        ownership: 'Public',
        region: 'NCR',
        province: 'Metro Manila',
        cityMunicipality: 'Manila',
        barangay: 'Ermita',
        address: '1 Example Street',
        latitude: 14.6,
        longitude: 121.0,
        coordinatePrecision: 'exact',
        phone: '+63 2 8000 0000',
        email: 'info@example-hospital.test',
        website: 'https://example-hospital.test',
        serviceCapability: 'Level 3',
        bedCapacity: 250,
        categories: 'hospital|animal-bite',
        accreditationExpiries: 'hospital 2026-12-31',
        sourceUpdatedAt: null,
        sourceUrl: 'https://example.test/nhfr',
      }),
    ).toBeTruthy()
  })

  it('carries a second source record only when it is complete and attributable', () => {
    const facility = {
      facilityId: 'DOH1',
      name: 'Example Hospital',
      facilityType: 'Hospital',
      ownership: 'Government',
      region: '',
      province: '',
      cityMunicipality: '',
      barangay: '',
      address: '',
      latitude: null,
      longitude: null,
      coordinatePrecision: 'unknown',
      phone: null,
      sourceUpdatedAt: null,
      sourceUrl: 'https://example.test/nhfr',
    }
    const secondaryRecord = {
      facilityId: 'PH1',
      filledFields: ['ownership'],
      province: null,
      cityMunicipality: 'Example City',
      address: null,
      phone: '123-4567',
      email: null,
      serviceCapability: null,
      bedCapacity: 10,
      sourceUpdatedAt: null,
      sourceUrl: 'https://example.test/philhealth',
    }
    const accepts = (record: unknown) =>
      HospitalFacilitySchema.safeParse({ ...facility, secondaryRecord: record }).success
    expect(accepts(secondaryRecord)).toBe(true)
    expect(accepts(null)).toBe(true)
    expect(accepts({ ...secondaryRecord, sourceUrl: 'not-a-url' })).toBe(false)
    expect(accepts({ ...secondaryRecord, note: 'x' })).toBe(false)
  })

  it('accepts hospital rows with absent extras and explicit nulls', () => {
    const base = {
      facilityId: 'hospital-2',
      name: 'Example District Hospital',
      facilityType: 'District Hospital',
      ownership: 'Public',
      region: 'Region III',
      province: 'Pampanga',
      cityMunicipality: 'San Fernando',
      barangay: 'Dolores',
      address: '',
      latitude: null,
      longitude: null,
      coordinatePrecision: 'unknown',
      phone: null,
      sourceUpdatedAt: null,
      sourceUrl: 'https://example.test/nhfr',
    }

    expect(HospitalFacilitySchema.parse(base)).toBeTruthy()
    expect(
      HospitalFacilitySchema.parse({
        ...base,
        email: null,
        website: null,
        serviceCapability: null,
        bedCapacity: null,
      }),
    ).toBeTruthy()
  })

  it('rejects invalid bed capacity values', () => {
    const row = {
      facilityId: 'hospital-3',
      name: 'Example Infirmary',
      facilityType: 'Infirmary',
      ownership: 'Private',
      region: 'Region IV-A',
      province: 'Laguna',
      cityMunicipality: 'Santa Rosa',
      barangay: 'Malitlit',
      address: '',
      latitude: null,
      longitude: null,
      coordinatePrecision: 'unknown',
      phone: null,
      email: null,
      website: null,
      serviceCapability: 'Level 1',
      sourceUpdatedAt: null,
      sourceUrl: 'https://example.test/nhfr',
    }

    expect(HospitalFacilitySchema.safeParse({ ...row, bedCapacity: -1 }).success).toBe(false)
    expect(HospitalFacilitySchema.safeParse({ ...row, bedCapacity: 10.5 }).success).toBe(false)
  })

  it('rejects unknown top-level keys on facilities', () => {
    const row = {
      facilityId: 'hospital-4',
      name: 'Example Hospital',
      facilityType: 'General Hospital',
      ownership: 'Public',
      region: 'NCR',
      province: 'Metro Manila',
      cityMunicipality: 'Manila',
      barangay: 'Ermita',
      address: '',
      latitude: null,
      longitude: null,
      coordinatePrecision: 'unknown',
      phone: null,
      email: null,
      website: null,
      serviceCapability: null,
      bedCapacity: null,
      sourceUpdatedAt: null,
      sourceUrl: 'https://example.test/nhfr',
    }

    expect(HospitalFacilitySchema.safeParse({ ...row, wheelchairAccess: true }).success).toBe(false)
  })

  it('enforces the Philippine geographic bounds on facility rows', () => {
    const base = {
      facilityId: 'geo-1',
      name: 'Example Facility',
      facilityType: 'Example Type',
      ownership: 'Public',
      region: 'Region',
      province: 'Province',
      cityMunicipality: 'City',
      barangay: 'Barangay',
      address: 'Address',
      coordinatePrecision: 'exact',
      phone: null,
      sourceUpdatedAt: null,
      sourceUrl: 'https://example.test/source',
    }

    expect(FacilitySchema.safeParse({ ...base, latitude: 3.9, longitude: 121 }).success).toBe(false)
    expect(FacilitySchema.safeParse({ ...base, latitude: 22.1, longitude: 121 }).success).toBe(
      false,
    )
    expect(FacilitySchema.safeParse({ ...base, latitude: 14.6, longitude: 115.9 }).success).toBe(
      false,
    )
    expect(FacilitySchema.safeParse({ ...base, latitude: 14.6, longitude: 127.1 }).success).toBe(
      false,
    )
    expect(FacilitySchema.safeParse({ ...base, latitude: 4.0, longitude: 127.0 }).success).toBe(
      true,
    )
    expect(FacilitySchema.safeParse({ ...base, latitude: null, longitude: null }).success).toBe(
      true,
    )
  })

  it('rejects unknown keys and malformed metadata on facilities', () => {
    const base = {
      facilityId: 'strict-1',
      name: 'Example Facility',
      facilityType: 'Example Type',
      ownership: 'Public',
      region: 'Region',
      province: 'Province',
      cityMunicipality: 'City',
      barangay: 'Barangay',
      address: 'Address',
      latitude: null,
      longitude: null,
      coordinatePrecision: 'unknown',
      phone: null,
      sourceUpdatedAt: null,
      sourceUrl: 'https://example.test/source',
    }

    expect(FacilitySchema.safeParse({ ...base, extra: true }).success).toBe(false)
    expect(FacilitySchema.safeParse({ ...base, facilityId: '' }).success).toBe(false)
    expect(FacilitySchema.safeParse({ ...base, coordinatePrecision: 'precise' }).success).toBe(
      false,
    )
    expect(FacilitySchema.safeParse({ ...base, sourceUrl: 'not-a-url' }).success).toBe(false)
    expect(FacilitySchema.safeParse({ ...base, sourceUpdatedAt: '2026-08-26' }).success).toBe(false)
  })
})
