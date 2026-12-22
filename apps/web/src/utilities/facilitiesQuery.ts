/**
 * The client-side query engine (intent Amendment 4): DuckDB-WASM querying
 * the committed facilities.parquet in memory, returning Apache Arrow tables
 * that convert to plain rows without an intermediate JSON layer.
 *
 * Boot sequence, all lazily after first intent (search / filter / near me)
 * — and pre-warmed at browser idle from the landing so the first real
 * interaction is instant:
 *   1. dynamic-import @duckdb/duckdb-wasm (never in the initial JS bundle)
 *   2. fetch the engine .wasm SPLIT PARTS (Cloudflare caps a single static
 *      asset at 25 MiB; the MVP engine is ~39 MB) and concatenate them
 *   3. instantiate DuckDB from the buffer, then fetch the full parquet
 *      (1.4 MB) once and register it as an in-memory file buffer — after
 *      which every query is a local columnar scan, fully offline-capable
 *      once the service worker has cached both artifacts.
 *
 * The visitor's coordinates, when shared, are only ever bound as SQL
 * parameters inside their own browser — they are never sent anywhere.
 */
import { misspelledRegionsFor, resolveRegion } from './regions'

const WASM_PART_URLS = ['/duckdb/duckdb.wasm.part0', '/duckdb/duckdb.wasm.part1']
const WORKER_URL = '/duckdb/duckdb.worker.js'
const PARQUET_URL = '/data/facilities.parquet'
const PARQUET_NAME = 'facilities.parquet'

/** The structural facility row the discovery UI consumes. */
export interface FacilityRow {
  facilityId: string
  name: string
  facilityType: string
  ownership: string
  region: string
  province: string
  cityMunicipality: string
  barangay: string
  address: string
  latitude: number | null
  longitude: number | null
  coordinatePrecision: string
  phone: string
  email: string
  website: string
  serviceCapability: string | null
  bedCapacity: number | null
  categoriesResolved: string
  accreditationExpiries: string | null
  distanceKm?: number
}

/** Result ordering for the search path (ported from the retired dhf sort
 * selector). Near-me always ranks by distance — ordering there is the point. */
export type SortOption = 'name-asc' | 'name-desc' | 'beds-desc'

export interface SearchParams {
  query?: string
  /** One specific category slug. */
  category?: string | null
  /** Any-of category slugs (a category group); rows matching one qualify. */
  categoryAny?: string[] | null
  /** Canonical region slug, or any recorded spelling of the region. */
  region?: string | null
  province?: string | null
  serviceCapability?: string | null
  /** Recorded ownership ('Government' / 'Private'); '~unrecorded' matches
   * rows whose registry record carries no ownership (e.g. NHFR hospitals). */
  ownership?: string | null
  sort?: SortOption
  limit?: number
  offset?: number
}

export interface SearchResultPage {
  rows: FacilityRow[]
  total: number
}

export interface NearbyParams {
  latitude: number
  longitude: number
  /** 0 = no radius cap; rank everything with coordinates. */
  radiusKm?: number
  limit?: number
  /** Active filters narrow the near-me ranking (defaults: no narrowing). */
  query?: string
  category?: string | null
  categoryAny?: string[] | null
  region?: string | null
  province?: string | null
  serviceCapability?: string | null
  ownership?: string | null
}

export type EngineStage = 'idle' | 'engine' | 'data' | 'ready' | 'error'

export interface EngineState {
  stage: EngineStage
  error?: string
}

type Listener = (state: EngineState) => void

let enginePromise: Promise<Engine> | null = null
let engineState: EngineState = { stage: 'idle' }
const listeners = new Set<Listener>()

function setState(stage: EngineStage, error?: string): void {
  engineState = { stage, error }
  for (const listener of listeners) {
    listener(engineState)
  }
}

/** Subscribe to engine boot progress; returns the unsubscribe function. */
export function onEngineState(listener: Listener): () => void {
  listeners.add(listener)
  listener(engineState)
  return () => {
    listeners.delete(listener)
  }
}

/** Current boot stage without subscribing (for one-shot reads). */
export function engineStage(): EngineStage {
  return engineState.stage
}

/** Kick off boot at browser idle; safe to call repeatedly. */
export function warmEngine(): void {
  if (enginePromise !== null || typeof window === 'undefined') {
    return
  }
  void getEngine().catch(() => {
    /* boot errors surface through onEngineState */
  })
}

interface MinimalAsyncDuckDB {
  connect(): Promise<MinimalConnection>
  instantiate(mainModule: unknown, pthreadWorker?: string | null): Promise<void>
  registerFileBuffer(name: string, buffer: Uint8Array): Promise<void>
  terminate(): Promise<void>
}

interface MinimalConnection {
  query<T>(sql: string, params?: unknown[]): Promise<T>
  close(): Promise<void>
}

interface MinimalDuckDbModule {
  AsyncDuckDB: new (logger: unknown, worker: Worker) => MinimalAsyncDuckDB
  ConsoleLogger: new (level?: number) => unknown
  LogLevel: { WARNING: number }
}

interface Engine {
  db: MinimalAsyncDuckDB
  connection: MinimalConnection
}

async function bootEngine(): Promise<Engine> {
  setState('engine')
  const duckdb = (await import('@duckdb/duckdb-wasm')) as unknown as MinimalDuckDbModule

  const parts = await Promise.all(
    WASM_PART_URLS.map(async (url) => {
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(`engine part ${url} failed: HTTP ${response.status}`)
      }
      return new Uint8Array(await response.arrayBuffer())
    }),
  )
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const wasm = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    wasm.set(part, offset)
    offset += part.length
  }

  const worker = new Worker(WORKER_URL)
  const db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING), worker)
  // The worker instantiates by FETCHING its main-module argument (it builds
  // Request(mainModuleURL)), so hand it a same-origin blob URL of the
  // reassembled engine — never the raw bytes (a Uint8Array would be
  // stringified into a garbage URL).
  const wasmBlobUrl = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }))
  try {
    await db.instantiate(wasmBlobUrl)
  } finally {
    URL.revokeObjectURL(wasmBlobUrl)
  }
  wasm.fill(0)

  setState('data')
  const parquetResponse = await fetch(PARQUET_URL)
  if (!parquetResponse.ok) {
    throw new Error(`registry data failed: HTTP ${parquetResponse.status}`)
  }
  const parquetBytes = new Uint8Array(await parquetResponse.arrayBuffer())
  await db.registerFileBuffer(PARQUET_NAME, parquetBytes)

  const connection = await db.connect()
  // A returning visitor's service worker can serve the previous release's file
  // once; naming the newer column here leaves it null instead of failing.
  await connection.query(`
    CREATE VIEW registry AS SELECT * FROM read_parquet('${PARQUET_NAME}')
    UNION ALL BY NAME SELECT NULL::VARCHAR AS secondaryProvince WHERE false
  `)
  setState('ready')
  return { db, connection }
}

function getEngine(): Promise<Engine> {
  if (enginePromise === null) {
    enginePromise = bootEngine().catch((error: unknown) => {
      enginePromise = null
      const message = error instanceof Error ? error.message : String(error)
      setState('error', message)
      throw error
    })
  }
  return enginePromise
}

// ---- SQL helpers -----------------------------------------------------------

/**
 * SQL string literal (single-quoted, ''-escaped). DuckDB reads double quotes
 * as identifiers — JSON.stringify would turn every literal into a missing
 * column binder error.
 */
function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

function likeEscape(value: string): string {
  return value.replace(/[%_\\]/g, (char) => `\\${char}`)
}

function categoryMatchSql(slug: string): string {
  return `('|' || categoriesResolved || '|') LIKE ${sqlString(`%|${likeEscape(slug)}|%`)} ESCAPE '\\'`
}

/** Matches every recorded spelling of a region, so a filter count always
 * equals the region hub count even where the registry misspells the name. */
function regionMatchSql(value: string): string {
  const recorded = resolveRegion(value)?.recordedValues ?? [value]
  return recorded.length === 1
    ? `region = ${sqlString(recorded[0])}`
    : `region IN (${recorded.map(sqlString).join(', ')})`
}

/** Multi-word AND search over the precomputed lowercase searchText column. */
function searchSql(query: string): string {
  const words = query
    .trim()
    .split(/\s+/)
    .slice(0, 8)
    .filter((word) => word.length > 0)
  return words
    .map((word) => {
      const match = `searchText LIKE ${sqlString(`%${likeEscape(word.toLowerCase())}%`)} ESCAPE '\\'`
      const regions = misspelledRegionsFor(word)
      return regions.length === 0
        ? match
        : `(${match} OR region IN (${regions.map(sqlString).join(', ')}))`
    })
    .join(' AND ')
}

/** The WHERE conditions shared by the search and near-me paths, so both
 * surfaces always honor exactly the same filter semantics. Exported for the
 * deterministic query-construction tests (no engine boot needed). */
export function filterConditions(params: {
  query?: string
  category?: string | null
  categoryAny?: string[] | null
  region?: string | null
  province?: string | null
  serviceCapability?: string | null
  ownership?: string | null
}): string[] {
  const conditions: string[] = []
  const search = params.query?.trim() ? searchSql(params.query) : ''
  if (search) {
    conditions.push(`(${search})`)
  }
  if (params.category) {
    conditions.push(categoryMatchSql(params.category))
  }
  const anyOf = (params.categoryAny ?? []).filter((slug) => slug.length > 0)
  if (anyOf.length > 0) {
    conditions.push(`(${anyOf.map(categoryMatchSql).join(' OR ')})`)
  }
  if (params.region) {
    conditions.push(regionMatchSql(params.region))
  }
  if (params.province) {
    // DOH and PhilHealth name some places differently ("CEBU" vs "CEBU CITY").
    const province = sqlString(params.province)
    conditions.push(`(province = ${province} OR secondaryProvince = ${province})`)
  }
  if (params.serviceCapability === '~unrecorded') {
    conditions.push('serviceCapability IS NULL')
  } else if (params.serviceCapability) {
    conditions.push(`serviceCapability = ${sqlString(params.serviceCapability)}`)
  }
  // NHFR records no hospital ownership; hospitals PhilHealth also lists get it
  // from there, and '~unrecorded' keeps the remaining rows
  // reachable instead of silently dropping them from every ownership view.
  if (params.ownership === '~unrecorded') {
    conditions.push('ownership IS NULL')
  } else if (params.ownership) {
    conditions.push(`ownership = ${sqlString(params.ownership)}`)
  }
  return conditions
}

const SORT_CLAUSES: Record<SortOption, string> = {
  'name-asc': 'name ASC, facilityId ASC',
  'name-desc': 'name DESC, facilityId DESC',
  // Unrecorded bed capacity never outranks a recorded one; ties fall back
  // to the stable name order (same tie-break as the retired dhf selector).
  'beds-desc': 'bedCapacity DESC NULLS LAST, name ASC, facilityId ASC',
}

/** The ORDER BY expression for a sort option; unknown values fall back to
 * the default name ordering. Exported for the query-construction tests. */
export function sortClause(sort?: SortOption): string {
  return SORT_CLAUSES[sort ?? 'name-asc'] ?? SORT_CLAUSES['name-asc']
}

const ROW_FIELDS = [
  'facilityId',
  'name',
  'facilityType',
  'ownership',
  'region',
  'province',
  'cityMunicipality',
  'barangay',
  'address',
  'latitude',
  'longitude',
  'coordinatePrecision',
  'phone',
  'email',
  'website',
  'serviceCapability',
  'bedCapacity',
  'categoriesResolved',
  'accreditationExpiries',
] as const

const HAVERSINE_SQL = (lat: number, lng: number) => `
  6371 * 2 * asin(sqrt(
    pow(sin(radians(latitude - ${lat}) / 2), 2)
    + cos(radians(${lat})) * cos(radians(latitude))
      * pow(sin(radians(longitude - ${lng}) / 2), 2)
  ))
`

interface ArrowLikeTable {
  toArray(): Array<Record<string, unknown> & { toJSON?: () => Record<string, unknown> }>
  numRows: number
}

function rowsFromArrow(table: ArrowLikeTable): FacilityRow[] {
  return table.toArray().map((proxy) => {
    const record = typeof proxy.toJSON === 'function' ? proxy.toJSON() : proxy
    const row: Record<string, unknown> = {}
    for (const field of ROW_FIELDS) {
      const value = record[field]
      row[field] = typeof value === 'bigint' ? Number(value) : value
    }
    if (record.distanceKm !== undefined && record.distanceKm !== null) {
      row.distanceKm = Number(record.distanceKm)
    }
    return row as unknown as FacilityRow
  })
}

// ---- Public queries --------------------------------------------------------

export async function searchFacilities(params: SearchParams): Promise<SearchResultPage> {
  const { connection } = await getEngine()
  const conditions = filterConditions(params)
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  const limit = Math.min(Math.max(params.limit ?? 24, 1), 240)
  const offset = Math.max(params.offset ?? 0, 0)

  const pageSql = `
    SELECT ${ROW_FIELDS.join(', ')} FROM registry
    ${where}
    ORDER BY ${sortClause(params.sort)}
    LIMIT ${limit} OFFSET ${offset}
  `
  const countSql = `SELECT count(*) FROM registry ${where}`
  const [pageTable, countResult] = await Promise.all([
    connection.query<ArrowLikeTable>(pageSql),
    connection.query<ArrowLikeTable>(countSql),
  ])
  const totalRow = countResult.toArray()[0]?.toJSON?.() ?? {}
  const totalValue = Object.values(totalRow)[0]
  return { rows: rowsFromArrow(pageTable), total: Number(totalValue ?? 0) }
}

export async function nearbyFacilities(params: NearbyParams): Promise<FacilityRow[]> {
  const { connection } = await getEngine()
  const limit = Math.min(Math.max(params.limit ?? 50, 1), 200)
  const radius = params.radiusKm && params.radiusKm > 0 ? params.radiusKm : 5000
  const conditions = ['latitude IS NOT NULL AND longitude IS NOT NULL', ...filterConditions(params)]
  const sql = `
    SELECT ${ROW_FIELDS.join(', ')}, ${HAVERSINE_SQL(params.latitude, params.longitude)} AS distanceKm
    FROM registry
    WHERE ${conditions.join(' AND ')}
      AND distanceKm <= ${radius}
    ORDER BY distanceKm ASC
    LIMIT ${limit}
  `
  const table = await connection.query<ArrowLikeTable>(sql)
  return rowsFromArrow(table)
}

/** Distinct filter values; only queried when the filters panel opens. */
export async function distinctFilterValues(
  column: 'region' | 'province' | 'serviceCapability' | 'ownership',
  scope?: { region?: string | null },
): Promise<string[]> {
  const { connection } = await getEngine()
  const where = scope?.region ? `WHERE ${regionMatchSql(scope.region)}` : ''
  const values = column === 'province' ? 'unnest([province, secondaryProvince])' : column
  const sql = `
    SELECT DISTINCT value FROM (SELECT ${values} AS value FROM registry ${where})
    WHERE length(value) > 0
    ORDER BY value ASC
  `
  const table = await connection.query<ArrowLikeTable>(sql)
  return table
    .toArray()
    .map((proxy) => {
      const record = proxy.toJSON ? proxy.toJSON() : proxy
      const value = Object.values(record)[0]
      // The DISTINCT columns are all VARCHAR; anything else is not a value.
      return typeof value === 'string' ? value : ''
    })
    .filter((value) => value.length > 0)
}

/** One facility by id (client-side deep link hydration). */
export async function facilityById(facilityId: string): Promise<FacilityRow | null> {
  const { connection } = await getEngine()
  const sql = `SELECT ${ROW_FIELDS.join(', ')} FROM registry WHERE facilityId = ${sqlString(facilityId)}`
  const table = await connection.query<ArrowLikeTable>(sql)
  const rows = rowsFromArrow(table)
  return rows[0] ?? null
}
