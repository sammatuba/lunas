import type { GeoOrigin } from '@lunas/maps/geo'
import { useEffect, useRef, useState } from 'react'
import {
  DirectoryBusy,
  type FacilityFilters,
  type FacilityRow,
  MAX_RESULTS,
  nearbyFacilities,
  PAGE_SIZE,
  searchFacilities,
} from '@/utilities/facilitiesQuery'
import type { Place } from '@/utilities/places'
import { loadPlaces } from '@/utilities/placesFile'
import { ANY_NEED, type DirectorySearch, EVERYWHERE } from './search'

export interface Results {
  /** Close by on the map, nearest first. Only with the visitor's position. */
  near: FacilityRow[]
  /** The position is known, but the closest places could not be loaded. */
  nearFailed: boolean
  /** The rest of the chosen place, in the chosen order. */
  rows: FacilityRow[]
  total: number
  mappedTotal: number
  /** The place really shown: wider than the chosen one when that had none. */
  place: string | null
}

export type ResultsError = 'busy' | 'offline'

const NEAR_KM = 15
const NEAR_LIMIT = 10
const FAR_LIMIT = 5

function filtersOf(search: DirectorySearch): FacilityFilters {
  return {
    query: search.text,
    category: search.need === ANY_NEED ? null : search.need,
    ownership: search.owner || null,
    serviceCapability: search.level || null,
  }
}

/** Only one facility in ten has map coordinates, so a list by distance alone
 * would hide the rest. Close mapped facilities come first, then the whole city. */
async function firstPage(
  search: DirectorySearch,
  origin: GeoOrigin | null,
  places: readonly Place[] | null,
  signal: AbortSignal,
): Promise<Results> {
  const filters = filtersOf(search)
  const nearby = origin
    ? nearbyFacilities({ ...filters, ...origin }, signal).then(
        (page) => page.rows,
        () => null,
      )
    : Promise.resolve([])
  let place = search.place === EVERYWHERE ? null : search.place
  let page = await searchFacilities({ ...filters, place, sort: search.sort }, signal)
  // Nothing in this town: look around it instead of showing an empty page. Only
  // this needs the list of places, so only this waits for it on a weak signal.
  let list = places
  while (page.total === 0 && place) {
    list ??= await loadPlaces().catch(() => null)
    place = list?.find((entry) => entry.id === place)?.wider ?? null
    page = await searchFacilities({ ...filters, place, sort: search.sort }, signal)
  }
  const found = await nearby
  const mapped = found ?? []
  const close = mapped.filter((row) => (row.distanceKm ?? 0) <= NEAR_KM).slice(0, NEAR_LIMIT)
  const near = close.length > 0 ? close : page.total === 0 ? mapped.slice(0, FAR_LIMIT) : []
  const { rows, total, mappedTotal } = page
  return { near, nearFailed: found === null, rows, total, mappedTotal, place }
}

export function useResults(
  search: DirectorySearch,
  origin: GeoOrigin | null,
  places: readonly Place[] | null,
  enabled: boolean,
) {
  const key = JSON.stringify([search, origin])
  const [request, setRequest] = useState({ key, pages: 1, attempt: 0 })
  // A new search starts at its first page, also when it was open before.
  if (request.key !== key) setRequest({ key, pages: 1, attempt: 0 })
  const { pages, attempt } = request.key === key ? request : { pages: 1, attempt: 0 }
  const [state, setState] = useState<{
    key: string
    pages: number
    results: Results | null
    error: ResultsError | null
  }>({ key: '', pages: 0, results: null, error: null })
  // Read when a request starts; a late list must not repeat the request.
  const placesRef = useRef(places)
  placesRef.current = places
  const current = state.key === key ? state : { pages: 0, results: null, error: null }

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const { signal } = controller
    const load = async () => {
      try {
        if (pages === 1) {
          const results = await firstPage(search, origin, placesRef.current, signal)
          if (!signal.aborted) setState({ key, pages, results, error: null })
          return
        }
        const { results } = state
        if (!results || state.pages >= pages) return
        const page = await searchFacilities(
          {
            ...filtersOf(search),
            place: results.place,
            sort: search.sort,
            offset: (pages - 1) * PAGE_SIZE,
          },
          signal,
        )
        if (signal.aborted) return
        const rows = [...results.rows, ...page.rows]
        setState({ key, pages, results: { ...results, rows }, error: null })
      } catch (error) {
        if (signal.aborted) return
        const kind = error instanceof DirectoryBusy ? 'busy' : 'offline'
        setState((previous) =>
          previous.key === key
            ? { ...previous, error: kind }
            : { key, pages: 0, results: null, error: kind },
        )
      }
    }
    // Quick changes, such as two taps in a row, become one request.
    const timer = setTimeout(() => void load(), 60)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key covers search and origin
  }, [key, pages, attempt, enabled])

  const { results } = current
  const loaded = results?.rows.length ?? 0
  return {
    results,
    error: current.error,
    loading: enabled && !current.error && current.pages < pages,
    canLoadMore: loaded < (results?.total ?? 0) && loaded < MAX_RESULTS,
    atLimit: loaded >= MAX_RESULTS && loaded < (results?.total ?? 0),
    loadMore: () => setRequest({ key, pages: current.pages + 1, attempt: 0 }),
    retry: () => {
      setState((previous) => ({ ...previous, error: null }))
      setRequest({ key, pages, attempt: attempt + 1 })
    },
  }
}
