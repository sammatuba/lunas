import { createServer } from 'node:http'
import next from 'next'
import { directoryRequest } from './directory-request.mjs'

const app = next({ dev: true, hostname: 'localhost', port: 3003 })
await app.prepare()
const handle = app.getRequestHandler()
createServer((req, res) => {
  if (!directoryRequest(req, res)) void handle(req, res)
}).listen(3003, 'localhost', () => console.log('Lunas dev at http://localhost:3003'))
