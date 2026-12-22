// Upload the basemap archive to R2 without dashboard-created S3
// credentials (L-032). The edge caps API request bodies at ~304 MiB (HTTP
// 413 above it) and wrangler's object put caps at 300 MiB client-side,
// while the archive is ~305 MiB — so the bytes travel as R2 multipart
// parts (each far under the cap) through a temporary, secret-guarded
// uploader worker (cf-basemap-uploader/) driven entirely by wrangler's
// OAuth token. The worker is deleted when this run ends, success or
// failure; on failure the multipart upload is aborted so no orphaned parts
// linger (R2 bills unfinished parts). A sibling .sha256 marker object is
// written for provenance; the deploy lane's skip decision (cf-deploy.mjs)
// is bound to the stored object itself via its size and its etag — a
// single-put etag is the content md5 and a multipart etag is the composite
// md5-of-part-md5s with a "-N" suffix, so identical content always
// verifies without a second mutable marker object.
//
// Orchestration is exported behind injected seams (fetch, wrangler spawn,
// subdomain, worker deletion) so the failure paths are unit-testable:
// process.exit is never called inside cleanup-protected code.
import { spawnSync } from 'node:child_process'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { open } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  deleteWorkerScript,
  getAccountId,
  getWorkersSubdomain,
  r2PutSmallObject,
  readWranglerOAuthToken,
} from './r2-rest.mjs'

export const UPLOADER_NAME = 'hff-basemap-uploader'
export const PART_SIZE = 64 * 1024 * 1024
export const R2_BUCKET = 'hff-basemap'
export const R2_OBJECT_KEY = 'basemap.pmtiles'

// spawnSync().output is the array [null, stdout, stderr] — the lane's
// checks need the combined text as one string (review round 2: an array
// would never .includes('10004'), so an already-existing bucket read as a
// failure).
export function normalizeWranglerResult(result) {
  return {
    status: result.status,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  }
}

export async function sha256File(filePath) {
  const hash = createHash('sha256')
  const bytes = statSync(filePath).size
  const handle = await open(filePath, 'r')
  try {
    let position = 0
    const chunk = Buffer.alloc(4 * 1024 * 1024)
    while (position < bytes) {
      const length = Math.min(chunk.length, bytes - position)
      await handle.read(chunk, 0, length, position)
      hash.update(length === chunk.length ? chunk : chunk.subarray(0, length))
      position += length
    }
  } finally {
    await handle.close()
  }
  return hash.digest('hex')
}

// MD5 of each PART_SIZE-sized part, in order — the input to the composite
// multipart etag. The parting MUST match the upload's parting.
export async function filePartDigests(filePath, bytes, partSize = PART_SIZE) {
  const digests = []
  const handle = await open(filePath, 'r')
  try {
    const partCount = Math.ceil(bytes / partSize)
    for (let partNumber = 1; partNumber <= partCount; partNumber += 1) {
      const length = Math.min(partSize, bytes - (partNumber - 1) * partSize)
      const chunk = Buffer.alloc(length)
      await handle.read(chunk, 0, length, (partNumber - 1) * partSize)
      digests.push(createHash('md5').update(chunk).digest())
    }
  } finally {
    await handle.close()
  }
  return digests
}

export function compositeEtagFromDigests(digests) {
  const combined = createHash('md5').update(Buffer.concat(digests)).digest('hex')
  return `${combined}-${digests.length}`
}

// Single source of the composite etag for a local archive: the parting must
// match the upload's parting (every multipart route must use PART_SIZE), or
// the deploy lane's etag-bound skip decision can never verify a match.
export async function compositeEtagForFile(filePath, bytes, partSize = PART_SIZE) {
  return compositeEtagFromDigests(await filePartDigests(filePath, bytes, partSize))
}

// RFC 3986 encoding as required by SigV4: A-Za-z0-9-._~ stay literal.
function awsUriEncode(value) {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

function sigv4Headers({
  method,
  host,
  canonicalUri,
  canonicalQuery,
  accessKeyId,
  secretAccessKey,
}) {
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '')
  const dateStamp = amzDate.slice(0, 8)
  const headers = {
    host,
    'x-amz-content-sha256': 'UNSIGNED-PAYLOAD',
    'x-amz-date': amzDate,
  }
  const names = Object.keys(headers).sort()
  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    names.map((name) => `${name}:${headers[name]}\n`).join(''),
    names.join(';'),
    'UNSIGNED-PAYLOAD',
  ].join('\n')
  const scope = `${dateStamp}/auto/s3/aws4_request`
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    createHash('sha256').update(canonicalRequest, 'utf8').digest('hex'),
  ].join('\n')
  const chain = (key, value) => createHmac('sha256', key).update(value, 'utf8').digest()
  const signingKey = chain(
    chain(chain(chain(`AWS4${secretAccessKey}`, dateStamp), 'auto'), 's3'),
    'aws4_request',
  )
  const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex')
  return {
    ...headers,
    Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
  }
}

// R2 S3 multipart (SigV4, UNSIGNED-PAYLOAD) — the dashboard-credential
// upload route. It partitions at the shared PART_SIZE so an archive
// uploaded on either multipart route produces the same composite etag and
// the deploy lane's etag-bound skip decision can verify it (review round
// 3: divergent partings made SigV4-uploaded archives permanently
// unverifiable as unchanged).
export async function r2MultipartUpload({
  filePath,
  bytes,
  credentials,
  partSize = PART_SIZE,
  fetchImpl = fetch,
  log = () => {},
}) {
  if (!credentials) throw new Error('R2 S3 multipart upload requires credentials')
  const host = `${credentials.accountId}.r2.cloudflarestorage.com`
  const base = `https://${host}/${R2_BUCKET}/${R2_OBJECT_KEY}`
  const partCount = Math.ceil(bytes / partSize)

  const create = await fetchImpl(`${base}?uploads`, {
    method: 'POST',
    headers: sigv4Headers({
      method: 'POST',
      host,
      canonicalUri: `/${R2_BUCKET}/${R2_OBJECT_KEY}`,
      canonicalQuery: 'uploads=',
      accessKeyId: credentials.accessKeyId,
      secretAccessKey: credentials.secretAccessKey,
    }),
  })
  const createBody = await create.text()
  if (!create.ok) {
    throw new Error(
      `R2 CreateMultipartUpload failed: HTTP ${create.status} — ${createBody.slice(0, 300)}`,
    )
  }
  const uploadId = /<UploadId>([^<]+)<\/UploadId>/.exec(createBody)?.[1]
  if (!uploadId) {
    throw new Error(`R2 CreateMultipartUpload returned no UploadId — ${createBody.slice(0, 300)}`)
  }

  const uploaded = []
  try {
    const handle = await open(filePath, 'r')
    try {
      for (let partNumber = 1; partNumber <= partCount; partNumber += 1) {
        const length = Math.min(partSize, bytes - (partNumber - 1) * partSize)
        const chunk = Buffer.alloc(length)
        await handle.read(chunk, 0, length, (partNumber - 1) * partSize)
        const query = `partNumber=${partNumber}&uploadId=${awsUriEncode(uploadId)}`
        const part = await fetchImpl(`${base}?${query}`, {
          method: 'PUT',
          headers: sigv4Headers({
            method: 'PUT',
            host,
            canonicalUri: `/${R2_BUCKET}/${R2_OBJECT_KEY}`,
            canonicalQuery: query,
            accessKeyId: credentials.accessKeyId,
            secretAccessKey: credentials.secretAccessKey,
          }),
          body: chunk,
        })
        if (!part.ok) throw new Error(`part ${partNumber}/${partCount} failed: HTTP ${part.status}`)
        const etag = part.headers.get('etag')
        if (!etag) throw new Error(`part ${partNumber}/${partCount} returned no ETag`)
        uploaded.push(`<Part><PartNumber>${partNumber}</PartNumber><ETag>${etag}</ETag></Part>`)
        log(`uploaded part ${partNumber}/${partCount}`)
      }
    } finally {
      await handle.close()
    }

    const complete = await fetchImpl(`${base}?uploadId=${awsUriEncode(uploadId)}`, {
      method: 'POST',
      headers: {
        ...sigv4Headers({
          method: 'POST',
          host,
          canonicalUri: `/${R2_BUCKET}/${R2_OBJECT_KEY}`,
          canonicalQuery: `uploadId=${awsUriEncode(uploadId)}`,
          accessKeyId: credentials.accessKeyId,
          secretAccessKey: credentials.secretAccessKey,
        }),
        'content-type': 'application/xml',
      },
      body: `<CompleteMultipartUpload>${uploaded.join('')}</CompleteMultipartUpload>`,
    })
    const completeBody = await complete.text()
    if (!complete.ok || completeBody.includes('<Error>')) {
      throw new Error(`complete failed: ${completeBody.slice(0, 300)}`)
    }
  } catch (error) {
    // Abort so orphaned parts never linger (R2 bills unfinished parts).
    await fetchImpl(`${base}?uploadId=${awsUriEncode(uploadId)}`, {
      method: 'DELETE',
      headers: sigv4Headers({
        method: 'DELETE',
        host,
        canonicalUri: `/${R2_BUCKET}/${R2_OBJECT_KEY}`,
        canonicalQuery: `uploadId=${awsUriEncode(uploadId)}`,
        accessKeyId: credentials.accessKeyId,
        secretAccessKey: credentials.secretAccessKey,
      }),
    }).catch(() => {})
    throw error
  }
  return { parts: partCount, bytes }
}

// Skip decision for cf-deploy.mjs: the stored object itself carries the
// checksum evidence (single-put etag = content md5; multipart etag =
// composite md5-of-part-md5s), so a stale or missing marker can never
// cause a false skip.
export function storedArchiveMatches(stored, { bytes, singleMd5, compositeEtag }) {
  return Boolean(
    stored && stored.size === bytes && (stored.etag === singleMd5 || stored.etag === compositeEtag),
  )
}

// One init → parts → complete pass against the uploader worker. Aborts the
// multipart upload best-effort before rethrowing any stage failure, so the
// orchestrator's finally only ever has to deal with the worker itself.
export async function runUploaderFlow({
  baseUrl,
  secret,
  filePath,
  bytes,
  partSize = PART_SIZE,
  fetchImpl = fetch,
  log = () => {},
}) {
  const headers = { 'x-uploader-secret': secret }
  let uploadId = null
  try {
    const init = await fetchImpl(`${baseUrl}/init`, { method: 'POST', headers })
    if (!init.ok) {
      throw new Error(
        `multipart init failed: HTTP ${init.status} — ${(await init.text()).slice(0, 300)}`,
      )
    }
    uploadId = (await init.json()).uploadId

    const partCount = Math.ceil(bytes / partSize)
    const parts = []
    const handle = await open(filePath, 'r')
    try {
      for (let partNumber = 1; partNumber <= partCount; partNumber += 1) {
        const length = Math.min(partSize, bytes - (partNumber - 1) * partSize)
        const chunk = Buffer.alloc(length)
        await handle.read(chunk, 0, length, (partNumber - 1) * partSize)
        const part = await fetchImpl(
          `${baseUrl}/part?uploadId=${encodeURIComponent(uploadId)}&part=${partNumber}`,
          {
            method: 'PUT',
            headers: { ...headers, 'content-type': 'application/octet-stream' },
            body: chunk,
          },
        )
        if (!part.ok) {
          throw new Error(
            `part ${partNumber}/${partCount} failed: HTTP ${part.status} — ${(await part.text()).slice(0, 300)}`,
          )
        }
        const { etag } = await part.json()
        if (!etag) throw new Error(`part ${partNumber}/${partCount} returned no etag`)
        parts.push({ part: partNumber, etag })
        log(`uploaded part ${partNumber}/${partCount}`)
      }
    } finally {
      await handle.close()
    }

    const complete = await fetchImpl(
      `${baseUrl}/complete?uploadId=${encodeURIComponent(uploadId)}`,
      {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ parts }),
      },
    )
    if (!complete.ok) {
      throw new Error(
        `complete failed: HTTP ${complete.status} — ${(await complete.text()).slice(0, 300)}`,
      )
    }
    const stored = await complete.json()
    if (Number(stored.size) !== bytes) {
      throw new Error(`stored size ${stored.size} does not match local ${bytes}`)
    }
    return { parts, bytes: Number(stored.size) }
  } catch (error) {
    if (uploadId) {
      await fetchImpl(`${baseUrl}/abort?uploadId=${encodeURIComponent(uploadId)}`, {
        method: 'POST',
        headers,
      }).catch(() => {})
    }
    throw error
  }
}

// Full run: ensure bucket → deploy ephemeral uploader → flow → marker →
// delete uploader (on every exit path). Throws on failure; never calls
// process.exit.
export async function uploadBasemapArchive({
  basemapPath,
  bytes = statSync(basemapPath).size,
  accountId,
  token,
  wrangler = (args) => {
    const result = spawnSync('pnpm', ['exec', 'wrangler', ...args], {
      cwd: path.resolve(import.meta.dirname, '..'),
      stdio: ['inherit', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
      timeout: 5 * 60 * 1000,
      killSignal: 'SIGKILL',
    })
    return normalizeWranglerResult(result)
  },
  fetchImpl = fetch,
  getSubdomain = () => getWorkersSubdomain(token, accountId),
  deleteUploader = (name) => deleteWorkerScript(token, accountId, name),
  putMarker = (body) =>
    r2PutSmallObject(token, accountId, R2_BUCKET, `${R2_OBJECT_KEY}.sha256`, body, 'text/plain'),
  log = console.log,
} = {}) {
  // 1. Bucket (idempotent; code 10004 "already exists" means READY).
  const bucket = wrangler(['r2', 'bucket', 'create', R2_BUCKET])
  if (bucket.status !== 0 && !bucket.output.includes('10004')) {
    throw new Error(`could not ensure bucket ${R2_BUCKET}: ${bucket.output.slice(-300)}`)
  }

  // 2. Deploy the ephemeral uploader with a per-run secret (never
  //    persisted), inside the cleanup-protected region: a deploy can fail
  //    after a partial success (script uploaded, triggers failed), so the
  //    deletion attempt must run on that path too (review round 2).
  const secret = randomBytes(24).toString('hex')
  let deploy
  try {
    deploy = wrangler([
      'deploy',
      '--config',
      'cf-basemap-uploader/wrangler.jsonc',
      '--var',
      `UPLOADER_SECRET:${secret}`,
    ])
    if (deploy.status !== 0) throw new Error('uploader worker deploy failed')

    // 2b. Resolve the uploader URL — the workers.dev URL in the deploy
    //     output is the fallback when the subdomain API is unavailable.
    let subdomain = await getSubdomain()
    if (!subdomain) {
      const match = new RegExp(`https://${UPLOADER_NAME}\\.([a-z0-9-]+)\\.workers\\.dev`).exec(
        deploy.output,
      )
      subdomain = match?.[1]
    }
    if (!subdomain) throw new Error('could not resolve the uploader workers.dev subdomain')
    const baseUrl = `https://${UPLOADER_NAME}.${subdomain}.workers.dev`

    // 3. Stream the parts and complete the multipart upload.
    const flow = await runUploaderFlow({
      baseUrl,
      secret,
      filePath: basemapPath,
      bytes,
      fetchImpl,
      log,
    })
    log(`basemap archive uploaded (${flow.parts.length} parts, ${flow.bytes} B)`)

    // 4. Provenance marker (best-effort; the skip decision uses the
    //    object's own etag, so a marker failure is cosmetic).
    const markerOk = await putMarker(await sha256File(basemapPath))
    if (!markerOk) log('warning — sha256 marker upload failed')
    return flow
  } finally {
    // 5. The uploader is ephemeral — deleted on every exit path. A rejected
    //    deletion must not mask the original failure (review round 2).
    try {
      const deleted = await deleteUploader(UPLOADER_NAME)
      if (!deleted) {
        log(
          `warning — could not delete ${UPLOADER_NAME}; remove it manually (wrangler delete --name ${UPLOADER_NAME})`,
        )
      }
    } catch (deletionError) {
      log(
        `warning — uploader deletion failed (${deletionError.message}); remove it manually (wrangler delete --name ${UPLOADER_NAME})`,
      )
    }
  }
}

async function main() {
  const appDir = path.resolve(import.meta.dirname, '..')
  const basemapPath = path.join(appDir, 'out', 'basemap', 'basemap.pmtiles')
  if (!existsSync(basemapPath)) {
    throw new Error(`missing basemap archive ${basemapPath} — run the build first`)
  }
  const token = readWranglerOAuthToken()
  if (!token) {
    throw new Error(
      'no wrangler OAuth token found (set XDG_CONFIG_HOME to the path holding .wrangler/config)',
    )
  }
  const accountId = await getAccountId(token)
  if (!accountId)
    throw new Error('could not resolve the Cloudflare account id with the OAuth token')

  await uploadBasemapArchive({ basemapPath, accountId, token })
  console.log('cf-basemap-upload: done')
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    await main()
  } catch (error) {
    console.error(`cf-basemap-upload: ${error.message}`)
    process.exitCode = 1
  }
}
