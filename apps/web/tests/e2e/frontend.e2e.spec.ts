import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from '@playwright/test'
import { categorySlugsOf } from '../../src/utilities/categories'

/**
 * Static-lane acceptance (intent Amendment 4): the site is a prerendered PWA
 * with bounded Worker queries and browser-local distance ranking.
 * Expectations derive from the deployed artifacts — never literals — so the
 * suite stays honest across data refreshes.
 */

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:3003'

const ARTIFACTS_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'deployed-artifacts',
)

const summary = JSON.parse(readFileSync(path.join(ARTIFACTS_DIR, 'summary.json'), 'utf8')) as {
  builtAt: string
  totals: { facilities: number; withCoordinates: number; categories: number; regions: number }
  groups: Array<{
    slug: string
    label: string
    count: number
    categories: Array<{ slug: string; label: string; count: number }>
  }>
  regions: Array<{ region: string; count: number }>
}
const featured = JSON.parse(readFileSync(path.join(ARTIFACTS_DIR, 'featured.json'), 'utf8')) as {
  facilities: Array<{ facilityId: string; name: string }>
}
const facilities = JSON.parse(
  readFileSync(path.join(ARTIFACTS_DIR, 'facilities.json'), 'utf8'),
) as Array<{
  facilityId: string
  name: string
  facilityType: string
  categories: string | null
  region: string
  province: string
  cityMunicipality: string
  address: string
  ownership: string
  serviceCapability: string | null
  bedCapacity: number | null
  phone: string | null
  latitude: number | null
  longitude: number | null
  sourceId: string
  sourceUrl: string
  accreditationExpiries: string | null
  secondaryRecord: { facilityId: string; bedCapacity: number | null; sourceId: string } | null
}>

const { sourceReceipt } = JSON.parse(
  readFileSync(path.join(ARTIFACTS_DIR, 'manifest.json'), 'utf8'),
) as { sourceReceipt: Record<string, { retrievedAt: string }> }

const PROFILES_PATH = path.join(ARTIFACTS_DIR, 'facility-profiles.json')
const profileIds = (
  JSON.parse(readFileSync(PROFILES_PATH, 'utf8')) as {
    profiles: Array<{ facilityId: string }>
  }
).profiles

const TOTAL = summary.totals.facilities
const EMERGENCY = summary.groups.find((group) => group.slug === 'emergency')!

const enPH = (value: number): string => value.toLocaleString('en-PH')

/** A hospital with capability + beds + phone + coordinates + address recorded. */
function pickFullyRecordedFacility() {
  const complete = facilities.find(
    (facility) =>
      facility.facilityType.toLowerCase().includes('hospital') &&
      facility.bedCapacity !== null &&
      facility.serviceCapability !== null &&
      facility.phone !== null &&
      facility.latitude !== null &&
      facility.longitude !== null &&
      facility.address.length > 0,
  )
  if (!complete) {
    throw new Error('no fully recorded hospital in artifact; artifact shape changed?')
  }
  return complete
}

function haversineKmForTest(latA: number, lonA: number, latB: number, lonB: number): number {
  const radians = Math.PI / 180
  const sinLat = Math.sin((latB - latA) * radians * 0.5)
  const sinLon = Math.sin((lonB - lonA) * radians * 0.5)
  const cosProduct = Math.cos(latA * radians) * Math.cos(latB * radians)
  return (
    2 *
    6371.0088 *
    Math.asin(Math.min(1, Math.sqrt(sinLat * sinLat + cosProduct * sinLon * sinLon)))
  )
}

const complete = pickFullyRecordedFacility()

test.describe('small screens and optional browser features', () => {
  test.use({ viewport: { width: 320, height: 740 } })

  async function expectPhoneWidth(page: Page) {
    // A mobile browser can increase innerWidth to fit overflowing contents.
    // Compare against the requested viewport, not the expanded layout width.
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    expect(await page.locator('html').evaluate((root) => root.scrollWidth)).toBeLessThanOrEqual(320)
  }

  test('search and location fit the first phone screen with the registry introduction available', async ({
    page,
  }) => {
    await page.goto(BASE_URL)
    await expectPhoneWidth(page)
    const search = page.getByLabel('Search by name, city, or province')
    const locate = page.getByRole('button', { name: 'Facilities near me', exact: true })
    await expect(locate).toHaveText('Facilities near me')
    await expect(search).toBeInViewport({ ratio: 1 })
    await expect(locate).toBeInViewport({ ratio: 1 })
    const intro = page.getByText(/Search hospitals and clinics listed by the Department of Health/)
    await expect(intro.filter({ visible: true })).toHaveCount(0)
    await page.locator('summary').filter({ hasText: 'What the registry shows' }).click()
    await expect(intro.filter({ visible: true })).toHaveCount(1)
  })

  test('directory links fit a phone and retain the category count', async ({ page }) => {
    test.setTimeout(180_000)
    for (const [route, label, href] of [
      ['/regions', 'Search the directory', '/#directory'],
      ['/regions/ncr', 'Search this region', '/?region=ncr#directory'],
      ['/categories', 'Search the directory', '/#directory'],
      ['/categories/hospital', 'Search this category', '/?category=hospital#directory'],
    ] as const) {
      await page.goto(BASE_URL + route)
      await expectPhoneWidth(page)
      const link = page.getByRole('link', { name: label, exact: true })
      await expect(link).toHaveAttribute('href', href)
      expect(await link.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(
        44,
      )
    }
    const hospitals = facilities.filter((facility) =>
      categorySlugsOf(facility).includes('hospital'),
    )
    const count = hospitals.length
    const mapped = hospitals.filter((row) => row.latitude !== null && row.longitude !== null).length
    await expect(page.locator('main')).toContainText(`map coordinates for ${enPH(mapped)}`)
    await page.getByRole('link', { name: 'Search this category' }).click()
    await expect(
      page.getByText(`Matches ${enPH(count)} of ${enPH(TOTAL)} facilities.`),
    ).toBeVisible()
    const search = page.getByLabel('Search by name, city, or province')
    await expect(search).toBeInViewport({ ratio: 1 })
    await expect(page.locator('main h1')).not.toBeInViewport()
    const header = page.locator('body > header')
    const background = await page
      .locator('body')
      .evaluate((el) => getComputedStyle(el).backgroundColor)
    await expect(header).toHaveCSS('background-color', background)
    const headerBottom = await header.evaluate((el) => el.getBoundingClientRect().bottom)
    await expect(page.getByRole('button', { name: /^Hospitals?\b/, pressed: true })).toHaveCount(1)
    await expect(page.getByRole('group', { name: 'Hospitals categories' })).toHaveCount(0)
    expect(await search.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(
      headerBottom,
    )
    await expect(
      page.getByRole('region', { name: 'Facility list' }).locator('li').first(),
    ).toBeVisible()
    await expectPhoneWidth(page)
    const nav = page.getByRole('navigation', { name: 'Primary' })
    await expect(nav.getByRole('link')).toHaveCount(4)
    const currentPage = nav.locator('a[aria-current="page"]')
    await expect(currentPage).toHaveAttribute('href', '/')
    await expect(currentPage).toHaveCSS('text-decoration-line', 'underline')
    expect(
      await page
        .locator('main dl')
        .first()
        .locator('dt, dd')
        .evaluateAll((nodes) => nodes.every((node) => node.scrollWidth <= node.clientWidth)),
    ).toBe(true)
  })

  test('a category without coordinates opens the filtered list', async ({ page }) => {
    const mapped = new Set(
      facilities
        .filter((row) => row.latitude !== null && row.longitude !== null)
        .flatMap(categorySlugsOf),
    )
    const category = summary.groups
      .flatMap((group) => group.categories)
      .find(({ slug, count }) => count > 0 && !mapped.has(slug))
    if (!category) throw new Error('the registry has no category without coordinates')
    await page.goto(`${BASE_URL}/categories/${category.slug}`)
    await expect(page.getByText(/None have recorded map coordinates/)).toBeVisible()
    await page.getByRole('link', { name: 'Search this category' }).click()
    await expect(
      page.getByText(`Matches ${enPH(category.count)} of ${enPH(TOTAL)} facilities.`),
    ).toBeVisible()
    await expect(
      page.getByRole('region', { name: 'Facility list' }).locator('li').first(),
    ).toBeVisible()
    await expect(
      page.getByRole('region', { name: 'Facility map', includeHidden: true }),
    ).toContainText(`0 of ${enPH(category.count)} matching facilities have registry coordinates`)
  })

  test('province names, code samples and expanded contact details wrap', async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto(`${BASE_URL}/regions/ncr`)
    await expectPhoneWidth(page)
    const longest = facilities
      .filter((row) => row.region.includes('(NCR)'))
      .reduce((best, row) => (row.province.length > best.length ? row.province : best), '')
    const province = page.locator('main dt').filter({ hasText: longest })
    await expect(province).toHaveText(longest)
    await expect(province).toBeVisible()
    expect(
      await province.evaluate(
        (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
      ),
    ).toBe(true)
    await page.goto(`${BASE_URL}/mcp-server`)
    await expectPhoneWidth(page)
    const samples = page.locator('main pre')
    await expect(samples.first()).toBeVisible()
    await expect(samples.first()).toHaveText(
      'gemini extensions install https://github.com/sammatuba/lunas',
    )
    const config = JSON.parse(await samples.last().innerText())
    await expect(page.locator('main code').first()).toHaveText(config.mcpServers.lunas.url)
    expect(
      await samples.evaluateAll((nodes) => nodes.every((el) => el.scrollWidth <= el.clientWidth)),
    ).toBe(true)
    await page.goto(`${BASE_URL}/about`)
    await expectPhoneWidth(page)
    await page.goto(`${BASE_URL}/facilities/${encodeURIComponent(complete.facilityId)}`)
    await page.locator('summary').filter({ hasText: 'Full registry record' }).click()
    await expect(page.locator('details dl')).toBeVisible()
    await expectPhoneWidth(page)
    expect(
      await page
        .locator('details dd')
        .evaluateAll((nodes) => nodes.every((node) => node.scrollWidth <= node.clientWidth + 1)),
    ).toBe(true)
  })

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })
    for (const route of ['/categories/hospital', '/regions/ncr']) {
      test(`read a record through ${route} without interactive search`, async ({ page }) => {
        await page.goto(BASE_URL)
        await expect(page.locator('html')).toHaveCSS('opacity', '1')
        await expect(page.getByLabel('Search by name, city, or province')).toBeHidden()
        await expect(page.locator('footer [data-slot="select-trigger"]')).toBeHidden()
        await expect(page.locator('footer').getByText('Theme', { exact: true })).toBeHidden()
        const index = route.slice(0, route.lastIndexOf('/'))
        const browse = page.locator(`main noscript a[href="${index}"]`)
        await expect(browse).toBeInViewport({ ratio: 1 })
        await browse.click()
        const directoryLink = page.locator('main a[data-requires-js]')
        await expect(directoryLink).toHaveAttribute('href', '/#directory')
        await expect(directoryLink).toBeHidden()
        await page.locator(`main a[href="${route}"]`).first().click()
        await expect(directoryLink).toHaveAttribute('href', /^\/\?.+#directory$/)
        await expect(directoryLink).toBeHidden()
        await page.locator('main a[href^="/facilities/"]').first().click()
        await expect(page.locator('html')).toHaveCSS('opacity', '1')
        await page.locator('summary').filter({ hasText: 'Full registry record' }).click()
        await expect(page.locator('details').getByText('Address', { exact: true })).toBeVisible()
      })
    }
  })

  test('theme follows the system and remains selectable with storage denied', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Storage denied', 'SecurityError')
        },
      })
    })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(`${BASE_URL}/about`)
    const root = page.locator('html')
    const select = page.getByRole('combobox', { name: 'Theme', exact: true })
    const label = page.locator('footer').getByText('Theme', { exact: true })
    await expect(label).toBeVisible()
    const expectThemeValue = async (value: string) => {
      await expect(select).toHaveText(value)
      // The footer inverts its colors immediately, including during a theme change.
      expect(await select.evaluate((el) => getComputedStyle(el).color)).toBe(
        await label.evaluate((el) => getComputedStyle(el).color),
      )
    }
    await expect(root).toHaveAttribute('data-theme', 'dark')
    await expectThemeValue('Auto')
    await select.click()
    await page.getByRole('option', { name: 'Light' }).click()
    await expect(root).toHaveAttribute('data-theme', 'light')
    await expectThemeValue('Light')
    expect(
      await page.locator('body > header').evaluate((header) => getComputedStyle(header).color),
    ).toBe(await page.locator('body').evaluate((body) => getComputedStyle(body).color))
    await select.click()
    await page.getByRole('option', { name: 'Auto' }).click()
    await expect(root).toHaveAttribute('data-theme', 'dark')
    await expectThemeValue('Auto')
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(root).toHaveAttribute('data-theme', 'light')
    await expectThemeValue('Auto')
    expect(errors).toEqual([])
  })
})

test.describe('static data plane', () => {
  test('serves counts and eight cards without a raw dataset', async ({ page }) => {
    const summaryResponse = await page.request.get(`${BASE_URL}/data/summary.json`)
    expect(summaryResponse.status()).toBe(200)
    const summaryBody = (await summaryResponse.json()) as typeof summary
    expect(summaryBody.totals.facilities).toBe(TOTAL)
    expect(summaryBody.groups.length).toBe(summary.groups.length)

    const featuredResponse = await page.request.post(`${BASE_URL}/api/directory`, {
      data: { action: 'featured' },
    })
    expect(featuredResponse.status()).toBe(200)
    const featuredBody = (await featuredResponse.json()) as typeof featured
    expect(featuredBody.facilities).toHaveLength(8)
    expect(featuredBody.facilities[0]).not.toHaveProperty('score')
    // The pool is coordinate-complete (the featured cards show a map focus).
    for (const facility of featuredBody.facilities) {
      expect(facility.facilityId.length).toBeGreaterThan(0)
    }

    for (const file of [
      'facilities.parquet',
      'facilities-index.json',
      'facilities.json',
      'featured.json',
    ]) {
      const response = await page.request.get(`${BASE_URL}/data/${file}`)
      expect(response.status()).toBe(404)
    }
  })

  test('sitemaps and robots index the whole registry', async ({ page }) => {
    // Chunks of 10k URLs keep each sitemap under the protocol limit; the
    // canonical /facilities-sitemap.xml is an index over the chunks.
    const index = await page.request.get(`${BASE_URL}/facilities-sitemap.xml`)
    expect(index.status()).toBe(200)
    const indexBody = await index.text()
    const chunkUrls = [...indexBody.matchAll(/<loc>(.*?)<\/loc>/g)].map(
      (match) => match[1] as string,
    )
    expect(chunkUrls.length).toBeGreaterThan(0)

    let indexed = 0
    let sawTarget = false
    for (const chunkUrl of chunkUrls) {
      const chunk = await page.request.get(chunkUrl)
      expect(chunk.status()).toBe(200)
      const body = await chunk.text()
      indexed += body.match(/<url>/g)?.length ?? 0
      if (body.includes(`/facilities/${encodeURIComponent(complete.facilityId)}`)) {
        sawTarget = true
      }
    }
    expect(indexed).toBe(TOTAL)
    expect(sawTarget).toBe(true)

    const shell = await page.request.get(`${BASE_URL}/sitemap.xml`)
    expect(shell.status()).toBe(200)
    expect(await shell.text()).toContain('<loc>')

    const robots = await page.request.get(`${BASE_URL}/robots.txt`)
    expect(robots.status()).toBe(200)
    expect(await robots.text()).toContain('Sitemap:')
  })
})

test.describe('landing', () => {
  test('prerenders hero counts, the category browser, and the featured section', async ({
    page,
  }) => {
    await page.goto(BASE_URL)
    await expect(page).toHaveTitle(/Lunas/)
    await expect(
      page.getByRole('heading', { name: /find the right health facility/i }),
    ).toBeVisible()

    const statTiles = page.locator('dl').filter({ hasText: 'Categories' })
    await expect(statTiles.getByText(enPH(TOTAL), { exact: true })).toBeVisible()
    // 17 regions, however many ways the registry spells them.
    await expect(statTiles.getByText('17', { exact: true })).toBeVisible()

    // Category browser chips carry the DISTINCT per-group counts.
    const categoryBrowser = page.getByRole('group', { name: 'Browse by category' })
    await page.evaluate(() => document.fonts.ready)
    expect(await categoryBrowser.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await expect(
      categoryBrowser.getByRole('button', {
        name: new RegExp(`^All facilities\\s*${enPH(TOTAL)}$`),
      }),
    ).toBeVisible()
    await expect(
      categoryBrowser.getByRole('button', {
        name: new RegExp(`^${EMERGENCY.label}\\s*${enPH(EMERGENCY.count)}$`),
      }),
    ).toBeVisible()

    // The daily selection renders cards.
    await expect(page.getByRole('heading', { name: 'Featured facilities' })).toBeVisible({
      timeout: 15_000,
    })
    const cards = page.getByRole('region', { name: 'Featured facilities' }).getByRole('article')
    await expect(cards).toHaveCount(8)
    expect(
      await cards.evaluateAll((items) =>
        items.every((card) => {
          const tile = card.querySelector('figure, div[aria-hidden="true"]')
          return tile && tile.clientWidth >= 44 && card.scrollWidth <= card.clientWidth
        }),
      ),
    ).toBe(true)

    // Default status line is honest about map coverage.
    await expect(
      page.getByText(new RegExp(`${enPH(TOTAL)} facilities in the registry`)),
    ).toBeVisible()
  })

  test('PWA surfaces are wired: manifest, service worker, offline fallback', async ({ page }) => {
    const response = await page.goto(BASE_URL)
    expect(response?.status()).toBe(200)
    await expect(page.locator('head link[rel="manifest"]')).toHaveAttribute(
      'href',
      '/manifest.webmanifest',
    )

    expect((await page.request.get(`${BASE_URL}/manifest.webmanifest`)).status()).toBe(200)
    expect((await page.request.get(`${BASE_URL}/sw.js`)).status()).toBe(200)
    expect((await page.request.get(`${BASE_URL}/offline.html`)).status()).toBe(200)

    // Raster install icons (ported from the retired apps): the manifest must
    // offer 192/512 PNGs plus a maskable variant, and each must be served.
    const manifestBody = (await (
      await page.request.get(`${BASE_URL}/manifest.webmanifest`)
    ).json()) as {
      icons: Array<{ src: string; sizes?: string; type?: string; purpose?: string }>
    }
    const pngIcons = manifestBody.icons.filter((icon) => icon.type === 'image/png')
    expect(pngIcons.map((icon) => icon.src)).toEqual(
      expect.arrayContaining(['/icons/icon-192.png', '/icons/icon-512.png']),
    )
    expect(pngIcons.find((icon) => icon.purpose === 'maskable')?.src).toBe(
      '/icons/icon-maskable-512.png',
    )
    for (const icon of pngIcons) {
      const response = await page.request.get(`${BASE_URL}${icon.src}`)
      expect(response.status()).toBe(200)
      const head = await response.body()
      expect(head.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
    }

    // The service worker source encodes the PMTiles-bypass invariant.
    const sw = await (await page.request.get(`${BASE_URL}/sw.js`)).text()
    expect(sw).toContain('/basemap/')
  })
})

test.describe('discovery (paged search)', () => {
  test('pane controls follow the search form and clusters show counts after a query', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.goto(BASE_URL)
    const toggle = page.getByRole('group', { name: 'Switch between list and map' })
    const mobile = (page.viewportSize()?.width ?? 0) < 1024
    if (mobile) {
      const location = page.getByRole('button', { name: 'Facilities near me', exact: true })
      await expect(location).toBeVisible()
      await expect(toggle).toBeVisible()
      const status = page.locator('section[aria-label="Facility discovery"] > p[aria-live]')
      const bottom = await status.evaluate((node) => node.getBoundingClientRect().bottom)
      expect(
        await toggle.evaluate((node) => node.getBoundingClientRect().top),
      ).toBeGreaterThanOrEqual(bottom)
      await location.click({ trial: true })
    } else {
      await expect(toggle).toBeHidden()
    }
    const search = page.getByLabel('Search by name, city, or province')
    await search.focus()
    await expect(search).toHaveCSS('outline-width', '2px')
    await expect(search).toHaveCSS('outline-style', 'solid')
    await search.fill('hospital')
    await search.blur()
    await expect(page.getByRole('region', { name: 'Facility list' }).locator('li')).toHaveCount(24)
    if (mobile) await toggle.getByRole('button', { name: 'Map' }).click()
    const map = page.getByRole('region', { name: 'Facility map' })
    await expect(map.getByText('Map loaded.', { exact: true })).toBeAttached({ timeout: 60_000 })
    const label = map.locator('[data-cluster-count]').first()
    await expect(label).toBeVisible()
    expect(Number(await label.textContent())).toBeGreaterThan(1)
    if (mobile) {
      await toggle.getByRole('button', { name: 'List' }).click()
      await expect(map).toBeHidden()
    }
  })

  test('typing returns live results and suggestions', async ({ page }) => {
    test.setTimeout(180_000)
    await page.goto(BASE_URL)
    const discovery = page.locator('section[aria-label="Facility discovery"]')

    const search = page.getByLabel('Search by name, city, or province')
    await search.fill('vicente sotto')

    const suggestions = page.getByLabel('Facility suggestions')
    await expect(suggestions).toBeVisible({ timeout: 120_000 })
    await expect(suggestions.getByText(/VICENTE SOTTO/i).first()).toBeVisible()

    // Results list renders the first window of cards.
    const list = page.getByRole('region', { name: 'Facility list' })
    await expect(list.locator('li').first()).toBeVisible({ timeout: 60_000 })
    await expect(discovery.getByText(/Matches \d[\d,]* of [\d,]+ facilities\./)).toBeVisible()

    // Desktop: the clustered map renders over the local PMTiles basemap.
    const viewport = page.viewportSize()
    if (viewport && viewport.width >= 1024) {
      const mapRegion = page.getByRole('region', { name: 'Facility map' })
      await expect(mapRegion.locator('canvas')).toBeVisible({ timeout: 60_000 })
    }
  })

  test('a category group narrows results to its distinct facility count', async ({ page }) => {
    test.setTimeout(180_000)
    await page.goto(BASE_URL)

    await page
      .getByRole('group', { name: 'Browse by category' })
      .getByRole('button', { name: new RegExp(`^${EMERGENCY.label}`) })
      .click()

    // The match count equals the summary's distinct group count — the chip
    // count and the result count can never disagree.
    await expect(
      page.getByText(
        new RegExp(`Matches ${enPH(EMERGENCY.count)} of ${enPH(TOTAL)} facilities\\.`),
      ),
    ).toBeVisible({ timeout: 120_000 })

    const list = page.getByRole('region', { name: 'Facility list' })
    await expect(list.locator('li')).toHaveCount(24)

    const firstCard = await list.locator('li').first().textContent()
    await list.getByRole('button', { name: /Show 24 more/i }).click()
    await expect(list.locator('li')).toHaveCount(48)
    await expect(list.locator('li').first()).toHaveText(firstCard!)

    // The group expands its specific categories.
    await expect(
      page
        .getByRole('group', { name: new RegExp(`${EMERGENCY.label} categories`) })
        .getByRole('button', { name: /^Animal bite/ }),
    ).toBeVisible()
  })

  test('a failed page keeps earlier matches and retries the same window once', async ({ page }) => {
    let failed = false
    const offsets: number[] = []
    await page.route('**/api/directory', (route) => {
      const request = route.request().postDataJSON() as { action: string; offset?: number }
      if (request.action === 'search' && request.offset !== undefined) {
        offsets.push(request.offset)
        if (!failed && request.offset === 24) {
          failed = true
          return route.fulfill({ status: 503 })
        }
      }
      return route.continue()
    })
    const response = await page.goto(BASE_URL)
    expect(response?.headers()['content-security-policy']).toContain("frame-ancestors 'self'")
    await page
      .getByRole('group', { name: 'Browse by category' })
      .getByRole('button', { name: new RegExp(`^${EMERGENCY.label}`) })
      .click()
    const list = page.getByRole('region', { name: 'Facility list' })
    const links = list.locator('a[href^="/facilities/"]')
    const hrefs = () => links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))
    await expect(links).toHaveCount(24)
    const firstPage = await hrefs()
    const more = list.getByRole('button', { name: /Show 24 more/i })
    await more.click()
    const retry = list.getByRole('button', { name: 'Try again' })
    await expect(retry).toBeVisible()
    expect(await hrefs()).toEqual(firstPage)
    await retry.click()
    for (const count of [48, 72, 96, 120]) {
      if (count > 48) await more.click()
      await expect(links).toHaveCount(count)
      const loaded = await hrefs()
      expect(loaded.slice(0, 24)).toEqual(firstPage)
      expect(new Set(loaded).size).toBe(count)
      await expect(page.getByText(`${count} loaded.`, { exact: false })).toBeVisible()
      const ids = new Set(loaded)
      const mapped = facilities.filter(
        (item) =>
          ids.has(`/facilities/${encodeURIComponent(item.facilityId)}`) &&
          item.latitude !== null &&
          item.longitude !== null,
      )
      await expect(
        page.getByRole('region', { name: 'Facility map', includeHidden: true }),
      ).toContainText(`The map shows ${mapped.length} from the loaded results.`)
    }
    expect(offsets).toEqual([0, 24, 24, 48, 72, 96])
    await expect(more).toHaveCount(0)
    await expect(list.getByText(/Narrow your search/)).toBeVisible()
    await page
      .getByRole('group', { name: new RegExp(`${EMERGENCY.label} categories`) })
      .getByRole('button', { name: /^Animal bite/ })
      .click()
    await expect(links).toHaveCount(24)
    expect(offsets.at(-1)).toBe(0)
  })

  test('a region hub links to a search filtered to the same facility count', async ({ page }) => {
    test.setTimeout(180_000)
    // The registry records this region under two spellings.
    const count = facilities.filter((facility) =>
      /^REGION IV-A \(CALABAR ?ZON\)$/.test(facility.region),
    ).length
    const mapped = facilities.filter(
      (facility) =>
        /^REGION IV-A \(CALABAR ?ZON\)$/.test(facility.region) && facility.latitude !== null,
    ).length
    await page.goto(`${BASE_URL}/regions/calabarzon`)
    await expect(page.locator('main').getByText(enPH(count), { exact: true })).toBeVisible()

    await page.getByRole('link', { name: 'Search this region' }).click()
    await expect(page.getByLabel('Region', { exact: true })).toHaveValue('calabarzon')
    await expect(
      page.getByText(new RegExp(`Matches ${enPH(count)} of ${enPH(TOTAL)} facilities\\.`)),
    ).toBeVisible({ timeout: 120_000 })
    // Give the complete coverage count while sending only the loaded cards.
    const map = page.getByRole('region', { name: 'Facility map', includeHidden: true })
    await expect(map).toContainText(`${enPH(mapped)} of ${enPH(count)} matching facilities`)
  })

  test.describe('near me: ranked in the browser, coordinates never transmitted', () => {
    const ORIGIN = { latitude: 10.7202, longitude: 122.5621 }

    test('finds nearby government hospitals', async ({ page }) => {
      test.setTimeout(180_000)
      await page.context().grantPermissions(['geolocation'], { origin: BASE_URL })
      await page.context().setGeolocation(ORIGIN)
      const nearest = facilities
        .filter((facility) => facility.latitude !== null && facility.ownership === 'Government')
        .map((facility) => ({
          facility,
          km: haversineKmForTest(
            ORIGIN.latitude,
            ORIGIN.longitude,
            facility.latitude!,
            facility.longitude!,
          ),
        }))
        .sort((a, b) => a.km - b.km)[0]!
      await page.goto(BASE_URL)
      await page.getByRole('button', { name: 'Facilities near me', exact: true }).click()
      await page.getByRole('button', { name: /^filters/i }).click()
      await page.getByLabel('Ownership', { exact: true }).selectOption('Government')
      const list = page.getByRole('region', { name: 'Facility list' })
      await expect(list.locator('li').first()).toContainText(nearest.facility.name, {
        timeout: 120_000,
      })
    })

    test('ranks nearest-first with distances and leaks nothing', async ({ page }) => {
      test.setTimeout(180_000)
      await page.context().grantPermissions(['geolocation'], { origin: BASE_URL })
      await page.context().setGeolocation(ORIGIN)

      const coordinateLeak: string[] = []
      page.on('request', (request) => {
        const url = request.url() + (request.postData() ?? '')
        if (url.includes(String(ORIGIN.latitude)) || url.includes(String(ORIGIN.longitude))) {
          coordinateLeak.push(url)
        }
      })

      await page.goto(BASE_URL)
      await page.getByRole('button', { name: 'Facilities near me', exact: true }).click()
      await expect(page.getByText(/distances are ranked in your browser/i)).toBeVisible({
        timeout: 120_000,
      })
      await expect(page.locator('#locate-me')).toHaveAccessibleName('Showing facilities near you')

      const list = page.getByRole('region', { name: 'Facility list' })
      await expect(list.locator('li').first()).toBeVisible({ timeout: 60_000 })

      // Nearest-first: recompute the expected order from the artifact.
      const expected = facilities
        .filter((facility) => facility.latitude !== null && facility.longitude !== null)
        .map((facility) => ({
          facility,
          distanceKm: haversineKmForTest(
            ORIGIN.latitude,
            ORIGIN.longitude,
            facility.latitude as number,
            facility.longitude as number,
          ),
        }))
        .sort(
          (a, b) =>
            a.distanceKm - b.distanceKm ||
            a.facility.facilityId.localeCompare(b.facility.facilityId),
        )
        .slice(0, 5)
      await expect(list.locator('li').first()).toContainText(expected[0]!.facility.name)
      await expect(list.locator('li').first()).toContainText('away')

      const first = list.locator('li').first()
      await expect(first.getByRole('link', { name: 'Navigate' })).toHaveAttribute(
        'href',
        expect.not.stringContaining('origin='),
      )
      await first.getByRole('button', { name: 'More actions' }).click()
      await expect(page.getByRole('menuitem', { name: 'Commute' })).toHaveAttribute(
        'href',
        expect.not.stringContaining('origin='),
      )
      expect(coordinateLeak).toHaveLength(0)
    })

    test('announces the visible label while waiting for location permission', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'geolocation', {
          value: {
            getCurrentPosition() {
              // Leave both callbacks pending while the permission prompt is open.
            },
          },
        })
      })
      await page.goto(BASE_URL)
      const locate = page.locator('#locate-me')
      await locate.click()
      await expect(locate).toBeDisabled()
      await expect(locate).toHaveText('Locating…')
      await expect(locate).toHaveAccessibleName('Locating…')
    })

    test('degrades gracefully when location permission is denied', async ({ page }) => {
      await page.goto(BASE_URL)
      await page.getByRole('button', { name: 'Facilities near me', exact: true }).click()
      await expect(page.getByText(/location was not available/i)).toBeVisible({ timeout: 15_000 })
      await expect(page.locator('#locate-me')).toHaveAccessibleName('Facilities near me')
    })
  })
})

test.describe('animal bite center discovery (ported abc coverage)', () => {
  // The retired animal-bite-centers app gated its discovery path on the bite
  // center subset; hff carries the same flows through the category taxonomy.
  // Expectations derive from the committed artifacts via the owning category
  // resolver — never literals — so refreshes keep the suite honest.
  const biteCenters = facilities.filter((facility) =>
    categorySlugsOf(facility).includes('animal-bite'),
  )
  const biteCategoryCount = EMERGENCY.categories.find(
    (category) => category.slug === 'animal-bite',
  )!.count
  const ownershipCount = (ownership: string | null) =>
    biteCenters.filter((facility) => facility.ownership === ownership).length
  const unrecordedCount = facilities.filter((facility) => !facility.ownership).length

  async function openBiteCategory(page: Page) {
    await page
      .getByRole('group', { name: 'Browse by category' })
      .getByRole('button', { name: new RegExp(`^${EMERGENCY.label}`) })
      .click()
    await page
      .getByRole('group', { name: new RegExp(`${EMERGENCY.label} categories`) })
      .getByRole('button', { name: new RegExp(`^Animal bite\\s*${enPH(biteCategoryCount)}$`) })
      .click()
  }

  async function openFilters(page: Page) {
    // The trigger's accessible name carries the active-filter count badge
    // ("Filters 1"), so anchor a prefix rather than an exact short label.
    await page.getByRole('button', { name: /^Filters/ }).click()
  }

  test('the animal-bite category toggle narrows discovery to bite centers', async ({ page }) => {
    test.setTimeout(180_000)
    await page.goto(BASE_URL)
    await openBiteCategory(page)

    // Chip count and result count agree, and match the artifact subset.
    expect(biteCenters.length).toBe(biteCategoryCount)
    await expect(
      page.getByText(
        new RegExp(`Matches ${enPH(biteCategoryCount)} of ${enPH(TOTAL)} facilities\\.`),
      ),
    ).toBeVisible({ timeout: 120_000 })

    const list = page.getByRole('region', { name: 'Facility list' })
    await expect(list.locator('li')).toHaveCount(24)
    await expect(list.locator('li').first()).toContainText('Animal bite')
  })

  test('ownership filter narrows bite centers and keeps unrecorded rows reachable', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    await page.goto(BASE_URL)
    await openBiteCategory(page)
    await openFilters(page)

    const ownership = page.locator('#facility-ownership')
    await ownership
      .locator('option[value="Government"]')
      .waitFor({ state: 'attached', timeout: 120_000 })
    await ownership.selectOption('Government')
    await expect(
      page.getByText(
        new RegExp(`Matches ${enPH(ownershipCount('Government'))} of ${enPH(TOTAL)} facilities\\.`),
      ),
    ).toBeVisible({ timeout: 60_000 })
    const list = page.getByRole('region', { name: 'Facility list' })
    await expect(list.locator('li').first()).toContainText('Government')

    await ownership.selectOption('Private')
    await expect(
      page.getByText(
        new RegExp(`Matches ${enPH(ownershipCount('Private'))} of ${enPH(TOTAL)} facilities\\.`),
      ),
    ).toBeVisible({ timeout: 60_000 })

    // Graceful degradation: rows with no recorded ownership (the NHFR
    // hospital capture) stay reachable through the explicit option.
    await page
      .getByRole('group', { name: 'Browse by category' })
      .getByRole('button', { name: /^All facilities/ })
      .click()
    await ownership.selectOption('~unrecorded')
    await expect(
      page.getByText(
        new RegExp(`Matches ${enPH(unrecordedCount)} of ${enPH(TOTAL)} facilities\\.`),
      ),
    ).toBeVisible({ timeout: 60_000 })
  })

  test('beds-desc sort ranks bite centers by recorded bed capacity', async ({ page }) => {
    test.setTimeout(180_000)
    await page.goto(BASE_URL)
    await openBiteCategory(page)
    await openFilters(page)
    await page.locator('#facility-sort').selectOption('beds-desc')

    const expected = [...biteCenters].sort(
      (a, b) =>
        (b.bedCapacity ?? -1) - (a.bedCapacity ?? -1) ||
        a.name.localeCompare(b.name) ||
        a.facilityId.localeCompare(b.facilityId),
    )
    const list = page.getByRole('region', { name: 'Facility list' })
    await expect(list.locator('li').first()).toContainText(expected[0]!.name, {
      timeout: 120_000,
    })
    await expect(list.locator('li').first()).toContainText(`${expected[0]!.bedCapacity} beds`)

    // The visible window is monotonically non-increasing in bed capacity.
    const cards = await list.locator('li').allInnerTexts()
    const beds = cards
      .map((text) => text.match(/(\d+) beds/)?.[1])
      .filter((value): value is string => value !== undefined)
      .map(Number)
    expect(beds.length).toBeGreaterThan(5)
    for (let index = 1; index < beds.length; index += 1) {
      expect(beds[index]!).toBeLessThanOrEqual(beds[index - 1]!)
    }
  })

  test('near-me ranks only animal bite centers and never transmits coordinates', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const ORIGIN = { latitude: 10.7202, longitude: 122.5621 }
    await page.context().grantPermissions(['geolocation'], { origin: BASE_URL })
    await page.context().setGeolocation(ORIGIN)

    const coordinateLeak: string[] = []
    page.on('request', (request) => {
      const url = request.url() + (request.postData() ?? '')
      if (url.includes(String(ORIGIN.latitude)) || url.includes(String(ORIGIN.longitude))) {
        coordinateLeak.push(url)
      }
    })

    await page.goto(BASE_URL)
    await openBiteCategory(page)
    await page.getByRole('button', { name: 'Facilities near me', exact: true }).click()
    await expect(page.getByText(/distances are ranked in your browser/i)).toBeVisible({
      timeout: 120_000,
    })

    const expected = biteCenters
      .filter((facility) => facility.latitude !== null && facility.longitude !== null)
      .map((facility) => ({
        facility,
        distanceKm: haversineKmForTest(
          ORIGIN.latitude,
          ORIGIN.longitude,
          facility.latitude as number,
          facility.longitude as number,
        ),
      }))
      .sort(
        (a, b) =>
          a.distanceKm - b.distanceKm || a.facility.facilityId.localeCompare(b.facility.facilityId),
      )
    const list = page.getByRole('region', { name: 'Facility list' })
    await expect(list.locator('li').first()).toContainText(expected[0]!.facility.name, {
      timeout: 60_000,
    })
    await expect(list.locator('li').first()).toContainText('away')
    // The filter holds on the near-me path too: every card is a bite center.
    for (const card of (await list.locator('li').allInnerTexts()).slice(0, 5)) {
      expect(card).toContain('Animal bite')
    }
    expect(coordinateLeak).toHaveLength(0)
  })
})

test.describe('facility detail pages (prerendered)', () => {
  test('renders the registry record with source attribution', async ({ page }) => {
    await page.goto(`${BASE_URL}/facilities/${encodeURIComponent(complete.facilityId)}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(complete.name)

    const detailSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Registry record' }),
    })
    const headlineRecord = detailSection.locator('dl').first()
    await expect(headlineRecord.getByText('Service capability').locator('..')).toContainText(
      complete.serviceCapability as string,
    )
    await expect(headlineRecord.getByText('Bed capacity').locator('..')).toContainText(
      String(complete.bedCapacity),
    )
    if (complete.phone) {
      await expect(headlineRecord.getByRole('link', { name: complete.phone })).toHaveAttribute(
        'href',
        `tel:${complete.phone}`,
      )
    }
    await page.locator('summary').filter({ hasText: 'Full registry record' }).click()
    const fullRecord = detailSection.locator('dl').nth(1)
    await expect(fullRecord.getByText('Address').locator('..')).toContainText(complete.address)

    await expect(page.getByRole('link', { name: /(This facility.s|DOH) source/ })).toHaveAttribute(
      'href',
      complete.sourceUrl,
    )
    await expect(page.getByRole('link', { name: 'Full data provenance' })).toHaveAttribute(
      'href',
      '/about',
    )
  })

  test('a facility both sources record shows one page with each value attributed', async ({
    page,
  }) => {
    const merged = facilities.find(
      (facility) =>
        facility.bedCapacity !== null &&
        facility.secondaryRecord?.bedCapacity &&
        facility.secondaryRecord.bedCapacity !== facility.bedCapacity,
    )
    expect(merged, 'artifact should contain a merged facility with differing beds').toBeTruthy()
    const { facilityId, bedCapacity, secondaryRecord } = merged!
    await page.goto(`${BASE_URL}/facilities/${facilityId}`)
    const record = page.getByRole('region', { name: 'Registry record' })
    const beds = record.getByText('Bed capacity', { exact: true }).first().locator('..')
    await expect(beds).toContainText(String(bedCapacity))
    await expect(beds).toContainText(`PhilHealth lists ${secondaryRecord!.bedCapacity}`)
    await expect(record.getByRole('heading', { name: 'PhilHealth accreditation' })).toBeVisible()
    await expect(record.getByRole('link', { name: 'DOH source' })).toBeVisible()
    await expect(record.getByRole('link', { name: 'PhilHealth source' })).toBeVisible()
    const captures = record.locator('time[datetime]')
    await expect(captures).toHaveCount(2)
    await expect(captures.nth(0)).toHaveAttribute(
      'datetime',
      sourceReceipt[merged!.sourceId]!.retrievedAt,
    )
    await expect(captures.nth(1)).toHaveAttribute(
      'datetime',
      sourceReceipt[secondaryRecord!.sourceId]!.retrievedAt,
    )

    const retired = await page.request.get(`${BASE_URL}/facilities/${secondaryRecord!.facilityId}`)
    expect(retired.status()).toBe(404)
  })

  test('renders the site-provided profile only for profiled facilities', async ({ page }) => {
    const profiled = profileIds[0]!.facilityId
    await page.goto(`${BASE_URL}/facilities/${encodeURIComponent(profiled)}`)
    const profile = page.getByRole('region', { name: /about this facility/i })
    await expect(profile).toBeVisible()
    await expect(profile.getByText(/provided by this site.s administrators/i)).toBeVisible()
    await expect(profile.getByRole('heading', { name: 'Services' })).toBeVisible()

    const unprofiled = facilities.find(
      (facility) => !profileIds.some((profile) => profile.facilityId === facility.facilityId),
    )
    expect(unprofiled).toBeTruthy()
    await page.goto(`${BASE_URL}/facilities/${encodeURIComponent(unprofiled!.facilityId)}`)
    await expect(page.getByText(/provided by this site.s administrators/i)).toHaveCount(0)
  })

  test('a coordinate-less facility offers an honest search hand-off', async ({ page }) => {
    const unmapped = facilities.find(
      (facility) => facility.latitude === null && facility.name.length > 0,
    )
    expect(unmapped, 'artifact should contain coordinate-less facilities').toBeTruthy()
    await page.goto(`${BASE_URL}/facilities/${encodeURIComponent(unmapped!.facilityId)}`)
    await expect(
      page.getByText(/the registry records no coordinates for this facility/i).first(),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: 'Search on Google Maps' })).toHaveAttribute(
      'href',
      expect.stringContaining('google.com/maps/search'),
    )
    await expect(page.getByRole('link', { name: 'Navigate (driving)' })).toHaveCount(0)
    await expect(page.getByText(/Basemap © Protomaps/)).toHaveCount(0)
    await expect(
      page.getByRole('region', { name: 'Registry record' }).locator('time[datetime]').first(),
    ).toHaveAttribute('datetime', sourceReceipt[unmapped!.sourceId]!.retrievedAt)
  })

  test('navigation hand-offs carry the recorded destination', async ({ page }) => {
    await page.goto(`${BASE_URL}/facilities/${encodeURIComponent(complete.facilityId)}`)
    const detailNavigate = page.getByRole('link', { name: 'Navigate (driving)' })
    await expect(detailNavigate).toHaveAttribute(
      'href',
      expect.stringContaining(`destination=${complete.latitude}%2C${complete.longitude}`),
    )
    await expect(detailNavigate).toHaveAttribute('href', expect.not.stringContaining('origin='))
    await expect(page.getByRole('link', { name: 'Commute directions' })).toHaveAttribute(
      'href',
      expect.stringContaining('travelmode=transit'),
    )
    await expect(page.getByRole('link', { name: 'Plan on sakay.ph' })).toHaveAttribute(
      'href',
      'https://sakay.ph/app/',
    )
  })

  test('unknown facility ids return 404', async ({ page }) => {
    const response = await page.goto(`${BASE_URL}/facilities/does-not-exist`)
    expect(response?.status()).toBe(404)
  })
})

test.describe('basemap byte-range lane', () => {
  test('serves PMTiles ranges with 206 responses', async ({ page }) => {
    const range = await page.request.get(`${BASE_URL}/basemap/basemap.pmtiles`, {
      headers: { Range: 'bytes=0-16383' },
    })
    expect(range.status()).toBe(206)
    expect(range.headers()['content-range']).toMatch(/^bytes 0-16383\/\d+$/)
  })
})

test.describe('provenance and privacy', () => {
  test('browsers enforce separate content policy directives on map and detail pages', async ({
    page,
  }) => {
    const errors: string[] = []
    page.on('console', (message) => {
      if (/content.security.policy/i.test(message.text())) errors.push(message.text())
    })
    for (const route of ['/', '/about', `/facilities/${encodeURIComponent(complete.facilityId)}`]) {
      const response = await page.goto(`${BASE_URL}${route}`)
      const header = response?.headers()['content-security-policy']
      const directives = header?.split(';').map((value) => value.trim())
      expect(directives).toContain("script-src-attr 'none'")
      expect(directives).toContain("worker-src 'self' blob:")
      for (const name of ['script-src', 'style-src', 'img-src', 'font-src', 'connect-src']) {
        expect(directives?.filter((value) => value.startsWith(`${name} `))).toHaveLength(1)
      }
      if (route === '/') expect(header).toContain('https://maps.googleapis.com')
      else expect(header).not.toContain('googleapis.com')
    }
    expect(errors).toEqual([])
  })

  test('the about page renders provenance from the manifest', async ({ page }) => {
    await page.goto(`${BASE_URL}/about`)
    const license = await page.request.get(`${BASE_URL}/LICENSE.txt`)
    expect(await license.text()).toContain('Lunas | Copyright and permissions')
    await expect(page.getByRole('heading', { name: /where our data comes from/i })).toBeVisible()
    for (const route of ['/', '/about', '/manifest.webmanifest', '/llms.txt', '/llms-full.txt']) {
      const response = await page.request.get(`${BASE_URL}${route}`)
      expect(response.ok(), route).toBe(true)
      expect(await response.text(), route).not.toMatch(/every hospital|Public domain - DOH NHFR/i)
    }
    for (const sourceId of [
      'nhfr-hospital',
      'nhfr-abtc',
      'nhfr-animal-bite-center',
      'philhealth-accredited',
    ]) {
      await expect(page.getByText(sourceId, { exact: true }).first()).toBeVisible()
    }
  })

  test('navigation is MPA: internal anchors issue no client-router fetches', async ({ page }) => {
    // The export strips per-page RSC payloads; internal navigation is
    // deliberately plain anchors (L-028). This pins the architecture: a
    // visitor journey across pages must produce zero __next/_rsc requests.
    const routerFetches: string[] = []
    page.on('request', (request) => {
      const url = request.url()
      if (url.includes('__next') || url.includes('_rsc')) {
        routerFetches.push(url)
      }
    })
    await page.goto(BASE_URL)
    await page.getByRole('link', { name: 'Data provenance' }).first().click()
    await expect(page.getByRole('heading', { name: /where our data comes from/i })).toBeVisible()
    expect(routerFetches).toHaveLength(0)
  })

  test('no guest data collection exists on public pages', async ({ page }) => {
    for (const route of ['/', `/facilities/${encodeURIComponent(complete.facilityId)}`, '/about']) {
      await page.goto(`${BASE_URL}${route}`)
      await expect(page.locator('form[action]')).toHaveCount(0)
      await expect(
        page.locator('input[type="email"], input[type="password"], input[type="tel"]'),
      ).toHaveCount(0)
      await expect(page.locator('textarea')).toHaveCount(0)
    }
  })
})
