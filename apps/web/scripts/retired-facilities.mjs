// Facilities both sources record are published once, under their DOH id. The
// PhilHealth id each one used before the merge redirects there, so old links
// keep working. The reviewed crosswalk is the only source of these pairs.

// Cloudflare Workers Static Assets reads at most this many static redirects.
export const MAX_REDIRECTS = 2_000

/**
 * The `_redirects` body for merged facilities. Throws on a pair that would
 * send a visitor to a missing page or hide a published one.
 */
export function retiredFacilityRedirects(crosswalkCsv, publishedIds) {
  const [header, ...rows] = crosswalkCsv.trim().split(/\r?\n/)
  if (!header.startsWith('primaryId,secondaryId,')) {
    throw new Error('crosswalk must start with the primaryId and secondaryId columns')
  }
  if (rows.length > MAX_REDIRECTS) {
    throw new Error(`${rows.length} redirects exceed the Cloudflare limit of ${MAX_REDIRECTS}`)
  }
  return `${rows
    .map((row) => {
      const [primaryId, secondaryId] = row.split(',', 2)
      if (!publishedIds.has(primaryId)) throw new Error(`${primaryId} is not published`)
      if (publishedIds.has(secondaryId)) throw new Error(`${secondaryId} is still published`)
      return `/facilities/${secondaryId} /facilities/${primaryId} 301`
    })
    .join('\n')}\n`
}
