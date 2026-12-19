/**
 * Ratchet accepted route transfer budgets from Lighthouse CI reports.
 *
 * Reads LHR JSON reports from $LHCI_REPORTS_DIR (default `.lighthouseci`),
 * takes the median transferSize per resource type (document, font, image,
 * script, total) per audited URL, adds 10% headroom rounded up to whole KiB,
 * and merges the result into apps/animal-bite-centers/performance-budgets.json.
 * Existing lower budgets are never raised: the merged value is the minimum of
 * the existing and computed budgets.
 *
 * Usage:
 *   pnpm exec tsx scripts/performance/ratchet.ts            # write budgets
 *   pnpm exec tsx scripts/performance/ratchet.ts --dry-run  # print only
 *
 * PERF_RATCHET_SKIP_TYPES (comma-separated) excludes resource types from the
 * merge. Used when an audit harness cannot measure a type honestly: e.g. hff's
 * ISR documents are browser-cached on repeat loads, so the audit's traced load
 * reports a ~493 B cache-served document and ratcheting it would erase the
 * real cold-load budget. Hand-baseline those types instead.
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const BUDGETS_PATH =
  process.env.PERF_BUDGETS_PATH ??
  path.join(ROOT, 'apps/health-facility-finder/performance-budgets.json')
const RESOURCE_TYPES = ['document', 'font', 'image', 'script', 'total'] as const
type ResourceType = (typeof RESOURCE_TYPES)[number]

const SKIPPED_TYPES = new Set(
  (process.env.PERF_RATCHET_SKIP_TYPES ?? '')
    .split(',')
    .map((type) => type.trim())
    .filter(Boolean),
)

interface ResourceSummaryItem {
  resourceType?: string
  transferSize?: number
}

interface LighthouseReport {
  finalDisplayedUrl?: string
  finalUrl?: string
  audits?: Record<string, { details?: { items?: ResourceSummaryItem[] } }>
}

interface BudgetsFile {
  note?: string
  routes: Record<string, Partial<Record<ResourceType, number>>>
}

const dryRun = process.argv.includes('--dry-run')
const reportsDir = path.resolve(
  process.cwd(),
  process.env.LHCI_REPORTS_DIR === undefined ? '.lighthouseci' : process.env.LHCI_REPORTS_DIR,
)

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) {
    return sorted[middle] ?? 0
  }
  const lower = sorted[middle - 1]
  const upper = sorted[middle]
  if (lower === undefined) {
    return 0
  }
  return upper === undefined ? lower : (lower + upper) / 2
}

function budgetFromMedian(medianBytes: number): number {
  return Math.ceil((medianBytes * 1.1) / 1024) * 1024
}

function routeOf(url: string): string | null {
  try {
    return new URL(url).pathname
  } catch {
    return null
  }
}

function sortBudgets(budgets: BudgetsFile): BudgetsFile {
  const routes: BudgetsFile['routes'] = {}
  for (const route of Object.keys(budgets.routes).sort()) {
    const raw = budgets.routes[route]
    const sorted: Partial<Record<ResourceType, number>> = {}
    for (const type of [...RESOURCE_TYPES].sort()) {
      const value = raw?.[type]
      if (value !== undefined) {
        sorted[type] = value
      }
    }
    routes[route] = sorted
  }
  return { ...budgets, routes }
}

const existing: BudgetsFile = JSON.parse(readFileSync(BUDGETS_PATH, 'utf8')) as BudgetsFile

const reportFiles = readdirSync(reportsDir)
  .filter((name) => /^lhr-.*\.json$/.test(name))
  .sort()

const transferSizes = new Map<string, Map<ResourceType, number[]>>()

for (const reportFile of reportFiles) {
  let report: LighthouseReport
  try {
    report = JSON.parse(readFileSync(path.join(reportsDir, reportFile), 'utf8')) as LighthouseReport
  } catch {
    console.warn(`Skipping unreadable LHCI report ${reportFile}`)
    continue
  }
  const url = report.finalDisplayedUrl ?? report.finalUrl
  if (url === undefined) {
    continue
  }
  const route = routeOf(url)
  if (route === null) {
    continue
  }
  const items = report.audits?.['resource-summary']?.details?.items ?? []
  for (const item of items) {
    const type = item.resourceType
    const size = item.transferSize
    if (
      type === undefined ||
      size === undefined ||
      !RESOURCE_TYPES.includes(type as ResourceType)
    ) {
      continue
    }
    let perRoute = transferSizes.get(route)
    if (perRoute === undefined) {
      perRoute = new Map()
      transferSizes.set(route, perRoute)
    }
    let sizes = perRoute.get(type as ResourceType)
    if (sizes === undefined) {
      sizes = []
      perRoute.set(type as ResourceType, sizes)
    }
    sizes.push(size)
  }
}

const computed: BudgetsFile['routes'] = {}
for (const [route, perRoute] of [...transferSizes.entries()].sort(([a], [b]) =>
  a.localeCompare(b),
)) {
  const routeBudgets: Partial<Record<ResourceType, number>> = {}
  computed[route] = routeBudgets
  for (const [type, sizes] of [...perRoute.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (SKIPPED_TYPES.has(type)) {
      continue
    }
    routeBudgets[type] = budgetFromMedian(median(sizes))
  }
}

const merged = sortBudgets({
  ...existing,
  routes: { ...existing.routes, ...computed },
})

for (const route of Object.keys(merged.routes)) {
  const existingBudgets = existing.routes[route] ?? {}
  const computedBudgets = computed[route] ?? {}
  const routeBudgets: Partial<Record<ResourceType, number>> = { ...existingBudgets }
  for (const type of RESOURCE_TYPES) {
    const computedBudget = computedBudgets[type]
    if (computedBudget === undefined) {
      continue
    }
    const existingBudget = existingBudgets[type]
    routeBudgets[type] =
      existingBudget === undefined ? computedBudget : Math.min(existingBudget, computedBudget)
  }
  merged.routes[route] = routeBudgets
}

const output = `${JSON.stringify(sortBudgets(merged), null, 2)}\n`

if (dryRun) {
  if (reportFiles.length === 0) {
    console.log(`No LHCI reports found in ${reportsDir}; nothing would be written.`)
  } else {
    console.log(`Dry run: would write ${path.relative(ROOT, BUDGETS_PATH)}:\n${output}`)
  }
} else {
  if (reportFiles.length === 0) {
    console.error(`No LHCI reports found in ${reportsDir}; run perf:audit first.`)
    process.exit(1)
  }
  writeFileSync(BUDGETS_PATH, output)
  console.log(`Ratcheted budgets into ${path.relative(ROOT, BUDGETS_PATH)}`)
}
