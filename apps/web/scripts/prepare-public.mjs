// Links the basemap archive into public/ as a same-origin asset, so `next dev`
// and the static server serve /basemap/basemap.pmtiles with byte ranges without
// a second 320 MB copy. Deployment does not ship this file: R2 carries the
// archive and the worker range-proxies /basemap/* (see postbuild).
import { existsSync, mkdirSync, symlinkSync, unlinkSync } from 'node:fs'
import path from 'node:path'

const appDir = process.cwd()
const publicDir = path.join(appDir, 'public')
mkdirSync(path.join(publicDir, 'basemap'), { recursive: true })
const basemapLink = path.join(publicDir, 'basemap', 'basemap.pmtiles')
const basemapSource = path.join(appDir, 'deployed-artifacts', 'basemap.pmtiles')
if (!existsSync(basemapSource)) {
  console.error('prepare-public: no basemap archive yet; run `mise run data:basemap` once')
  process.exit(1)
}
try {
  unlinkSync(basemapLink)
} catch {
  /* absent on first run */
}
symlinkSync(basemapSource, basemapLink)

console.log('prepare-public: basemap dev link staged')
