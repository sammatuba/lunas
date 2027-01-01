/**
 * Visual browser pass for the Lunas static PWA.
 *
 * Opens the exported site as a visitor would, on a small phone, a common phone
 * and a desktop, in English and Filipino, light and dark. It saves one
 * screenshot per state and records console errors, page errors and failed
 * responses in summary.json. Everything lands in .local/verification/
 * (gitignored).
 *
 * Usage: pnpm exec tsx scripts/visual-pass.ts [baseUrl]
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { type BrowserContextOptions, chromium, type Page } from '@playwright/test'

const BASE_URL = process.argv[2] ?? process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3003'
const OUT_DIR = path.resolve(process.cwd(), '../../.local/verification/lunas-browser-pass')

// The hospital with a site-provided profile (committed profile artifact).
const PROFILED = '/facilities/DOH000000000005937'
// A plausible visitor origin (Iloilo City) for the nearest-facility pass.
const VISITOR = { latitude: 10.7202, longitude: 122.5621 }

const SMALL: BrowserContextOptions = {
  viewport: { width: 320, height: 640 },
  hasTouch: true,
  isMobile: true,
}
const PHONE: BrowserContextOptions = { ...SMALL, viewport: { width: 360, height: 780 } }
const DESKTOP: BrowserContextOptions = { viewport: { width: 1440, height: 900 } }

interface Shot {
  name: string
  url: string
  /** The whole page instead of the first screen. */
  full?: boolean
  /** Steps after the page opened. */
  act?: (page: Page) => Promise<void>
}

const listed = (page: Page) => page.locator('[data-card]').first().waitFor({ timeout: 120_000 })
const mapped = (page: Page) =>
  page.getByText('Map loaded.', { exact: true }).waitFor({ state: 'attached', timeout: 120_000 })

const HOME: Shot = { name: 'home', url: '/' }
const RESULTS: Shot = {
  name: 'results',
  url: '/?category=hospital&place=quezon-city',
  act: listed,
}
const ASK: Shot = {
  name: 'ask-place',
  url: '/?category=gamot',
  act: (page) => page.getByRole('heading', { name: /Where are you|Nasaan ka/ }).waitFor(),
}
const EMERGENCY: Shot = { name: 'emergency', url: '/emergency', full: true }
const FACILITY: Shot = { name: 'facility', url: PROFILED, full: true }
const GUIDE: Shot = { name: 'guide', url: '/benefits/free-medicine', full: true }

const PHONE_SHOTS: Shot[] = [
  HOME,
  { name: 'home-full', url: '/', full: true },
  ASK,
  RESULTS,
  {
    name: 'suggestions',
    url: '/',
    act: async (page) => {
      await page.locator('main [role="combobox"]').first().fill('kagat ng aso')
      await page.getByRole('option').first().waitFor()
    },
  },
  {
    name: 'emergency-search',
    url: '/',
    act: async (page) => {
      const field = page.locator('main [role="combobox"]').first()
      await field.fill('heart attack quezon city')
      await field.press('Enter')
      await listed(page)
    },
  },
  { name: 'nothing-found', url: '/?q=zzzzqqq' },
  {
    name: 'near-me',
    url: '/',
    act: async (page) => {
      await page.locator('#locate-me').click()
      await page.locator('a[data-need="animal-bite"]').first().click()
      await listed(page)
    },
  },
  {
    name: 'results-map',
    url: '/?category=hospital&place=ncr',
    act: async (page) => {
      await listed(page)
      await page.getByRole('button', { name: /Show on a map|Ipakita sa mapa/ }).click()
      await mapped(page)
    },
  },
  EMERGENCY,
  { name: 'benefits', url: '/benefits', full: true },
  GUIDE,
  FACILITY,
  {
    name: 'facility-map',
    url: PROFILED,
    act: async (page) => {
      await page.getByRole('button', { name: /Show the map|Ipakita ang mapa/ }).click()
      await mapped(page)
    },
  },
  { name: 'category', url: '/categories/dialysis' },
  { name: 'not-found', url: '/facilities/does-not-exist', full: true },
]

const DESKTOP_SHOTS: Shot[] = [
  HOME,
  ASK,
  {
    ...RESULTS,
    act: async (page) => {
      await listed(page)
      await mapped(page)
    },
  },
  EMERGENCY,
  GUIDE,
  {
    ...FACILITY,
    act: async (page) => {
      await page.locator('canvas').scrollIntoViewIfNeeded()
      await mapped(page)
    },
  },
  { name: 'categories', url: '/categories' },
  { name: 'about', url: '/about' },
  { name: 'mcp-server', url: '/mcp-server' },
]

const PASSES: {
  name: string
  device: BrowserContextOptions
  language: 'en' | 'fil'
  theme: 'dark' | 'light'
  shots: Shot[]
}[] = [
  { name: 'phone-en', device: PHONE, language: 'en', theme: 'light', shots: PHONE_SHOTS },
  { name: 'phone-fil-dark', device: PHONE, language: 'fil', theme: 'dark', shots: PHONE_SHOTS },
  {
    name: 'small-fil',
    device: SMALL,
    language: 'fil',
    theme: 'light',
    shots: [HOME, ASK, RESULTS, EMERGENCY, GUIDE],
  },
  { name: 'desktop-en', device: DESKTOP, language: 'en', theme: 'light', shots: DESKTOP_SHOTS },
  {
    name: 'desktop-fil-dark',
    device: DESKTOP,
    language: 'fil',
    theme: 'dark',
    shots: [HOME, RESULTS, EMERGENCY, GUIDE],
  },
]

/** The keys the site itself uses, read from its source so they cannot drift. */
function storageKey(file: string): string {
  const key = /(?:KEY|Key) = '([^']+)'/.exec(readFileSync(file, 'utf8'))?.[1]
  if (!key) throw new Error(`No storage key in ${file}`)
  return key
}

async function main(): Promise<void> {
  const languageKey = storageKey('src/providers/Language/InitLanguage.tsx')
  const themeKey = storageKey('src/providers/Theme/shared.ts')

  mkdirSync(OUT_DIR, { recursive: true })
  for (const entry of readdirSync(OUT_DIR)) {
    if (entry.endsWith('.png') || entry === 'summary.json') rmSync(path.join(OUT_DIR, entry))
  }

  const summary: { baseUrl: string; states: Record<string, { errors: string[] }> } = {
    baseUrl: BASE_URL,
    states: {},
  }
  const browser = await chromium.launch({ channel: 'chromium' })
  for (const pass of PASSES) {
    const context = await browser.newContext({
      ...pass.device,
      geolocation: VISITOR,
      permissions: ['geolocation'],
      serviceWorkers: 'block',
    })
    await context.addInitScript(
      ([language, theme]) => {
        localStorage.setItem(language![0]!, language![1]!)
        localStorage.setItem(theme![0]!, theme![1]!)
      },
      [
        [languageKey, pass.language],
        [themeKey, pass.theme],
      ],
    )
    for (const shot of pass.shots) {
      const label = `${pass.name}-${shot.name}`
      const errors: string[] = []
      summary.states[label] = { errors }
      const page = await context.newPage()
      page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
      page.on('console', (message) => {
        // The dead link is meant to answer 404.
        if (message.type() === 'error' && shot.name !== 'not-found')
          errors.push(`console.error: ${message.text()}`)
      })
      page.on('response', (response) => {
        if (response.status() >= 400 && shot.name !== 'not-found')
          errors.push(`http ${response.status()}: ${response.url()}`)
      })
      try {
        await page.goto(`${BASE_URL}${shot.url}`, { waitUntil: 'load', timeout: 120_000 })
        await shot.act?.(page)
      } catch (error) {
        errors.push(`step failed: ${(error as Error).message.split('\n')[0]}`)
      }
      await page.waitForTimeout(400)
      await page.screenshot({
        path: path.join(OUT_DIR, `${label}.png`),
        fullPage: shot.full ?? false,
      })
      await page.close()
    }
    await context.close()
  }
  await browser.close()

  writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2))
  const failed = Object.entries(summary.states).filter(([, { errors }]) => errors.length > 0)
  console.log(`screenshots in ${OUT_DIR}`)
  console.log(`states: ${Object.keys(summary.states).length}, with errors: ${failed.length}`)
  for (const [label, { errors }] of failed) for (const error of errors) console.log(label, error)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
