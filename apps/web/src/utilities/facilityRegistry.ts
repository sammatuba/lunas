import { readFile } from 'node:fs/promises'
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
  /** Earliest receipt for the combined registry. Individual records use their own source. */
  retrievedAt: string | null
  capturedAtBySource: ReadonlyMap<string, string>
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

/** One contributing source with a public reuse note. */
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

/**
 * The committed artifacts, like registrySummary and postbuild, so pages and
 * search never come from different data builds.
 */
function resolveArtifactsDir(explicitDir?: string): string {
  return (
    explicitDir || process.env.MAP_ARTIFACTS_DIR || path.join(process.cwd(), 'deployed-artifacts')
  )
}

async function readArtifact(artifactsDir: string, name: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path.join(artifactsDir, name), 'utf8')) as unknown
  } catch {
    return null
  }
}

function manifestTimestamps(raw: unknown): Omit<FacilityRegistry, 'facilities'> {
  const manifest = ManifestSchema.safeParse(raw).data
  const capturedAtBySource = new Map<string, string>()
  for (const [id, receipt] of Object.entries(manifest?.sourceReceipt ?? {})) {
    const captured = isoInstantOrNull(receipt.retrievedAt)
    if (captured) capturedAtBySource.set(id, captured)
  }
  const dates = [...capturedAtBySource.values()].sort((a, b) => Date.parse(a) - Date.parse(b))
  return {
    builtAt: isoInstantOrNull(manifest?.builtAt),
    retrievedAt: dates[0] ?? null,
    capturedAtBySource,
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
  const artifactsDir = resolveArtifactsDir(options.artifactsDir)
  const cached = registryCache.get(artifactsDir)
  if (cached) {
    return cached
  }
  let [rawHospitals, manifest] = await Promise.all([
    readArtifact(artifactsDir, 'facilities.json'),
    readArtifact(artifactsDir, 'manifest.json'),
  ])
  if (rawHospitals === null) {
    // Filesystem artifacts unavailable (Cloudflare workerd): serve the
    // committed, bundle-inlined registry snapshot instead. Triggered by the
    // data file alone so test fixtures with partial manifests keep working.
    rawHospitals = facilitiesBundled as unknown
    manifest = manifestBundled
  }

  const rows = Array.isArray(rawHospitals) ? rawHospitals : []
  const { facilities, invalidRows } = parseFacilityRows(rows)

  if (invalidRows > 0) {
    console.warn(
      `Facility registry skipped ${invalidRows} artifact row(s) that violate the published facility contract.`,
    )
  }

  const registry: FacilityRegistry = {
    ...manifestTimestamps(manifest),
    facilities,
  }
  registryCache.set(artifactsDir, registry)
  return registry
}

/**
 * Full provenance for the /about page: every contributing source with its
 * receipt facts. A legacy internal label alone cannot establish reuse terms.
 */
export async function loadRegistryProvenance(
  options: { artifactsDir?: string } = {},
): Promise<RegistryProvenance> {
  const artifactsDir = resolveArtifactsDir(options.artifactsDir)
  const parsed = ManifestSchema.safeParse(
    (await readArtifact(artifactsDir, 'manifest.json')) ?? manifestBundled,
  )
  if (!parsed.success) {
    return { builtAt: null, rowCounts: null, sources: [] }
  }
  const sources: RegistrySource[] = Object.entries(parsed.data.sourceReceipt ?? {}).map(
    ([sourceId, receipt]) => ({
      license:
        receipt.license === 'Public domain - DOH NHFR'
          ? 'Check reuse terms with the Department of Health.'
          : (receipt.license ?? null),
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
