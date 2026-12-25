// Cloudflare deploy lane for the static PWA (Amendment 4).
//   1. Ensure the R2 basemap bucket exists (idempotent).
//   2. Upload the basemap archive to R2 (production serves it through the
//      worker's /basemap/* range proxy — never as a static asset).
//   3. Deploy the export in out/ as Workers Static Assets + the worker.
// The live map needs that bucket, so any failure in steps 1-2 stops the deploy.
// Only HFF_SKIP_R2=1 deploys WITHOUT the basemap binding, via a temporary
// config; the worker then answers /basemap/* with 503 until the next full run.
// Step 2 note (L-032): the edge caps API request bodies at ~304 MiB and
// wrangler r2 object put caps at 300 MiB client-side, so archives beyond
// that travel as R2 S3 multipart with SigV4 credentials from the gitignored
// apps/health-facility-finder/.env.r2 — or, when no S3 credentials exist,
// through the temporary uploader worker driven by wrangler's own OAuth
// token (scripts/cf-basemap-upload.mjs, verified 2026-11-18 for the full
// 305 MiB archive). Unchanged archives are skipped entirely via the stored
// object's size + .sha256 marker. No secrets live in this repository;
// wrangler authenticates with its own OAuth token from XDG_CONFIG_HOME
// (set by the invoking shell, see HANDOFF).

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { open } from 'node:fs/promises'
import path from 'node:path'
import {
  compositeEtagForFile,
  r2MultipartUpload,
  storedArchiveMatches,
} from './cf-basemap-upload.mjs'
import { outMatchesSiteUrl, readProductionSiteUrl } from './deploy-url-guard.mjs'
import { getAccountId, r2ObjectMeta, r2PutSmallObject, readWranglerOAuthToken } from './r2-rest.mjs'
import { checkPublicFiles } from './release-guard.mjs'

const appDir = path.resolve(import.meta.dirname, '..')
const outDir = path.join(appDir, 'out')
const basemapPath = path.join(outDir, 'basemap', 'basemap.pmtiles')
const liteConfigPath = path.join(appDir, 'wrangler.lite.jsonc')
const R2_BUCKET = 'hff-basemap'
const R2_OBJECT_KEY = 'basemap.pmtiles'
// Must match wrangler's MAX_UPLOAD_SIZE_BYTES (300 * 1024 * 1024): above it
// the wrangler put path refuses, below it the fast path is preferable.
const WRANGLER_PUT_MAX_BYTES = 300 * 1024 * 1024
// Far above what each needs, so a stuck command ends with a message instead of
// waiting forever. A full upload took 8 to 40 minutes, depending on the machine.
const QUICK_TIMEOUT_MS = 5 * 60 * 1000
const UPLOAD_TIMEOUT_MS = 3 * 60 * 60 * 1000
const R2_CREDENTIALS_HINT =
  `R2 multipart upload needs S3 credentials in ${path.relative(process.cwd(), path.join(appDir, '.env.r2'))} (gitignored): ` +
  'create an R2 API token (Dashboard → R2 → Manage R2 API Tokens → Create API ' +
  'Token → Object Read & Write, scoped to hff-basemap) and write three lines:\n' +
  'R2_ACCOUNT_ID=<account id shown on the same page>\n' +
  'R2_S3_ACCESS_KEY_ID=<access key id>\n' +
  'R2_S3_SECRET_ACCESS_KEY=<secret access key>'

function fail(message) {
  console.error(`cf-deploy: ${message}`)
  process.exit(1)
}

// 0. URL-correctness gate (Amendment 5). The export bakes absolute URLs —
//    robots.txt, sitemaps, canonicals — from NEXT_PUBLIC_SERVER_URL at build
//    time, and the review lane builds with a localhost URL. A mismatched or
//    missing out/ is rebuilt here with the correct env before anything is
//    uploaded; a post-build mismatch is a hard failure. The guard logic
//    lives in deploy-url-guard.mjs (unit-tested); this section is the wire-up.
const productionSiteUrl = readProductionSiteUrl(path.join(appDir, 'wrangler.jsonc'))
if (!outMatchesSiteUrl(outDir, productionSiteUrl)) {
  console.log(
    `cf-deploy: out/ is missing or was not built with ${productionSiteUrl} — rebuilding the export`,
  )
  const build = spawnSync('pnpm', ['build'], {
    cwd: appDir,
    env: { ...process.env, NEXT_PUBLIC_SERVER_URL: productionSiteUrl },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  if (build.status !== 0) {
    fail(`rebuild with ${productionSiteUrl} failed with exit code ${build.status}`)
  }
}
if (!outMatchesSiteUrl(outDir, productionSiteUrl)) {
  fail(
    `out/robots.txt does not carry the production site URL (${productionSiteUrl}) — refusing to deploy artifacts baked with another URL`,
  )
}

if (!existsSync(path.join(outDir, 'index.html'))) {
  fail('out/ has no export — run the build first (pnpm build)')
}
checkPublicFiles(outDir)
if (!existsSync(basemapPath)) {
  fail(`missing basemap archive ${basemapPath} — postbuild should have staged it`)
}

const fileCount = (() => {
  let count = 0
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(path.join(dir, entry.name))
      else count += 1
    }
  }
  walk(outDir)
  return count
})()
console.log(`cf-deploy: deploying ${fileCount} static files from out/`)

let lastOutput = ''
function wrangler(
  args,
  { allowFailure = false, capture = false, timeout = UPLOAD_TIMEOUT_MS } = {},
) {
  lastOutput = ''
  const result = spawnSync('pnpm', ['exec', 'wrangler', ...args], {
    cwd: appDir,
    stdio: capture ? ['inherit', 'pipe', 'pipe'] : 'inherit',
    shell: process.platform === 'win32',
    timeout,
    killSignal: 'SIGKILL',
  })
  if (result.error?.code === 'ETIMEDOUT') {
    // Only pnpm is stopped here: the wrangler it started can outlive it.
    fail(
      `wrangler ${args.join(' ')} did not finish in ${timeout / 60_000} minutes and may still be running; stop it before trying again`,
    )
  }
  if (capture) {
    lastOutput = `${result.stdout ?? ''}${result.stderr ?? ''}`
  }
  if (result.status !== 0 && !allowFailure) {
    fail(`wrangler ${args.join(' ')} failed with exit code ${result.status}`)
  }
  return result.status
}

// 1. Bucket (create fails harmlessly when it already exists — API code 10004
//    "already exists, and you own it" means READY, not unavailable; code 10042
//    means R2 is not enabled on the account). HFF_SKIP_R2=1
//    deploys without the basemap binding deliberately (e.g. while the
//    owner-side .env.r2 S3 credentials are incomplete): /basemap/* answers
//    503, matching the pre-R2 production state.
const SKIP_R2 = process.env.HFF_SKIP_R2 === '1'
let bucketReady = false
if (SKIP_R2) {
  console.log('cf-deploy: HFF_SKIP_R2=1 — skipping the R2 basemap lane')
} else {
  console.log(`cf-deploy: ensuring R2 bucket ${R2_BUCKET}`)
  const bucketStatus = wrangler(['r2', 'bucket', 'create', R2_BUCKET], {
    allowFailure: true,
    capture: true,
    timeout: QUICK_TIMEOUT_MS,
  })
  bucketReady = bucketStatus === 0 || lastOutput.includes('10004')
  if (!bucketReady) {
    fail(`cannot confirm R2 bucket ${R2_BUCKET}, which the live map needs:\n${lastOutput}`)
  }
}

// --- R2 S3 multipart (SigV4, UNSIGNED-PAYLOAD) for >300 MiB archives -------

function loadR2Credentials() {
  const fromEnv =
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_S3_ACCESS_KEY_ID &&
    process.env.R2_S3_SECRET_ACCESS_KEY
  if (fromEnv) {
    return {
      accountId: process.env.R2_ACCOUNT_ID,
      accessKeyId: process.env.R2_S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_S3_SECRET_ACCESS_KEY,
    }
  }
  const envFile = path.join(appDir, '.env.r2')
  if (!existsSync(envFile)) return null
  const values = {}
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
    if (match) values[match[1]] = match[2]
  }
  if (values.R2_ACCOUNT_ID && values.R2_S3_ACCESS_KEY_ID && values.R2_S3_SECRET_ACCESS_KEY) {
    return {
      accountId: values.R2_ACCOUNT_ID,
      accessKeyId: values.R2_S3_ACCESS_KEY_ID,
      secretAccessKey: values.R2_S3_SECRET_ACCESS_KEY,
    }
  }
  return null
}

async function sha256File(filePath) {
  const hash = createHash('sha256')
  const bytes = statSync(filePath).size
  const handle = await open(filePath, 'r')
  let position = 0
  const chunk = Buffer.alloc(4 * 1024 * 1024)
  while (position < bytes) {
    const length = Math.min(chunk.length, bytes - position)
    await handle.read(chunk, 0, length, position)
    hash.update(length === chunk.length ? chunk : chunk.subarray(0, length))
    position += length
  }
  await handle.close()
  return hash.digest('hex')
}

// 2. Basemap archive — idempotent: when the stored object already matches
//    the local archive, skip the upload entirely (R2 free tier has no
//    egress fees, so the range proxy stays free at any traffic level).
//    The skip decision is bound to the stored object itself — its size and
//    its etag (single-put etag = content md5; multipart etag = composite
//    md5-of-part-md5s with the "-N" suffix, deterministic for identical
//    content and parting) — never to a second mutable marker (L-032
//    review: a stale marker after an overwrite could cause a false skip).
//    Upload order: wrangler put for ≤300 MiB, R2 S3 multipart when S3
//    credentials exist, and otherwise the ephemeral uploader worker driven
//    by wrangler's OAuth token (cf-basemap-upload.mjs).
if (bucketReady) {
  const bytes = statSync(basemapPath).size
  const token = readWranglerOAuthToken()
  const accountId = token ? await getAccountId(token) : null
  const stored = accountId ? await r2ObjectMeta(token, accountId, R2_BUCKET, R2_OBJECT_KEY) : null
  const [singleMd5, compositeEtag] = await Promise.all([
    createHash('md5').update(readFileSync(basemapPath)).digest('hex'),
    compositeEtagForFile(basemapPath, bytes),
  ])
  if (storedArchiveMatches(stored, { bytes, singleMd5, compositeEtag })) {
    console.log('cf-deploy: basemap archive already stored with matching content — skipping upload')
  } else if (bytes <= WRANGLER_PUT_MAX_BYTES) {
    console.log(`cf-deploy: uploading basemap archive (${(bytes / 1_048_576).toFixed(1)} MB)`)
    wrangler([
      'r2',
      'object',
      'put',
      `${R2_BUCKET}/${R2_OBJECT_KEY}`,
      '--file',
      basemapPath,
      '--content-type',
      'application/octet-stream',
      '--remote',
    ])
  } else if (loadR2Credentials()) {
    console.log(
      `cf-deploy: basemap archive (${(bytes / 1_048_576).toFixed(1)} MB) exceeds wrangler's 300 MiB put cap — R2 S3 multipart upload`,
    )
    await r2MultipartUpload({
      filePath: basemapPath,
      bytes,
      credentials: loadR2Credentials(),
      log: console.log,
    })
  } else if (accountId) {
    console.log(
      `cf-deploy: basemap archive (${(bytes / 1_048_576).toFixed(1)} MB) exceeds single-request caps — R2 multipart via the ephemeral uploader worker`,
    )
    const driver = spawnSync('node', [path.join(appDir, 'scripts', 'cf-basemap-upload.mjs')], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    })
    if (driver.status !== 0) {
      fail(`uploader-worker multipart failed with exit code ${driver.status}`)
    }
  } else {
    fail(
      `basemap archive exceeds wrangler's 300 MiB put cap, no R2 S3 credentials found, and no OAuth token is available.\n${R2_CREDENTIALS_HINT}`,
    )
  }
  // Provenance marker (best-effort, cosmetic — the skip decision above
  // never trusts it).
  if (accountId) {
    const markerWritten = await r2PutSmallObject(
      token,
      accountId,
      R2_BUCKET,
      `${R2_OBJECT_KEY}.sha256`,
      await sha256File(basemapPath),
      'text/plain',
    )
    if (!markerWritten) console.error('cf-deploy: warning — sha256 marker upload failed')
  }
} else {
  console.log(
    'cf-deploy: basemap lane skipped (HFF_SKIP_R2=1) — deploying without the basemap binding; /basemap/* answers 503',
  )
}

// 3. Assets + worker. Without R2, deploy via a temporary binding-less config.
try {
  if (bucketReady) {
    console.log('cf-deploy: deploying static assets + worker (with R2 basemap binding)')
    wrangler(['deploy'])
  } else {
    // Strip the marker-delimited r2_buckets block from the JSONC config.
    const config = readFileSync(path.join(appDir, 'wrangler.jsonc'), 'utf8')
    const withoutR2 = config.replace(/\s*\/\/ needs-r2-start[\s\S]*?\/\/ needs-r2-end/g, '\n')
    if (withoutR2.includes('r2_buckets')) {
      fail('could not strip the r2_buckets block — deploy manually')
    }
    writeFileSync(liteConfigPath, withoutR2)
    console.log('cf-deploy: deploying static assets + worker (basemap binding omitted)')
    wrangler(['deploy', '--config', 'wrangler.lite.jsonc'])
  }
} finally {
  rmSync(liteConfigPath, { force: true })
}
console.log('cf-deploy: done')
