import { describe, expect, it } from 'vitest'
import { buildFacilityUrl, CATEGORY_SLUGS, resolveRegionValues } from '../src/catalog'
import worker, { type Env, handleRpc, TOOLS } from '../src/index'

interface CapturedQuery {
  sql: string
  binds: unknown[]
}

function createMockEnv(
  handlers: {
    first?: (sql: string, binds: unknown[]) => unknown
    all?: (sql: string, binds: unknown[]) => unknown[]
  } = {},
): { env: Env; queries: CapturedQuery[] } {
  const queries: CapturedQuery[] = []
  const db = {
    prepare(sql: string) {
      let bound: unknown[] = []
      const stmt = {
        bind(...values: unknown[]) {
          bound = values
          return stmt
        },
        async first() {
          queries.push({ sql, binds: bound })
          return handlers.first ? handlers.first(sql, bound) : null
        },
        async all() {
          queries.push({ sql, binds: bound })
          return { results: handlers.all ? handlers.all(sql, bound) : [] }
        },
      }
      return stmt
    },
  }
  return {
    env: { REGISTRY: db as unknown as D1Database, SITE_URL: 'https://lunas.sammatuba.com' },
    queries,
  }
}

const sampleFacility = {
  facilityId: 'DOH0001',
  name: 'Sample General Hospital',
  facilityType: 'Hospital',
  ownership: 'Government',
  region: 'REGION IV-A (CALABAR ZON)',
  province: 'LAGUNA',
  cityMunicipality: 'CALAMBA',
  barangay: 'POBLACION',
  address: 'National Highway',
  latitude: 14.2117,
  longitude: 121.1653,
  coordinatePrecision: 'exact',
  phone: '(049) 545 1234',
  email: null,
  website: null,
  serviceCapability: 'Level 2',
  bedCapacity: 100,
  categories: 'hospital|animal-bite',
  sourceUrl: 'https://nhfr.doh.gov.ph/',
}

describe('Lunas MCP protocol & marketplace compliance', () => {
  const { env } = createMockEnv()

  it('echoes request id, negotiated version, serverInfo, and instructions on initialize', async () => {
    const response = await handleRpc(env, {
      jsonrpc: '2.0',
      id: 7,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'chatgpt', version: '1.0' },
      },
    })
    expect(response.headers.get('mcp-protocol-version')).toBe('2025-06-18')
    const body = (await response.json()) as {
      id: unknown
      result: {
        protocolVersion: string
        serverInfo: { name: string; title: string; websiteUrl: string }
        instructions: string
      }
    }
    expect(body.id).toBe(7)
    expect(body.result.protocolVersion).toBe('2025-06-18')
    expect(body.result.serverInfo.name).toBe('lunas')
    expect(body.result.serverInfo.websiteUrl).toBe('https://lunas.sammatuba.com')
    expect(body.result.instructions).toContain('lunas.sammatuba.com')
  })

  it('declares mandatory read-only annotations on every exposed tool', async () => {
    const response = await handleRpc(env, {
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/list',
    })
    const body = (await response.json()) as {
      id: unknown
      result: {
        tools: Array<{
          name: string
          annotations?: {
            readOnlyHint?: boolean
            destructiveHint?: boolean
            idempotentHint?: boolean
            openWorldHint?: boolean
          }
        }>
      }
    }
    expect(body.id).toBe(11)
    expect(body.result.tools.map((t) => t.name)).toEqual([
      'search_facilities',
      'get_facility',
      'find_facilities_near',
      'list_categories',
      'registry_summary',
    ])
    for (const tool of body.result.tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true)
      expect(tool.annotations?.destructiveHint).toBe(false)
      expect(tool.annotations?.idempotentHint).toBe(true)
      expect(tool.annotations?.openWorldHint).toBe(false)
    }
    const searchSchema = TOOLS[0].inputSchema.properties.category
    expect(searchSchema.enum).toEqual([...CATEGORY_SLUGS])
  })

  it('echoes id on unknown tool and unsupported protocol methods', async () => {
    const unknownTool = (await (
      await handleRpc(env, {
        jsonrpc: '2.0',
        id: 42,
        method: 'tools/call',
        params: { name: 'no_such_tool', arguments: {} },
      })
    ).json()) as { id: unknown; result: { isError: boolean; content: Array<{ text: string }> } }
    expect(unknownTool.id).toBe(42)
    expect(unknownTool.result.isError).toBe(true)
    expect(unknownTool.result.content[0].text).toContain('Unknown tool')

    const unsupported = (await (
      await handleRpc(env, {
        jsonrpc: '2.0',
        id: 99,
        method: 'resources/list',
      })
    ).json()) as { id: unknown; error: { code: number } }
    expect(unsupported.id).toBe(99)
    expect(unsupported.error.code).toBe(-32601)
  })
})

describe('regional alias normalization', () => {
  it('resolves common aliases and recorded misspellings for Philippine regions', () => {
    expect(resolveRegionValues('Metro Manila')).toEqual(['NATIONAL CAPITAL REGION (NCR)'])
    expect(resolveRegionValues('NCR')).toEqual(['NATIONAL CAPITAL REGION (NCR)'])
    expect(resolveRegionValues('CALABARZON')).toEqual([
      'REGION IV-A (CALABARZON)',
      'REGION IV-A (CALABAR ZON)',
    ])
    expect(resolveRegionValues('Region 4A')).toEqual([
      'REGION IV-A (CALABARZON)',
      'REGION IV-A (CALABAR ZON)',
    ])
    expect(resolveRegionValues('CAR')).toEqual([
      'CORDILLERA ADMINISTRATIVE REGION (CAR)',
      'CORDILLERA ADMINISTRA TIVE REGION (CAR)',
    ])
    expect(resolveRegionValues('SOCCSKSARGEN')).toEqual([
      'REGION XII (SOCCSKSARGEN)',
      'REGION XII (SOCCSKSA RGEN)',
    ])
    expect(resolveRegionValues('Region 7')).toEqual(['REGION VII (CENTRAL VISAYAS)'])
    expect(resolveRegionValues('BARMM')).toEqual(['AUTONOMOUS REGION IN MUSLIM MINDANAO (ARMM)'])
  })
})

describe('Lunas MCP tool execution', () => {
  it('search_facilities expands region aliases and attaches canonical citation URLs', async () => {
    const { env, queries } = createMockEnv({
      first: () => ({ total: 1 }),
      all: () => [sampleFacility],
    })
    const response = await handleRpc(env, {
      jsonrpc: '2.0',
      id: 's1',
      method: 'tools/call',
      params: {
        name: 'search_facilities',
        arguments: {
          region: 'CALABARZON',
          cityMunicipality: 'Calamba',
          category: 'animal-bite',
          serviceCapability: 'Level 2',
        },
      },
    })
    const body = (await response.json()) as {
      result: {
        structuredContent: {
          total: number
          citation: { siteUrl: string; provenanceUrl: string }
          facilities: Array<{
            facilityId: string
            facilityUrl: string
            categoryLabels: string[]
            googleMapsUrl: string | null
          }>
        }
      }
    }
    expect(body.result.structuredContent.total).toBe(1)
    expect(body.result.structuredContent.citation.siteUrl).toBe('https://lunas.sammatuba.com')
    const item = body.result.structuredContent.facilities[0]
    expect(item.facilityUrl).toBe(buildFacilityUrl('https://lunas.sammatuba.com', 'DOH0001'))
    expect(item.categoryLabels).toEqual(['Hospital', 'Animal bite'])
    expect(item.googleMapsUrl).toContain('14.2117,121.1653')
    // Both CALABARZON recorded variants were bound into the IN clause.
    expect(queries[0].binds).toContain('REGION IV-A (CALABARZON)')
    expect(queries[0].binds).toContain('REGION IV-A (CALABAR ZON)')
  })

  it('search_facilities free text reaches rows whose recorded region is misspelled', async () => {
    const { env, queries } = createMockEnv({ first: () => ({ total: 0 }), all: () => [] })
    await handleRpc(env, {
      jsonrpc: '2.0',
      id: 's2',
      method: 'tools/call',
      params: { name: 'search_facilities', arguments: { query: 'dialysis calabarzon' } },
    })
    expect(queries[0].binds.slice(0, 3)).toEqual([
      '%dialysis%',
      '%calabarzon%',
      'REGION IV-A (CALABAR ZON)',
    ])
  })

  it('search_facilities reads ñ and n as the same letter', async () => {
    const { env, queries } = createMockEnv({ first: () => ({ total: 0 }), all: () => [] })
    await handleRpc(env, {
      jsonrpc: '2.0',
      id: 's3',
      method: 'tools/call',
      params: {
        name: 'search_facilities',
        arguments: { query: 'NIÑO', cityMunicipality: 'Parañaque', province: 'Las Piñas' },
      },
    })
    expect(new Set(queries[0].binds)).toEqual(new Set(['%nino%', '%paranaque%', '%las pinas%']))
    expect(queries[0].sql.match(/'Ñ', 'n'/g)).toHaveLength(6)
  })

  it('get_facility omits googleMapsUrl when coordinates are absent', async () => {
    const { env } = createMockEnv({
      first: () => ({ ...sampleFacility, facilityId: 'PH0001', latitude: null, longitude: null }),
    })
    const response = await handleRpc(env, {
      jsonrpc: '2.0',
      id: 'g1',
      method: 'tools/call',
      params: { name: 'get_facility', arguments: { facilityId: 'PH0001' } },
    })
    const body = (await response.json()) as {
      result: { structuredContent: { facilityUrl: string; googleMapsUrl: string | null } }
    }
    expect(body.result.structuredContent.facilityUrl).toBe(
      'https://lunas.sammatuba.com/facilities/PH0001',
    )
    expect(body.result.structuredContent.googleMapsUrl).toBeNull()
  })

  it('returns what PhilHealth lists for a facility whose fields follow DOH', async () => {
    const secondaryRecord = { facilityId: 'PH0001', bedCapacity: 80, filledFields: ['ownership'] }
    const { env } = createMockEnv({
      first: () => ({ ...sampleFacility, secondaryRecord: JSON.stringify(secondaryRecord) }),
    })
    const response = await handleRpc(env, {
      jsonrpc: '2.0',
      id: 'g2',
      method: 'tools/call',
      params: { name: 'get_facility', arguments: { facilityId: 'DOH0001' } },
    })
    const body = (await response.json()) as {
      result: { structuredContent: { secondaryRecord: unknown } }
    }
    expect(body.result.structuredContent.secondaryRecord).toEqual(secondaryRecord)
  })

  it('find_facilities_near ranks candidates by haversine distance and validates PH bounds', async () => {
    const { env } = createMockEnv({
      all: () => [
        { ...sampleFacility, facilityId: 'FAR', latitude: 14.3, longitude: 121.2 },
        { ...sampleFacility, facilityId: 'NEAR', latitude: 14.212, longitude: 121.166 },
      ],
    })
    const okResp = (await (
      await handleRpc(env, {
        jsonrpc: '2.0',
        id: 'n1',
        method: 'tools/call',
        params: {
          name: 'find_facilities_near',
          arguments: { latitude: 14.2117, longitude: 121.1653, radiusKm: 25 },
        },
      })
    ).json()) as {
      result: {
        structuredContent: {
          matches: number
          facilities: Array<{ facilityId: string; distanceKm: number; facilityUrl: string }>
        }
      }
    }
    expect(okResp.result.structuredContent.matches).toBe(2)
    expect(okResp.result.structuredContent.facilities[0].facilityId).toBe('NEAR')
    expect(okResp.result.structuredContent.facilities[0].facilityUrl).toBe(
      'https://lunas.sammatuba.com/facilities/NEAR',
    )

    const outOfBounds = (await (
      await handleRpc(env, {
        jsonrpc: '2.0',
        id: 'n2',
        method: 'tools/call',
        params: {
          name: 'find_facilities_near',
          arguments: { latitude: 40.7, longitude: -74.0 },
        },
      })
    ).json()) as { result: { isError: boolean } }
    expect(outOfBounds.result.isError).toBe(true)
  })

  it('list_categories returns all 7 care groups and 26 categories with live counts and URLs', async () => {
    const { env } = createMockEnv({
      all: () => [
        { categories: 'hospital|animal-bite', facilityType: 'Hospital', count: 5 },
        { categories: null, facilityType: 'Hospital', count: 10 },
      ],
    })
    const response = (await (
      await handleRpc(env, {
        jsonrpc: '2.0',
        id: 'c1',
        method: 'tools/call',
        params: { name: 'list_categories', arguments: {} },
      })
    ).json()) as {
      result: {
        structuredContent: {
          totalCategories: number
          groups: Array<{
            id: string
            categories: Array<{ slug: string; count: number; url: string }>
          }>
        }
      }
    }
    expect(response.result.structuredContent.totalCategories).toBe(26)
    expect(response.result.structuredContent.groups).toHaveLength(7)
    const hospitals = response.result.structuredContent.groups[0].categories[0]
    expect(hospitals).toEqual({
      slug: 'hospital',
      label: 'Hospital',
      count: 15,
      url: 'https://lunas.sammatuba.com/categories/hospital',
    })
  })

  it('registry_summary merges misspelled region variants into canonical regions', async () => {
    const { env } = createMockEnv({
      first: () => ({ facilities: 1952, withCoordinates: 200 }),
      all: (sql) => {
        if (sql.includes('FROM meta')) {
          return [{ key: 'builtAt', value: '2026-11-09T22:46:59Z' }]
        }
        if (sql.includes('GROUP BY region')) {
          return [
            { region: 'REGION IV-A (CALABAR ZON)', count: 1949 },
            { region: 'REGION IV-A (CALABARZON)', count: 3 },
          ]
        }
        return [{ categories: 'hospital', facilityType: 'Hospital', count: 1952 }]
      },
    })
    const response = (await (
      await handleRpc(env, {
        jsonrpc: '2.0',
        id: 'r1',
        method: 'tools/call',
        params: { name: 'registry_summary', arguments: {} },
      })
    ).json()) as {
      result: {
        structuredContent: {
          regions: Array<{ slug: string; count: number; url: string }>
          builtAt: string
        }
      }
    }
    expect(response.result.structuredContent.builtAt).toBe('2026-11-09T22:46:59Z')
    expect(response.result.structuredContent.regions).toEqual([
      {
        slug: 'calabarzon',
        label: 'Region IV-A (CALABARZON)',
        count: 1952,
        url: 'https://lunas.sammatuba.com/regions/calabarzon',
      },
    ])
  })
})

describe('Lunas MCP HTTP endpoints', () => {
  const { env } = createMockEnv()

  it('serves /health and /.well-known/mcp/server-card.json', async () => {
    const health = await worker.fetch(new Request('https://lunas.sammatuba.com/health'), env)
    expect(health.status).toBe(200)
    const healthJson = (await health.json()) as { status: string; endpoint: string }
    expect(healthJson.status).toBe('ok')
    expect(healthJson.endpoint).toBe('https://lunas.sammatuba.com/mcp')

    const card = await worker.fetch(
      new Request('https://lunas.sammatuba.com/.well-known/mcp/server-card.json'),
      env,
    )
    expect(card.status).toBe(200)
    const cardJson = (await card.json()) as {
      name: string
      transport: { type: string; endpoint: string }
      privacyPolicyUrl: string
    }
    expect(cardJson.name).toBe('lunas')
    expect(cardJson.transport).toEqual({
      type: 'streamable-http',
      endpoint: 'https://lunas.sammatuba.com/mcp',
    })
    expect(cardJson.privacyPolicyUrl).toBe('https://lunas.sammatuba.com/privacy')
  })

  it('answers OPTIONS with 204, GET /mcp with 405, and notifications with 202', async () => {
    const opt = await worker.fetch(
      new Request('https://lunas.sammatuba.com/mcp', { method: 'OPTIONS' }),
      env,
    )
    expect(opt.status).toBe(204)

    const get = await worker.fetch(
      new Request('https://lunas.sammatuba.com/mcp', { method: 'GET' }),
      env,
    )
    expect(get.status).toBe(405)
    expect(get.headers.get('allow')).toContain('POST')

    const notif = await worker.fetch(
      new Request('https://lunas.sammatuba.com/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      }),
      env,
    )
    expect(notif.status).toBe(202)
  })
})

describe('bounded public lookups', () => {
  it('applies a budget, bounds message size and keeps the server card public', async () => {
    const { env } = createMockEnv()
    const send = (payload: unknown) =>
      worker.fetch(
        new Request('https://example.test/mcp', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
        env,
      )
    expect((await send('a'.repeat(33000))).status).toBe(413)
    expect(await (await send([{}, {}, {}, {}, {}])).text()).toContain('one to four')
    env.MCP_LIMIT = { limit: async () => ({ success: false }) }
    expect((await send({})).status).toBe(429)
    const card = await worker.fetch(
      new Request('https://example.test/.well-known/mcp/server-card.json'),
      env,
    )
    expect(card.status).toBe(200)
    expect(card.headers.get('access-control-allow-origin')).toBe('*')
  })

  it('bounds each search and does not echo database failures', async () => {
    const { env, queries } = createMockEnv({
      all: () => {
        throw new Error('internal row text')
      },
    })
    const run = (offset: number) =>
      handleRpc(env, {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'search_facilities', arguments: { query: 'Manila', offset, limit: 999 } },
      })
    expect(await (await run(101)).text()).toContain('Narrow the search')
    expect(queries).toHaveLength(0)
    expect(await (await run(0)).text()).not.toContain('internal row text')
    expect(queries.some((q) => q.binds.includes(20))).toBe(true)
  })
})
