import { describe, expect, it } from 'vitest'
import {
  buildFacilityUrl,
  buildResultsUrl,
  CATEGORY_SLUGS,
  readPlaces,
  resolveRegionValues,
} from '../src/catalog'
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

/** Runs the real SQL, which a mock cannot check. The name is a variable because
 * this package has no Node types. */
async function createSqliteEnv(rows: Array<Record<string, unknown>>): Promise<Env> {
  const sqlite = 'node:sqlite'
  const { DatabaseSync } = await import(/* @vite-ignore */ sqlite)
  const db = new DatabaseSync(':memory:')
  const columns = Object.keys({ ...sampleFacility, secondaryRecord: null })
  db.exec(`CREATE TABLE facilities (${columns.join(', ')})`)
  const insert = db.prepare(`INSERT INTO facilities VALUES (${columns.map(() => '?').join(', ')})`)
  rows.forEach((row, index) => {
    const full: Record<string, unknown> = {
      ...sampleFacility,
      facilityId: `PH${index}`,
      secondaryRecord: null,
      ...row,
    }
    insert.run(...columns.map((column) => full[column]))
  })
  const { env } = createMockEnv()
  env.REGISTRY = {
    prepare(sql: string) {
      let bound: unknown[] = []
      const statement = {
        bind(...values: unknown[]) {
          bound = values
          return statement
        },
        first: async () => db.prepare(sql).get(...bound) ?? null,
        all: async () => ({ results: db.prepare(sql).all(...bound) }),
      }
      return statement
    },
  } as unknown as D1Database
  return env
}

interface ToolBody {
  error?: string
  total?: number
  suggestion?: string
  doFirst?: string
  guideTopic?: string
  resultsUrl?: string
  note?: string
  facilities?: Array<{ facilityId: string; name: string }>
  [field: string]: unknown
}

async function callTool(env: Env, name: string, args: Record<string, unknown>) {
  const response = await handleRpc(env, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  })
  const { result } = (await response.json()) as {
    result: { isError: boolean; content: Array<{ text: string }> }
  }
  return { isError: result.isError, body: JSON.parse(result.content[0].text) as ToolBody }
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
    // Danger comes before data.
    expect(body.result.instructions.indexOf('911')).toBeLessThan(
      body.result.instructions.indexOf('facilityUrl'),
    )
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
      'get_care_guide',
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
    expect(queries[0].binds).toEqual(expect.arrayContaining(['%nino%', ' paranaque', ' las pinas']))
    expect(queries[0].sql).toContain("'Ñ', 'n'")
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
    expect(hospitals).toMatchObject({
      slug: 'hospital',
      label: 'Hospital',
      plainName: { en: 'Hospital', fil: 'Ospital' },
      guideTopic: 'hospital-bill',
      count: 15,
      url: 'https://lunas.sammatuba.com/categories/hospital',
    })
    for (const group of response.result.structuredContent.groups) {
      for (const category of group.categories) expect(category).toHaveProperty('plainName.fil')
    }
  })

  const guide = async (args: Record<string, unknown>) =>
    (await (
      await handleRpc(createMockEnv().env, {
        jsonrpc: '2.0',
        id: 'cg',
        method: 'tools/call',
        params: { name: 'get_care_guide', arguments: args },
      })
    ).json()) as {
      result: {
        isError: boolean
        content: Array<{ text: string }>
        structuredContent: Record<string, unknown> & { guides?: Array<{ topic: string }> }
      }
    }

  it('get_care_guide lists every topic its schema accepts and returns each one', async () => {
    const tool = TOOLS.find((entry) => entry.name === 'get_care_guide')
    if (!tool) throw new Error('get_care_guide is not registered')
    const topics = (tool.inputSchema.properties as { topic: { enum: readonly string[] } }).topic
      .enum
    const listed = (await guide({})).result.structuredContent.guides ?? []
    expect(listed.map((entry) => entry.topic)).toEqual(topics)
    for (const topic of topics) {
      const { result } = await guide({ topic })
      expect(result.isError).toBe(false)
      expect(result.structuredContent.markdown).toContain('https://')
    }
  })

  it('get_care_guide answers in Filipino, with sources and a link to open', async () => {
    const { result } = await guide({ topic: 'free-medicine', language: 'fil' })
    expect(result.structuredContent).toMatchObject({
      title: 'Libreng gamot',
      url: 'https://lunas.sammatuba.com/benefits/free-medicine?lang=fil',
      resultsUrl: 'https://lunas.sammatuba.com/?category=gamot&lang=fil',
    })
    expect(result.structuredContent.sources).not.toHaveLength(0)
    expect((await guide({ topic: 'emergency' })).result.structuredContent.markdown).toContain('911')
  })

  it('get_care_guide accepts everyday words and points danger to the emergency topic', async () => {
    for (const [topic, slug] of [
      ['gamot', 'free-medicine'],
      ['tb-dots', 'tb'],
      ['nakagat ng aso', 'animal-bite'],
    ]) {
      expect((await guide({ topic })).result.structuredContent.topic).toBe(slug)
    }
    expect(
      (await guide({ topic: null, language: 'Tagalog' })).result.structuredContent,
    ).toHaveProperty('guides.1.title', 'Libreng gamot')
    for (const topic of ['chest pain', '911', 'emergency room', 'nakagat ng ahas', 'snake bite']) {
      expect((await guide({ topic })).result.structuredContent.topic).toBe('emergency')
    }
    expect((await guide({ topic: 'emergency room bill' })).result.structuredContent.topic).toBe(
      'hospital-bill',
    )
    const unknown = (await guide({ topic: 'passport' })).result
    expect(unknown.isError).toBe(true)
    expect(unknown.content[0].text).toContain('danger sign use emergency')
  })

  it('search_facilities links to the same search and explains an empty one', async () => {
    const { env } = createMockEnv({ first: () => ({ total: 0 }), all: () => [] })
    const run = async (args: Record<string, unknown>) =>
      (
        (await (
          await handleRpc(env, {
            jsonrpc: '2.0',
            id: 'z1',
            method: 'tools/call',
            params: { name: 'search_facilities', arguments: args },
          })
        ).json()) as {
          result: { structuredContent: { resultsUrl: string; suggestion?: string } }
        }
      ).result.structuredContent
    const typed = await run({ query: 'dog bite cebu' })
    expect(typed.suggestion).toContain('category "animal-bite"')
    expect(typed.suggestion).toContain('"cebu"')
    expect(
      (await run({ category: 'dialysis', region: 'Region 4A', cityMunicipality: 'Imus' }))
        .resultsUrl,
    ).toBe('https://lunas.sammatuba.com/?category=dialysis&place=calabarzon&q=Imus')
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

describe('what a person asks for', () => {
  const bite = { categories: 'animal-bite', facilityType: 'Animal Bite Package Provider' }
  const rows = [
    { ...bite, facilityId: 'PHCEBU', province: 'CEBU CITY', cityMunicipality: 'CEBU CITY' },
    {
      ...bite,
      facilityId: 'PHMANDAUE',
      province: 'MANDAUE CITY',
      cityMunicipality: 'MANDAUE CITY',
    },
    { ...bite, facilityId: 'PHTOWN', province: 'CEBU', cityMunicipality: 'BADIAN' },
    { ...bite, facilityId: 'PHTAGUM', province: 'DAVAO DEL NORTE', cityMunicipality: 'TAGUM' },
    {
      facilityId: 'DOHTAGUM',
      categories: 'hospital',
      province: 'DAVAO DEL NORTE',
      cityMunicipality: 'CITY OF TAGUM (Capital)',
      ownership: '',
      secondaryRecord: JSON.stringify({ facilityId: 'PHMERGED' }),
    },
    { ...bite, facilityId: 'PHGITAGUM', province: 'MISAMIS ORIENTAL', cityMunicipality: 'GITAGUM' },
    { ...bite, facilityId: 'PHDAVAO', province: 'DAVAO CITY', cityMunicipality: 'DAVAO CITY' },
    {
      facilityId: 'PHDIAL1',
      name: 'Renal Care Center',
      categories: 'dialysis',
      ownership: 'Private',
      province: 'CAVITE',
      cityMunicipality: 'DASMARIÑAS',
      phone: 'NONE',
    },
    {
      categories: 'gamot',
      facilityId: 'PHROSA',
      province: 'LAGUNA',
      cityMunicipality: 'STA. ROSA',
    },
    {
      facilityId: 'DOHQC',
      region: 'NATIONAL CAPITAL REGION (NCR)',
      province: 'NCR, SECOND DISTRICT (Not a Province)',
      cityMunicipality: 'QUEZON CITY',
      serviceCapability: 'LEVEL 3',
    },
    { facilityId: 'PHLUCENA', province: 'LUCENA CITY', cityMunicipality: 'LUCENA CITY' },
    {
      facilityId: 'PHQUEZON',
      province: 'BUKIDNON',
      cityMunicipality: 'QUEZON',
      name: 'Rural Hospital',
    },
  ]
  const search = async (args: Record<string, unknown>) =>
    (await callTool(await createSqliteEnv(rows), 'search_facilities', args)).body
  const ids = async (args: Record<string, unknown>) =>
    (await search(args)).facilities?.map(({ facilityId }) => facilityId).sort()

  it('finds a city however the caller or the registry spells it', async () => {
    for (const cityMunicipality of [
      'Tagum',
      'Tagum City',
      'City of Tagum',
      'Lungsod ng Tagum',
      'sa Tagum',
      'Tagum, Davao del Norte',
      'Tagum City, Davao del Norte, Philippines',
    ]) {
      expect(await ids({ cityMunicipality })).toEqual(['DOHTAGUM', 'PHTAGUM'])
    }
    for (const cityMunicipality of [
      'Dasmarinas',
      'City of Dasmariñas',
      'Dasmariñas City, Cavite',
    ]) {
      expect(await ids({ cityMunicipality })).toEqual(['PHDIAL1'])
    }
    expect(await ids({ cityMunicipality: 'Santa Rosa City', province: 'Laguna' })).toEqual([
      'PHROSA',
    ])
    for (const cityMunicipality of ['QC', 'Quezon City', 'Lungsod ng Quezon']) {
      expect(await ids({ cityMunicipality })).toEqual(['DOHQC'])
    }
    expect(await ids({ cityMunicipality: 'Quezon', province: 'Bukidnon' })).toEqual(['PHQUEZON'])
  })

  it('keeps independent cities inside the province around them', async () => {
    const cebu = ['PHCEBU', 'PHMANDAUE', 'PHTOWN']
    expect(await ids({ province: 'Cebu' })).toEqual(cebu)
    expect(await ids({ region: 'Cebu' })).toEqual(cebu)
    expect(await ids({ cityMunicipality: 'Cebu' })).toEqual(cebu)
    expect(await ids({ cityMunicipality: 'Cebu City', province: 'Cebu' })).toEqual(['PHCEBU'])
    expect(await ids({ cityMunicipality: 'Davao City', province: 'Davao del Sur' })).toEqual([
      'PHDAVAO',
    ])
    expect(await ids({ province: 'Quezon' })).toEqual(['PHLUCENA'])
    expect(await ids({ province: 'Metro Manila' })).toEqual(['DOHQC'])
    expect(await ids({ cityMunicipality: 'Quezon', region: 'NCR' })).toEqual(['DOHQC'])
  })

  it('does not mix a province with others that share part of its name', async () => {
    const at = (facilityId: string, province: string, cityMunicipality: string) => ({
      ...bite,
      facilityId,
      province,
      cityMunicipality,
    })
    const env = await createSqliteEnv([
      at('NORTH', 'CAGAYAN', 'APARRI'),
      at('MINDANAO', 'CAGAYAN DE ORO CITY', 'CAGAYAN DE ORO CITY'),
      at('SAMAR', 'SAMAR (WESTERN SAMAR)', 'CITY OF CATBALOGAN'),
      at('EAST', 'EASTERN SAMAR', 'BORONGAN'),
      at('COTABATO', 'COTABATO (NORTH COTABATO)', 'KABACAN'),
      at('OZAMIZ', 'MISAMIS OCCIDENTAL', 'OZAMIS CITY'),
      at('SIQTOWN', 'SIQUIJOR', 'SIQUIJOR'),
      at('SIQOTHER', 'SIQUIJOR', 'LARENA'),
    ])
    const found = async (args: Record<string, unknown>) =>
      (await callTool(env, 'search_facilities', args)).body.facilities?.map((f) => f.facilityId)
    expect(await found({ province: 'Cagayan' })).toEqual(['NORTH'])
    expect(await found({ province: 'Western Samar' })).toEqual(['SAMAR'])
    expect(await found({ province: 'North Cotabato' })).toEqual(['COTABATO'])
    expect(await found({ cityMunicipality: 'Ozamiz' })).toEqual(['OZAMIZ'])
    expect(await found({ cityMunicipality: 'Siquijor', province: 'Siquijor' })).toEqual(['SIQTOWN'])
  })

  it('reads a whole sentence as a need and a place, and says so', async () => {
    const found = await search({ query: 'nakagat ako ng aso sa Cebu' })
    expect(found.facilities).toHaveLength(3)
    expect(found.suggestion).toContain('category "animal-bite"')
    expect(found.doFirst).toContain('soap and running water')
    expect(found.guideTopic).toBe('animal-bite')
    expect(found.resultsUrl).toBe(
      'https://lunas.sammatuba.com/?category=animal-bite&place=cebu-province',
    )
    expect(await ids({ query: 'clinic with a phone number in Tagum' })).toEqual([
      'DOHTAGUM',
      'PHTAGUM',
    ])
    const chest = await search({ query: 'my father has chest pain Tagum' })
    expect(chest.facilities?.[0].facilityId).toBe('DOHTAGUM')
    expect(chest.doFirst).toContain('911')
    // Words it cannot use never open the whole country.
    expect((await search({ query: 'please help zzz' })).total).toBe(0)
  })

  it('puts an emergency before any other care the phrase names', async () => {
    for (const query of ['my child has fever and seizure, Tagum', 'heart attack Tagum']) {
      const found = await search({ query })
      expect(found.facilities?.map(({ facilityId }) => facilityId)).toEqual(['DOHTAGUM'])
      expect(found.doFirst).toContain('911')
    }
    // Rabies advice is wrong for a snake, also when the caller chose that category.
    for (const args of [{ query: 'snake bite' }, { query: 'ahas', category: 'animal-bite' }]) {
      const found = await search({ ...args, cityMunicipality: 'Tagum' })
      expect(found.facilities?.map(({ facilityId }) => facilityId)).toEqual(['DOHTAGUM'])
      expect(found.doFirst).toContain('911')
      expect(found.doFirst).not.toContain('soap')
    }
    // Words that no record holds must not empty the list of hospitals.
    for (const query of ['natuklaw ng ahas', 'uminom ng lason']) {
      expect((await search({ query, cityMunicipality: 'Tagum City' })).total).toBe(1)
    }
    const chosen = { query: 'dog bite bleeding', category: 'hospital' }
    expect(await ids({ ...chosen, cityMunicipality: 'Tagum City' })).toEqual(['DOHTAGUM'])
    const dog = await search({ query: 'dog bite bleeding', cityMunicipality: 'Tagum City' })
    expect(dog.facilities?.map(({ facilityId }) => facilityId)).toEqual(['PHTAGUM'])
    expect(dog.doFirst).toMatch(/911.*soap/)
  })

  it('finds names without their apostrophe and rows filed under another region', async () => {
    const env = await createSqliteEnv([
      { facilityId: 'PHLUKE', name: "ST. LUKE'S MEDICAL CENTER", categories: 'hospital' },
      {
        ...bite,
        facilityId: 'PHRIZAL',
        region: 'NATIONAL CAPITAL REGION (NCR)',
        province: 'RIZAL',
        cityMunicipality: 'ANTIPOLO CITY',
      },
    ])
    for (const query of ['St Lukes', "St. Luke's", 'st luke’s medical']) {
      expect((await callTool(env, 'search_facilities', { query })).body.total).toBe(1)
    }
    const antipolo = { category: 'animal-bite', cityMunicipality: 'Antipolo City' }
    for (const region of ['CALABARZON', 'NCR']) {
      const { body } = await callTool(env, 'search_facilities', { ...antipolo, region })
      expect(body.total).toBe(1)
    }
  })

  it('says which filter emptied a search', async () => {
    const { total, suggestion } = await search({
      category: 'dialysis',
      cityMunicipality: 'Dasmariñas',
      ownership: 'Government',
    })
    expect(total).toBe(0)
    expect(suggestion).toContain('without ownership: 1')
    expect(suggestion).not.toContain('without cityMunicipality')
  })

  it('reads near misses in filters and explains the ones it cannot use', async () => {
    expect(await ids({ category: 'Dog bite', cityMunicipality: 'Tagum' })).toEqual(['PHTAGUM'])
    expect(await ids({ serviceCapability: 'Level III hospital', ownership: 'public' })).toEqual([
      'DOHQC',
    ])
    const env = await createSqliteEnv(rows)
    for (const [args, hint] of [
      [{ city: 'Tagum' }, 'cityMunicipality'],
      [{ category: 'clinic' }, 'use yakap'],
      [{ ownership: 'mine' }, '"Government" or "Private"'],
    ] as const) {
      const { isError, body } = await callTool(env, 'search_facilities', args)
      expect(isError).toBe(true)
      expect(body.error).toContain(hint)
    }
    // A null filter is an absent one, and long text never breaks the query.
    expect((await search({ category: null, query: null, province: 'Laguna' })).total).toBe(1)
    expect((await search({ query: 'x'.repeat(400), region: 'y'.repeat(400) })).total).toBe(0)
  })

  it('get_facility takes a link or a merged PhilHealth id and never implies opening hours', async () => {
    const env = await createSqliteEnv(rows)
    const get = async (facilityId: string) => await callTool(env, 'get_facility', { facilityId })
    for (const id of [
      'dohtagum',
      'https://lunas.sammatuba.com/facilities/DOHTAGUM?lang=fil',
      'PHMERGED',
    ]) {
      const { body } = await get(id)
      expect(body.facilityId).toBe('DOHTAGUM')
      expect(body.note).toContain('Not recorded: opening hours')
    }
    expect((await get('PHDIAL1')).body.note).toContain('No complete phone number')
    const missing = await get('Renal Care Center')
    expect(missing.isError).toBe(true)
    expect(missing.body.error).toContain('search_facilities')
  })

  it('find_facilities_near never calls its list complete and offers a link', async () => {
    const env = await createSqliteEnv(rows)
    const near = await callTool(env, 'find_facilities_near', {
      latitude: 14.21,
      longitude: 121.16,
      category: 'animal-bite',
    })
    expect(near.body.note).toContain('closer place may be missing')
    expect(near.body.doFirst).toContain('soap')
    expect(near.body.resultsUrl).toBe('https://lunas.sammatuba.com/?category=animal-bite')
    const { body } = await callTool(env, 'find_facilities_near', { latitude: 121, longitude: 14 })
    expect(body.error).toContain('swapped')
  })

  it('tells a model about emergencies and opening hours in the tools themselves', () => {
    const text = (name: string) => TOOLS.find((tool) => tool.name === name)?.description
    expect(text('search_facilities')).toContain('911')
    expect(text('find_facilities_near')).toContain('911')
    expect(text('search_facilities')).toContain('no opening hours')
    expect(text('get_facility')).toContain('open now')
    // Private YAKAP clinics may charge, so check-ups are not simply free.
    expect(text('get_care_guide')).not.toContain('free check-ups')
  })
})

describe('links to the website', () => {
  // The contract is parseSearch in apps/web/src/components/FacilityDiscovery/search.ts.
  const link = (args: Parameters<typeof buildResultsUrl>[1]) =>
    decodeURIComponent(buildResultsUrl('', args).split('/').at(-1) ?? '').replace(/\+/g, ' ')

  it('opens the list and carries only words the records hold', () => {
    expect(link({ category: 'gamot', cityMunicipality: 'City of Tagum' })).toBe(
      '?category=gamot&q=Tagum',
    )
    // Place ids exist for provinces, regions and cities with a name of their own.
    expect(link({ cityMunicipality: 'Cebu City', province: 'Cebu' })).toBe(
      '?category=any&place=cebu-city',
    )
    expect(link({ cityMunicipality: 'Dasmariñas, Cavite' })).toBe(
      '?place=cavite-province&q=Dasmariñas',
    )
    expect(link({ category: 'hospital', cityMunicipality: 'Makati, Metro Manila' })).toBe(
      '?category=hospital&place=makati-city',
    )
    expect(link({ cityMunicipality: 'Quezon', province: 'Bukidnon' })).toBe(
      '?place=bukidnon-province&q=Quezon',
    )
    // Recorded as "STA. ROSA" and "SANTA ROSA CITY".
    expect(link({ cityMunicipality: 'Santa Rosa City', province: 'Laguna' })).toBe(
      '?place=laguna-province&q=Rosa',
    )
    // A place alone would open the home page.
    expect(link({ region: 'NCR', ownership: 'Government', serviceCapability: 'Level 3' })).toBe(
      '?category=any&place=ncr&owner=Government&level=Level 3',
    )
    expect(link({})).toBe('')
  })

  it('reads places without losing which ones are cities', () => {
    const places = readPlaces('Brgy. Commonwealth, Quezon City, Philippines')
    expect(places).toHaveLength(1)
    expect(places[0]).toMatchObject({ text: 'quezon', label: 'Quezon', city: true, home: 'ncr' })
    expect(readPlaces('Lapu-Lapu')[0].text).toBe('lapu lapu')
    expect(readPlaces('Gen. Trias')[0].text).toBe('general trias')
    expect(readPlaces(' , ')).toEqual([])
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
      first: () => ({ total: 1 }),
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
