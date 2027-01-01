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
//      Each guide also gets a Markdown copy for AI agents (*.md).
//   4. Write _redirects: retired PhilHealth ids of merged facilities → DOH page.
//   5. Stamp sw.js with a hash of the pages it saves for offline use.
//   6. Gate: fail the build if the export exceeds 20,000 files.
import { createHash } from 'node:crypto'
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
import { tsImport } from 'tsx/esm/api'
import { checkPublicFiles } from './release-guard.mjs'
import { retiredFacilityRedirects } from './retired-facilities.mjs'

const outDir = path.join(process.cwd(), 'out')
const artifactsDir = process.env.MAP_ARTIFACTS_DIR ?? path.join(process.cwd(), 'deployed-artifacts')
const SITE_URL = (process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:3003').replace(/\/$/, '')
const MCP_URL = 'https://lunas.sammatuba.com/mcp'

const MAX_FILES = 20_000

const { CARE_GUIDES, careNeed, emergencyMarkdown, guideMarkdown, GUIDES_CHECKED, MAIN_NEEDS } =
  await tsImport('@lunas/care-guides', import.meta.url)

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

// Images of the website template this app started from. No page uses them.
rmSync(path.join(outDir, 'media'), { recursive: true, force: true })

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
  '/emergency',
  '/benefits',
  ...CARE_GUIDES.map((guide) => `/benefits/${guide.slug}`),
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

// --- 3a. Markdown copies of the guides --------------------------------------
// Both languages in one file, so an agent can answer in either.
const bothLanguages = (write) => `${write('en')}\n\n---\n\n${write('fil')}\n`
mkdirSync(path.join(outDir, 'benefits'), { recursive: true })
for (const guide of CARE_GUIDES) {
  writeFileSync(
    path.join(outDir, 'benefits', `${guide.slug}.md`),
    bothLanguages((language) => guideMarkdown(guide, SITE_URL, language)),
  )
}
writeFileSync(
  path.join(outDir, 'emergency.md'),
  bothLanguages((language) => emergencyMarkdown(SITE_URL, language)),
)

// --- 3b. llms.txt + llms-full.txt (AEO surface) ----------------------------
const exampleFacilityId = rows.length > 0 ? encodeURIComponent(rows[0].facilityId) : 'DOH0001'

const llmsTxt = `# Lunas

> Lunas (${SITE_URL}) lists ${rows.length.toLocaleString('en-PH')} Philippine health facilities from the DOH National Health Facility Registry (NHFR) and PhilHealth accreditation lists. The directory includes hospitals, animal bite treatment centers, dialysis, TB-DOTS, maternity care, YAKAP, GAMOT and laboratories. When both sources list a facility, DOH values lead, PhilHealth fills gaps and the directory shows any differences side by side. The web app retrieves matching cards in small pages. Your device ranks distances without sending GPS coordinates. Plain-language guides in English and Filipino explain PhilHealth benefits and emergencies, with official sources.

If someone may be in danger, tell them to call 911 first. The call is free in the Philippines. Danger signs and other hotlines: [${SITE_URL}/emergency.md](${SITE_URL}/emergency.md). Records hold no opening hours, prices or stock: give the phone number and tell the person to call before going.

Snapshot built ${builtAt}. Check each [original source](${SITE_URL}/about) for reuse terms.

## Benefit guides (checked ${GUIDES_CHECKED})

Each guide says what a person gets, what it costs, who can use it, the steps, what to bring and the limits. The .md files hold English and Filipino.

${CARE_GUIDES.map((guide) => `- [${guide.title.en} (${guide.title.fil})](${SITE_URL}/benefits/${guide.slug}.md): ${guide.summary.en}`).join('\n')}

## Send a person to a result

Build a link and the page opens the list. It asks for the city when \`place\` is missing.

- \`${SITE_URL}/?category={slug}&place={id}\`, for example [animal bite centers in Cebu City](${SITE_URL}/?category=animal-bite&place=cebu-city)
- \`category\`: ${MAIN_NEEDS.map((slug) => `\`${slug}\` (${careNeed(slug).name.en.toLowerCase()})`).join(', ')}, or any slug in [llms-full.txt](${SITE_URL}/llms-full.txt). \`any\` shows every kind.
- \`place\`: a city, province or region id from [places.json](${SITE_URL}/data/places.json). The first value of each row is the id, the second is the name. Examples: \`cebu-city\`, \`cebu-province\`, \`ncr\`.
- Optional: \`q\` (words in a name or address), \`owner=Government\` or \`owner=Private\`, \`level=Level 1\` to \`Level 3\`, \`lang=fil\` for Filipino.

## Remote MCP Server (ChatGPT, Claude, Gemini, MCP clients)

- Endpoint: ${MCP_URL} (Streamable HTTP, JSON-RPC 2.0, public read-only, no auth)
- Server Card: [${SITE_URL}/.well-known/mcp/server-card.json](${SITE_URL}/.well-known/mcp/server-card.json)
- Documentation: [${SITE_URL}/mcp-server](${SITE_URL}/mcp-server)
- Tools: \`search_facilities\`, \`get_facility\`, \`find_facilities_near\`, \`list_categories\`, \`get_care_guide\`, \`registry_summary\`

## Directory pages

- [${SITE_URL}/](${SITE_URL}/): search by need, city or facility name, with calls and directions.
- [${SITE_URL}/benefits](${SITE_URL}/benefits): all benefit guides.
- [${SITE_URL}/emergency](${SITE_URL}/emergency): 911, hotlines, danger signs and rights in an emergency room.
- [${SITE_URL}/categories](${SITE_URL}/categories): browse all ${categoryEntries.length} Philippine health care categories (e.g. [hospitals](${SITE_URL}/categories/hospital), [animal bite](${SITE_URL}/categories/animal-bite), [dialysis](${SITE_URL}/categories/dialysis), [maternity](${SITE_URL}/categories/maternity)).
- [${SITE_URL}/regions](${SITE_URL}/regions): browse all ${canonicalRegionCounts.length} canonical Philippine regions (e.g. [NCR](${SITE_URL}/regions/ncr), [CALABARZON](${SITE_URL}/regions/calabarzon), [Central Visayas](${SITE_URL}/regions/central-visayas)).
- [${SITE_URL}/facilities/{facilityId}](${SITE_URL}/facilities/${exampleFacilityId}): per-facility profile pages (${rows.length.toLocaleString('en-PH')} pages; all listed in the facilities sitemap).
- [${SITE_URL}/about](${SITE_URL}/about) lists source URLs, capture dates, reuse notes and SHA-256 hashes.
- [${SITE_URL}/privacy](${SITE_URL}/privacy) · [${SITE_URL}/terms](${SITE_URL}/terms): privacy policy and terms of service.

## Reuse

Please use individual facility pages or the read-only MCP tools. Cite Lunas, the official source and the specific facility URL. Use the official registries for bulk records. See [terms](${SITE_URL}/terms).

- [${SITE_URL}/llms-full.txt](${SITE_URL}/llms-full.txt): every category with its plain names, every region, and the full text of every guide.

## Sitemaps

- [${SITE_URL}/sitemap.xml](${SITE_URL}/sitemap.xml)
- [${SITE_URL}/facilities-sitemap.xml](${SITE_URL}/facilities-sitemap.xml) (${rows.length.toLocaleString('en-PH')} facility URLs)
`
writeFileSync(path.join(outDir, 'llms.txt'), llmsTxt)

const categoryLines = categoryEntries
  .map(
    (c) =>
      `- [${c.label}](${SITE_URL}/categories/${encodeURIComponent(c.slug)}) (\`${c.slug}\`; ${careNeed(c.slug).name.en} / ${careNeed(c.slug).name.fil}): ${Number(c.count).toLocaleString('en-PH')} facilities`,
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

${emergencyMarkdown(SITE_URL).replace(/^#/gm, '##')}

${CARE_GUIDES.map((guide) => guideMarkdown(guide, SITE_URL).replace(/^#/gm, '##')).join('\n\n')}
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
        'Public, read-only MCP reference server querying 15,100+ official Philippine DOH NHFR hospitals, animal bite treatment centers, and PhilHealth-listed health facilities across 26 care categories, with sourced plain-language guides to PhilHealth benefits and emergencies in English and Filipino.',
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

// --- 5. name the offline copies after what they hold ------------------------
// A phone replaces its saved pages only when sw.js changes, so a corrected
// guide has to change it too.
const workerPath = path.join(outDir, 'sw.js')
const workerSource = readFileSync(workerPath, 'utf8')
const saved = workerSource.match(/const PRECACHE_URLS = \[([^\]]*)\]/)?.[1]?.match(/\/[\w./-]*/g)
if (!saved?.length) throw new Error('postbuild: sw.js has no PRECACHE_URLS')
const hash = createHash('sha256')
for (const url of saved) {
  const file = url === '/' ? 'index.html' : url.slice(1)
  hash.update(readFileSync(path.join(outDir, path.extname(file) ? file : `${file}.html`)))
}
const stamped = workerSource.replace(
  /const VERSION = 'lunas-static-v\d+'/,
  `const VERSION = 'lunas-static-${hash.digest('hex').slice(0, 12)}'`,
)
if (stamped === workerSource) throw new Error('postbuild: sw.js has no VERSION to stamp')
writeFileSync(workerPath, stamped)

// --- 6. file-count gate ----------------------------------------------------
const finalCount = walk(outDir).length + 1 // robots.txt, below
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

// --- 7. robots.txt, last ---------------------------------------------------
// cf-deploy.mjs takes this file as the sign of a complete export.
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
