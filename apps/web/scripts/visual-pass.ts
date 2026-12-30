/**
 * Visual browser pass for the Lunas static PWA.
 *
 * Drives the exported site (static server on the E2E base URL) with headless
 * Chromium through the acceptance-relevant states, captures screenshots per
 * state, and records console/page errors and failed responses into a JSON
 * summary next to the screenshots. Screenshots land in .local/verification/
 * (gitignored).
 *
 * Usage: pnpm exec tsx scripts/visual-pass.ts [baseUrl]
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium, type Page } from '@playwright/test'

const BASE_URL = process.argv[2] ?? process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3003'
const OUT_DIR = path.resolve(process.cwd(), '../../.local/verification/lunas-browser-pass')

// The hospital with a site-provided profile (committed profile artifact).
const PROFILE_TARGET_FACILITY_ID = 'DOH000000000005937'
// An animal bite treatment center with recorded ownership.
const ABTC_TARGET_FACILITY_ID = 'DOH000000000034440'

// A plausible visitor origin (Iloilo City) for the nearest-facility pass.
const VISITOR_LOCATION = { latitude: 10.7202, longitude: 122.5621 }

interface ArtifactFacility {
  facilityId: string
  name: string
  facilityType: string
  categories: string | null
  accreditationExpiries: string | null
  latitude: null | number
  longitude: null | number
}

function deployedArtifactsDir(): string {
  const local = path.join(process.cwd(), 'deployed-artifacts')
  if (readdirSync(process.cwd()).includes('deployed-artifacts')) {
    return local
  }
  throw new Error('deployed-artifacts not found; run the build first')
}

async function main(): Promise<void> {
  const facilities = JSON.parse(
    readFileSync(path.join(deployedArtifactsDir(), 'facilities.json'), 'utf8'),
  ) as ArtifactFacility[]
  const complete = facilities.find(
    (facility) =>
      facility.facilityType.toLowerCase().includes('hospital') &&
      facility.latitude !== null &&
      facility.longitude !== null &&
      facility.name.length > 5,
  )
  if (!complete) throw new Error('no mappable hospital in artifact')
  const abtc = facilities.find(
    (facility) => facility.facilityId === ABTC_TARGET_FACILITY_ID && facility.latitude !== null,
  )
  if (!abtc) throw new Error('ABTC target missing from artifact')
  const accredited = facilities.find(
    (facility) =>
      facility.latitude !== null &&
      facility.longitude !== null &&
      facility.categories !== null &&
      facility.categories.includes('|') &&
      facility.accreditationExpiries !== null &&
      facility.accreditationExpiries.includes(';'),
  )
  if (!accredited) throw new Error('no multi-category accredited facility in artifact')
  const unmapped = facilities.find((facility) => facility.latitude === null)
  if (!unmapped) throw new Error('no coordinate-less facility in artifact')

  mkdirSync(OUT_DIR, { recursive: true })
  for (const entry of readdirSync(OUT_DIR)) {
    if (entry.endsWith('.png') || entry === 'summary.json') {
      rmSync(path.join(OUT_DIR, entry))
    }
  }
  const summary: { baseUrl: string; states: Record<string, { errors: string[] }> } = {
    baseUrl: BASE_URL,
    states: {},
  }
  const browser = await chromium.launch({ channel: 'chromium' })

  const watchPage = (page: Page, label: string) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console.error: ${message.text()}`)
    })
    page.on('response', (response) => {
      if (response.status() >= 400) {
        errors.push(`http ${response.status()}: ${response.url()}`)
      }
    })
    summary.states[label] = { errors }
    return errors
  }

  const shot = async (
    page: Page,
    name: string,
    { fullPage = true }: { fullPage?: boolean } = {},
  ) => {
    await page.screenshot({ path: path.join(OUT_DIR, `${name}.png`), fullPage })
  }

  // Keep the section under test below the sticky site header.
  const showDiscovery = async (target: Page, name = 'Facility discovery') => {
    await target.getByRole('region', { name }).evaluate((el) => {
      window.scrollBy({ top: el.getBoundingClientRect().top - 80, behavior: 'instant' })
    })
  }

  // ---- Desktop pass ---------------------------------------------------------
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await desktop.newPage()
  watchPage(page, 'desktop')

  // Default landing: hero counts, category browser, and the daily featured
  // pool (client-fetched). The map stays a placeholder until intent — that
  // restraint IS the state to capture.
  await page.goto(BASE_URL, { waitUntil: 'load' })
  await page.getByRole('heading', { name: 'Featured facilities' }).waitFor({ timeout: 30_000 })
  await page.waitForTimeout(3_000)
  await shot(page, 'desktop-01-landing-featured', { fullPage: false })
  await showDiscovery(page, 'Featured facilities')
  await shot(page, 'desktop-01c-featured-cards', { fullPage: false })
  const guidance = page.locator('summary').filter({ hasText: /what do hospital levels mean/i })
  await guidance.click()
  await guidance.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await page.waitForTimeout(500)
  await shot(page, 'desktop-01b-landing-guidance-footer', { fullPage: false })
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(500)

  // Show suggestions for a specific name, then hospitals across several provinces.
  await page.getByLabel('Search by name, city, or province').fill('vicente sotto')
  await page.getByLabel('Facility suggestions').waitFor({ timeout: 120_000 })
  await showDiscovery(page)
  await page.getByText('Map loaded.', { exact: true }).waitFor({ timeout: 60_000 })
  await shot(page, 'desktop-02-search-suggestions', { fullPage: false })
  const search = page.getByLabel('Search by name, city, or province')
  await search.fill('hospital')
  // Escape clears native search fields in Chromium. Blur only closes suggestions.
  await search.blur()
  await page
    .getByRole('region', { name: 'Facility list' })
    .locator('li')
    .first()
    .waitFor({ timeout: 60_000 })
  const mapSection = page.getByRole('region', { name: 'Facility map' })
  await mapSection.scrollIntoViewIfNeeded()
  await mapSection.locator('[data-cluster-count]').first().waitFor({ timeout: 60_000 })
  // The second search reuses the map. Wait for the new bounds to fit before
  // capturing it, including the edge of each circle around its count.
  await page.waitForFunction(() => {
    const box = document.querySelector('.maplibregl-map')?.getBoundingClientRect()
    const labels = document.querySelectorAll<HTMLElement>('[data-cluster-count]')
    if (!box || !labels.length) return false
    return Array.from(labels).every((label) => {
      const rect = label.getBoundingClientRect()
      const x = rect.x + rect.width / 2
      const y = rect.y + rect.height / 2
      return Math.min(x - box.left, box.right - x, y - box.top, box.bottom - y) >= 18
    })
  })
  await mapSection
    .locator('.maplibregl-map')
    .screenshot({ path: path.join(OUT_DIR, 'desktop-03-clustered-map.png') })

  // Category group chip narrows to its distinct count with the category row
  // open beneath it.
  await page.goto(`${BASE_URL}/`, { waitUntil: 'load' })
  await page
    .getByRole('group', { name: 'Browse by category' })
    .getByRole('button', { name: /^Animal bite & emergency/ })
    .click()
  await page
    .getByRole('region', { name: 'Facility list' })
    .locator('li')
    .first()
    .waitFor({ timeout: 120_000 })
  await showDiscovery(page)
  await page.getByText('Map loaded.', { exact: true }).waitFor({ timeout: 60_000 })
  await shot(page, 'desktop-04-category-group-results', { fullPage: false })

  // Filters panel: region/province/capability selects over the engine. The
  // button carries an active-count badge once a group is selected, so match
  // by prefix.
  await page.getByRole('button', { name: /^Filters/ }).click()
  await showDiscovery(page)
  await page.waitForTimeout(1_500)
  await shot(page, 'desktop-04b-filters-open', { fullPage: false })
  await desktop.close()

  // ---- Desktop detail pages (full page) ------------------------------------
  const detailPage = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const dpage = await detailPage.newPage()
  watchPage(dpage, 'desktop-detail')
  await dpage.goto(`${BASE_URL}/facilities/${encodeURIComponent(PROFILE_TARGET_FACILITY_ID)}`, {
    waitUntil: 'load',
  })
  await dpage.getByText('Map loaded.', { exact: true }).waitFor({ timeout: 60_000 })
  await shot(dpage, 'desktop-05-profiled-hospital-detail')
  await dpage.goto(`${BASE_URL}/facilities/${encodeURIComponent(abtc.facilityId)}`, {
    waitUntil: 'load',
  })
  await dpage.getByText('Map loaded.', { exact: true }).waitFor({ timeout: 60_000 })
  await shot(dpage, 'desktop-06-abtc-detail')
  await dpage.goto(`${BASE_URL}/facilities/${encodeURIComponent(accredited.facilityId)}`, {
    waitUntil: 'load',
  })
  await dpage.getByText('Map loaded.', { exact: true }).waitFor({ timeout: 60_000 })
  await shot(dpage, 'desktop-07-accredited-detail')
  await dpage.goto(`${BASE_URL}/facilities/${encodeURIComponent(unmapped.facilityId)}`, {
    waitUntil: 'load',
  })
  await dpage.waitForTimeout(2_000)
  await shot(dpage, 'desktop-08-unmapped-detail')
  await dpage.goto(`${BASE_URL}/about`, { waitUntil: 'load' })
  await dpage.waitForTimeout(1_000)
  await shot(dpage, 'desktop-09-about-provenance')
  await detailPage.close()

  // ---- Desktop near-me (granted geolocation) --------------------------------
  const geoDesktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    geolocation: VISITOR_LOCATION,
    permissions: ['geolocation'],
  })
  const geoPage = await geoDesktop.newPage()
  watchPage(geoPage, 'desktop-geo')
  await geoPage.goto(BASE_URL, { waitUntil: 'load' })
  await geoPage.getByRole('button', { name: 'Facilities near me', exact: true }).click()
  await geoPage.getByText(/distances are ranked in your browser/i).waitFor()
  await geoPage
    .getByRole('region', { name: 'Facility list' })
    .locator('li')
    .first()
    .waitFor({ timeout: 120_000 })
  await geoPage.getByText('Map loaded.', { exact: true }).waitFor({ timeout: 60_000 })
  await showDiscovery(geoPage)
  await shot(geoPage, 'desktop-10-nearby-ranking', { fullPage: false })
  await geoDesktop.close()

  // ---- Mobile pass -----------------------------------------------------------
  const mobile = await browser.newContext({
    viewport: { width: 412, height: 915 },
    isMobile: true,
    hasTouch: true,
  })
  const mpage = await mobile.newPage()
  watchPage(mpage, 'mobile')
  await mpage.goto(BASE_URL, { waitUntil: 'load' })
  await mpage.getByRole('heading', { name: 'Featured facilities' }).waitFor({ timeout: 30_000 })
  await mpage.waitForTimeout(2_000)
  await shot(mpage, 'mobile-01-landing', { fullPage: false })
  await showDiscovery(mpage, 'Featured facilities')
  await shot(mpage, 'mobile-01b-featured-cards', { fullPage: false })
  await showDiscovery(mpage)
  await mpage.waitForTimeout(500)
  await shot(mpage, 'mobile-02-category-browser', { fullPage: false })
  await mpage.getByLabel('Search by name, city, or province').fill('hospital')
  await mpage.getByLabel('Search by name, city, or province').blur()
  await mpage
    .getByRole('region', { name: 'Facility list' })
    .locator('li')
    .first()
    .waitFor({ timeout: 120_000 })
  await mpage.getByRole('button', { name: 'Map', exact: true }).click()
  await mpage.getByText('Map loaded.', { exact: true }).waitFor({ timeout: 60_000 })
  await mpage.locator('[data-cluster-count]').first().waitFor({ timeout: 60_000 })
  await mpage
    .getByRole('region', { name: 'Facility map' })
    .locator('.maplibregl-map')
    .screenshot({ path: path.join(OUT_DIR, 'mobile-03-clustered-map-pane.png') })
  await mpage.goto(`${BASE_URL}/facilities/${encodeURIComponent(PROFILE_TARGET_FACILITY_ID)}`, {
    waitUntil: 'load',
  })
  await mpage.getByText('Map loaded.', { exact: true }).waitFor({ timeout: 60_000 })
  await shot(mpage, 'mobile-04-facility-detail')
  await mobile.close()

  await browser.close()
  writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2))
  const totalErrors = Object.values(summary.states).reduce((sum, s) => sum + s.errors.length, 0)
  console.log(`screenshots in ${OUT_DIR}`)
  console.log(`states: ${Object.keys(summary.states).length}, total errors: ${totalErrors}`)
  for (const [label, { errors }] of Object.entries(summary.states)) {
    for (const error of errors) {
      console.log(`[${label}] ${error}`)
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
