// Old facility links keep working when an id retires for a reason other than the
// facility leaving the lists: it merged into its DOH record (the crosswalk), or
// its derived id changed (moved-facilities.csv, from find-moved-ids.py).

// Cloudflare Workers Static Assets reads at most this many static redirects.
export const MAX_REDIRECTS = 2_000

/**
 * The `_redirects` body for CSVs of primaryId,secondaryId pairs. Throws on a pair that would
 * send a visitor to a missing page or hide a published one.
 */
export function retiredFacilityRedirects(csvs, publishedIds) {
  const rows = csvs.flatMap((csv) => {
    const [header, ...pairs] = csv.trim().split(/\r?\n/)
    if (!header.startsWith('primaryId,secondaryId,')) {
      throw new Error('a redirect list must start with the primaryId and secondaryId columns')
    }
    return pairs
  })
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
