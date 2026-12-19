// URL-correctness guard for the deploy lane (Amendment 5), split out of
// cf-deploy.mjs so it is unit-testable. The export bakes absolute URLs —
// robots.txt, sitemaps, canonicals — from NEXT_PUBLIC_SERVER_URL at build
// time, and the review lane builds with a localhost URL, so a deploy must
// refuse (or rebuild) an out/ baked for another origin. wrangler.jsonc vars
// is the single source of truth for the production site URL.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const SITE_URL_PATTERN = /"NEXT_PUBLIC_SERVER_URL"\s*:\s*"([^"]+)"/

/**
 * The production site URL from wrangler.jsonc vars (trailing slash
 * normalized away). Throws when the config carries no var — the deploy
 * lane cannot know what "correct" looks like without it.
 */
export function readProductionSiteUrl(wranglerConfigPath) {
  const config = readFileSync(wranglerConfigPath, 'utf8')
  const match = SITE_URL_PATTERN.exec(config)
  if (!match) {
    throw new Error(`${path.basename(wranglerConfigPath)} defines no NEXT_PUBLIC_SERVER_URL var`)
  }
  return match[1].replace(/\/$/, '')
}

/**
 * True when out/ exists and its robots.txt carries sitemap URLs baked for
 * `siteUrl` — the sentinel file the postbuild step writes last.
 */
export function outMatchesSiteUrl(outDir, siteUrl) {
  const robotsPath = path.join(outDir, 'robots.txt')
  return existsSync(robotsPath) && readFileSync(robotsPath, 'utf8').includes(`Sitemap: ${siteUrl}/`)
}
