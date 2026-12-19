import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import workerModule from '../../cf-worker/index'
import {
  compositeEtagForFile,
  compositeEtagFromDigests,
  normalizeWranglerResult,
  PART_SIZE,
  r2MultipartUpload,
  runUploaderFlow,
  storedArchiveMatches,
  uploadBasemapArchive,
} from '../../scripts/cf-basemap-upload.mjs'

/**
 * Failure-path and checksum-binding coverage for the R2 basemap upload lane
 * (review 20261117T180912Z): every injected failure must still delete the
 * ephemeral uploader worker exactly once, multipart failures must abort the
 * upload before rethrowing, and the deploy skip decision must be bound to
 * the stored object's own etag rather than a mutable marker file.
 */

type FakeResponse = {
  ok: boolean
  status: number
  text: () => Promise<string>
  json: () => Promise<unknown>
}

function jsonResponse(body: unknown, ok = true, status = 200): FakeResponse {
  return {
    ok,
    status,
    text: async () => JSON.stringify(body),
    json: async () => body,
  }
}

const tempDirs: string[] = []
function makeFixture(bytes: number): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'hff-uploader-'))
  tempDirs.push(dir)
  const file = path.join(dir, 'basemap.pmtiles')
  writeFileSync(file, Buffer.alloc(bytes, 7))
  return file
}
afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
})

function fakeFetch(routes: (url: string, init?: RequestInit) => FakeResponse): {
  fetchImpl: typeof fetch
  calls: Array<{ url: string; init?: RequestInit }>
} {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return routes(url, init)
  }) as typeof fetch
  return { fetchImpl, calls }
}

describe('runUploaderFlow', () => {
  const bytes = 8
  const filePath = makeFixture(bytes)
  const partSize = 64 * 1024 * 1024

  it('uploads all parts, completes, and verifies the stored size', async () => {
    const { fetchImpl, calls } = fakeFetch((url) => {
      if (url.endsWith('/init')) return jsonResponse({ uploadId: 'u-1' })
      if (url.includes('/part?')) return jsonResponse({ part: 1, etag: 'e1' })
      if (url.includes('/complete?')) return jsonResponse({ size: bytes })
      throw new Error(`unexpected ${url}`)
    })
    const result = await runUploaderFlow({
      baseUrl: 'https://uploader.test',
      secret: 's',
      filePath,
      bytes,
      partSize,
      fetchImpl,
    })
    expect(result.parts).toEqual([{ part: 1, etag: 'e1' }])
    expect(calls.some((c) => c.url.includes('/abort?'))).toBe(false)
  })

  it('aborts the multipart upload and rethrows when a part fails', async () => {
    const { fetchImpl, calls } = fakeFetch((url) => {
      if (url.endsWith('/init')) return jsonResponse({ uploadId: 'u-2' })
      if (url.includes('/part?')) return jsonResponse({ error: 'boom' }, false, 500)
      if (url.includes('/abort?')) return jsonResponse({ aborted: true })
      throw new Error(`unexpected ${url}`)
    })
    await expect(
      runUploaderFlow({
        baseUrl: 'https://uploader.test',
        secret: 's',
        filePath,
        bytes,
        partSize,
        fetchImpl,
      }),
    ).rejects.toThrow(/part 1\/1 failed/)
    const abort = calls.find((c) => c.url.includes('/abort?'))
    expect(abort?.url).toContain('uploadId=u-2')
  })

  it('aborts and rethrows when the completed size mismatches', async () => {
    const { fetchImpl, calls } = fakeFetch((url) => {
      if (url.endsWith('/init')) return jsonResponse({ uploadId: 'u-3' })
      if (url.includes('/part?')) return jsonResponse({ part: 1, etag: 'e1' })
      if (url.includes('/complete?')) return jsonResponse({ size: bytes + 1 })
      if (url.includes('/abort?')) return jsonResponse({ aborted: true })
      throw new Error(`unexpected ${url}`)
    })
    await expect(
      runUploaderFlow({
        baseUrl: 'https://uploader.test',
        secret: 's',
        filePath,
        bytes,
        partSize,
        fetchImpl,
      }),
    ).rejects.toThrow(/does not match local/)
    expect(calls.some((c) => c.url.includes('/abort?'))).toBe(true)
  })

  it('rethrows init failure without attempting an abort (no uploadId yet)', async () => {
    const { fetchImpl, calls } = fakeFetch((url) => {
      if (url.endsWith('/init')) return jsonResponse({ error: 'no' }, false, 500)
      throw new Error(`unexpected ${url}`)
    })
    await expect(
      runUploaderFlow({
        baseUrl: 'https://uploader.test',
        secret: 's',
        filePath,
        bytes,
        partSize,
        fetchImpl,
      }),
    ).rejects.toThrow(/multipart init failed/)
    expect(calls.some((c) => c.url.includes('/abort?'))).toBe(false)
  })
})

type UploaderOptions = Parameters<typeof uploadBasemapArchive>[0]

describe('uploadBasemapArchive cleanup on every exit path', () => {
  const bytes = 8
  const filePath = makeFixture(bytes)

  function baseDeps(overrides: Record<string, unknown> = {}) {
    const deletions: string[] = []
    const deps = {
      basemapPath: filePath,
      bytes,
      accountId: 'acct',
      token: 'tok',
      wrangler: (args: string[]) => {
        if (args[0] === 'r2' && args[1] === 'bucket') return { status: 0, output: '' }
        return {
          status: 0,
          output:
            'Deployed hff-basemap-uploader triggers (1.00 sec)\n  https://hff-basemap-uploader.subdomain-here.workers.dev',
        }
      },
      fetchImpl: (async (url: string) => {
        if (url.endsWith('/init')) return jsonResponse({ uploadId: 'u-9' })
        if (url.includes('/part?')) return jsonResponse({ part: 1, etag: 'e1' })
        if (url.includes('/complete?')) return jsonResponse({ size: bytes })
        if (url.includes('/abort?')) return jsonResponse({ aborted: true })
        throw new Error(`unexpected ${url}`)
      }) as typeof fetch,
      getSubdomain: async () => 'subdomain-here',
      deleteUploader: async (name: string) => {
        deletions.push(name)
        return true
      },
      putMarker: async () => true,
      log: () => {},
    }
    return { deps: { ...deps, ...overrides } as unknown as UploaderOptions, deletions }
  }

  it('deletes the uploader exactly once on success', async () => {
    const { deps, deletions } = baseDeps()
    const result = await uploadBasemapArchive(deps)
    expect(result.parts.length).toBe(1)
    expect(deletions).toEqual(['hff-basemap-uploader'])
  })

  it('deletes the uploader when the subdomain cannot be resolved at all', async () => {
    const { deps, deletions } = baseDeps({
      getSubdomain: async () => null,
      wrangler: (args: string[]) =>
        args[0] === 'r2' && args[1] === 'bucket'
          ? { status: 0, output: '' }
          : { status: 0, output: 'no url here' },
    })
    await expect(uploadBasemapArchive(deps)).rejects.toThrow(/subdomain/)
    expect(deletions).toEqual(['hff-basemap-uploader'])
  })

  it('falls back to the deploy-output URL when the subdomain API fails', async () => {
    const { deps, deletions } = baseDeps({ getSubdomain: async () => null })
    const result = await uploadBasemapArchive(deps)
    expect(result.parts.length).toBe(1)
    expect(deletions).toEqual(['hff-basemap-uploader'])
  })

  it('deletes the uploader when the multipart flow fails mid-parts', async () => {
    const aborts: string[] = []
    const { deps, deletions } = baseDeps({
      fetchImpl: (async (url: string) => {
        if (url.endsWith('/init')) return jsonResponse({ uploadId: 'u-10' })
        if (url.includes('/part?')) return jsonResponse({ error: 'boom' }, false, 500)
        if (url.includes('/abort?')) {
          aborts.push(url)
          return jsonResponse({ aborted: true })
        }
        throw new Error(`unexpected ${url}`)
      }) as typeof fetch,
    })
    await expect(uploadBasemapArchive(deps)).rejects.toThrow(/part 1\/1 failed/)
    expect(deletions).toEqual(['hff-basemap-uploader'])
    expect(aborts.length).toBe(1)
  })

  it('survives a failed worker deletion and still reports the original failure', async () => {
    const { deps } = baseDeps({
      fetchImpl: (async (url: string) => {
        if (url.endsWith('/init')) return jsonResponse({ error: 'no' }, false, 500)
        throw new Error(`unexpected ${url}`)
      }) as typeof fetch,
      deleteUploader: async () => false,
    })
    await expect(uploadBasemapArchive(deps)).rejects.toThrow(/multipart init failed/)
  })

  it('attempts cleanup when the uploader deploy itself fails (partial success)', async () => {
    const { deps, deletions } = baseDeps({
      wrangler: (args: string[]) =>
        args[0] === 'r2' && args[1] === 'bucket'
          ? { status: 0, output: '' }
          : { status: 1, output: 'deploy broke' },
    })
    await expect(uploadBasemapArchive(deps)).rejects.toThrow(/uploader worker deploy failed/)
    expect(deletions).toEqual(['hff-basemap-uploader'])
  })

  it('preserves the original error when cleanup deletion rejects', async () => {
    const { deps } = baseDeps({
      fetchImpl: (async (url: string) => {
        if (url.endsWith('/init')) return jsonResponse({ error: 'no' }, false, 500)
        throw new Error(`unexpected ${url}`)
      }) as typeof fetch,
      deleteUploader: async () => {
        throw new Error('DELETE network failure')
      },
    })
    await expect(uploadBasemapArchive(deps)).rejects.toThrow(/multipart init failed/)
  })

  it('treats an already-existing bucket (10004 in spawnSync output array) as ready', async () => {
    // The real spawnSync result shape: output is [null, stdout, stderr] and
    // the code path must normalize it to text before searching (review
    // round 2: an array would never .includes('10004')).
    const normalized = normalizeWranglerResult({
      status: 1,
      output: [null, '', 'APIError code 10004: bucket already exists'],
      stdout: '',
      stderr: 'APIError code 10004: bucket already exists',
    })
    expect(normalized.output).toContain('10004')
    const { deps, deletions } = baseDeps({
      wrangler: (args: string[]) => {
        if (args[0] === 'r2' && args[1] === 'bucket') {
          return {
            status: 1,
            output: 'APIError: code 10004 — bucket already exists, and you own it',
          }
        }
        return {
          status: 0,
          output:
            'Deployed hff-basemap-uploader triggers (1.00 sec)\n  https://hff-basemap-uploader.subdomain-here.workers.dev',
        }
      },
    })
    const result = await uploadBasemapArchive(deps)
    expect(result.parts.length).toBe(1)
    expect(deletions).toEqual(['hff-basemap-uploader'])
  })
})

describe('composite etag partitioning is shared across upload routes', () => {
  it('computes the composite from the shared PART_SIZE partitioning', async () => {
    const bytes = 10
    const filePath = makeFixture(bytes)
    // 10 bytes at a 4-byte parting → 3 parts; the composite suffix must
    // equal the part count, and the default parting must be the shared
    // PART_SIZE constant (the SigV4 lane uses the same constant, so an
    // archive uploaded on either route verifies against the same etag).
    const etag = await compositeEtagForFile(filePath, bytes, 4)
    expect(etag).toMatch(/-3$/)
    expect(PART_SIZE).toBe(64 * 1024 * 1024)
    await expect(compositeEtagForFile(filePath, bytes)).resolves.toMatch(/-1$/)
  })

  it('derives BOTH routes\u2019 stored etags from their captured upload bodies across a partition boundary and verifies them against the skip decision', async () => {
    // A fixture spanning a partition boundary. The stored etag each route
    // binds to is derived from the bytes the route actually sent (R2
    // computes part md5s server-side from received content, the composite
    // is md5-of-part-md5s) — so a divergent parting in EITHER route
    // (round 2's 32-vs-64 MiB mismatch) changes the derived etag and fails
    // the skip decision here, on the route's own defaults.
    const bytes = PART_SIZE + 4096
    const filePath = makeFixture(bytes)

    function recordingFetch(
      calls: Array<{ url: string; init?: RequestInit }>,
      responder: (url: string) => FakeResponse,
    ): typeof fetch {
      return (async (url: string, init?: RequestInit) => {
        calls.push({ url, init })
        return responder(url)
      }) as typeof fetch
    }

    const sigCalls: Array<{ url: string; init?: RequestInit }> = []
    const sig = await r2MultipartUpload({
      filePath,
      bytes,
      credentials: { accountId: 'acct', accessKeyId: 'akid', secretAccessKey: 'secret' },
      fetchImpl: recordingFetch(sigCalls, (url) => {
        if (url.endsWith('?uploads'))
          return new Response('<UploadId>sig-u-1</UploadId>', { status: 200 })
        if (url.includes('partNumber=')) {
          return new Response(null, { status: 200, headers: { etag: `"${'e'.repeat(32)}"` } })
        }
        return new Response('<CompleteMultipartUploadResult></CompleteMultipartUploadResult>', {
          status: 200,
        })
      }),
      log: () => {},
    })

    const workerCalls: Array<{ url: string; init?: RequestInit }> = []
    let workerPart = 0
    await runUploaderFlow({
      baseUrl: 'https://uploader.test',
      secret: 's',
      filePath,
      bytes,
      fetchImpl: recordingFetch(workerCalls, (url) => {
        if (url.endsWith('/init')) return jsonResponse({ uploadId: 'w-u-1' })
        if (url.includes('/part?')) {
          workerPart += 1
          return jsonResponse({ part: workerPart, etag: 'w'.repeat(32) })
        }
        if (url.includes('/complete?')) return jsonResponse({ size: bytes })
        throw new Error(`unexpected ${url}`)
      }),
      log: () => {},
    })

    // Both routes sent exactly two parts: PART_SIZE across the boundary,
    // then the remainder.
    const etagFromCalls = (puts: Array<{ url: string; init?: RequestInit }>) =>
      compositeEtagFromDigests(
        puts.map((c) =>
          createHash('md5')
            .update(c.init!.body as Buffer)
            .digest(),
        ),
      )
    const sigPuts = sigCalls.filter((c) => c.url.includes('partNumber='))
    const workerPuts = workerCalls.filter((c) => c.url.includes('/part?'))
    expect(sigPuts.length).toBe(2)
    expect(workerPuts.length).toBe(2)
    expect((sigPuts[0]!.init!.body as Buffer).length).toBe(PART_SIZE)
    expect((sigPuts[1]!.init!.body as Buffer).length).toBe(4096)
    expect((workerPuts[0]!.init!.body as Buffer).length).toBe(PART_SIZE)
    expect((workerPuts[1]!.init!.body as Buffer).length).toBe(4096)
    expect(sig.parts).toBe(2)

    // The etags the routes bind to this content satisfy the deploy skip
    // decision, and a divergent parting would not.
    const compositeEtag = await compositeEtagForFile(filePath, bytes)
    const sigEtag = etagFromCalls(sigPuts)
    const workerEtag = etagFromCalls(workerPuts)
    expect(sigEtag).toBe(compositeEtag)
    expect(workerEtag).toBe(compositeEtag)
    expect(
      storedArchiveMatches({ size: bytes, etag: sigEtag }, { bytes, singleMd5: '', compositeEtag }),
    ).toBe(true)
    expect(
      storedArchiveMatches(
        { size: bytes, etag: workerEtag },
        { bytes, singleMd5: '', compositeEtag },
      ),
    ).toBe(true)
    const halved = await compositeEtagForFile(filePath, bytes, PART_SIZE / 2)
    expect(
      storedArchiveMatches({ size: bytes, etag: halved }, { bytes, singleMd5: '', compositeEtag }),
    ).toBe(false)
  }, 30000)
})

describe('storedArchiveMatches (etag-bound skip decision)', () => {
  const digests = [Buffer.alloc(16, 1), Buffer.alloc(16, 2), Buffer.alloc(16, 3)]
  const composite = compositeEtagFromDigests(digests)

  it('accepts a single-put object whose etag is the content md5', () => {
    expect(
      storedArchiveMatches(
        { size: 10, etag: 'abc' },
        { bytes: 10, singleMd5: 'abc', compositeEtag: composite },
      ),
    ).toBe(true)
  })

  it('accepts a multipart object whose composite etag matches', () => {
    expect(
      storedArchiveMatches(
        { size: 10, etag: composite },
        { bytes: 10, singleMd5: 'abc', compositeEtag: composite },
      ),
    ).toBe(true)
  })

  it('rejects a same-size object whose etag matches neither checksum (stale-marker scenario)', () => {
    expect(
      storedArchiveMatches(
        { size: 10, etag: 'other' },
        { bytes: 10, singleMd5: 'abc', compositeEtag: composite },
      ),
    ).toBe(false)
  })

  it('rejects size mismatches and missing stored objects', () => {
    expect(
      storedArchiveMatches(
        { size: 9, etag: 'abc' },
        { bytes: 10, singleMd5: 'abc', compositeEtag: composite },
      ),
    ).toBe(false)
    expect(
      storedArchiveMatches(null, { bytes: 10, singleMd5: 'abc', compositeEtag: composite }),
    ).toBe(false)
  })

  it('builds the composite etag deterministically from the part digests', () => {
    expect(composite).toMatch(/-3$/)
    expect(compositeEtagFromDigests(digests)).toBe(composite)
  })
})

describe('cf-worker basemap range responses (R2Range union)', () => {
  // The worker handler is imported directly; the env's BASEMAP.get returns
  // objects with each R2Range shape and the response must satisfy the
  // repository 206 invariant for every one of them.
  const worker = workerModule as unknown as {
    fetch: (request: Request, env: unknown) => Promise<Response>
  }

  function objectFor(range: Record<string, number>): Record<string, unknown> {
    const bytes = new Uint8Array(16384)
    return {
      size: 319957795,
      etag: 'x',
      httpEtag: '"x"',
      range,
      writeHttpMetadata: () => {},
      body: new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(bytes)
          c.close()
        },
      }),
    }
  }

  async function statusFor(range: Record<string, number>): Promise<Response> {
    const env = { BASEMAP: { get: async () => objectFor(range) } }
    const request = new Request('https://site.test/basemap/basemap.pmtiles', {
      headers: { range: 'bytes=0-16383' },
    })
    return worker.fetch(request, env)
  }

  it('answers 206 with content-range for the {offset,end} R2Range shape', async () => {
    const response = await statusFor({ offset: 0, end: 16384 })
    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 0-16383/319957795')
  })

  it('answers 206 with content-range for the {offset,length} R2Range shape', async () => {
    const response = await statusFor({ offset: 0, length: 16384 })
    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 0-16383/319957795')
  })

  it('answers 206 with an open-ended content-range for the {start} R2Range shape', async () => {
    const response = await statusFor({ start: 319957700 })
    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 319957700-319957794/319957795')
  })

  it('answers 200 when R2 reports no range at all', async () => {
    const env = { BASEMAP: { get: async () => objectFor({}) } }
    const request = new Request('https://site.test/basemap/basemap.pmtiles')
    const response = await worker.fetch(request, env)
    expect(response.status).toBe(200)
  })
})
