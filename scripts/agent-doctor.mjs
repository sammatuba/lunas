import { access, readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const read = (name) => readFile(path.join(root, name), 'utf8')

const expectedTasks = new Set([
  'bootstrap',
  'check',
  'agent:doctor',
  'agent:learnings',
  'perf:audit',
  'perf:ratchet',
  'verify',
])

const mise = await read('mise.toml')
const declaredTasks = new Set(
  [...mise.matchAll(/^\[tasks\.(?:"([^"]+)"|([^\]]+))\]$/gm)].map((match) => match[1] ?? match[2]),
)
if (
  [...expectedTasks].some((task) => !declaredTasks.has(task)) ||
  declaredTasks.size < expectedTasks.size
) {
  throw new Error(`mise task surface differs: ${[...declaredTasks].sort().join(', ')}`)
}

const laneVerbs = new Set([
  'dev',
  'review',
  'deploy',
  'seed',
  'fixture',
  'basemap',
  'capture',
  'archive',
  'match',
  'build',
])
for (const task of declaredTasks) {
  if (expectedTasks.has(task)) continue
  if (
    !/^[a-z0-9]{2,8}:[a-z0-9:]+$/.test(task) ||
    !laneVerbs.has(task.slice(task.indexOf(':') + 1))
  ) {
    throw new Error(
      `mise task "${task}" is neither a core command nor a declared lane; update agent-doctor and AGENTS.md in lockstep (LEARNINGS L-014)`,
    )
  }
}

if ((await read('.omp/AGENTS.md')) !== '@../AGENTS.md\n') {
  throw new Error('.omp/AGENTS.md must contain only @../AGENTS.md')
}

const opencode = JSON.parse(await read('opencode.json'))
if (opencode.permission?.websearch !== 'allow' || opencode.permission?.webfetch !== 'allow') {
  throw new Error('OpenCode websearch and webfetch must be explicitly allowed')
}

for (const skill of [
  'project-intent',
  'facility-data-refresh',
  'operational-learning',
  'browser-pass',
]) {
  const content = await read(`.agents/skills/${skill}/SKILL.md`)
  if (!content.startsWith('---\n') || !content.includes(`\nname: ${skill}\n`)) {
    throw new Error(`Invalid skill frontmatter: ${skill}`)
  }
  if (!/^description: .+/m.test(content)) {
    throw new Error(`Missing skill description: ${skill}`)
  }
}

for (const forbidden of ['bun.lock', 'bun.lockb', 'Dockerfile', 'docker-compose.yml']) {
  try {
    await access(path.join(root, forbidden))
    throw new Error(`Forbidden mechanism exists: ${forbidden}`)
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}

// L-001: Turbopack miscompiles ESM PostCSS configs stored as .js.
const appDirs = (await readdir(path.join(root, 'apps'), { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
for (const app of appDirs) {
  try {
    await access(path.join(root, 'apps', app, 'postcss.config.js'))
    throw new Error(
      `apps/${app}: postcss.config.js must be postcss.config.mjs (Turbopack ESM loader bug, see LEARNINGS.md L-001)`,
    )
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}

// L-017: MapLibre stylesheet must be imported in packages/maps.
const mapsClient = await read(path.join('packages', 'maps', 'src', 'client.tsx'))
if (!mapsClient.includes("import 'maplibre-gl/dist/maplibre-gl.css'")) {
  throw new Error(
    'packages/maps/src/client.tsx must import maplibre-gl/dist/maplibre-gl.css (see LEARNINGS.md L-017)',
  )
}

// L-007: oxlint must never scan generated build output.
const oxlint = JSON.parse(await read('.oxlintrc.json'))
for (const requiredIgnore of ['**/.next/**', '**/out/**', '**/.local/**', '**/node_modules/**']) {
  if (!oxlint.ignorePatterns?.includes(requiredIgnore)) {
    throw new Error(`.oxlintrc.json ignorePatterns must include ${requiredIgnore}`)
  }
}

console.log('Agent configuration is valid')
