import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import type { HospitalFacility } from '@lunas/contracts'
import { z } from 'zod'
// Bundled registry fallback: workerd (Cloudflare) cannot read the container
// filesystem, so the committed artifacts are imported at build time. The
// data lane rebuilds these files and both deploy lanes rebuild the app, so
// bundle and disk stay identical.
import facilitiesBundled from '../../deployed-artifacts/facilities.json'
import manifestBundled from '../../deployed-artifacts/manifest.json'
import { isoInstantOrNull, parseFacilityRows } from './registryRecord'

export interface FacilityRegistry {
  facilities: HospitalFacility[]
  builtAt: string | null
  /** ISO timestamp the NHFR source was captured, from the manifest source receipt. */
  retrievedAt: string | null
}

// Only the manifest fields this app reads are declared; looseObject keeps the
// rest so unrelated manifest evolution never breaks rendering.
const SourceReceiptSchema = z.looseObject({
  retrievedAt: z.iso.datetime({ offset: true }).nullish(),
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullish(),
  sourceUrl: z.string().nullish(),
  license: z.string().nullish(),
  notes: z.string().nullish(),
})

const ManifestSchema = z.looseObject({
  builtAt: z.iso.datetime({ offset: true }).nullish(),
  sourceReceipt: z.record(z.string(), SourceReceiptSchema).nullish(),
  rowCounts: z
    .object({
      input: z.number(),
      published: z.number(),
      unmapped: z.number().nullish(),
      rejected: z.number().nullish(),
      equivalentDuplicates: z.number().nullish(),
      merged: z.number().nullish(),
    })
    .nullish(),
})

/** One contributing source, as recorded in the artifact manifest. */
export interface RegistrySource {
  sourceId: string
  sourceUrl: string | null
  license: string | null
  notes: string | null
  sha256: string | null
  retrievedAt: string | null
}

export interface RegistryRowCounts {
  input: number
  published: number
  unmapped?: number | null
  rejected?: number | null
  equivalentDuplicates?: number | null
  merged?: number | null
}

export interface RegistryProvenance {
  builtAt: string | null
  rowCounts: RegistryRowCounts | null
  sources: RegistrySource[]
}

async function resolveArtifactsDir(explicitDir?: string): Promise<string | null> {
  if (explicitDir !== undefined && explicitDir.length > 0) {
    return explicitDir
  }
  // Same env contract as the /api/map-artifacts route (the Cloud Run image
  // sets /app/deployed-artifacts); falls through to the repo walk and then
  // the bundled snapshot.
  const envDir = process.env.MAP_ARTIFACTS_DIR
  if (envDir !== undefined && envDir.length > 0) {
    return envDir
  }
  let directory = process.cwd()
  for (;;) {
    const candidate = path.join(directory, '.local', 'artifacts-lunas')
    try {
      if ((await stat(candidate)).isDirectory()) {
        return candidate
      }
    } catch {
      // Keep walking up toward the repository root.
    }
    const parent = path.dirname(directory)
    if (parent === directory) {
      return null
    }
    directory = parent
  }
}

async function readArtifact(artifactsDir: string | null, name: string): Promise<unknown> {
  if (artifactsDir === null) {
    return null
  }
  try {
    return JSON.parse(await readFile(path.join(artifactsDir, name), 'utf8')) as unknown
  } catch {
    return null
  }
}

function loadBundledManifestTimestamps(): { builtAt: string | null; retrievedAt: string | null } {
  const parsed = ManifestSchema.safeParse(manifestBundled)
  if (!parsed.success) {
    return { builtAt: null, retrievedAt: null }
  }
  const retrievedDates = Object.values(parsed.data.sourceReceipt ?? {})
    .map((receipt) => isoInstantOrNull(receipt?.retrievedAt))
    .filter((value): value is string => value !== null)
    .sort()
  return {
    builtAt: isoInstantOrNull(parsed.data.builtAt),
    retrievedAt: retrievedDates[0] ?? null,
  }
}

async function loadManifestTimestamps(
  artifactsDir: string | null,
): Promise<{ builtAt: string | null; retrievedAt: string | null }> {
  const parsed = ManifestSchema.safeParse(await readArtifact(artifactsDir, 'manifest.json'))
  if (!parsed.success) {
    return { builtAt: null, retrievedAt: null }
  }
  // The combined registry unions several receipted captures. The registry-level
  // capture date is the earliest receipt so no source is described as fresher
  // than it is; per-source dates render on the provenance page.
  const retrievedDates = Object.values(parsed.data.sourceReceipt ?? {})
    .map((receipt) => isoInstantOrNull(receipt?.retrievedAt))
    .filter((value): value is string => value !== null)
    .sort()
  return {
    builtAt: isoInstantOrNull(parsed.data.builtAt),
    retrievedAt: retrievedDates[0] ?? null,
  }
}

// Registry artifacts are immutable between data-lane rebuilds (a rebuild
// ships with a new deploy), so each server process parses the registry once.
// The static build prerenders all detail pages from this loader;
// without the cache, generateStaticParams + each page render would re-read
// and re-validate ~15 MB.
const registryCache = new Map<string, FacilityRegistry>()

export async function loadFacilityRegistry(
  options: { artifactsDir?: string } = {},
): Promise<FacilityRegistry> {
  const artifactsDir = await resolveArtifactsDir(options.artifactsDir)
  const cacheKey = artifactsDir ?? 'bundled'
  const cached = registryCache.get(cacheKey)
  if (cached) {
    return cached
  }
  let [rawHospitals, manifest] = await Promise.all([
    readArtifact(artifactsDir, 'facilities.json'),
    loadManifestTimestamps(artifactsDir),
  ])
  if (rawHospitals === null) {
    // Filesystem artifacts unavailable (Cloudflare workerd): serve the
    // committed, bundle-inlined registry snapshot instead. Triggered by the
    // data file alone so test fixtures with partial manifests keep working.
    rawHospitals = facilitiesBundled as unknown
    manifest = loadBundledManifestTimestamps()
  }

  const rows = Array.isArray(rawHospitals) ? rawHospitals : []
  const { facilities, invalidRows } = parseFacilityRows(rows)

  if (invalidRows > 0) {
    console.warn(
      `Facility registry skipped ${invalidRows} artifact row(s) that violate the published facility contract.`,
    )
  }

  const registry: FacilityRegistry = {
    builtAt: manifest.builtAt,
    facilities,
    retrievedAt: manifest.retrievedAt,
  }
  registryCache.set(cacheKey, registry)
  return registry
}

/**
 * Full provenance for the /about page: every contributing source with its
 * receipt facts, straight from the artifact manifest — no source knowledge is
 * hardcoded in the app, so a data refresh that adds or removes sources is
 * reflected automatically.
 */
export async function loadRegistryProvenance(
  options: { artifactsDir?: string } = {},
): Promise<RegistryProvenance> {
  const artifactsDir = await resolveArtifactsDir(options.artifactsDir)
  const parsed = ManifestSchema.safeParse(
    (await readArtifact(artifactsDir, 'manifest.json')) ?? manifestBundled,
  )
  if (!parsed.success) {
    return { builtAt: null, rowCounts: null, sources: [] }
  }
  const sources: RegistrySource[] = Object.entries(parsed.data.sourceReceipt ?? {}).map(
    ([sourceId, receipt]) => ({
      license: typeof receipt.license === 'string' ? receipt.license : null,
      notes: typeof receipt.notes === 'string' ? receipt.notes : null,
      retrievedAt: isoInstantOrNull(receipt.retrievedAt),
      sha256: typeof receipt.sha256 === 'string' ? receipt.sha256 : null,
      sourceId,
      sourceUrl: typeof receipt.sourceUrl === 'string' ? receipt.sourceUrl : null,
    }),
  )
  sources.sort((a, b) => a.sourceId.localeCompare(b.sourceId))
  return {
    builtAt: isoInstantOrNull(parsed.data.builtAt),
    rowCounts: parsed.data.rowCounts ?? null,
    sources,
  }
}
