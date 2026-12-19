/**
 * Fails when median transferred bytes per route exceed committed budgets.
 *
 * Usage:
 *   tsx scripts/performance/check-budgets.ts <reportsDir> [budgetsPath]
 */

import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(scriptDir, '../..')
const reportsDir = process.argv[2] ?? path.join(ROOT, '.lighthouseci')
const budgetsPath =
  process.argv[3] ?? path.join(ROOT, 'apps/health-facility-finder/performance-budgets.json')

const budgets = JSON.parse(readFileSync(budgetsPath, 'utf8')) as {
  routes: Record<string, Record<string, number>>
}

interface ResourceSummaryItem {
  resourceType?: string
  transferSize?: number
}

const perRoute = new Map<string, Map<string, number[]>>()

for (const name of readdirSync(reportsDir)) {
  if (!/^lhr-.*\.json$/.test(name)) continue
  const report = JSON.parse(readFileSync(path.join(reportsDir, name), 'utf8')) as {
    finalUrl?: string
    audits?: Record<string, { details?: { items?: ResourceSummaryItem[] } }>
  }
  if (!report.finalUrl) continue
  let route: string
  try {
    route = new URL(report.finalUrl).pathname
  } catch {
    continue
  }
  const limit = budgets.routes[route]
  if (!limit) continue
  const bucket = perRoute.get(route) ?? new Map<string, number[]>()
  for (const item of report.audits?.['resource-summary']?.details?.items ?? []) {
    if (item.resourceType === undefined || item.transferSize === undefined) continue
    const list = bucket.get(item.resourceType) ?? []
    list.push(item.transferSize)
    bucket.set(item.resourceType, list)
  }
  perRoute.set(route, bucket)
}

let failures = 0
for (const [route, types] of perRoute) {
  const limits = budgets.routes[route] ?? {}
  for (const [type, sizes] of types) {
    const budget = limits[type]
    if (budget === undefined) continue
    const sorted = [...sizes].sort((a, b) => a - b)
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0
    if (median > budget) {
      failures += 1
      console.error(`BUDGET EXCEEDED ${route} ${type}: median ${median}B > budget ${budget}B`)
    }
  }
}

if (failures > 0) {
  process.exit(1)
}
console.log('All route transfer budgets satisfied')
