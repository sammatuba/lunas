import type { Place, PlaceKind } from './places'

/** Counts and names only. It holds no facility record, so it may be public. */
export const PLACES_PATH = '/data/places.json'

type PlaceRow = [
  id: string,
  name: string,
  kind: 'c' | 'p' | 'r',
  within: string,
  wider: string | null,
  count: number,
  latitude: number | null,
  longitude: number | null,
]

export interface PlacesFile {
  places: PlaceRow[]
}

const KINDS: Record<PlaceRow[2], PlaceKind> = { c: 'city', p: 'province', r: 'region' }

export function encodePlaces(places: readonly Place[]): PlacesFile {
  return {
    places: places.map((place) => [
      place.id,
      place.name,
      place.kind[0] as PlaceRow[2],
      place.within,
      place.wider,
      place.count,
      place.center?.latitude ?? null,
      place.center?.longitude ?? null,
    ]),
  }
}

export function decodePlaces(file: PlacesFile): Place[] {
  return file.places.map(([id, name, kind, within, wider, count, latitude, longitude]) => ({
    id,
    name,
    kind: KINDS[kind],
    within,
    wider,
    count,
    center: latitude === null || longitude === null ? null : { latitude, longitude },
  }))
}

const PATIENCE_MS = 20_000

async function fetchPlaces(): Promise<Place[]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PATIENCE_MS)
  try {
    const response = await fetch(PLACES_PATH, { signal: controller.signal })
    if (!response.ok) throw new Error('Places request failed')
    return decodePlaces((await response.json()) as PlacesFile)
  } finally {
    clearTimeout(timer)
  }
}

let loading: Promise<Place[]> | null = null

/** Loads the list once per page. A failed load can be tried again. */
export function loadPlaces(): Promise<Place[]> {
  loading ??= fetchPlaces().catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}

/** The list if it arrives in time. The load goes on, for the next search. */
export function placesWithin(milliseconds: number): Promise<Place[] | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, milliseconds, null)
    void loadPlaces()
      .catch(() => null)
      .then((list) => {
        clearTimeout(timer)
        resolve(list)
      })
  })
}
