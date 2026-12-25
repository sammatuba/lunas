/**
 * Dark-theme capture pass (visual standard: both themes are first-class).
 * Captures landing, facility detail, and the provenance page on desktop and
 * mobile with data-theme='dark'.
 * Usage: npx tsx scripts/visual-pass-dark.ts [baseUrl]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium, type Page } from '@playwright/test'

const BASE_URL = process.argv[2] ?? 'http://127.0.0.1:3003'
const OUT_DIR = path.resolve(process.cwd(), '../../.local/verification/lunas-dark-pass')

// The hospital detail that also carries a site-provided profile.
const DETAIL_PATH = '/facilities/DOH000000000005937'

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true })
  const summary: { states: Record<string, string[]> } = { states: {} }
  const browser = await chromium.launch({ channel: 'chromium' })

  const watch = (page: Page, label: string) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console.error: ${message.text()}`)
    })
    page.on('response', (response) => {
      if (response.status() >= 400) errors.push(`http ${response.status()}: ${response.url()}`)
    })
    summary.states[label] = errors
  }

  const applyDark = async (page: Page): Promise<void> => {
    await page.addInitScript(() => {
      window.localStorage.setItem('payload-theme', 'dark')
    })
  }

  const captureSections = async (page: Page, device: string) => {
    for (const [name, slug] of [
      ['Facility discovery', 'categories'],
      ['Featured facilities', 'featured'],
    ] as const) {
      const section = page.getByRole('region', { name })
      await section.evaluate((element) =>
        window.scrollBy({ top: element.getBoundingClientRect().top - 80, behavior: 'instant' }),
      )
      await page.screenshot({ path: path.join(OUT_DIR, `${device}-01-${slug}-dark.png`) })
    }
  }

  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await desktop.newPage()
  watch(page, 'desktop-landing')
  await applyDark(page)
  await page.goto(`${BASE_URL}/`, { waitUntil: 'load' })
  await page.waitForTimeout(6_000)
  await page.screenshot({
    path: path.join(OUT_DIR, 'desktop-01-landing-dark.png'),
    fullPage: false,
  })
  await captureSections(page, 'desktop')

  const detail = await desktop.newPage()
  watch(detail, 'desktop-detail')
  await applyDark(detail)
  await detail.goto(`${BASE_URL}${DETAIL_PATH}`, { waitUntil: 'load' })
  await detail.getByText('Map loaded.', { exact: true }).waitFor({ timeout: 60_000 })
  await detail.screenshot({
    path: path.join(OUT_DIR, 'desktop-02-detail-dark.png'),
    fullPage: true,
  })

  const about = await desktop.newPage()
  watch(about, 'desktop-about')
  await applyDark(about)
  await about.goto(`${BASE_URL}/about`, { waitUntil: 'networkidle' })
  await about.waitForTimeout(1_000)
  await about.screenshot({ path: path.join(OUT_DIR, 'desktop-03-about-dark.png'), fullPage: true })
  await desktop.close()

  const mobile = await browser.newContext({
    viewport: { width: 412, height: 915 },
    isMobile: true,
    hasTouch: true,
  })
  const mpage = await mobile.newPage()
  watch(mpage, 'mobile-landing')
  await applyDark(mpage)
  await mpage.goto(`${BASE_URL}/`, { waitUntil: 'load' })
  await mpage.waitForTimeout(6_000)
  await mpage.screenshot({ path: path.join(OUT_DIR, 'mobile-01-landing-dark.png') })
  await captureSections(mpage, 'mobile')
  await mobile.close()

  await browser.close()
  writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2))
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
