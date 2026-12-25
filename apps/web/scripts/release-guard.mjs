import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'

// Only anonymous totals and group labels may cross the data boundary. A
// renamed index or an extra field in the summary must also stop a release.
const count = z.number().int().nonnegative()
const label = z.string().min(1).max(200)
const category = z.strictObject({ slug: label, label, count })
const summary = z.strictObject({
  builtAt: label,
  indexVersion: label,
  totals: z.strictObject({
    facilities: count,
    withCoordinates: count,
    categories: count,
    regions: count,
  }),
  groups: z.array(category.extend({ categories: z.array(category) })),
  regions: z.array(z.strictObject({ region: label, count })),
})
const publicJson = new Set(['data/summary.json', '.well-known/mcp/server-card.json'])
const publicFiles = new Set(['_headers', '_redirects', '.assetsignore', 'basemap/basemap.pmtiles'])
const publicTypes = /\.(?:html|css|js|mjs|ico|png|svg|webp|jpg|jpeg|woff2?|txt|webmanifest|xml)$/i

// Run both after export and immediately before deploy, even for a reused out/.
export function checkPublicFiles(out) {
  function visit(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      const file = path.relative(out, full).split(path.sep).join('/')
      if (
        entry.isSymbolicLink() ||
        /^(?:deployed-artifacts|cf-worker|node_modules|_worker\.js|\.env.*)$/i.test(entry.name) ||
        (entry.name.startsWith('.') && file !== '.well-known' && file !== '.assetsignore') ||
        (file.startsWith('data/') && file !== 'data/summary.json')
      ) {
        throw new Error(`Refusing to publish private files: ${file}`)
      }
      if (entry.isDirectory()) {
        visit(full)
        continue
      }
      if (
        !entry.isFile() ||
        !(publicJson.has(file) || publicFiles.has(file) || publicTypes.test(file))
      ) {
        throw new Error(`Unexpected release file: ${file}`)
      }
      if (/\.(?:js|mjs|json|txt|xml|html|webmanifest)$/i.test(file)) {
        const contents = readFileSync(full, 'utf8')
        const columns =
          contents.includes('secondaryCityMunicipality') && contents.includes('secondaryAddress')
        const records =
          contents.includes('secondaryRecord') && contents.includes('accreditationExpiries')
        if (
          (columns && /columns["']?\s*:\s*\{/.test(contents)) ||
          ((columns || records) && (contents.match(/facilityId/g)?.length ?? 0) > 100)
        ) {
          throw new Error(`Unexpected registry in public bundle: ${file}`)
        }
      }
    }
  }
  visit(out)
  const raw = readFileSync(path.join(out, 'data/summary.json'), 'utf8')
  if (raw.length > 64 * 1024 || !summary.safeParse(JSON.parse(raw)).success) {
    throw new Error('Only aggregate counts belong in public data/summary.json')
  }
}
