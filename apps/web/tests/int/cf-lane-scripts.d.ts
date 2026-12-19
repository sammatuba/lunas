// Ambient declarations for the review tests of the R2 deploy lane. The lane
// scripts are dependency-free .mjs executed directly by node; these types
// only make them importable from the app tsconfig's test graph (which does
// not allowJs). The R2 shapes mirror what cf-worker/index.ts uses and are
// structurally compatible with @cloudflare/workers-types — never load both
// in one program (see tests/int/worker-globals.d.ts).
declare module '../../scripts/cf-basemap-upload.mjs' {
  export const UPLOADER_NAME: string
  export const PART_SIZE: number
  export function sha256File(filePath: string): Promise<string>
  export function filePartDigests(
    filePath: string,
    bytes: number,
    partSize?: number,
  ): Promise<Buffer[]>
  export function compositeEtagFromDigests(digests: Buffer[]): string
  export function compositeEtagForFile(
    filePath: string,
    bytes: number,
    partSize?: number,
  ): Promise<string>
  export function normalizeWranglerResult(result: {
    status: number | null
    stdout?: string | null
    stderr?: string | null
    output?: unknown
  }): { status: number | null; output: string }
  export function storedArchiveMatches(
    stored: { size: number; etag: string } | null | undefined,
    options: { bytes: number; singleMd5: string; compositeEtag: string },
  ): boolean
  export function runUploaderFlow(options: {
    baseUrl: string
    secret: string
    filePath: string
    bytes: number
    partSize?: number
    fetchImpl?: typeof fetch
    log?: (message: string) => void
  }): Promise<{ parts: Array<{ part: number; etag: string }>; bytes: number }>
  export function uploadBasemapArchive(options?: {
    basemapPath?: string
    bytes?: number
    accountId?: string
    token?: string
    wrangler?: (args: string[]) => { status: number | null; output: string }
    fetchImpl?: typeof fetch
    getSubdomain?: () => Promise<string | null>
    deleteUploader?: (name: string) => Promise<boolean>
    putMarker?: (body: string) => Promise<boolean>
    log?: (message: string) => void
    // Test harnesses pass extra bookkeeping keys alongside the seams.
    [key: string]: unknown
  }): Promise<{ parts: Array<{ part: number; etag: string }>; bytes: number }>
}

declare module '../../scripts/r2-rest.mjs' {
  export function readWranglerOAuthToken(): string | null
  export function getAccountId(token: string): Promise<string | null>
  export function getWorkersSubdomain(token: string, accountId: string): Promise<string | null>
  export function deleteWorkerScript(
    token: string,
    accountId: string,
    name: string,
  ): Promise<boolean>
  export function r2PutSmallObject(
    token: string,
    accountId: string,
    bucket: string,
    key: string,
    body: string,
    contentType: string,
  ): Promise<boolean>
  export function r2ObjectMeta(
    token: string,
    accountId: string,
    bucket: string,
    key: string,
  ): Promise<{ size: number; etag: string } | null>
}

// Minimal R2 shapes for the cf-worker range unit tests (same program rule
// as above).
declare interface R2Range {
  offset?: number
  length?: number
  end?: number
  start?: number
}
declare interface R2ObjectBody {
  size: number
  etag: string
  httpEtag: string
  range?: R2Range
  writeHttpMetadata(headers: Headers): void
  body: ReadableStream<Uint8Array>
}
declare interface R2Bucket {
  get(key: string, options?: { range: Headers }): Promise<R2ObjectBody | null>
}
declare interface Fetcher {
  fetch(request: Request): Promise<Response>
}
