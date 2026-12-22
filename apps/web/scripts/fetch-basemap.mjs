// Downloads the basemap archive a fresh clone lacks (320 MB, not in git) and
// keeps it only if it is byte for byte the one data/basemap.json pins.
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, readFileSync, renameSync } from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const appDir = path.resolve(import.meta.dirname, '..')
const { url, sha256 } = JSON.parse(readFileSync(path.join(appDir, 'data', 'basemap.json'), 'utf8'))
const target = path.join(appDir, 'deployed-artifacts', 'basemap.pmtiles')

async function sha256Of(file) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(file), hash)
  return hash.digest('hex')
}

if (existsSync(target) && (await sha256Of(target)) === sha256) {
  console.log('basemap: already present')
} else {
  console.log(`basemap: downloading ${url}`)
  const response = await fetch(url)
  if (!response.ok) throw new Error(`basemap download failed: HTTP ${response.status}`)
  const partial = `${target}.partial`
  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial))
  const actual = await sha256Of(partial)
  if (actual !== sha256) {
    throw new Error(`basemap is not the pinned archive (${actual}); left at ${partial}`)
  }
  renameSync(partial, target)
  console.log('basemap: ready')
}
