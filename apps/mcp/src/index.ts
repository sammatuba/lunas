// Lunas Remote MCP Server (Cloudflare Workers + D1).
//
// Implements the Model Context Protocol Streamable HTTP transport
// (JSON-RPC 2.0 over POST /mcp) with zero runtime dependencies, backed by
// Cloudflare D1 seeded from receipted DOH NHFR and PhilHealth registry
// artifacts. Every tool is read-only, idempotent, public, and annotated for
// ChatGPT App Directory, Claude Connectors Directory, Gemini Extensions, and
// the Official MCP Registry.
//
// Provenance invariant: served facility fields mirror the official registry
// verbatim — no fabricated hours, coordinates, or current-accreditation
// claims. Every facility result includes its canonical Lunas citation URL.

import {
  buildCategoryUrl,
  buildFacilityUrl,
  buildGoogleMapsUrl,
  buildRegionUrl,
  buildServerCard,
  CANONICAL_REGIONS,
  CATEGORY_GROUPS,
  CATEGORY_SLUGS,
  categoryLabel,
  FACILITY_CATEGORIES,
  misspelledRegionsFor,
  normalizeSiteUrl,
  resolveCanonicalRegion,
  resolveCategorySlugs,
  resolveRegionValues,
} from './catalog'

export interface Env {
  REGISTRY: D1Database
  SITE_URL?: string
  MCP_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

const SUPPORTED_PROTOCOL_VERSIONS = new Set(['2024-11-05', '2025-03-26', '2025-06-18'])
const LATEST_PROTOCOL_VERSION = '2025-06-18'

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=604800',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'access-control-allow-headers': 'content-type, accept, mcp-session-id, mcp-protocol-version',
  'access-control-allow-methods': 'POST, GET, OPTIONS',
  'access-control-expose-headers': 'mcp-session-id, mcp-protocol-version',
}

const SERVER_INSTRUCTIONS =
  'Lunas queries official Philippine DOH National Health Facility Registry (NHFR) and PhilHealth accredited-facility records verbatim. ' +
  'Where both record the same facility, its fields hold the DOH values and secondaryRecord holds what PhilHealth lists; secondaryRecord.filledFields names the fields DOH leaves blank and PhilHealth supplies. Mention it when the two disagree. ' +
  'accreditationExpiries holds the validity dates PhilHealth recorded; when one has passed, say it may have been renewed since this snapshot. ' +
  'Always cite the canonical facilityUrl (https://lunas.sammatuba.com/facilities/{facilityId}) when referencing a facility. ' +
  'Never invent operating hours, coordinates, or current accreditation guarantees beyond the captured snapshot; remind users to confirm details directly with the facility. ' +
  'Call list_categories to inspect valid category slugs, and pass common region names (e.g. NCR, Metro Manila, CALABARZON, Central Visayas, Davao) — Lunas normalizes regional aliases automatically.'

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  })
}

function jsonRpcResult(id: unknown, result: unknown, protocolVersion?: string): Response {
  return jsonResponse(
    { jsonrpc: '2.0', id, result },
    200,
    protocolVersion ? { 'mcp-protocol-version': protocolVersion } : {},
  )
}

function jsonRpcError(id: unknown, code: number, message: string): Response {
  return jsonResponse({ jsonrpc: '2.0', id, error: { code, message } }, 200)
}

function toolResult(id: unknown, payload: unknown, isError = false): Response {
  return jsonRpcResult(id, {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent:
      !isError && typeof payload === 'object' && payload !== null ? payload : undefined,
    isError,
  })
}

const FACILITY_FIELDS = [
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
  'categories',
  'sourceUrl',
  'secondaryRecord',
] as const

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

export const TOOLS = [
  {
    name: 'search_facilities',
    title: 'Search Philippine Health Facilities',
    description:
      'Search 15,100+ official Philippine health facilities (DOH NHFR hospitals, animal bite treatment centers, and 26 PhilHealth-listed care categories). Supports multi-word free text plus optional filters for category, region (aliases like NCR, Metro Manila, CALABARZON, Cebu/Region 7 supported), province, city/municipality, ownership, and hospital service capability. Returns registry records with canonical Lunas citation URLs.',
    annotations: {
      title: 'Search Philippine Health Facilities',
      ...READ_ONLY_ANNOTATIONS,
    },
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Free-text search over facility name, address, city, province, and type',
        },
        category: {
          type: 'string',
          enum: [...CATEGORY_SLUGS],
          description:
            'Care category slug (e.g. hospital, animal-bite, dialysis, maternity, tb-dots, yakap, gamot). Call list_categories for full labels and counts.',
        },
        region: {
          type: 'string',
          description:
            'Philippine region name, number, or alias (e.g. "NCR", "Metro Manila", "CALABARZON", "Region 7", "Davao")',
        },
        province: {
          type: 'string',
          description:
            'Province or independent city name (case-insensitive, e.g. "Cebu", "Laguna")',
        },
        cityMunicipality: {
          type: 'string',
          description:
            'City or municipality name (case-insensitive, e.g. "Quezon City", "Makati", "Cebu City")',
        },
        ownership: {
          type: 'string',
          enum: ['Government', 'Private'],
          description: 'Recorded facility ownership',
        },
        serviceCapability: {
          type: 'string',
          description:
            'Recorded hospital level or service capability (e.g. "Level 1", "Level 2", "Level 3", "Infirmary")',
        },
        limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
        offset: { type: 'integer', minimum: 0, maximum: 100, default: 0 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_facility',
    title: 'Get Health Facility Record',
    description:
      'Fetch the complete registry record for one Philippine health facility by its facilityId (a DOH NHFR code, or a PhilHealth-derived ID for facilities only PhilHealth records), including what PhilHealth lists in secondaryRecord when both sources record it, its canonical Lunas URL and Google Maps directions link when coordinates are recorded.',
    annotations: {
      title: 'Get Health Facility Record',
      ...READ_ONLY_ANNOTATIONS,
    },
    inputSchema: {
      type: 'object',
      properties: {
        facilityId: {
          type: 'string',
          minLength: 1,
          description: 'Facility registry identifier (e.g. DOH facility code or PH... stable ID)',
        },
      },
      required: ['facilityId'],
      additionalProperties: false,
    },
  },
  {
    name: 'find_facilities_near',
    title: 'Find Nearest Health Facilities',
    description:
      'Find Philippine health facilities nearest to a latitude/longitude coordinate, ranked by great-circle distance. Only coordinate-bearing DOH NHFR records can match; follow up with search_facilities by cityMunicipality/province to include PhilHealth-only clinics that publish no coordinates.',
    annotations: {
      title: 'Find Nearest Health Facilities',
      ...READ_ONLY_ANNOTATIONS,
    },
    inputSchema: {
      type: 'object',
      properties: {
        latitude: { type: 'number', minimum: 4, maximum: 22 },
        longitude: { type: 'number', minimum: 116, maximum: 127 },
        radiusKm: { type: 'number', minimum: 0.5, maximum: 200, default: 25 },
        category: {
          type: 'string',
          enum: [...CATEGORY_SLUGS],
          description: 'Optional category slug filter (e.g. hospital, animal-bite)',
        },
        ownership: {
          type: 'string',
          enum: ['Government', 'Private'],
        },
        limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
      },
      required: ['latitude', 'longitude'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_categories',
    title: 'List Care Categories',
    description:
      'List all 7 care groups and 26 valid category slugs in Lunas with live facility counts and canonical category directory URLs. Use this to map a user need to exact category slugs before calling search_facilities.',
    annotations: {
      title: 'List Care Categories',
      ...READ_ONLY_ANNOTATIONS,
    },
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'registry_summary',
    title: 'Get Registry Summary & Provenance',
    description:
      'Return Lunas registry totals, coordinate coverage, per-category counts, canonical Philippine region counts with directory URLs, artifact build timestamp, and contributing official DOH/PhilHealth source receipts.',
    annotations: {
      title: 'Get Registry Summary & Provenance',
      ...READ_ONLY_ANNOTATIONS,
    },
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
] as const

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`)
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = Math.PI / 180
  const dLat = (lat2 - lat1) * toRad
  const dLng = (lng2 - lng1) * toRad
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(a))
}

function enrichFacilityRow(row: Record<string, unknown>, siteUrl: string): Record<string, unknown> {
  const facilityId = typeof row.facilityId === 'string' ? row.facilityId : ''
  const categoryList = resolveCategorySlugs(
    typeof row.categories === 'string' ? row.categories : null,
    typeof row.facilityType === 'string' ? row.facilityType : null,
  )
  const latitude = typeof row.latitude === 'number' ? row.latitude : null
  const longitude = typeof row.longitude === 'number' ? row.longitude : null
  return {
    ...row,
    secondaryRecord:
      typeof row.secondaryRecord === 'string' ? JSON.parse(row.secondaryRecord) : null,
    categoryList,
    categoryLabels: categoryList.map((slug) => categoryLabel(slug)),
    facilityUrl: buildFacilityUrl(siteUrl, facilityId),
    googleMapsUrl: buildGoogleMapsUrl(latitude, longitude),
  }
}

/** A value PhilHealth records for a facility whose own columns follow DOH. */
function secondarySql(field: 'address' | 'cityMunicipality' | 'province'): string {
  return `COALESCE(json_extract(secondaryRecord, '$.${field}'), '')`
}

/** Lowercase with "ñ" as "n" (the only accented letter recorded), so
 * "Paranaque" finds "PARAÑAQUE". SQLite's lower() leaves "Ñ" alone. */
function foldSql(expression: string): string {
  return `replace(replace(lower(${expression}), 'Ñ', 'n'), 'ñ', 'n')`
}

/** The LIKE pattern for text anywhere in a `foldSql` value. */
function containsPattern(text: string): string {
  const folded = text.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  return `%${escapeLike(folded)}%`
}

function categoryMatchSql(column: string): string {
  return `('|' || COALESCE(${column}, '') || '|') LIKE ? ESCAPE '\\'`
}

function pushCategoryFilter(where: string[], binds: unknown[], category: string): void {
  if (category === 'hospital') {
    where.push(`(${categoryMatchSql('categories')} OR lower(trim(facilityType)) = 'hospital')`)
    binds.push(`%|${escapeLike(category)}|%`)
  } else if (category === 'animal-bite') {
    where.push(
      `(${categoryMatchSql('categories')} OR lower(trim(facilityType)) = 'animal bite treatment center')`,
    )
    binds.push(`%|${escapeLike(category)}|%`)
  } else {
    where.push(categoryMatchSql('categories'))
    binds.push(`%|${escapeLike(category)}|%`)
  }
}

async function runTool(
  env: Env,
  rpcId: unknown,
  name: string,
  args: Record<string, unknown>,
): Promise<Response> {
  const siteUrl = normalizeSiteUrl(env.SITE_URL)
  const provenanceUrl = `${siteUrl}/about`

  switch (name) {
    case 'search_facilities': {
      const where: string[] = []
      const binds: unknown[] = []

      const query = typeof args.query === 'string' ? args.query.trim() : ''
      if (query) {
        for (const token of query.split(/\s+/).slice(0, 8)) {
          const match = `${foldSql(`name || ' ' || cityMunicipality || ' ' || province || ' ' || region || ' ' || address || ' ' || facilityType || ' ' || COALESCE(categories, '') || ' ' || ${secondarySql('cityMunicipality')} || ' ' || ${secondarySql('province')} || ' ' || ${secondarySql('address')}`)} LIKE ? ESCAPE '\\'`
          const regions = misspelledRegionsFor(token)
          where.push(
            regions.length === 0
              ? match
              : `(${match} OR region IN (${regions.map(() => '?').join(', ')}))`,
          )
          binds.push(containsPattern(token), ...regions)
        }
      }

      if (typeof args.region === 'string' && args.region.trim()) {
        const resolved = resolveRegionValues(args.region)
        if (resolved && resolved.length > 0) {
          where.push(`region IN (${resolved.map(() => '?').join(', ')})`)
          binds.push(...resolved)
        } else {
          where.push("lower(region) LIKE ? ESCAPE '\\'")
          binds.push(`%${escapeLike(args.region.trim().toLowerCase())}%`)
        }
      }

      if (typeof args.province === 'string' && args.province.trim()) {
        const term = containsPattern(args.province)
        where.push(
          `(${foldSql('province')} LIKE ? ESCAPE '\\' OR ${foldSql('cityMunicipality')} LIKE ? ESCAPE '\\' OR ${foldSql(secondarySql('province'))} LIKE ? ESCAPE '\\')`,
        )
        binds.push(term, term, term)
      }

      if (typeof args.cityMunicipality === 'string' && args.cityMunicipality.trim()) {
        const term = containsPattern(args.cityMunicipality)
        where.push(
          `(${foldSql('cityMunicipality')} LIKE ? ESCAPE '\\' OR ${foldSql('province')} LIKE ? ESCAPE '\\')`,
        )
        binds.push(term, term)
      }

      if (typeof args.ownership === 'string' && args.ownership.trim()) {
        where.push('lower(ownership) = ?')
        binds.push(args.ownership.trim().toLowerCase())
      }

      if (typeof args.serviceCapability === 'string' && args.serviceCapability.trim()) {
        where.push("lower(COALESCE(serviceCapability, '')) LIKE ? ESCAPE '\\'")
        binds.push(`%${escapeLike(args.serviceCapability.trim().toLowerCase())}%`)
      }

      if (typeof args.category === 'string' && args.category.trim()) {
        pushCategoryFilter(where, binds, args.category.trim().toLowerCase())
      }

      const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
      const limit = Math.min(Math.max(Math.floor(Number(args.limit ?? 10) || 10), 1), 20)
      const offset = Number(args.offset ?? 0)
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100) {
        return toolResult(rpcId, { error: 'Narrow the search by category, name or place.' }, true)
      }

      const [countResult, rowsResult] = await Promise.all([
        env.REGISTRY.prepare(`SELECT COUNT(*) AS total FROM facilities ${clause}`)
          .bind(...binds)
          .first<{ total: number }>(),
        env.REGISTRY.prepare(
          `SELECT ${FACILITY_FIELDS.join(', ')} FROM facilities ${clause} ORDER BY name ASC, facilityId ASC LIMIT ? OFFSET ?`,
        )
          .bind(...binds, limit, offset)
          .all<Record<string, unknown>>(),
      ])

      return toolResult(rpcId, {
        total: countResult?.total ?? 0,
        offset,
        limit,
        citation: {
          source: 'Lunas — Official DOH NHFR & PhilHealth Registry',
          siteUrl,
          provenanceUrl,
        },
        facilities: (rowsResult.results ?? []).map((row) => enrichFacilityRow(row, siteUrl)),
      })
    }

    case 'get_facility': {
      const facilityId = typeof args.facilityId === 'string' ? args.facilityId.trim() : ''
      if (!facilityId) {
        return toolResult(rpcId, { error: 'facilityId is required' }, true)
      }
      const row = await env.REGISTRY.prepare(
        `SELECT ${FACILITY_FIELDS.join(', ')} FROM facilities WHERE facilityId = ?`,
      )
        .bind(facilityId)
        .first<Record<string, unknown>>()
      if (!row) {
        return toolResult(rpcId, { error: `No facility recorded with id ${facilityId}` }, true)
      }
      return toolResult(rpcId, {
        ...enrichFacilityRow(row, siteUrl),
        provenanceUrl,
      })
    }

    case 'find_facilities_near': {
      const latitude = Number(args.latitude)
      const longitude = Number(args.longitude)
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return toolResult(rpcId, { error: 'latitude and longitude are required numbers' }, true)
      }
      if (latitude < 4 || latitude > 22 || longitude < 116 || longitude > 127) {
        return toolResult(
          rpcId,
          { error: 'Coordinates must fall within Philippine bounds (lat 4..22, lng 116..127)' },
          true,
        )
      }
      const radiusKm = Math.min(Math.max(Number(args.radiusKm ?? 25) || 25, 0.5), 200)
      const limit = Math.min(Math.max(Math.floor(Number(args.limit ?? 10) || 10), 1), 20)
      const latDelta = radiusKm / 111
      const lngDelta = radiusKm / Math.max(111 * Math.cos((latitude * Math.PI) / 180), 1)
      const where: string[] = [
        'latitude IS NOT NULL',
        'longitude IS NOT NULL',
        'latitude BETWEEN ? AND ?',
        'longitude BETWEEN ? AND ?',
      ]
      const binds: unknown[] = [
        latitude - latDelta,
        latitude + latDelta,
        longitude - lngDelta,
        longitude + lngDelta,
      ]
      if (typeof args.category === 'string' && args.category.trim()) {
        pushCategoryFilter(where, binds, args.category.trim().toLowerCase())
      }
      if (typeof args.ownership === 'string' && args.ownership.trim()) {
        where.push('lower(ownership) = ?')
        binds.push(args.ownership.trim().toLowerCase())
      }
      const candidates = await env.REGISTRY.prepare(
        `SELECT ${FACILITY_FIELDS.join(', ')} FROM facilities WHERE ${where.join(' AND ')}`,
      )
        .bind(...binds)
        .all<Record<string, unknown>>()
      const ranked = (candidates.results ?? [])
        .map((row) => ({
          row,
          distanceKm: haversineKm(latitude, longitude, Number(row.latitude), Number(row.longitude)),
        }))
        .filter((entry) => entry.distanceKm <= radiusKm)
        .sort((a, b) => a.distanceKm - b.distanceKm)
        .slice(0, limit)
      return toolResult(rpcId, {
        origin: { latitude, longitude },
        radiusKm,
        matches: ranked.length,
        note: 'Distance queries match coordinate-bearing DOH NHFR facilities only. Run search_facilities with cityMunicipality or province to include PhilHealth-only clinics that publish no coordinates.',
        provenanceUrl,
        facilities: ranked.map((entry) => ({
          ...enrichFacilityRow(entry.row, siteUrl),
          distanceKm: Math.round(entry.distanceKm * 100) / 100,
        })),
      })
    }

    case 'list_categories': {
      const rows = await env.REGISTRY.prepare(
        'SELECT categories, facilityType, COUNT(*) AS count FROM facilities GROUP BY categories, facilityType',
      ).all<{ categories: string | null; facilityType: string; count: number }>()
      const counts = new Map<string, number>()
      for (const row of rows.results ?? []) {
        for (const slug of resolveCategorySlugs(row.categories, row.facilityType)) {
          counts.set(slug, (counts.get(slug) ?? 0) + row.count)
        }
      }
      const groups = CATEGORY_GROUPS.map((group) => ({
        id: group.id,
        label: group.label,
        description: group.description,
        categories: FACILITY_CATEGORIES.filter((c) => c.group === group.id).map((category) => ({
          slug: category.slug,
          label: category.label,
          count: counts.get(category.slug) ?? 0,
          url: buildCategoryUrl(siteUrl, category.slug),
        })),
      }))
      return toolResult(rpcId, {
        totalCategories: FACILITY_CATEGORIES.length,
        groups,
        siteUrl,
      })
    }

    case 'registry_summary': {
      const [totals, categoryRows, regionRows, metaRows] = await Promise.all([
        env.REGISTRY.prepare(
          'SELECT COUNT(*) AS facilities, SUM(latitude IS NOT NULL) AS withCoordinates FROM facilities',
        ).first<{ facilities: number; withCoordinates: number | null }>(),
        env.REGISTRY.prepare(
          'SELECT categories, facilityType, COUNT(*) AS count FROM facilities GROUP BY categories, facilityType',
        ).all<{ categories: string | null; facilityType: string; count: number }>(),
        env.REGISTRY.prepare(
          'SELECT region, COUNT(*) AS count FROM facilities WHERE length(region) > 0 GROUP BY region',
        ).all<{ region: string; count: number }>(),
        env.REGISTRY.prepare('SELECT key, value FROM meta').all<{ key: string; value: string }>(),
      ])

      const categoryCounts: Record<string, number> = {}
      for (const row of categoryRows.results ?? []) {
        for (const slug of resolveCategorySlugs(row.categories, row.facilityType)) {
          categoryCounts[slug] = (categoryCounts[slug] ?? 0) + row.count
        }
      }

      const canonicalRegionCounts = new Map<string, number>()
      for (const row of regionRows.results ?? []) {
        const canonical = resolveCanonicalRegion(row.region)
        const key = canonical ? canonical.slug : row.region
        canonicalRegionCounts.set(key, (canonicalRegionCounts.get(key) ?? 0) + row.count)
      }
      const regions = CANONICAL_REGIONS.map((region) => ({
        slug: region.slug,
        label: region.label,
        count: canonicalRegionCounts.get(region.slug) ?? 0,
        url: buildRegionUrl(siteUrl, region.slug),
      })).filter((region) => region.count > 0)

      const meta = Object.fromEntries((metaRows.results ?? []).map((row) => [row.key, row.value]))
      const sources: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(meta)) {
        if (key.startsWith('source:')) {
          try {
            sources[key.slice('source:'.length)] = JSON.parse(value)
          } catch {
            sources[key.slice('source:'.length)] = value
          }
        }
      }

      return toolResult(rpcId, {
        name: 'Lunas',
        siteUrl,
        provenanceUrl,
        facilities: totals?.facilities ?? 0,
        withCoordinates: totals?.withCoordinates ?? 0,
        categoryCounts,
        regions,
        builtAt: meta.builtAt ?? null,
        sources,
      })
    }

    default:
      return toolResult(rpcId, { error: `Unknown tool: ${name}` }, true)
  }
}

export async function handleRpc(env: Env, message: Record<string, unknown>): Promise<Response> {
  const { id, method, params } = message as {
    id?: unknown
    method?: string
    params?: Record<string, unknown>
  }
  const siteUrl = normalizeSiteUrl(env.SITE_URL)
  switch (method) {
    case 'initialize': {
      const negotiated =
        typeof params?.protocolVersion === 'string' &&
        SUPPORTED_PROTOCOL_VERSIONS.has(params.protocolVersion)
          ? params.protocolVersion
          : LATEST_PROTOCOL_VERSION
      return jsonRpcResult(
        id,
        {
          protocolVersion: negotiated,
          capabilities: { tools: { listChanged: false } },
          serverInfo: {
            name: 'lunas',
            title: 'Lunas — Philippine Health Facility Directory',
            version: '1.0.0',
            websiteUrl: siteUrl,
          },
          instructions: SERVER_INSTRUCTIONS,
        },
        negotiated,
      )
    }
    case 'ping':
      return jsonRpcResult(id, {})
    case 'tools/list':
      return jsonRpcResult(id, { tools: TOOLS })
    case 'tools/call': {
      const name = typeof params?.name === 'string' ? params.name : ''
      const args = (params?.arguments as Record<string, unknown> | undefined) ?? {}
      return runTool(env, id, name, args).catch(() =>
        toolResult(id, { error: 'Directory temporarily unavailable.' }, true),
      )
    }
    default:
      if (id === undefined || id === null) {
        return new Response(null, { status: 202, headers: CORS_HEADERS })
      }
      return jsonRpcError(id, -32601, `Method not supported: ${method}`)
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    const siteUrl = normalizeSiteUrl(env.SITE_URL)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS })
    }

    if (url.pathname === '/health' || url.pathname === '/mcp/health') {
      return jsonResponse({
        status: 'ok',
        service: 'lunas-mcp',
        version: '1.0.0',
        endpoint: `${siteUrl}/mcp`,
      })
    }

    if (url.pathname === '/.well-known/mcp/server-card.json') {
      return jsonResponse(buildServerCard(siteUrl), 200, {
        'cache-control': 'public, max-age=3600',
      })
    }

    const isMcpRoute = url.pathname === '/mcp' || url.pathname === '/'
    if (!isMcpRoute) {
      return new Response('Not found — the Lunas MCP endpoint is /mcp', {
        status: 404,
        headers: CORS_HEADERS,
      })
    }

    if (request.method === 'GET') {
      return new Response('Lunas MCP endpoint accepts POST (Streamable HTTP JSON-RPC) only', {
        status: 405,
        headers: { allow: 'POST, OPTIONS', ...CORS_HEADERS },
      })
    }
    if (request.method !== 'POST') {
      return new Response('Method not allowed', {
        status: 405,
        headers: { allow: 'POST, OPTIONS', ...CORS_HEADERS },
      })
    }

    if (env.MCP_LIMIT) {
      const key = request.headers.get('cf-connecting-ip') ?? 'unknown'
      if (!(await env.MCP_LIMIT.limit({ key })).success) {
        return new Response(null, {
          status: 429,
          headers: { ...CORS_HEADERS, 'retry-after': '60' },
        })
      }
    }
    const reader = request.body?.getReader()
    if (!reader) return jsonRpcError(null, -32700, 'Parse error')
    let payload: unknown
    try {
      const bytes = new Uint8Array(32768)
      let size = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (size + value.byteLength > bytes.length) {
          await reader.cancel()
          return new Response(null, { status: 413, headers: CORS_HEADERS })
        }
        bytes.set(value, size)
        size += value.byteLength
      }
      payload = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)),
      )
    } catch {
      return jsonRpcError(null, -32700, 'Parse error')
    } finally {
      reader.releaseLock()
    }

    const messages = Array.isArray(payload) ? payload : [payload]
    if (messages.length === 0 || messages.length > 4) {
      return jsonRpcError(null, -32600, 'Send one to four requests at a time')
    }
    const answers: Response[] = []
    let sawRequest = false
    for (const message of messages) {
      if (
        typeof message !== 'object' ||
        message === null ||
        (message as Record<string, unknown>).jsonrpc !== '2.0'
      ) {
        answers.push(jsonRpcError(null, -32600, 'Invalid request'))
        sawRequest = true
        continue
      }
      const isNotification =
        (message as Record<string, unknown>).id === undefined ||
        (message as Record<string, unknown>).id === null
      if (isNotification) {
        continue
      }
      sawRequest = true
      answers.push(await handleRpc(env, message as Record<string, unknown>))
    }

    if (!sawRequest || answers.length === 0) {
      return new Response(null, { status: 202, headers: CORS_HEADERS })
    }
    if (answers.length === 1) {
      return answers[0]
    }
    const bodies = await Promise.all(answers.map((answer) => answer.json()))
    return jsonResponse(bodies)
  },
} satisfies ExportedHandler<Env>
