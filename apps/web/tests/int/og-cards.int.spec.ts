import { HospitalFacilitySchema } from '@lunas/contracts'
import { describe, expect, it } from 'vitest'
import { buildFacilityMetadata, OG_CARD_BASE_URL } from '../../src/utilities/facilitySeo'

const facility = HospitalFacilitySchema.parse({
  facilityId: 'DOH0001',
  name: 'Sample General Hospital',
  facilityType: 'Hospital',
  ownership: 'Government',
  region: 'NCR',
  province: 'Metro Manila',
  cityMunicipality: 'Manila',
  barangay: 'Poblacion',
  address: 'Rizal Street',
  latitude: 14.5995,
  longitude: 120.9842,
  coordinatePrecision: 'exact',
  phone: '(02) 8123 4567',
  sourceUpdatedAt: '2026-08-25T10:00:00Z',
  sourceUrl: 'https://example.com/facility/DOH0001',
})

describe('facility metadata og:image wiring', () => {
  it('points og:image at the facility card on the Lunas OG origin', () => {
    const metadata = buildFacilityMetadata(facility)
    const images = metadata.openGraph?.images as Array<{
      url: string
      width?: number
      height?: number
    }>
    expect(images).toHaveLength(1)
    expect(images[0].url).toBe(`${OG_CARD_BASE_URL}/og/facilities/DOH0001`)
    expect(images[0].width).toBe(1200)
    expect(images[0].height).toBe(630)
    expect(metadata.openGraph?.title).toBe('Sample General Hospital')
  })

  it('URL-encodes facility ids with special characters in the card URL', () => {
    const odd = HospitalFacilitySchema.parse({
      ...facility,
      facilityId: 'PHBB/19 F8D973',
    })
    const metadata = buildFacilityMetadata(odd)
    const images = metadata.openGraph?.images as Array<{ url: string }>
    expect(images[0].url).toBe(`${OG_CARD_BASE_URL}/og/facilities/PHBB%2F19%20F8D973`)
  })
})
