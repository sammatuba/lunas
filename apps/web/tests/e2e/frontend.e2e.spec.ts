import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CARE_GUIDES, CARE_NEEDS, facilityPhones, HOTLINES, MAIN_NEEDS } from '@lunas/care-guides'
import { expect, type Page, test } from '@playwright/test'
import { categorySlugsOf } from '../../src/utilities/categories'
import { directionsUrl } from '../../src/utilities/directions'
import { buildPlaces, nearestCity } from '../../src/utilities/places'

/**
 * Static-lane acceptance: the site is a prerendered PWA for people who are
 * sick, worried or not used to forms. It asks at most two things, what and
 * where. Expectations derive from the deployed artifacts and the care guides,
 * never literals, so the suite stays honest across data refreshes.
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
  barangay: string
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
  secondaryRecord: {
    facilityId: string
    bedCapacity: number | null
    sourceId: string
    phone: string | null
  } | null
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

const { places, rowsByPlace } = buildPlaces(facilities)
const inPlace = (id: string) => {
  const rows = rowsByPlace.get(id)
  if (!rows) throw new Error(`the registry has no place ${id}`)
  return rows.map((row) => facilities[row]!)
}
const offering = (need: string, rows = facilities) =>
  rows.filter((facility) => categorySlugsOf(facility).includes(need))
const profilePath = (facilityId: string) => `/facilities/${encodeURIComponent(facilityId)}`
const found = (count: number) => `${enPH(count)} ${count === 1 ? 'place' : 'places'} found.`

// Both languages are in the HTML, so an exact match reads only what is shown.
const results = (page: Page) => page.getByRole('region', { name: 'Search results' })
const cards = (page: Page) => results(page).locator('li > article')
const searchField = (page: Page) =>
  page.getByRole('combobox', { name: 'What do you need, or which hospital?' })
const tile = (page: Page, need: string) => page.locator(`main a[data-need="${need}"]`)

test.describe('small screens and optional browser features', () => {
  test.use({ viewport: { width: 320, height: 640 } })

  async function expectPhoneWidth(page: Page) {
    // A mobile browser can increase innerWidth to fit overflowing contents.
    // Compare against the requested viewport, not the expanded layout width.
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    expect(await page.locator('html').evaluate((root) => root.scrollWidth)).toBeLessThanOrEqual(320)
  }

  test('the first phone screen has 911, the search, a location and the first needs', async ({
    page,
  }) => {
    await page.goto(BASE_URL)
    await expectPhoneWidth(page)
    const tabs = page.getByRole('navigation', { name: 'Main places' })
    await expect(tabs.getByRole('link')).toHaveText(['Find care', 'Free help', 'Emergency'], {
      useInnerText: true,
    })
    const tabsTop = await tabs.evaluate((el) => el.getBoundingClientRect().top)
    for (const target of [
      page.locator('main').getByRole('link', { name: 'Emergency? Call 911' }),
      searchField(page),
      page.getByRole('button', { name: 'Near me', exact: true }),
      page.getByRole('button', { name: 'Choose city', exact: true }),
      tile(page, MAIN_NEEDS[0]!).locator('svg'),
      tile(page, MAIN_NEEDS[1]!).locator('svg'),
    ]) {
      const box = await target.boundingBox()
      expect(box).not.toBeNull()
      // Inside the screen, and not under the bar at the bottom.
      expect(box!.y + box!.height).toBeLessThanOrEqual(tabsTop)
    }
  })

  for (const lang of ['en', 'fil']) {
    test(`every kind of page fits a small phone, with thumb-sized controls (${lang})`, async ({
      page,
    }) => {
      test.setTimeout(180_000)
      const noCoordinates = facilities.find((facility) => facility.latitude === null)!
      for (const route of [
        '/',
        '/emergency',
        '/benefits',
        '/benefits/free-medicine',
        '/categories',
        '/categories/hospital',
        '/regions',
        '/regions/ncr',
        '/about',
        '/privacy',
        '/terms',
        '/mcp-server',
        profilePath(complete.facilityId),
        profilePath(noCoordinates.facilityId),
        '/?category=dialysis',
        '/?category=animal-bite&place=quezon-city',
      ]) {
        await page.goto(`${BASE_URL}${route}${route.includes('?') ? '&' : '?'}lang=${lang}`)
        await expectPhoneWidth(page)
        // Links inside running text are exempt; everything else is a target.
        const small = await page
          .locator('main a, main button, main summary, main select, body > nav a')
          .evaluateAll((nodes) =>
            nodes.flatMap((node) => {
              const box = node.getBoundingClientRect()
              const inText = getComputedStyle(node).display === 'inline'
              return box.width === 0 || inText || box.height >= 44
                ? []
                : [`${node.textContent?.trim()} ${Math.round(box.height)}px`]
            }),
          )
        expect(small, route).toEqual([])
      }
    })
  }

  test('long names, code samples and the full record wrap', async ({ page }) => {
    await page.goto(`${BASE_URL}/mcp-server`)
    const samples = page.locator('main pre')
    await expect(samples.first()).toHaveText(
      'gemini extensions install https://github.com/sammatuba/lunas',
    )
    const config = JSON.parse(await samples.last().innerText())
    await expect(page.locator('main code').first()).toHaveText(config.mcpServers.lunas.url)
    expect(
      await samples.evaluateAll((nodes) => nodes.every((el) => el.scrollWidth <= el.clientWidth)),
    ).toBe(true)
    await page.goto(`${BASE_URL}${profilePath(complete.facilityId)}`)
    await page.locator('summary').filter({ hasText: 'Full official record' }).click()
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

    test('a need leads to facilities, and guides and 911 stay readable', async ({ page }) => {
      await page.goto(BASE_URL)
      await expect(page.locator('html')).toHaveCSS('opacity', '1')
      // Controls that need scripts are not shown as dead ends.
      await expect(page.locator('#facility-search')).toBeHidden()
      await expect(page.locator('#locate-me')).toBeHidden()
      await expect(page.locator('footer [data-slot="select-trigger"]')).toBeHidden()
      await expect(page.getByRole('link', { name: 'Emergency? Call 911' })).toHaveAttribute(
        'href',
        'tel:911',
      )
      await tile(page, 'hospital').click()
      await expect(page).toHaveURL(`${BASE_URL}/categories/hospital`)
      await expect(page.getByRole('link', { name: 'Find one near me' })).toBeHidden()
      await page.locator('main a[href^="/facilities/"]').first().click()
      await page.locator('summary').filter({ hasText: 'Full official record' }).click()
      await expect(page.locator('details').getByText('Barangay', { exact: true })).toBeVisible()

      await page.goto(`${BASE_URL}/emergency`)
      await expect(page.getByRole('link', { name: 'Call 911' })).toBeVisible()
      await page.goto(`${BASE_URL}/benefits/free-medicine`)
      await expect(page.getByRole('heading', { name: 'What to bring' })).toBeVisible()
    })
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
      await expect(select).toHaveText(value, { useInnerText: true })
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

test.describe('two languages', () => {
  test('one tap changes the whole site, and the choice stays', async ({ page }) => {
    await page.goto(BASE_URL)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Where can I get care?', {
      useInnerText: true,
    })
    await page.getByRole('button', { name: 'Filipino', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'fil')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saan puwedeng magpagamot?', {
      useInnerText: true,
    })
    for (const guide of CARE_GUIDES.slice(0, 2)) {
      await page.goto(`${BASE_URL}/benefits/${guide.slug}`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(guide.title.fil, {
        useInnerText: true,
      })
      await expect(page.getByText(guide.steps[0]!.fil, { exact: true })).toBeVisible()
      await expect(page.getByText(guide.steps[0]!.en, { exact: true })).toBeHidden()
    }
    await page.getByRole('button', { name: 'English', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(CARE_GUIDES[1]!.title.en, {
      useInnerText: true,
    })
  })

  test.describe('on a phone set to Filipino', () => {
    test.use({ locale: 'fil-PH' })
    test('Filipino comes first without asking', async ({ page }) => {
      await page.goto(`${BASE_URL}/emergency`)
      await expect(page.locator('html')).toHaveAttribute('lang', 'fil')
      await expect(page.getByRole('link', { name: 'Tumawag sa 911' })).toBeVisible()
    })
  })
})

test.describe('static data plane', () => {
  test('serves counts and place names, but no facility records', async ({ page }) => {
    const summaryResponse = await page.request.get(`${BASE_URL}/data/summary.json`)
    expect(summaryResponse.status()).toBe(200)
    const summaryBody = (await summaryResponse.json()) as typeof summary
    expect(summaryBody.totals.facilities).toBe(TOTAL)
    expect(summaryBody.groups.length).toBe(summary.groups.length)

    const placesResponse = await page.request.get(`${BASE_URL}/data/places.json`)
    expect(placesResponse.status()).toBe(200)
    const placesBody = (await placesResponse.json()) as { places: unknown[] }
    expect(placesBody.places).toHaveLength(places.length)
    expect(JSON.stringify(placesBody)).not.toMatch(/facilityId|phone|address/)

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

test.describe('home page', () => {
  test('a big sign for each main need, in its own colour, and the free help below', async ({
    page,
  }) => {
    await page.goto(BASE_URL)
    await expect(page).toHaveTitle(/^Lunas/)
    for (const slug of MAIN_NEEDS) {
      const need = CARE_NEEDS.find((entry) => entry.slug === slug)!
      await expect(tile(page, slug)).toContainText(need.name.en)
      await expect(tile(page, slug)).toHaveAttribute('data-hue', need.hue)
    }
    const help = page.getByRole('region', { name: 'You may not have to pay' })
    await expect(help.getByRole('link', { name: /Free medicine/ })).toHaveAttribute(
      'href',
      '/benefits/free-medicine',
    )
    await expect(help.getByRole('link', { name: 'See all free help' })).toHaveAttribute(
      'href',
      '/benefits',
    )
    await expect(page.locator('main')).toContainText(`${enPH(TOTAL)} hospitals and clinics`)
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
      shortcuts?: Array<{ url: string }>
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

    // The parts people need most open straight from the phone's home screen.
    const { shortcuts } = manifestBody
    expect(shortcuts?.map((shortcut) => shortcut.url)).toEqual(['/emergency', '/benefits'])

    // The service worker source encodes the PMTiles-bypass invariant.
    const sw = await (await page.request.get(`${BASE_URL}/sw.js`)).text()
    expect(sw).toContain('/basemap/')
  })

  test('911, danger signs and the guides open without a signal', async ({ page, context }) => {
    await page.goto(BASE_URL)
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    const guide = CARE_GUIDES.at(-1)!
    await expect
      .poll(() =>
        page.evaluate((url) => caches.match(url).then(Boolean), `/benefits/${guide.slug}`),
      )
      .toBe(true)
    // A search can say something private, so no saved page keeps one.
    await page.goto(`${BASE_URL}/?category=hiv-treatment&place=ph`)
    await expect(cards(page).first()).toBeVisible()
    const saved = await page.evaluate(async () => {
      const urls: string[] = []
      for (const name of await caches.keys()) {
        for (const request of await (await caches.open(name)).keys()) urls.push(request.url)
      }
      return urls
    })
    expect(saved.length).toBeGreaterThan(CARE_GUIDES.length)
    expect(saved.filter((url) => url.includes('?'))).toEqual([])
    await context.setOffline(true)
    try {
      await page.goto(`${BASE_URL}/emergency`)
      await expect(page.getByRole('link', { name: 'Call 911' })).toHaveAttribute('href', 'tel:911')
      await page.goto(`${BASE_URL}/benefits/${guide.slug}`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(guide.title.en, {
        useInnerText: true,
      })
      // A page that was never opened says so, and still offers 911.
      await page.goto(`${BASE_URL}${profilePath(complete.facilityId)}`)
      await expect(page.locator('a[href="tel:911"]').first()).toBeVisible()
    } finally {
      await context.setOffline(false)
    }
  })
})

test.describe('finding care: what, then where', () => {
  const CITY = places.find((place) => place.name === 'Quezon City')!

  test('a need asks for a place, then lists every facility there', async ({ page }) => {
    await page.goto(BASE_URL)
    await tile(page, 'dialysis').click()
    await expect(page).toHaveURL(`${BASE_URL}/?category=dialysis`)
    await expect(page.getByRole('heading', { name: 'Where are you?' })).toBeVisible()
    await expect(cards(page)).toHaveCount(0)

    const field = page.getByRole('combobox', { name: 'Or type your city or town' })
    await field.fill('quezon ci')
    await page.getByRole('option', { name: /^Quezon City/ }).click()
    await expect(page).toHaveURL(`${BASE_URL}/?category=dialysis&place=${CITY.id}`)
    const expected = offering('dialysis', inPlace(CITY.id))
    await expect(results(page)).toContainText(found(expected.length))
    await expect(results(page)).toContainText(CITY.name)
    await expect(cards(page).first()).toContainText('Dialysis')
    await expect(page.getByRole('link', { name: 'Cost and what to bring' })).toHaveAttribute(
      'href',
      '/benefits/dialysis',
    )

    // Back undoes one step at a time, like any other page.
    await page.goBack()
    await expect(page.getByRole('heading', { name: 'Where are you?' })).toBeVisible()
    await page.goBack()
    await expect(tile(page, 'dialysis')).toBeVisible()
    await expect(cards(page)).toHaveCount(0)
  })

  test('a link to a search opens it, and the city stays for the next need', async ({ page }) => {
    await page.goto(`${BASE_URL}/?category=animal-bite&place=${CITY.id}`)
    const bites = offering('animal-bite', inPlace(CITY.id))
    await expect(results(page)).toContainText(found(bites.length))
    await expect(page).toHaveTitle(/Quezon City/)
    // Washing the wound cannot wait for the trip.
    await expect(results(page)).toContainText('Wash the bite')
    await page.getByRole('link', { name: 'Back to the first page' }).click()
    await expect(page.getByText(`${CITY.name}, ${CITY.within}`, { exact: true })).toBeVisible()
    await tile(page, 'hospital').click()
    await expect(results(page)).toContainText(found(offering('hospital', inPlace(CITY.id)).length))
  })

  test('typed words are understood in English and Filipino', async ({ page }) => {
    await page.goto(BASE_URL)
    await searchField(page).fill('kagat ng aso')
    await page.getByRole('option', { name: /^Animal bite/ }).click()
    await expect(page).toHaveURL(`${BASE_URL}/?category=animal-bite`)

    await page.goto(BASE_URL)
    await searchField(page).fill('dog bite quezon city')
    await searchField(page).press('Enter')
    await expect(page).toHaveURL(`${BASE_URL}/?category=animal-bite&place=${CITY.id}`)
  })

  test('a hospital name offers its page, by touch or by keyboard', async ({ page }) => {
    await page.goto(BASE_URL)
    await searchField(page).fill('vicente sotto')
    const option = page.getByRole('option', { name: /VICENTE SOTTO/i }).first()
    await expect(option).toBeVisible()
    await searchField(page).press('ArrowDown')
    await expect(searchField(page)).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('option', { selected: true })).toContainText(/VICENTE SOTTO/i)
    await searchField(page).press('Enter')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/VICENTE SOTTO/i)
  })

  test('a town without the service shows the wider area and says so', async ({ page }) => {
    const town = places.find(
      (place) =>
        place.kind === 'city' &&
        place.wider !== null &&
        offering('dialysis', inPlace(place.id)).length === 0 &&
        offering('dialysis', inPlace(place.wider)).length > 0,
    )!
    const wider = places.find((place) => place.id === town.wider)!
    await page.goto(`${BASE_URL}/?category=dialysis&place=${town.id}`)
    await expect(results(page)).toContainText(
      `Nothing listed in ${town.name}. Showing ${wider.name}.`,
    )
    await expect(results(page)).toContainText(found(offering('dialysis', inPlace(wider.id)).length))
  })

  test('government, size and order narrow the list', async ({ page }) => {
    const hospitals = offering('hospital')
    await page.goto(`${BASE_URL}/?category=hospital&place=ph`)
    await expect(results(page)).toContainText(found(hospitals.length))
    await page.getByRole('button', { name: 'Government', exact: true }).click()
    const government = hospitals.filter((facility) => facility.ownership === 'Government')
    await expect(results(page)).toContainText(found(government.length))
    await expect(cards(page).first()).toContainText('Government')

    await page.locator('summary').filter({ hasText: 'More choices' }).click()
    await page.getByLabel('Size of hospital').selectOption('Level 3')
    const large = government.filter(
      // The registry writes both "Level 3" and "LEVEL 3".
      (facility) => facility.serviceCapability?.toLowerCase() === 'level 3',
    )
    await expect(results(page)).toContainText(found(large.length))
    await page.getByLabel('Order').selectOption('beds-desc')
    const most = Math.max(...large.map((facility) => facility.bedCapacity ?? 0))
    await expect(cards(page).first()).toContainText(`${most} beds`)
    // Filters live in the address too, so a shared link keeps them.
    await page.reload()
    await expect(results(page)).toContainText(found(large.length))
    await expect(cards(page).first()).toContainText(`${most} beds`)
  })

  test('each card can call, and a number that would not connect is only text', async ({ page }) => {
    await page.goto(`${BASE_URL}/?category=hospital&place=${CITY.id}`)
    await expect(cards(page).first()).toBeVisible()
    for (const card of await cards(page).all()) {
      const href = await card.locator('h3 a').getAttribute('href')
      const facility = facilities.find((row) => profilePath(row.facilityId) === href)!
      const [phone] = facilityPhones(facility)
      const call = card.locator('a[href^="tel:"]')
      if (phone) await expect(call).toHaveAttribute('href', `tel:${phone.tel}`)
      else await expect(call).toHaveCount(0)
      await expect(card.getByRole('link', { name: /^(Directions|Find on map)/ })).toHaveAttribute(
        'href',
        directionsUrl(facility),
      )
    }
  })

  test('a failed page keeps earlier matches and retries the same window once', async ({ page }) => {
    let failed = false
    const offsets: number[] = []
    await page.route('**/api/directory', (route) => {
      const request = route.request().postDataJSON() as { action: string; offset?: number }
      if (request.action === 'search') {
        offsets.push(request.offset ?? 0)
        if (!failed && request.offset === 24) {
          failed = true
          return route.fulfill({ status: 503 })
        }
      }
      return route.continue()
    })
    await page.goto(`${BASE_URL}/?category=animal-bite&place=ph`)
    const links = cards(page).locator('h3 a')
    const hrefs = () => links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))
    await expect(links).toHaveCount(24)
    const firstPage = await hrefs()
    const more = page.getByRole('button', { name: 'Show more', exact: true })
    await more.click()
    await expect(page.getByRole('alert').filter({ hasText: 'No connection' })).toBeVisible()
    expect(await hrefs()).toEqual(firstPage)
    await page.getByRole('button', { name: 'Try again' }).click()
    for (const count of [48, 72, 96, 120]) {
      if (count > 48) await more.click()
      await expect(links).toHaveCount(count)
      const loaded = await hrefs()
      expect(loaded.slice(0, 24)).toEqual(firstPage)
      expect(new Set(loaded).size).toBe(count)
    }
    expect(offsets).toEqual([0, 24, 24, 48, 72, 96])
    await expect(more).toHaveCount(0)
    await expect(results(page)).toContainText('Choose a smaller place')
  })

  test('the map shows the places that have a recorded location', async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto(`${BASE_URL}/?category=hospital&place=ncr`)
    await expect(cards(page).first()).toBeVisible()
    const phone = (page.viewportSize()?.width ?? 0) < 1024
    const canvas = results(page).locator('canvas')
    if (phone) {
      // The map is a large download, so a phone gets it only when asked.
      await expect(canvas).toHaveCount(0)
      await page.getByRole('button', { name: 'Show on a map' }).click()
    }
    await expect(canvas).toBeVisible({ timeout: 60_000 })
    await expect(page.getByText('Map loaded.', { exact: true })).toBeAttached({ timeout: 60_000 })
    const hospitals = offering('hospital', inPlace('ncr'))
    const mapped = hospitals.filter((row) => row.latitude !== null).length
    await expect(results(page)).toContainText(
      `give a map location for ${enPH(mapped)} of these ${enPH(hospitals.length)} places`,
    )
    if (phone) {
      await page.getByRole('button', { name: 'Show the list' }).click()
      await expect(cards(page).first()).toBeVisible()
      await expect(canvas).toBeHidden()
    }
  })

  test('nothing found says what to do next', async ({ page }) => {
    await page.goto(`${BASE_URL}/?q=zzzzqqq`)
    await expect(results(page)).toContainText('Nothing found.')
    await expect(page.getByRole('link', { name: 'Back to the first page' })).toBeVisible()
    await results(page).locator('a[data-need="hospital"]').click()
    await expect(page.getByRole('heading', { name: 'Where are you?' })).toBeVisible()
  })

  test('words for an emergency put 911 above the hospitals', async ({ page }) => {
    await page.goto(BASE_URL)
    await searchField(page).fill('heart attack quezon city')
    await searchField(page).press('Enter')
    const alert = page.getByRole('alert').filter({ hasText: 'This may be an emergency' })
    await expect(alert.getByRole('link', { name: 'Call 911' })).toHaveAttribute('href', 'tel:911')
    await expect(alert).toBeInViewport({ ratio: 1 })
    await expect(results(page)).toContainText(found(offering('hospital', inPlace(CITY.id)).length))
  })

  test('Back from a facility returns to the same card', async ({ page }) => {
    await page.goto(`${BASE_URL}/?category=hospital&place=${CITY.id}`)
    await page.getByRole('button', { name: 'Show more', exact: true }).click()
    await expect(cards(page)).toHaveCount(48)
    const card = cards(page).nth(40)
    const name = await card.locator('h3').innerText()
    await card.locator('h3 a').click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
    await page.goBack()
    await expect(cards(page).nth(40)).toBeInViewport()
    await expect(cards(page).nth(40).locator('h3')).toHaveText(name)
  })
})

test.describe('near me: ranked in the browser, coordinates never transmitted', () => {
  const ORIGIN = { latitude: 10.7202, longitude: 122.5621 }
  const city = nearestCity(places, ORIGIN)!
  const nearest = (rows: typeof facilities) =>
    rows
      .filter((row) => row.latitude !== null && row.longitude !== null)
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

  test('lists the closest first, then the whole city, and leaks nothing', async ({ page }) => {
    test.setTimeout(120_000)
    await page.context().grantPermissions(['geolocation'], { origin: BASE_URL })
    await page.context().setGeolocation(ORIGIN)
    const sent: string[] = []
    page.on('request', (request) => sent.push(request.url() + (request.postData() ?? '')))

    await page.goto(BASE_URL)
    await page.getByRole('button', { name: 'Near me', exact: true }).click()
    await expect(page.getByText(`Around ${city.name}, ${city.within}`)).toBeVisible()
    await tile(page, 'hospital').click()
    await expect(page.getByRole('heading', { name: 'Near you', exact: true })).toBeVisible()
    await expect(cards(page).first()).toContainText(nearest(offering('hospital')).facility.name)
    await expect(cards(page).first()).toContainText('away')
    await expect(page.getByRole('heading', { name: `More in ${city.name}` })).toBeVisible()

    await page.getByRole('button', { name: 'Government', exact: true }).click()
    const government = offering('hospital').filter((row) => row.ownership === 'Government')
    await expect(cards(page).first()).toContainText(nearest(government).facility.name)
    for (const text of await cards(page).allInnerTexts()) expect(text).toContain('Hospital')

    // The city's name is the only thing about the visitor that is sent.
    expect(sent.some((request) => request.includes(city.id))).toBe(true)
    for (const request of sent) {
      expect(request).not.toContain(String(ORIGIN.latitude))
      expect(request).not.toContain(String(ORIGIN.longitude))
    }
    for (const href of await cards(page)
      .getByRole('link', { name: /^Directions/ })
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')))) {
      expect(href).not.toContain('origin=')
    }
  })

  test('says so when no mapped place is close, and lists the city', async ({ page }) => {
    // The closest bite center with a recorded location is 20 km from here.
    expect(nearest(offering('animal-bite')).km).toBeGreaterThan(15)
    await page.context().grantPermissions(['geolocation'], { origin: BASE_URL })
    await page.context().setGeolocation(ORIGIN)
    await page.goto(BASE_URL)
    await page.getByRole('button', { name: 'Near me', exact: true }).click()
    await tile(page, 'animal-bite').click()
    await expect(page.getByText(/do not know which one is closest/)).toBeVisible()
    await expect(cards(page)).toHaveCount(offering('animal-bite', inPlace(city.id)).length)
  })

  test('says what to tap while the phone asks for permission', async ({ page }) => {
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
    await expect(locate).toHaveAccessibleName('Finding you…')
    await expect(page.getByText(/tap Allow/)).toBeVisible()
  })

  test('without permission, asks for the city instead', async ({ page }) => {
    await page.goto(BASE_URL)
    await page.getByRole('button', { name: 'Near me', exact: true }).click()
    await expect(page.getByText(/Type your city instead/)).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('#locate-me')).toHaveAccessibleName('Near me')
    // The field for the next best answer is already open.
    await expect(page.getByRole('combobox', { name: 'Or type your city or town' })).toBeVisible()
  })
})

test.describe('emergency page and guides', () => {
  test('911 is the biggest thing on the emergency page, and every number dials', async ({
    page,
  }) => {
    await page.goto(`${BASE_URL}/emergency`)
    const call = page.getByRole('link', { name: 'Call 911' })
    await expect(call).toBeInViewport({ ratio: 1 })
    expect((await call.boundingBox())!.height).toBeGreaterThanOrEqual(96)
    const dialled = await page
      .locator('main a[href^="tel:"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')))
    expect(new Set(dialled)).toEqual(
      new Set(HOTLINES.flatMap((line) => line.numbers.map((number) => `tel:${number.tel}`))),
    )
  })

  test('every guide says the cost, the steps, what to bring and who says so', async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto(`${BASE_URL}/benefits`)
    for (const guide of CARE_GUIDES) {
      await expect(page.locator(`main a[href="/benefits/${guide.slug}"]`).first()).toBeVisible()
    }
    for (const guide of CARE_GUIDES) {
      await page.goto(`${BASE_URL}/benefits/${guide.slug}`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(guide.title.en, {
        useInnerText: true,
      })
      await expect(page.getByText(guide.cost.en, { exact: true })).toBeVisible()
      await expect(page.locator('main ol > li')).toHaveCount(guide.steps.length)
      for (const source of guide.sources) {
        await expect(page.locator(`main a[href="${source.url}"]`)).toHaveCount(1)
      }
      if (guide.need) {
        await expect(page.getByRole('link', { name: 'Find a place near me' })).toHaveAttribute(
          'href',
          `/?category=${guide.need}`,
        )
      }
    }
  })
})

test.describe('hub pages', () => {
  test('a region counts every spelling and leads to a search of the whole region', async ({
    page,
  }) => {
    // The registry records this region under two spellings.
    const rows = facilities.filter((facility) =>
      /^REGION IV-A \(CALABAR ?ZON\)$/.test(facility.region),
    )
    await page.goto(`${BASE_URL}/regions/calabarzon`)
    await expect(page.locator('main')).toContainText(`${enPH(rows.length)} hospitals and clinics`)
    await tile(page, 'dialysis').click()
    // The search also finds the provinces recorded under a neighbouring region.
    await expect(results(page)).toContainText(
      found(offering('dialysis', inPlace('calabarzon')).length),
    )
  })

  test('a category leads to the question where, or straight to a region', async ({ page }) => {
    await page.goto(`${BASE_URL}/categories/dialysis`)
    await expect(page.locator('main')).toContainText(
      `${enPH(offering('dialysis').length)} places in the Philippines`,
    )
    await expect(page.getByRole('link', { name: 'Find one near me' })).toHaveAttribute(
      'href',
      '/?category=dialysis',
    )
    await page.locator('main a[href="/?category=dialysis&place=ncr"]').click()
    await expect(results(page)).toContainText(found(offering('dialysis', inPlace('ncr')).length))
  })
})

test.describe('facility detail pages (prerendered)', () => {
  test('puts calling and directions first, and keeps the whole record below', async ({ page }) => {
    await page.goto(`${BASE_URL}${profilePath(complete.facilityId)}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(complete.name)
    const contact = page.getByRole('region', { name: 'Contact' })
    const phones = facilityPhones(complete)
    expect(phones.length).toBeGreaterThan(0)
    const calls = contact.locator('a[href^="tel:"]')
    await expect(calls).toHaveCount(phones.length)
    await expect(calls.first()).toHaveAttribute('href', `tel:${phones[0]!.tel}`)
    await expect(calls.first()).toBeInViewport({ ratio: 1 })
    const directions = contact.getByRole('link', { name: 'Directions' })
    await expect(directions).toHaveAttribute(
      'href',
      expect.stringContaining(`destination=${complete.latitude}%2C${complete.longitude}`),
    )
    await expect(directions).toHaveAttribute('href', expect.not.stringContaining('origin='))
    await expect(contact.getByRole('link', { name: 'How to commute' })).toHaveAttribute(
      'href',
      expect.stringContaining('travelmode=transit'),
    )
    await expect(page.getByRole('link', { name: 'Plan a commute on sakay.ph' })).toHaveAttribute(
      'href',
      'https://sakay.ph/app/',
    )

    // The record keeps the registry's own words.
    await page.locator('summary').filter({ hasText: 'Full official record' }).click()
    const record = page.locator('details dl')
    for (const [label, value] of [
      ['Service capability', complete.serviceCapability],
      ['Bed capacity', String(complete.bedCapacity)],
      ['Address', complete.address],
      ['Phone', complete.phone],
    ] as const) {
      await expect(
        record.locator(':scope > div').filter({ has: page.getByText(label, { exact: true }) }),
      ).toContainText(value as string)
    }
    await expect(page.getByRole('link', { name: /(This facility.s|DOH) source/ })).toHaveAttribute(
      'href',
      complete.sourceUrl,
    )
    await expect(
      page.locator('main').getByRole('link', { name: 'Where the data comes from' }),
    ).toHaveAttribute('href', '/about')
  })

  test('a number that would not connect is shown as recorded, without a Call button', async ({
    page,
  }) => {
    const broken = facilities.find(
      (facility) => facility.phone && facilityPhones(facility).length === 0,
    )!
    await page.goto(`${BASE_URL}${profilePath(broken.facilityId)}`)
    const contact = page.getByRole('region', { name: 'Contact' })
    await expect(contact).toContainText(broken.phone!)
    await expect(contact).toContainText('It looks incomplete')
    await expect(contact.locator('a[href^="tel:"]')).toHaveCount(0)
  })

  test('PhilHealth dates come with the reminder that they may have been renewed', async ({
    page,
  }) => {
    const dated = facilities.find((facility) =>
      /^\S+ \d{4}-\d{2}-\d{2}/.test(facility.accreditationExpiries ?? ''),
    )!
    await page.goto(`${BASE_URL}${profilePath(dated.facilityId)}`)
    const list = page.getByRole('region', { name: 'On the PhilHealth list' })
    await expect(list).toContainText('Until')
    await expect(list).toContainText('may have been renewed')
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
    await page.locator('summary').filter({ hasText: 'Full official record' }).click()
    const beds = page
      .locator('details dl > div')
      .filter({ has: page.getByText('Bed capacity', { exact: true }) })
    await expect(beds).toContainText(String(bedCapacity))
    await expect(beds).toContainText(`PhilHealth lists ${secondaryRecord!.bedCapacity}`)
    await expect(page.getByRole('link', { name: 'DOH source' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'PhilHealth source' })).toBeVisible()
    const captures = page.locator('main time[datetime]')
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

  test('a facility without coordinates is searched for by name, and says so', async ({ page }) => {
    const unmapped = facilities.find(
      (facility) => facility.latitude === null && facility.name.length > 0,
    )
    expect(unmapped, 'artifact should contain coordinate-less facilities').toBeTruthy()
    await page.goto(`${BASE_URL}${profilePath(unmapped!.facilityId)}`)
    await expect(page.getByText(/The official lists give no map location/)).toBeVisible()
    await expect(page.getByRole('link', { name: 'Find on Google Maps' })).toHaveAttribute(
      'href',
      expect.stringContaining('google.com/maps/search'),
    )
    await expect(page.getByRole('link', { name: 'How to commute' })).toHaveCount(0)
    await expect(page.getByText(/Basemap © Protomaps/)).toHaveCount(0)
    await expect(page.locator('main time[datetime]').first()).toHaveAttribute(
      'datetime',
      sourceReceipt[unmapped!.sourceId]!.retrievedAt,
    )
  })

  test('unknown facility ids return 404', async ({ page }) => {
    const response = await page.goto(`${BASE_URL}/facilities/does-not-exist`)
    expect(response?.status()).toBe(404)
    // Old links are shared a lot, so the page still leads somewhere.
    await expect(page.getByRole('heading', { level: 1 })).toContainText('This page is not here')
    await expect(tile(page, 'hospital')).toBeVisible()
    await expect(page.locator('a[href="/emergency"]').first()).toBeAttached()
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
      expect(directives).toContain("frame-ancestors 'self'")
      expect(header).not.toMatch(/google/)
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
    await page.getByRole('link', { name: 'Where the data comes from' }).first().click()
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
