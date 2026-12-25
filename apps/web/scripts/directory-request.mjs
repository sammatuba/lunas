// Use the Worker handler for both local preview and the Next dev server.
import { Readable } from 'node:stream'
import { tsImport } from 'tsx/esm/api'

const { directory } = await tsImport('../cf-worker/directory.ts', import.meta.url)

export function directoryRequest(req, res) {
  if (req.url?.split('?')[0] !== '/api/directory') return false
  const request = new Request(`http://${req.headers.host}/api/directory`, {
    method: req.method,
    headers: req.headers,
    body: req.method === 'POST' ? Readable.toWeb(req) : undefined,
    duplex: 'half',
  })
  void directory(request)
    .then(async (response) => {
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(Buffer.from(await response.arrayBuffer()))
    })
    .catch(() => {
      res.writeHead(503)
      res.end()
    })
  return true
}
