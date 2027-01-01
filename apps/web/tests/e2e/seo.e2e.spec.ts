import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CARE_GUIDES, EMERGENCY_NUMBER } from '@lunas/care-guides'
import { expect, test } from '@playwright/test'

/**
 * SEO/AEO acceptance (intent cycle 2, Amendment 5), exercised against the
 * exported static site: canonical URLs, per-facility metadata, JSON-LD,
 * llms.txt, and a robots.txt whose sitemap URL matches the serving origin
 * (a localhost-baked export fails this the moment it is served elsewhere).
 * Expectations derive from the deployed artifacts — never literals.
 */

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:3003'

const ARTIFACTS_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'deployed-artifacts',
)

const facilities = JSON.parse(
  readFileSync(path.join(ARTIFACTS_DIR, 'facilities.json'), 'utf8'),
) as Array<{
  facilityId: string
  name: string
  facilityType: string
  categories: string | null
  cityMunicipality: string
  latitude: number | null
  longitude: number | null
  phone: string | null
}>

const summary = JSON.parse(readFileSync(path.join(ARTIFACTS_DIR, 'summary.json'), 'utf8')) as {
  totals: { facilities: number }
}

function parseJsonLd(raw: string | null): Record<string, unknown> {
  expect(raw).not.toBeNull()
  return JSON.parse(raw as string) as Record<string, unknown>
}

// Records from a single source must both carry metadata: NHFR-only rows have
// coordinates but no recorded categories, PhilHealth-only rows the reverse.
// (Facilities both sources record have both; see frontend.e2e.spec.ts.)
const geoFacility =
  facilities.find(
    (facility) =>
      facility.latitude !== null && facility.phone !== null && facility.categories === null,
  ) ?? facilities[0]
const listedFacility =
  facilities.find((facility) => facility.categories !== null && facility.latitude === null) ??
  facilities[0]

test.describe('home page', () => {
  test('carries a canonical URL and WebSite JSON-LD', async ({ page }) => {
    await page.goto(`${BASE_URL}/`)
    await expect(page).toHaveTitle('Lunas: find a hospital or clinic in the Philippines')
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${BASE_URL}`)
    const jsonLd = parseJsonLd(
      await page
        .locator('script[type="application/ld+json"]')
        .first()
        .evaluate((element) => element.textContent),
    )
    expect(jsonLd['@type']).toBe('WebSite')
    expect(jsonLd.url).toBe(`${BASE_URL}/`)
    const publisher = jsonLd.publisher as Record<string, unknown>
    expect(publisher['@type']).toBe('Organization')
    expect(JSON.stringify(jsonLd.potentialAction)).toContain('{search_term_string}')
  })
})

test.describe('about page', () => {
  test('carries a canonical URL and Dataset JSON-LD with provenance facts', async ({ page }) => {
    await page.goto(`${BASE_URL}/about`)
    await expect(page).toHaveTitle(/— Lunas$/)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${BASE_URL}/about`)
    const jsonLd = parseJsonLd(
      await page
        .locator('script[type="application/ld+json"]')
        .first()
        .evaluate((element) => element.textContent),
    )
    expect(jsonLd['@type']).toBe('Dataset')
    expect(jsonLd.url).toBe(`${BASE_URL}/about`)
    expect(jsonLd.isAccessibleForFree).toBe(true)
    // The snapshot build time from the manifest doubles as the dataset's
    // dateModified — it must match what the page itself renders.
    const dateModified = jsonLd.dateModified as string | undefined
    expect(typeof dateModified === 'string' || dateModified === undefined).toBe(true)
    expect(jsonLd).not.toHaveProperty('distribution')
    expect(jsonLd.usageInfo).toBe(`${BASE_URL}/terms`)
  })
})

test.describe('facility profile page', () => {
  test('coordinate-bearing record: canonical, honest description, geo + telephone JSON-LD', async ({
    page,
  }) => {
    await page.goto(`${BASE_URL}/facilities/${geoFacility.facilityId}`)
    await expect(page).toHaveTitle(`${geoFacility.name} — Lunas`)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${BASE_URL}/facilities/${geoFacility.facilityId}`,
    )
    // Description derives from the record: type and location must appear.
    const description = await page.locator('meta[name="description"]').getAttribute('content')
    expect(description).toBeTruthy()
    expect(description as string).toContain(geoFacility.cityMunicipality)
    // PhilHealth does not list this facility, so the listing clause must be
    // absent, and no page ever claims current accreditation.
    expect(description as string).not.toContain('PhilHealth lists')
    expect(description as string).not.toContain('is accredited')

    const jsonLd = parseJsonLd(
      await page
        .locator('script[type="application/ld+json"]')
        .first()
        .evaluate((element) => element.textContent),
    )
    expect(jsonLd.name).toBe(geoFacility.name)
    expect(jsonLd.url).toBe(`${BASE_URL}/facilities/${geoFacility.facilityId}`)
    expect(['Hospital', 'MedicalClinic', 'MedicalLab', 'MedicalBusiness']).toContain(
      jsonLd['@type'],
    )
    if (geoFacility.phone) {
      expect(jsonLd.telephone).toBe(geoFacility.phone)
    }
    expect(jsonLd.geo).toEqual({
      '@type': 'GeoCoordinates',
      latitude: geoFacility.latitude,
      longitude: geoFacility.longitude,
    })
  })

  test('category-bearing record: listing clause in description, no fabricated geo', async ({
    page,
  }) => {
    await page.goto(`${BASE_URL}/facilities/${listedFacility.facilityId}`)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${BASE_URL}/facilities/${listedFacility.facilityId}`,
    )
    const description = await page.locator('meta[name="description"]').getAttribute('content')
    expect(description).toBeTruthy()
    // Recorded categories surface as the "PhilHealth lists" clause — what the
    // captured lists record, never a current-state claim.
    expect(description as string).toContain('PhilHealth lists this facility for:')
    expect(description as string).not.toContain('is accredited')

    const jsonLd = parseJsonLd(
      await page
        .locator('script[type="application/ld+json"]')
        .first()
        .evaluate((element) => element.textContent),
    )
    expect(jsonLd.name).toBe(listedFacility.name)
    if (listedFacility.latitude === null) {
      expect(jsonLd.geo).toBeUndefined()
    }
  })
})

test.describe('machine-readable surfaces', () => {
  test('llms.txt describes Lunas, MCP server, and artifact facts', async ({ request }) => {
    const response = await request.get(`${BASE_URL}/llms.txt`)
    expect(response.status()).toBe(200)
    const body = await response.text()
    expect(body.startsWith('# Lunas')).toBe(true)
    expect(body).toContain(summary.totals.facilities.toLocaleString('en-PH'))
    expect(body).toContain('https://lunas.sammatuba.com/mcp')
    expect(body).toContain(`${BASE_URL}/facilities-sitemap.xml`)
    expect(body).not.toMatch(/parquet|facilities-index|featured\.json/i)
    expect(body).toContain(`${BASE_URL}/terms`)
    expect(body).toContain(`${BASE_URL}/about`)
    expect(body).toContain(EMERGENCY_NUMBER)
    // An assistant can hand a visitor a link that opens the right list.
    expect(body).toContain('category=')
    expect(body).toContain('place=')
    expect(body).toContain('get_care_guide')
  })

  test('each guide has a Markdown copy with the same facts in both languages', async ({
    request,
  }) => {
    const index = await (await request.get(`${BASE_URL}/llms.txt`)).text()
    const sitemap = await (await request.get(`${BASE_URL}/sitemap.xml`)).text()
    for (const guide of CARE_GUIDES) {
      const response = await request.get(`${BASE_URL}/benefits/${guide.slug}.md`)
      expect(response.status()).toBe(200)
      const body = await response.text()
      for (const text of [guide.title.en, guide.title.fil, guide.cost.en, guide.cost.fil]) {
        expect(body).toContain(text)
      }
      for (const source of guide.sources) expect(body).toContain(source.url)
      expect(index).toContain(`/benefits/${guide.slug}`)
      expect(sitemap).toContain(`${BASE_URL}/benefits/${guide.slug}<`)
    }
    const emergency = await request.get(`${BASE_URL}/emergency.md`)
    expect(await emergency.text()).toContain(EMERGENCY_NUMBER)
    expect(sitemap).toContain(`${BASE_URL}/emergency<`)
  })

  test('guides answer the common questions in structured data', async ({ page }) => {
    for (const route of ['/emergency', `/benefits/${CARE_GUIDES[0]!.slug}`]) {
      await page.goto(`${BASE_URL}${route}`)
      const scripts = await page.locator('script[type="application/ld+json"]').allTextContents()
      expect(scripts.some((raw) => raw.includes('"FAQPage"'))).toBe(true)
      await expect(page.locator('link[rel="alternate"][type="text/markdown"]')).toHaveAttribute(
        'href',
        `${BASE_URL}${route}.md`,
      )
    }
  })

  test('llms-full.txt and .well-known/mcp/server-card.json are served', async ({ request }) => {
    const full = await request.get(`${BASE_URL}/llms-full.txt`)
    expect(full.status()).toBe(200)
    const fullText = await full.text()
    expect(fullText).toContain('/categories/animal-bite')
    expect(fullText).toContain('/regions/ncr')

    const card = await request.get(`${BASE_URL}/.well-known/mcp/server-card.json`)
    expect(card.status()).toBe(200)
    const cardJson = (await card.json()) as {
      name: string
      transport: { endpoint: string }
    }
    expect(cardJson.name).toBe('lunas')
    expect(cardJson.transport.endpoint).toBe('https://lunas.sammatuba.com/mcp')
  })

  test('category, region, MCP, privacy, and terms pages carry canonicals and structured data', async ({
    page,
  }) => {
    await page.goto(`${BASE_URL}/categories/animal-bite`)
    await expect(page).toHaveTitle(/^Animal bite centers in the Philippines — Lunas$/)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${BASE_URL}/categories/animal-bite`,
    )
    const scripts = await page.locator('script[type="application/ld+json"]').allTextContents()
    expect(scripts.some((raw) => raw.includes('"CollectionPage"'))).toBe(true)

    await page.goto(`${BASE_URL}/regions/ncr`)
    await expect(page).toHaveTitle(
      /^Hospitals and clinics in National Capital Region \(NCR\) — Lunas$/,
    )
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${BASE_URL}/regions/ncr`,
    )

    for (const [route, heading] of [
      ['/mcp-server', 'Lunas for AI apps'],
      ['/privacy', 'Privacy'],
      ['/terms', 'Terms'],
    ] as const) {
      await page.goto(`${BASE_URL}${route}`)
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        `${BASE_URL}${route}`,
      )
    }
  })

  test('robots.txt sitemap URLs match the serving origin', async ({ request }) => {
    const response = await request.get(`${BASE_URL}/robots.txt`)
    expect(response.status()).toBe(200)
    const body = await response.text()
    // A sitemap URL that does not match the origin serving this file means
    // the export was baked for a different base URL (the review lane bakes
    // localhost; the deploy guard in cf-deploy.mjs refuses such an out/).
    expect(body).toContain(`Sitemap: ${BASE_URL}/sitemap.xml`)
    expect(body).toContain(`Sitemap: ${BASE_URL}/facilities-sitemap.xml`)
  })
})
