// Minimal ambient worker globals. tests/int/mcp-worker.int.spec.ts imports
// mcp-worker/index.ts, which drags that file into the app tsconfig's
// compilation (DOM lib, no @cloudflare/workers-types). mcp-worker has its
// own tsconfig for the real typecheck; these declarations only make the
// pulled-in file type-resolvable in the test graph. Structurally compatible
// with @cloudflare/workers-types; never load both in one program.
declare interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  first<T = unknown>(colName?: string): Promise<T | null>
  all<T = unknown>(): Promise<{ results: T[] }>
}
declare interface D1Database {
  prepare(query: string): D1PreparedStatement
}
declare interface ExportedHandler<Env> {
  fetch(
    request: Request,
    env: Env,
    ctx?: { waitUntil(promise: Promise<unknown>): void },
  ): Response | Promise<Response>
}
