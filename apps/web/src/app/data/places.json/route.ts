import { loadFacilityRegistry } from '@/utilities/facilityRegistry'
import { buildPlaces } from '@/utilities/places'
import { encodePlaces } from '@/utilities/placesFile'

// Written once at build time. The browser loads it only when a visitor chooses
// a place, so the home page itself stays small.
export const dynamic = 'force-static'

export async function GET(): Promise<Response> {
  const { facilities } = await loadFacilityRegistry()
  return Response.json(encodePlaces(buildPlaces(facilities).places))
}
