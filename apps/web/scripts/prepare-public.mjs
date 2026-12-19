// Prepare public/ for dev and build (Amendment 4):
//   1. DuckDB-WASM engine bundles (split wasm parts + worker)
//   2. The basemap archive as a same-origin dev asset — a symlink into the
//      committed deployed-artifacts directory, so `next dev` and the static
//      server serve /basemap/basemap.pmtiles with byte-range support without
//      duplicating 320 MB. Deployment does NOT ship this file: R2 carries the
//      archive and the worker range-proxies /basemap/* (see postbuild).
import { copyFileSync, existsSync, mkdirSync, symlinkSync, unlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const appDir = process.cwd()
const publicDir = path.join(appDir, 'public')

// --- 1. duckdb bundles ------------------------------------------------------
const require = createRequire(import.meta.url)
// The package does not export ./package.json; its main entry already lives
// inside dist/, so resolving it lands directly on the bundle directory.
const dist = path.dirname(require.resolve('@duckdb/duckdb-wasm'))

const PART_BYTES = 20 * 1024 * 1024
// Ship the EH (WebAssembly exception handling) bundle — duckdb's own
// selectBundle() choice for every modern browser (Chrome 95+, Firefox 90+,
// Safari 15.2+). The MVP bundle was measured BROKEN on current chromium
// ("_setThrew is not defined" during instantiate) regardless of how the
// engine bytes are supplied. See docs/agents/LEARNINGS.md.
const wasmSource = path.join(dist, 'duckdb-eh.wasm')
const workerSource = path.join(dist, 'duckdb-browser-eh.worker.js')

if (!existsSync(wasmSource) || !existsSync(workerSource)) {
  console.error('prepare-public: @duckdb/duckdb-wasm bundles not found under', dist)
  process.exit(1)
}

mkdirSync(publicDir, { recursive: true })
const duckdbOut = path.join(publicDir, 'duckdb')
mkdirSync(duckdbOut, { recursive: true })
copyFileSync(workerSource, path.join(duckdbOut, 'duckdb.worker.js'))

const wasmBytes = statSize(wasmSource)
const partCount = Math.ceil(wasmBytes / PART_BYTES)
const { openSync, readSync, closeSync, writeSync, rmSync, readdirSync } = await import('node:fs')
const LEGACY = [
  'duckdb-mvp.wasm',
  'duckdb-eh.wasm',
  'duckdb-browser-mvp.worker.js',
  'duckdb-browser-eh.worker.js',
]
for (const stale of readdirSync(duckdbOut)) {
  if (stale.startsWith('duckdb.wasm.part') || LEGACY.includes(stale)) {
    rmSync(path.join(duckdbOut, stale))
  }
}
const fd = openSync(wasmSource, 'r')
for (let index = 0; index < partCount; index += 1) {
  const buffer = Buffer.alloc(Math.min(PART_BYTES, wasmBytes - index * PART_BYTES))
  readSync(fd, buffer, 0, buffer.length, index * PART_BYTES)
  writeSync(openSync(path.join(duckdbOut, `duckdb.wasm.part${index}`), 'w'), buffer)
}
closeSync(fd)

// --- 2. basemap dev symlink -------------------------------------------------
mkdirSync(path.join(publicDir, 'basemap'), { recursive: true })
const basemapLink = path.join(publicDir, 'basemap', 'basemap.pmtiles')
const basemapSource = path.join(appDir, 'deployed-artifacts', 'basemap.pmtiles')
if (!existsSync(basemapSource)) {
  console.error('prepare-public: missing committed basemap archive', basemapSource)
  process.exit(1)
}
try {
  unlinkSync(basemapLink)
} catch {
  /* absent on first run */
}
symlinkSync(basemapSource, basemapLink)

console.log(
  `prepare-public: duckdb engine (${partCount} wasm parts + worker) and basemap dev link staged`,
)

function statSize(file) {
  const { statSync } = require('node:fs')
  return statSync(file).size
}
