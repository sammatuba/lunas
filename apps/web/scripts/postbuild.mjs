// Post-export pipeline for the Lunas static PWA. Runs after `next build`
// (`output: 'export'` → `out/`):
//   1. Strip per-page RSC payload files (*.txt) so the export fits
//      under Cloudflare Workers' 20,000-file free-plan static asset cap.
//   2. Stage only summary.json into out/data/ and the basemap into
//      out/basemap/ (with .assetsignore so wrangler never uploads the 320 MB
//      archive; production serves it from R2 via the worker range proxy).
//   3. Generate sitemap.xml (shell + category hubs + region hubs + legal/MCP),
//      facilities-sitemap.xml (every facility URL), robots.txt, llms.txt,
//      llms-full.txt, .well-known/mcp/server-card.json, and IndexNow key file.
//   4. Write _redirects: retired PhilHealth ids of merged facilities → DOH page.
//   5. Gate: fail the build if the export exceeds 20,000 files.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { checkPublicFiles } from './release-guard.mjs'
import { retiredFacilityRedirects } from './retired-facilities.mjs'

const outDir = path.join(process.cwd(), 'out')
const artifactsDir = process.env.MAP_ARTIFACTS_DIR ?? path.join(process.cwd(), 'deployed-artifacts')
const SITE_URL = (process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:3003').replace(/\/$/, '')
const MCP_URL = 'https://lunas.sammatuba.com/mcp'

const MAX_FILES = 20_000

const CANONICAL_REGIONS = [
  {
    slug: 'ncr',
    label: 'National Capital Region (NCR)',
    recordedValues: ['NATIONAL CAPITAL REGION (NCR)'],
  },
  {
    slug: 'car',
    label: 'Cordillera Administrative Region (CAR)',
    recordedValues: [
      'CORDILLERA ADMINISTRATIVE REGION (CAR)',
      'CORDILLERA ADMINISTRA TIVE REGION (CAR)',
    ],
  },
  {
    slug: 'ilocos',
    label: 'Region I (Ilocos Region)',
    recordedValues: ['REGION I (ILOCOS REGION)'],
  },
  {
    slug: 'cagayan-valley',
    label: 'Region II (Cagayan Valley)',
    recordedValues: ['REGION II (CAGAYAN VALLEY)'],
  },
  {
    slug: 'central-luzon',
    label: 'Region III (Central Luzon)',
    recordedValues: ['REGION III (CENTRAL LUZON)'],
  },
  {
    slug: 'calabarzon',
    label: 'Region IV-A (CALABARZON)',
    recordedValues: ['REGION IV-A (CALABARZON)', 'REGION IV-A (CALABAR ZON)'],
  },
  { slug: 'mimaropa', label: 'Region IV-B (MIMAROPA)', recordedValues: ['REGION IV-B (MIMAROPA)'] },
  { slug: 'bicol', label: 'Region V (Bicol Region)', recordedValues: ['REGION V (BICOL REGION)'] },
  {
    slug: 'western-visayas',
    label: 'Region VI (Western Visayas)',
    recordedValues: ['REGION VI (WESTERN VISAYAS)'],
  },
  {
    slug: 'central-visayas',
    label: 'Region VII (Central Visayas)',
    recordedValues: ['REGION VII (CENTRAL VISAYAS)'],
  },
  {
    slug: 'eastern-visayas',
    label: 'Region VIII (Eastern Visayas)',
    recordedValues: ['REGION VIII (EASTERN VISAYAS)'],
  },
  {
    slug: 'zamboanga-peninsula',
    label: 'Region IX (Zamboanga Peninsula)',
    recordedValues: ['REGION IX (ZAMBOANGA PENINSULA)'],
  },
  {
    slug: 'northern-mindanao',
    label: 'Region X (Northern Mindanao)',
    recordedValues: ['REGION X (NORTHERN MINDANAO)'],
  },
  {
    slug: 'davao',
    label: 'Region XI (Davao Region)',
    recordedValues: ['REGION XI (DAVAO REGION)'],
  },
  {
    slug: 'soccsksargen',
    label: 'Region XII (SOCCSKSARGEN)',
    recordedValues: ['REGION XII (SOCCSKSARGEN)', 'REGION XII (SOCCSKSA RGEN)'],
  },
  { slug: 'caraga', label: 'Region XIII (Caraga)', recordedValues: ['REGION XIII (CARAGA)'] },
  {
    slug: 'armm-barmm',
    label: 'ARMM / BARMM',
    recordedValues: ['AUTONOMOUS REGION IN MUSLIM MINDANAO (ARMM)'],
  },
]

function walk(dir, files = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, files)
    else files.push(full)
  }
  return files
}

// --- 1. strip RSC payload files -------------------------------------------
let stripped = 0
for (const file of walk(outDir)) {
  if (file.endsWith('.txt')) {
    rmSync(file)
    stripped += 1
  }
}
// Each payload sat in its own folder. Drop the emptied ones, or wrangler checks
// about 15,000 of them on every deploy.
for (const entry of readdirSync(outDir, { recursive: true, withFileTypes: true }).reverse()) {
  const full = path.join(entry.parentPath, entry.name)
  if (entry.isDirectory() && readdirSync(full).length === 0) rmdirSync(full)
}

// Keep the application license accessible even though Next's .txt payloads
// above are not part of the deployment.
copyFileSync(path.join(process.cwd(), 'LICENSE.txt'), path.join(outDir, 'LICENSE.txt'))

// --- 2. stage data artifacts ----------------------------------------------
const dataOut = path.join(outDir, 'data')
mkdirSync(dataOut, { recursive: true })
const DATA_FILES = ['summary.json']
for (const file of DATA_FILES) {
  const source = path.join(artifactsDir, file)
  if (!existsSync(source)) {
    console.error(`postbuild: missing data artifact ${source} — run the artifact build first`)
    process.exit(1)
  }
  copyFileSync(source, path.join(dataOut, file))
}

const basemapSource = path.join(artifactsDir, 'basemap.pmtiles')
if (!existsSync(basemapSource)) {
  console.error(`postbuild: missing basemap archive ${basemapSource}`)
  process.exit(1)
}
mkdirSync(path.join(outDir, 'basemap'), { recursive: true })
copyFileSync(basemapSource, path.join(outDir, 'basemap', 'basemap.pmtiles'))
writeFileSync(path.join(outDir, '.assetsignore'), 'basemap.pmtiles\n')

// --- 3. sitemaps + robots --------------------------------------------------
const manifest = JSON.parse(readFileSync(path.join(artifactsDir, 'manifest.json'), 'utf8'))
const summary = JSON.parse(readFileSync(path.join(artifactsDir, 'summary.json'), 'utf8'))
const builtAt = manifest.builtAt ?? new Date().toISOString()

const facilities = JSON.parse(readFileSync(path.join(artifactsDir, 'facilities.json'), 'utf8'))
const rows = Array.isArray(facilities) ? facilities : (facilities.facilities ?? [])

function urlEntry(pathname, lastmod) {
  return `  <url>\n    <loc>${SITE_URL}${pathname}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`
}

const categoryEntries = (summary.groups ?? []).flatMap((group) => group.categories ?? [])
const regionCountMap = new Map(
  (summary.regions ?? []).map((entry) => [String(entry.region).toUpperCase(), Number(entry.count)]),
)
const canonicalRegionCounts = CANONICAL_REGIONS.map((region) => ({
  ...region,
  count: region.recordedValues.reduce((sum, raw) => sum + (regionCountMap.get(raw) ?? 0), 0),
})).filter((region) => region.count > 0)

const shellPaths = [
  '/',
  '/categories',
  ...categoryEntries.map((c) => `/categories/${encodeURIComponent(c.slug)}`),
  '/regions',
  ...canonicalRegionCounts.map((r) => `/regions/${encodeURIComponent(r.slug)}`),
  '/mcp-server',
  '/about',
  '/privacy',
  '/terms',
]

const shellSitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${shellPaths
  .map((pathname) => urlEntry(pathname, builtAt))
  .join('\n')}\n</urlset>\n`

const CHUNK = 10_000
const chunks = []
for (let start = 0; start < rows.length; start += CHUNK) {
  const slice = rows.slice(start, start + CHUNK)
  const body = slice
    .map((row) => urlEntry(`/facilities/${encodeURIComponent(row.facilityId)}`, builtAt))
    .join('\n')
  chunks.push(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`,
  )
}

chunks.forEach((xml, index) => {
  writeFileSync(path.join(outDir, `facilities-sitemap-chunk-${index}.xml`), xml)
})
if (chunks.length === 1) {
  writeFileSync(path.join(outDir, 'facilities-sitemap.xml'), chunks[0])
} else {
  const indexBody = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${chunks
    .map(
      (_, index) =>
        `  <sitemap>\n    <loc>${SITE_URL}/facilities-sitemap-chunk-${index}.xml</loc>\n  </sitemap>`,
    )
    .join('\n')}\n</sitemapindex>\n`
  writeFileSync(path.join(outDir, 'facilities-sitemap.xml'), indexBody)
}

writeFileSync(path.join(outDir, 'sitemap.xml'), shellSitemap)
writeFileSync(
  path.join(outDir, 'robots.txt'),
  `# Search, citations and user-requested answers are welcome.
User-agent: *
Allow: /

# Decline training where separate controls are supported.
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: __usage_ai-training
Disallow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\nSitemap: ${SITE_URL}/facilities-sitemap.xml\n`,
)

// --- 3b. llms.txt + llms-full.txt (AEO surface) ----------------------------
const exampleFacilityId = rows.length > 0 ? encodeURIComponent(rows[0].facilityId) : 'DOH0001'

const llmsTxt = `# Lunas

> Lunas (${SITE_URL}) lists ${rows.length.toLocaleString('en-PH')} Philippine health facilities from the DOH National Health Facility Registry (NHFR) and PhilHealth accreditation lists. The directory includes hospitals, animal bite treatment centers, dialysis, TB-DOTS, maternity care, YAKAP, GAMOT and laboratories. When both sources list a facility, DOH values lead, PhilHealth fills gaps and the directory shows any differences side by side. The web app retrieves matching cards in small pages. Your device ranks distances without sending GPS coordinates.

Snapshot built ${builtAt}. Check each [original source](${SITE_URL}/about) for reuse terms.

## Remote MCP Server (ChatGPT, Claude, Gemini, MCP clients)

- Endpoint: ${MCP_URL} (Streamable HTTP, JSON-RPC 2.0, public read-only, no auth)
- Server Card: [${SITE_URL}/.well-known/mcp/server-card.json](${SITE_URL}/.well-known/mcp/server-card.json)
- Documentation: [${SITE_URL}/mcp-server](${SITE_URL}/mcp-server)
- Tools: \`search_facilities\`, \`get_facility\`, \`find_facilities_near\`, \`list_categories\`, \`registry_summary\`

## Directory pages

- [${SITE_URL}/](${SITE_URL}/): interactive discovery map and search — filter by category, region, province, ownership, or distance.
- [${SITE_URL}/categories](${SITE_URL}/categories): browse all ${categoryEntries.length} Philippine health care categories (e.g. [hospitals](${SITE_URL}/categories/hospital), [animal bite](${SITE_URL}/categories/animal-bite), [dialysis](${SITE_URL}/categories/dialysis), [maternity](${SITE_URL}/categories/maternity)).
- [${SITE_URL}/regions](${SITE_URL}/regions): browse all ${canonicalRegionCounts.length} canonical Philippine regions (e.g. [NCR](${SITE_URL}/regions/ncr), [CALABARZON](${SITE_URL}/regions/calabarzon), [Central Visayas](${SITE_URL}/regions/central-visayas)).
- [${SITE_URL}/facilities/{facilityId}](${SITE_URL}/facilities/${exampleFacilityId}): per-facility profile pages (${rows.length.toLocaleString('en-PH')} pages; all listed in the facilities sitemap).
- [${SITE_URL}/about](${SITE_URL}/about) lists source URLs, capture dates, reuse notes and SHA-256 hashes.
- [${SITE_URL}/privacy](${SITE_URL}/privacy) · [${SITE_URL}/terms](${SITE_URL}/terms): privacy policy and terms of service.

## Reuse

Please use individual facility pages or the read-only MCP tools. Cite Lunas, the official source and the specific facility URL. Use the official registries for bulk records. See [terms](${SITE_URL}/terms).

- [${SITE_URL}/llms-full.txt](${SITE_URL}/llms-full.txt): expanded index of every category hub, region hub, and MCP tool.

## Sitemaps

- [${SITE_URL}/sitemap.xml](${SITE_URL}/sitemap.xml)
- [${SITE_URL}/facilities-sitemap.xml](${SITE_URL}/facilities-sitemap.xml) (${rows.length.toLocaleString('en-PH')} facility URLs)
`
writeFileSync(path.join(outDir, 'llms.txt'), llmsTxt)

const categoryLines = categoryEntries
  .map(
    (c) =>
      `- [${c.label}](${SITE_URL}/categories/${encodeURIComponent(c.slug)}) (\`${c.slug}\`): ${Number(c.count).toLocaleString('en-PH')} facilities`,
  )
  .join('\n')
const regionLines = canonicalRegionCounts
  .map(
    (r) =>
      `- [${r.label}](${SITE_URL}/regions/${encodeURIComponent(r.slug)}) (\`${r.slug}\`): ${r.count.toLocaleString('en-PH')} facilities`,
  )
  .join('\n')

const llmsFullTxt = `${llmsTxt}
## All Care Category Hubs (${categoryEntries.length})

${categoryLines}

## All Philippine Region Hubs (${canonicalRegionCounts.length})

${regionLines}
`
writeFileSync(path.join(outDir, 'llms-full.txt'), llmsFullTxt)

// --- 3c. MCP server card static mirror -------------------------------------
const wellKnownMcpDir = path.join(outDir, '.well-known', 'mcp')
mkdirSync(wellKnownMcpDir, { recursive: true })
writeFileSync(
  path.join(wellKnownMcpDir, 'server-card.json'),
  `${JSON.stringify(
    {
      name: 'lunas',
      title: 'Lunas — Philippine Health Facility Directory',
      version: '1.0.0',
      description:
        'Public, read-only MCP reference server querying 15,100+ official Philippine DOH NHFR hospitals, animal bite treatment centers, and PhilHealth-listed health facilities across 26 care categories.',
      homepageUrl: `${SITE_URL}/`,
      documentationUrl: `${SITE_URL}/mcp-server`,
      provenanceUrl: `${SITE_URL}/about`,
      privacyPolicyUrl: `${SITE_URL}/privacy`,
      termsOfServiceUrl: `${SITE_URL}/terms`,
      transport: {
        type: 'streamable-http',
        endpoint: MCP_URL,
      },
      authentication: {
        type: 'none',
      },
      capabilities: {
        tools: true,
        resources: false,
        prompts: false,
      },
    },
    null,
    2,
  )}\n`,
)

// --- 3d. IndexNow key file -------------------------------------------------
try {
  const indexNowKey = readFileSync(path.join(process.cwd(), 'indexnow.key'), 'utf8').trim()
  if (indexNowKey.length > 0) {
    writeFileSync(path.join(outDir, `${indexNowKey}.txt`), indexNowKey)
  }
} catch {
  console.log('postbuild: no indexnow.key — IndexNow key file not staged')
}

// --- 4. retired facility ids -----------------------------------------------
writeFileSync(
  path.join(outDir, '_redirects'),
  retiredFacilityRedirects(
    ['doh-philhealth-crosswalk.csv', 'moved-facilities.csv'].map((file) =>
      readFileSync(path.join(process.cwd(), 'data', file), 'utf8'),
    ),
    new Set(facilities.map((facility) => facility.facilityId)),
  ),
)

// --- 5. file-count gate ----------------------------------------------------
const finalCount = walk(outDir).length
checkPublicFiles(outDir)

console.log(
  `postbuild: stripped ${stripped} RSC payload files; staged ${DATA_FILES.length} data artifacts; shell sitemap URLs: ${shellPaths.length}; facilities sitemap URLs: ${rows.length}; final file count: ${finalCount}`,
)

if (finalCount > MAX_FILES) {
  console.error(
    `postbuild: export has ${finalCount} files — exceeds the Cloudflare Workers free-plan asset limit of ${MAX_FILES}. Reduce prerendered pages or move to the paid plan.`,
  )
  process.exit(1)
}
