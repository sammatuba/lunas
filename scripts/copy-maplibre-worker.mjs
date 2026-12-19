import { existsSync } from 'node:fs'
import { copyFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const appName = (process.env.npm_package_name ?? '@lunas/web').replace(/^@lunas\//, '')
const appRoot = path.join(repoRoot, 'apps', appName)
const targetDir = path.join(appRoot, 'public', 'maplibre')
const workerFiles = ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']

function resolveMaplibreDist() {
  const candidates = [
    path.join(appRoot, 'node_modules', 'maplibre-gl', 'dist'),
    path.join(repoRoot, 'node_modules', 'maplibre-gl', 'dist'),
  ]
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'maplibre-gl-worker.mjs'))) {
      return candidate
    }
  }
  throw new Error(
    `Could not locate maplibre-gl dist with worker files. Looked in:\n${candidates.join('\n')}`,
  )
}

const distDir = resolveMaplibreDist()
await mkdir(targetDir, { recursive: true })
for (const fileName of workerFiles) {
  await copyFile(path.join(distDir, fileName), path.join(targetDir, fileName))
}
console.log(`Copied ${workerFiles.join(', ')} to ${path.relative(repoRoot, targetDir)}`)
