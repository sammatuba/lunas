import { emergencyNeed, matchEmergency, matchNeed, plainWords } from '@lunas/care-guides'
import { FACILITY_CATEGORIES } from '@/utilities/categories'
import type { SortOption } from '@/utilities/facilitiesQuery'
import { closePlaces, type Place, placeWords } from '@/utilities/places'
import { resolveRegion } from '@/utilities/regions'

/** Every kind of care, for "show everything here". */
export const ANY_NEED = 'any'
/** The visitor asked for the whole country. */
export const EVERYWHERE = 'ph'

export interface DirectorySearch {
  /** A category slug, ANY_NEED, or null when none is chosen yet. */
  need: string | null
  /** A place id from places.ts, EVERYWHERE, or null when none is chosen yet. */
  place: string | null
  text: string
  owner: '' | 'Government' | 'Private'
  level: '' | 'Level 1' | 'Level 2' | 'Level 3'
  sort: SortOption
  /** The typed words describe an emergency, so 911 leads the list. */
  urgent: boolean
}

export const EMPTY_SEARCH: DirectorySearch = {
  need: null,
  place: null,
  text: '',
  owner: '',
  level: '',
  sort: 'name-asc',
  urgent: false,
}

const oneOf = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
  allowed.find((entry) => entry === value) ?? fallback

/** Reads a search from a link. Unknown values are ignored, never an error.
 * ?region= links from before places existed still open the same list. */
export function parseSearch(query: string): DirectorySearch {
  const params = new URLSearchParams(query)
  const category = params.get('category')
  const region = resolveRegion(params.get('region'))
  const place = params.get('place')?.match(/^[a-z0-9-]{2,80}$/)?.[0] ?? region?.slug ?? null
  const known =
    category === ANY_NEED || FACILITY_CATEGORIES.some((entry) => entry.slug === category)
  return {
    need: known ? category : region ? ANY_NEED : null,
    place,
    text: (params.get('q') ?? '').trim().slice(0, 160),
    owner: oneOf(params.get('owner'), ['Government', 'Private'], ''),
    level: oneOf(params.get('level'), ['Level 1', 'Level 2', 'Level 3'], ''),
    sort: oneOf(params.get('sort'), ['name-asc', 'name-desc', 'beds-desc'], 'name-asc'),
    urgent: params.get('urgent') === '1',
  }
}

/** The link that opens a search again. It never holds a GPS position. */
export function searchUrl(search: DirectorySearch): string {
  const params = new URLSearchParams()
  if (search.need) params.set('category', search.need)
  if (search.place) params.set('place', search.place)
  if (search.text) params.set('q', search.text)
  if (search.owner) params.set('owner', search.owner)
  if (search.level) params.set('level', search.level)
  if (search.sort !== 'name-asc') params.set('sort', search.sort)
  if (search.urgent) params.set('urgent', '1')
  const query = params.toString()
  return query ? `/?${query}` : '/'
}

/** A need or typed words open the list. A place alone does not. */
export function showsResults(search: DirectorySearch): boolean {
  return search.need !== null || search.text !== ''
}

/** "Metro Manila (NCR)" answers to its whole name and to each half. */
function placeNames(name: string): string[] {
  return [name, ...name.split(/[()]/)].map((part) => placeWords(part).join(' ')).filter(Boolean)
}

/**
 * Understands a whole phrase, such as "kagat ng aso sa Cebu", as a need and a
 * place. Anything it cannot fully explain stays a plain text search, so a
 * facility name that contains "hospital" still finds that facility.
 */
export function readPhrase(
  text: string,
  places: readonly Place[] | null,
): Pick<DirectorySearch, 'need' | 'place' | 'urgent'> | null {
  // "my father has chest pain, Cebu": nobody should have to phrase it better.
  const left = matchEmergency(text)
  if (left) {
    const place = left
      .map((_, start) => findPlace(places, placeWords(left.slice(start).join(' ')).join(' ')))
      .find(Boolean)
    return { need: emergencyNeed(text), place: place?.id ?? null, urgent: true }
  }
  const match = matchNeed(text)
  const rest = placeWords(match ? match.rest.join(' ') : text).join(' ')
  const urgent = plainWords(text).some((word) => word === 'emergency' || word === '911')
  if (match && !rest) return { need: match.need.slug, place: null, urgent }
  const place = findPlace(places, rest) ?? closePlaces(places ?? [], rest)[0]
  return place ? { need: match?.need.slug ?? ANY_NEED, place: place.id, urgent } : null
}

function findPlace(places: readonly Place[] | null, rest: string): Place | undefined {
  // "cebu" is the province and "cebu city" the city. Many towns share a name,
  // such as Calamba: the list is busiest first, so the biggest one wins.
  const named = (city: boolean, ...wanted: string[]) =>
    places?.find(
      (entry) =>
        (entry.kind === 'city') === city &&
        placeNames(entry.name).some((name) => wanted.includes(name)),
    )
  return (
    named(false, rest) ??
    named(true, rest, `${rest} city`) ??
    named(true, rest.replace(/ city$/, ''))
  )
}
