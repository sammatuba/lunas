// IndexNow ping (Amendment 5 phase 3 exploration): submits changed URLs to
// the IndexNow consortium (Bing, Seznam, Yandex and friends) so a monthly
// data refresh reindexes within minutes instead of waiting for the next
// crawl. DRY-RUN BY DEFAULT — pass --apply to actually POST. The key lives
// in indexnow.key (committed, stable across builds) and must be served at
// /{key}.txt (postbuild stages it into out/).
// Usage: node scripts/ping-indexnow.mjs [--apply] [--url https://host] [--file urls.txt]
import { readFileSync } from 'node:fs'
import path from 'node:path'

const appDir = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const apply = args.includes('--apply')
const urlFlag = args.indexOf('--url')
const fileFlag = args.indexOf('--file')

const key = readFileSync(path.join(appDir, 'indexnow.key'), 'utf8').trim()
const siteUrl = (
  urlFlag >= 0 && args[urlFlag + 1] ? args[urlFlag + 1] : (process.env.NEXT_PUBLIC_SERVER_URL ?? '')
).replace(/\/$/, '')
if (!siteUrl) {
  console.error('ping-indexnow: no site URL — pass --url or set NEXT_PUBLIC_SERVER_URL')
  process.exit(1)
}

const defaultUrls = ['/', '/about', '/llms.txt']
const extraUrls =
  fileFlag >= 0 && args[fileFlag + 1]
    ? readFileSync(path.resolve(args[fileFlag + 1]), 'utf8')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith('/'))
    : []

const urlList = [...defaultUrls, ...extraUrls].map((pathname) => `${siteUrl}${pathname}`)
const payload = {
  host: new URL(siteUrl).host,
  key,
  keyLocation: `${siteUrl}/${key}.txt`,
  urlList,
}

console.log(
  `ping-indexnow: ${apply ? 'APPLY — posting' : 'dry run (pass --apply to post)'} payload:`,
)
console.log(
  JSON.stringify(
    {
      ...payload,
      urlList: `${urlList.length} URLs (showing first 3)`,
      preview: urlList.slice(0, 3),
    },
    null,
    2,
  ),
)

if (!apply) {
  console.log(
    `ping-indexnow: key file must be served at ${payload.keyLocation} (postbuild stages it)`,
  )
  process.exit(0)
}

// IndexNow accepts up to 10,000 URLs per request; this POC submits the
// shell URLs and any --file list verbatim.
const response = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify(payload),
})
console.log(
  `ping-indexnow: HTTP ${response.status} (${response.status === 200 || response.status === 202 ? 'accepted' : 'see IndexNow docs for the code'})`,
)
if (!response.ok) {
  process.exit(1)
}
