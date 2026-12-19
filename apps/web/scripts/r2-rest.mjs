// Shared Cloudflare REST helpers for the R2 deploy lanes. The credential is
// wrangler's own OAuth token read from wrangler's config store (the same
// token wrangler itself uses for `r2 bucket create` and `deploy`, which is
// why these lanes require XDG_CONFIG_HOME to point at wrangler's config —
// see HANDOFF). No secrets live in this repository.
import { existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_BASE = 'https://api.cloudflare.com/client/v4'

export function readWranglerOAuthToken() {
  const bases = [
    ...(process.env.XDG_CONFIG_HOME ? [process.env.XDG_CONFIG_HOME] : []),
    path.join(os.homedir(), '.config'),
  ]
  for (const base of bases) {
    const configPath = path.join(base, '.wrangler', 'config', 'default.toml')
    if (!existsSync(configPath)) continue
    const match = /^oauth_token = "(.+)"/m.exec(readFileSync(configPath, 'utf8'))
    if (match) return match[1]
  }
  return null
}

async function cfApi(token, resourcePath, init = {}) {
  const response = await fetch(`${API_BASE}${resourcePath}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  })
  return response
}

// Single-account OAuth tokens: the first account is the deploy target.
export async function getAccountId(token) {
  const response = await cfApi(token, '/accounts')
  if (!response.ok) return null
  const body = await response.json()
  return body.result?.[0]?.id ?? null
}

// Metadata (size/etag) for one object, or null when it does not exist.
export async function r2ObjectMeta(token, accountId, bucket, key) {
  const response = await cfApi(
    token,
    `/accounts/${accountId}/r2/buckets/${bucket}/objects?prefix=${encodeURIComponent(key)}`,
  )
  if (!response.ok) return null
  const body = await response.json()
  const found = (body.result ?? []).find((object) => object.key === key)
  return found ? { size: Number(found.size), etag: String(found.etag) } : null
}

// Full body of a small object as text, or null when it does not exist.
export async function r2ObjectText(token, accountId, bucket, key) {
  const response = await cfApi(
    token,
    `/accounts/${accountId}/r2/buckets/${bucket}/objects/${encodeURIComponent(key)}`,
  )
  if (!response.ok) return null
  return response.text()
}

// Small bodies only (<1 MiB) — the edge rejects large API request bodies.
export async function r2PutSmallObject(token, accountId, bucket, key, body, contentType) {
  const response = await cfApi(
    token,
    `/accounts/${accountId}/r2/buckets/${bucket}/objects/${encodeURIComponent(key)}`,
    { method: 'PUT', body, headers: { 'content-type': contentType } },
  )
  return response.ok
}

export async function getWorkersSubdomain(token, accountId) {
  const response = await cfApi(token, `/accounts/${accountId}/workers/subdomain`)
  if (!response.ok) return null
  const body = await response.json()
  return body.result?.subdomain ?? null
}

export async function deleteWorkerScript(token, accountId, name) {
  const response = await cfApi(token, `/accounts/${accountId}/workers/scripts/${name}`, {
    method: 'DELETE',
  })
  return response.ok || response.status === 404
}
