// Ephemeral multipart uploader for the >300 MiB basemap archive (L-032).
// Cloudflare's edge caps request bodies at ~304 MiB (HTTP 413 above it) and
// wrangler's object put caps at 300 MiB client-side, so the 305 MiB archive
// cannot travel as a single request — and the R2 S3 multipart lane needs
// dashboard-created S3 credentials. Workers' R2 API has no such caps, so
// scripts/cf-basemap-upload.mjs deploys THIS worker (with the BASEMAP
// binding) for the duration of one upload run and deletes it afterwards:
// the driver streams sub-cap parts through /part and completes the
// multipart upload server-side. Secret-guarded; the object key is
// hardcoded so the route can never write anything else.
interface Env {
  BASEMAP: R2Bucket
  UPLOADER_SECRET: string
}

const OBJECT_KEY = 'basemap.pmtiles'

export default {
  async fetch(request, env): Promise<Response> {
    if (request.headers.get('x-uploader-secret') !== env.UPLOADER_SECRET) {
      return new Response('forbidden', { status: 403 })
    }
    const url = new URL(request.url)
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      })
    try {
      if (url.pathname === '/init' && request.method === 'POST') {
        const multipart = await env.BASEMAP.createMultipartUpload(OBJECT_KEY)
        return json({ uploadId: multipart.uploadId })
      }
      if (url.pathname === '/part' && request.method === 'PUT') {
        const uploadId = url.searchParams.get('uploadId')
        const part = Number(url.searchParams.get('part'))
        if (!uploadId || !Number.isInteger(part) || part < 1) {
          return json({ error: 'uploadId and integer part are required' }, 400)
        }
        if (!request.body) return json({ error: 'part body is required' }, 400)
        const multipart = env.BASEMAP.resumeMultipartUpload(OBJECT_KEY, uploadId)
        const uploaded = await multipart.uploadPart(part, request.body)
        return json({ part: uploaded.partNumber, etag: uploaded.etag })
      }
      if (url.pathname === '/complete' && request.method === 'POST') {
        const uploadId = url.searchParams.get('uploadId')
        if (!uploadId) return json({ error: 'uploadId is required' }, 400)
        const body = (await request.json()) as { parts: Array<{ part: number; etag: string }> }
        const multipart = env.BASEMAP.resumeMultipartUpload(OBJECT_KEY, uploadId)
        const object = await multipart.complete(
          body.parts.map((p) => ({ partNumber: p.part, etag: p.etag })),
        )
        return json({ size: object.size, etag: object.httpEtag })
      }
      if (url.pathname === '/abort' && request.method === 'POST') {
        const uploadId = url.searchParams.get('uploadId')
        if (!uploadId) return json({ error: 'uploadId is required' }, 400)
        const multipart = env.BASEMAP.resumeMultipartUpload(OBJECT_KEY, uploadId)
        await multipart.abort()
        return json({ aborted: true })
      }
      return json({ error: 'not found' }, 404)
    } catch (error) {
      return json({ error: String((error as Error)?.message ?? error) }, 500)
    }
  },
} satisfies ExportedHandler<Env>
