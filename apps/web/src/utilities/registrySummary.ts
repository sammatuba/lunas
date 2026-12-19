import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { RegistrySummary } from '@/utilities/discoveryData'

let summaryCache: RegistrySummary | null | undefined

/**
 * Server-side read of the tiny summary artifact (Amendment 4): the landing's
 * hero stats and category-browser counts are prerendered from it at build
 * time instead of parsing the 17.6k-row registry JSON. The same file is also
 * fetched client-side by FacilityDiscovery's browser consumers — build and
 * runtime stay identical because both read the committed artifact.
 */
export function loadRegistrySummary(): RegistrySummary | null {
  if (summaryCache !== undefined) {
    return summaryCache
  }
  const artifactsDir =
    process.env.MAP_ARTIFACTS_DIR ?? path.join(process.cwd(), 'deployed-artifacts')
  try {
    summaryCache = JSON.parse(
      readFileSync(path.join(artifactsDir, 'summary.json'), 'utf8'),
    ) as RegistrySummary
  } catch {
    summaryCache = null
  }
  return summaryCache
}
