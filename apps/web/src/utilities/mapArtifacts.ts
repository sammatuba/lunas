/**
 * The basemap archive source (Amendment 4). The 320 MB PMTiles archive is
 * served from Cloudflare R2 through the worker's range-proxy route in
 * production — it exceeds the per-asset size limit for static assets. Local
 * dev and the static test server expose the same committed archive at the
 * same path (scripts/prepare-public.mjs links it into public/, postbuild
 * copies it into out/ and excludes it from the deployed asset set).
 */
export function basemapUrl(): string {
  return process.env.NEXT_PUBLIC_BASEMAP_URL ?? '/basemap/basemap.pmtiles'
}
