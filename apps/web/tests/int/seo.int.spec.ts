import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { HospitalFacilitySchema } from '@lunas/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RegistryProvenance } from '@/utilities/facilityRegistry'
import {
  buildBreadcrumbJsonLd,
  buildCollectionPageJsonLd,
  buildDatasetJsonLd,
  buildFacilityDescription,
  buildFacilityJsonLd,
  buildFacilityMetadata,
  buildWebsiteJsonLd,
  facilityCanonicalPath,
  schemaTypeFor,
  serializeJsonLd,
} from '@/utilities/facilitySeo'
import { CANONICAL_REGIONS, regionBySlug, regionForRecordedValue } from '@/utilities/regions'
import { outMatchesSiteUrl, readProductionSiteUrl } from '../../scripts/deploy-url-guard.mjs'

/**
 * SEO/AEO utilities (intent cycle 2, Amendment 5). The core invariant under
 * test: everything published in metadata and JSON-LD derives from recorded
 * registry fields — a null field omits its property, and a recorded
 * accreditation category is phrased as what the captured list records
 * ("PhilHealth lists this facility for: X"), never a current-state claim.
 */

const BASE_URL = 'https://lunas.sammatuba.com'

const fullFacility = HospitalFacilitySchema.parse({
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
  email: 'info@samplehospital.ph',
  website: 'https://samplehospital.ph',
  serviceCapability: 'Level 2',
  bedCapacity: 50,
  categories: 'hospital|dialysis',
  accreditationExpiries: null,
})

// NHFR-style bare record: ownership unmapped, no contact or coordinate data.
const bareFacility = HospitalFacilitySchema.parse({
  facilityId: 'DOH0002',
  name: 'Bare Rural Health Unit',
  facilityType: 'Hospital',
  ownership: '',
  region: '',
  province: 'Aurora',
  cityMunicipality: 'Baler',
  barangay: '',
  address: '',
  latitude: null,
  longitude: null,
  coordinatePrecision: 'unknown',
  phone: null,
  sourceUpdatedAt: null,
  sourceUrl: 'https://example.com/facility/DOH0002',
  email: null,
  website: null,
  serviceCapability: null,
  bedCapacity: null,
  categories: null,
  accreditationExpiries: null,
})

describe('facilityCanonicalPath', () => {
  it('matches the sitemap form (no trailing slash, id URL-encoded)', () => {
    expect(facilityCanonicalPath('DOH0001')).toBe('/facilities/DOH0001')
    expect(facilityCanonicalPath('PHFFFA98D18C')).toBe('/facilities/PHFFFA98D18C')
    // Ids containing characters that need escaping encode the same way the
    // postbuild sitemap does (encodeURIComponent).
    expect(facilityCanonicalPath('a b/c')).toBe('/facilities/a%20b%2Fc')
  })
})

describe('buildFacilityDescription', () => {
  it('states ownership, type, and location, phrasing recorded categories as a listing', () => {
    const description = buildFacilityDescription(fullFacility)
    expect(description).toBe(
      'A government-run hospital in Manila, Metro Manila. PhilHealth lists this facility for: Hospital, Dialysis.',
    )
  })

  it('omits the listing clause when the record carries no categories', () => {
    const description = buildFacilityDescription(bareFacility)
    expect(description).toBe('A hospital in Baler, Aurora.')
    expect(description).not.toContain('PhilHealth')
  })

  it('uses the private modifier for recorded Private ownership', () => {
    const description = buildFacilityDescription({ ...fullFacility, ownership: 'Private' })
    expect(description.startsWith('A private hospital in Manila, Metro Manila.')).toBe(true)
  })

  it('omits the ownership modifier for values other than the recorded pair', () => {
    const description = buildFacilityDescription({ ...fullFacility, ownership: 'Mixed' })
    expect(description.startsWith('A hospital in Manila, Metro Manila.')).toBe(true)
  })

  it('picks the right indefinite article for vowel-starting types', () => {
    const description = buildFacilityDescription({
      ...bareFacility,
      facilityType: 'Ambulatory Surgical Clinic',
    })
    expect(description).toBe('An ambulatory surgical clinic in Baler, Aurora.')
  })

  it('truncates on a word boundary within the 160-character budget', () => {
    const longLocation = {
      ...fullFacility,
      cityMunicipality: 'Very Long Municipality Name That Keeps Going And Going For A While',
      province: 'A Very Long Province Name Also Stretching The Line Considerably',
      categories: 'hospital|dialysis|tb-dots|maternity',
    }
    const description = buildFacilityDescription(longLocation)
    expect(description.length).toBeLessThanOrEqual(160)
    expect(description.endsWith('…')).toBe(true)
    // Word-boundary rule: the retained text plus the ellipsis equals the
    // untruncated string cut back to its last space (recomputed here to
    // prove the rule against the known full sentence).
    const full = `A government-run hospital in ${longLocation.cityMunicipality}, ${longLocation.province}. PhilHealth lists this facility for: Hospital, Dialysis, TB-DOTS, Maternity.`
    expect(full.length).toBeGreaterThan(160)
    const cut = full.slice(0, 160)
    const expected = `${cut.slice(0, cut.lastIndexOf(' ')).trimEnd()}…`
    expect(description).toBe(expected)
  })
})

describe('schemaTypeFor', () => {
  it('maps recorded types to precise schema.org types', () => {
    expect(schemaTypeFor('Hospital')).toBe('Hospital')
    expect(schemaTypeFor('Clinical Laboratory')).toBe('MedicalLab')
    expect(schemaTypeFor('Ambulance Service Provider')).toBe('MedicalBusiness')
  })

  it('degrades unknown types to MedicalClinic', () => {
    expect(schemaTypeFor('YAKAP Clinic')).toBe('MedicalClinic')
    expect(schemaTypeFor('Some Future Type')).toBe('MedicalClinic')
    expect(schemaTypeFor(' Hospital ')).toBe('Hospital')
  })
})

describe('buildFacilityJsonLd', () => {
  it('publishes only recorded fields on a full record', () => {
    const jsonLd = buildFacilityJsonLd(fullFacility, BASE_URL)
    expect(jsonLd['@type']).toBe('Hospital')
    expect(jsonLd.name).toBe('Sample General Hospital')
    expect(jsonLd.url).toBe(`${BASE_URL}/facilities/DOH0001`)
    expect(jsonLd.telephone).toBe('(02) 8123 4567')
    expect(jsonLd.email).toBe('info@samplehospital.ph')
    expect(jsonLd.sameAs).toEqual(['https://samplehospital.ph'])
    expect(jsonLd.geo).toEqual({
      '@type': 'GeoCoordinates',
      latitude: 14.5995,
      longitude: 120.9842,
    })
    expect(jsonLd.address).toEqual({
      '@type': 'PostalAddress',
      addressCountry: 'PH',
      streetAddress: 'Rizal Street',
      addressLocality: 'Manila',
      addressRegion: 'Metro Manila',
    })
    // No invented properties: no hours, no ratings, no affiliation.
    expect(jsonLd.openingHours).toBeUndefined()
    expect(jsonLd.aggregateRating).toBeUndefined()
  })

  it('omits properties for null fields instead of emitting null values', () => {
    const jsonLd = buildFacilityJsonLd(bareFacility, BASE_URL)
    expect(jsonLd.telephone).toBeUndefined()
    expect(jsonLd.email).toBeUndefined()
    expect(jsonLd.sameAs).toBeUndefined()
    expect(jsonLd.geo).toBeUndefined()
    // Recorded location fields render; unrecorded street address does not.
    expect(jsonLd.address).toEqual({
      '@type': 'PostalAddress',
      addressCountry: 'PH',
      addressLocality: 'Baler',
      addressRegion: 'Aurora',
    })
  })

  it('never emits a non-http recorded website as sameAs', () => {
    const jsonLd = buildFacilityJsonLd({ ...bareFacility, website: 'samplehospital.ph' }, BASE_URL)
    expect(jsonLd.sameAs).toBeUndefined()
  })
})

describe('serializeJsonLd', () => {
  it('escapes angle brackets so registry values cannot close the script tag', () => {
    const jsonLd = buildFacilityJsonLd(
      { ...bareFacility, name: 'Evil </script><script>alert(1)</script> Facility' },
      BASE_URL,
    )
    const serialized = serializeJsonLd(jsonLd)
    expect(serialized).not.toContain('</script>')
    expect(serialized).not.toContain('<script>')
    // The value survives round-trip.
    const parsed = JSON.parse(serialized) as { name: string }
    expect(parsed.name).toBe('Evil </script><script>alert(1)</script> Facility')
  })
})

describe('buildWebsiteJsonLd', () => {
  it('describes the site with its publisher organization', () => {
    const jsonLd = buildWebsiteJsonLd(BASE_URL)
    expect(jsonLd['@type']).toBe('WebSite')
    expect(jsonLd.url).toBe(`${BASE_URL}/`)
    expect(jsonLd.publisher).toEqual({
      '@type': 'Organization',
      name: 'Lunas',
      url: `${BASE_URL}/`,
    })
  })
})

describe('buildDatasetJsonLd', () => {
  const provenance: RegistryProvenance = {
    builtAt: '2026-11-10T03:00:00.000Z',
    rowCounts: { input: 17_630, published: 17_627 },
    sources: [
      {
        sourceId: 'nhfr-hospital',
        sourceUrl: 'https://example.com/nhfr',
        license: 'Public domain - DOH NHFR',
        notes: null,
        sha256: 'a'.repeat(64),
        retrievedAt: '2026-11-01T00:00:00.000Z',
      },
      {
        sourceId: 'philhealth-accredited-2026-11',
        sourceUrl: 'https://example.com/philhealth',
        license: 'Public domain - DOH NHFR',
        notes: null,
        sha256: 'b'.repeat(64),
        retrievedAt: '2026-11-02T00:00:00.000Z',
      },
    ],
  }

  it('describes the registry as an accessible dataset with provenance facts', () => {
    const jsonLd = buildDatasetJsonLd(provenance, BASE_URL)
    expect(jsonLd['@type']).toBe('Dataset')
    expect(jsonLd.url).toBe(`${BASE_URL}/about`)
    expect(jsonLd.isAccessibleForFree).toBe(true)
    expect(jsonLd.dateModified).toBe('2026-11-10T03:00:00.000Z')
    expect(jsonLd.creator).toEqual({
      '@type': 'Organization',
      name: 'Lunas',
      url: `${BASE_URL}/`,
    })
    expect(jsonLd.distribution).toEqual([
      {
        '@type': 'DataDownload',
        encodingFormat: 'application/x-parquet',
        contentUrl: `${BASE_URL}/data/facilities.parquet`,
      },
    ])
    const description = jsonLd.description as string
    // License notes are prose in the manifest — they surface in the
    // description (schema.org `license` expects a URL), deduplicated.
    expect(description).toContain('Public domain - DOH NHFR')
    expect(description.match(/Public domain - DOH NHFR/g)).toHaveLength(1)
  })

  it('omits dateModified when the manifest records no build time', () => {
    const jsonLd = buildDatasetJsonLd({ ...provenance, builtAt: null }, BASE_URL)
    expect(jsonLd.dateModified).toBeUndefined()
  })
})

describe('buildFacilityMetadata', () => {
  it('pairs the branded title with the honest description and canonical URL', () => {
    const metadata = buildFacilityMetadata(fullFacility)
    expect(metadata.title).toBe('Sample General Hospital')
    expect(metadata.description).toBe(buildFacilityDescription(fullFacility))
    expect(metadata.alternates?.canonical).toBe('/facilities/DOH0001')
    expect(metadata.openGraph?.url).toBe('/facilities/DOH0001')
    expect(metadata.openGraph?.title).toBe('Sample General Hospital')
  })
})

describe('deploy URL guard', () => {
  const PRODUCTION_URL = 'https://lunas.sammatuba.com'
  const specDir = path.dirname(fileURLToPath(import.meta.url))

  it('reads the production site URL from the real wrangler.jsonc (comment-tolerant)', () => {
    const configPath = path.join(specDir, '..', '..', 'wrangler.jsonc')
    expect(readProductionSiteUrl(configPath)).toBe(PRODUCTION_URL)
  })

  it('throws the var-missing error for an existing config without the var', async () => {
    const configDir = await mkdtemp(path.join(tmpdir(), 'hff-guard-config-'))
    try {
      const configPath = path.join(configDir, 'config-without-var.jsonc')
      await writeFile(configPath, '{\n  "name": "some-worker"\n}\n')
      expect(() => readProductionSiteUrl(configPath)).toThrow(/defines no NEXT_PUBLIC_SERVER_URL/)
    } finally {
      await rm(configDir, { recursive: true, force: true })
    }
  })

  it('throws the filesystem error for a missing config file', () => {
    expect(() => readProductionSiteUrl(path.join(specDir, 'no-such-config.jsonc'))).toThrow(
      /ENOENT/,
    )
  })

  describe('outMatchesSiteUrl', () => {
    let outDir: string

    beforeAll(async () => {
      outDir = await mkdtemp(path.join(tmpdir(), 'hff-deploy-guard-'))
    })

    afterAll(async () => {
      await rm(outDir, { recursive: true, force: true })
    })

    it('accepts an out/ whose robots.txt carries the production URL', async () => {
      await writeFile(
        path.join(outDir, 'robots.txt'),
        `User-agent: *\nAllow: /\n\nSitemap: ${PRODUCTION_URL}/sitemap.xml\nSitemap: ${PRODUCTION_URL}/facilities-sitemap.xml\n`,
      )
      expect(outMatchesSiteUrl(outDir, PRODUCTION_URL)).toBe(true)
    })

    it('rejects a localhost-baked out/ (the review-lane artifact)', async () => {
      await writeFile(
        path.join(outDir, 'robots.txt'),
        'User-agent: *\nAllow: /\n\nSitemap: http://localhost:3003/sitemap.xml\nSitemap: http://localhost:3003/facilities-sitemap.xml\n',
      )
      expect(outMatchesSiteUrl(outDir, PRODUCTION_URL)).toBe(false)
    })

    it('rejects a missing robots.txt (no export yet)', async () => {
      await rm(path.join(outDir, 'robots.txt'))
      expect(outMatchesSiteUrl(outDir, PRODUCTION_URL)).toBe(false)
    })
  })
})

describe('SEO hub builders and canonical regions', () => {
  it('maps recorded PDF line-wrap region variants onto their canonical region hub', () => {
    expect(CANONICAL_REGIONS).toHaveLength(17)
    expect(regionForRecordedValue('REGION IV-A (CALABAR ZON)')?.slug).toBe('calabarzon')
    expect(regionForRecordedValue('REGION IV-A (CALABARZON)')?.slug).toBe('calabarzon')
    expect(regionForRecordedValue('CORDILLERA ADMINISTRA TIVE REGION (CAR)')?.slug).toBe('car')
    expect(regionForRecordedValue('REGION XII (SOCCSKSA RGEN)')?.slug).toBe('soccsksargen')
    expect(regionBySlug('ncr')?.label).toBe('National Capital Region (NCR)')
  })

  it('builds BreadcrumbList and CollectionPage/ItemList JSON-LD', () => {
    const breadcrumb = buildBreadcrumbJsonLd(
      [
        { name: 'Lunas', path: '/' },
        { name: 'Categories', path: '/categories' },
        { name: 'Animal bite', path: '/categories/animal-bite' },
      ],
      BASE_URL,
    )
    expect(breadcrumb['@type']).toBe('BreadcrumbList')
    expect(breadcrumb.itemListElement).toHaveLength(3)

    const collection = buildCollectionPageJsonLd({
      title: 'Animal bite facilities in the Philippines',
      description: 'Directory of recorded animal bite centers.',
      path: '/categories/animal-bite',
      facilities: [fullFacility],
      totalCount: 1694,
      baseUrl: BASE_URL,
    })
    expect(collection['@type']).toBe('CollectionPage')
    expect(collection.url).toBe(`${BASE_URL}/categories/animal-bite`)
    const mainEntity = collection.mainEntity as {
      '@type': string
      numberOfItems: number
      itemListElement: Array<{ url: string }>
    }
    expect(mainEntity['@type']).toBe('ItemList')
    expect(mainEntity.numberOfItems).toBe(1694)
    expect(mainEntity.itemListElement[0].url).toBe(`${BASE_URL}/facilities/DOH0001`)
  })
})
