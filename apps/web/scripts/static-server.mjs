// Static file server for the exported site (e2e, verify, and local prod
// preview). Serves out/ with the behaviors the site depends on that a bare
// `npx serve` does not guarantee:
//   1. HTTP Range support (PMTiles map tiles are read
//      with byte-range requests; PMTiles/206 responses bypass service-worker
//      caches by repository invariant, so the origin must handle them).
//   2. Pretty URLs: /facilities/X resolves facilities/X.html, /about
//      resolves about.html — matching Cloudflare Workers assets behavior.
//   3. gzip for text assets — production (Cloudflare) serves compressed
//      responses, and the perf budgets must measure production-like
//      transfer, not inflated raw bytes (L-024 lesson: audit what ships).
//   4. Apply the same browser policies as the exported _headers file.
// Usage: node scripts/static-server.mjs <dir> [port]
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { directoryRequest } from './directory-request.mjs'

const root = path.resolve(process.argv[2] ?? 'out')
const port = Number.parseInt(process.argv[3] ?? '3003', 10)

// The export uses exact paths and trailing wildcard rules only. Read them
// once per server start so browser tests cover the actual production policy.
const policies = readFileSync(path.join(root, '_headers'), 'utf8')
  .trim()
  .split(/\r?\n\s*\r?\n/)
  .map((block) => {
    const [route, ...lines] = block.split(/\r?\n/)
    return {
      route,
      fields: lines.map((line) => {
        if (line.trim().startsWith('! ')) return [line.trim().slice(2), null]
        const i = line.indexOf(':')
        if (i < 1) throw new Error('Invalid header: ' + line)
        return [line.slice(0, i).trim(), line.slice(i + 1).trim()]
      }),
    }
  })

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.pmtiles': 'application/octet-stream',
  '.wasm': 'application/wasm',
}

function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0])
  const safe = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '')
  const base = path.join(root, safe)
  if (base !== root && !base.startsWith(root + path.sep)) return null
  if (existsSync(base) && statSync(base).isFile()) return base
  // Pretty URL: /about → about.html, /facilities/X → facilities/X.html
  const htmlPath = `${base}.html`
  if (existsSync(htmlPath) && statSync(htmlPath).isFile()) return htmlPath
  // Directory-style: /about/ → about/index.html
  const indexPath = path.join(base, 'index.html')
  if (existsSync(indexPath) && statSync(indexPath).isFile()) return indexPath
  return null
}

const COMPRESSIBLE = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.webmanifest',
  '.xml',
  '.txt',
  '.md',
  '.svg',
])

// Compressed buffers cached per file (keyed by mtime so a rebuild invalidates).
const gzipCache = new Map()

const server = http.createServer((req, res) => {
  if (directoryRequest(req, res)) return
  const url = req.url ?? '/'
  const pathname = url.split('?')[0]
  for (const { route, fields } of policies) {
    if (route.endsWith('*') ? pathname.startsWith(route.slice(0, -1)) : pathname === route) {
      for (const [key, value] of fields) {
        if (value === null) res.removeHeader(key)
        else res.setHeader(key, value)
      }
    }
  }
  let file
  try {
    file = resolveFile(url)
  } catch {
    res.writeHead(400)
    res.end()
    return
  }
  if (!file) {
    const notFound = path.join(root, '404.html')
    if (existsSync(notFound)) {
      res.writeHead(404, { 'content-type': MIME['.html'] })
      createReadStream(notFound).pipe(res)
    } else {
      res.writeHead(404)
      res.end('Not found')
    }
    return
  }

  const stat = statSync(file)
  const ext = path.extname(file).toLowerCase()
  const type = MIME[ext] ?? 'application/octet-stream'
  const range = req.headers.range

  if (range) {
    const match = range.match(/^bytes=(\d*)-(\d*)$/)
    if (match) {
      const start = match[1] === '' ? null : Number.parseInt(match[1], 10)
      const end = match[2] === '' ? null : Number.parseInt(match[2], 10)
      let rangeStart = start ?? 0
      let rangeEnd = end ?? stat.size - 1
      if (start === null && end !== null) {
        // suffix range: last N bytes
        rangeStart = Math.max(0, stat.size - end)
        rangeEnd = stat.size - 1
      }
      rangeEnd = Math.min(rangeEnd, stat.size - 1)
      if (rangeStart > rangeEnd || rangeStart >= stat.size) {
        res.writeHead(416, { 'content-range': `bytes */${stat.size}` })
        res.end()
        return
      }
      res.writeHead(206, {
        'content-type': type,
        'content-length': rangeEnd - rangeStart + 1,
        'content-range': `bytes ${rangeStart}-${rangeEnd}/${stat.size}`,
        'accept-ranges': 'bytes',
      })
      createReadStream(file, { start: rangeStart, end: rangeEnd }).pipe(res)
      return
    }
  }

  const acceptsGzip =
    COMPRESSIBLE.has(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))
  if (acceptsGzip) {
    const cacheKey = `${file}:${stat.mtimeMs}`
    let body = gzipCache.get(cacheKey)
    if (!body) {
      body = gzipSync(readFileSync(file))
      gzipCache.set(cacheKey, body)
      if (gzipCache.size > 500) {
        gzipCache.delete(gzipCache.keys().next().value)
      }
    }
    res.writeHead(200, {
      'content-type': type,
      'content-encoding': 'gzip',
      'content-length': body.byteLength,
      'cache-control': res.getHeader('cache-control') ?? 'no-store',
    })
    res.end(body)
    return
  }

  res.writeHead(200, {
    'content-type': type,
    'content-length': stat.size,
    'accept-ranges': 'bytes',
  })
  createReadStream(file).pipe(res)
})

server.listen(port, () => {
  console.log(`static-server: serving ${root} on http://localhost:${port}`)
})
