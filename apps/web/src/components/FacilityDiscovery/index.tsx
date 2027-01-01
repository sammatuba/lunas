'use client'

import {
  careGuide,
  careNeed,
  EMERGENCY_NUMBER,
  MAIN_NEEDS,
  matchEmergency,
  suggestNeeds,
} from '@lunas/care-guides'
import type { GeoOrigin } from '@lunas/maps/geo'
import {
  ArrowLeft,
  Building2,
  ChevronDown,
  ChevronRight,
  List,
  Map as MapIcon,
  MapPin,
  Phone,
  Search,
} from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FacilityCard } from '@/components/FacilityCard'
import { NeedTile } from '@/components/NeedTile'
import { Pictogram } from '@/components/Pictogram'
import { T } from '@/components/T'
import { useLanguage } from '@/providers/Language'
import { type FacilityRow, searchFacilities } from '@/utilities/facilitiesQuery'
import { matchPlaces, nearestCity, type Place } from '@/utilities/places'
import { loadPlaces, placesWithin } from '@/utilities/placesFile'
import { cn } from '@/utilities/ui'
import {
  LocateButton,
  LocateMessage,
  type LocateStatus,
  PlacePicker,
  placeSuggestion,
} from './PlacePicker'
import { ResultsMap } from './ResultsMap'
import { SuggestInput, type Suggestion } from './SuggestInput'
import {
  ANY_NEED,
  type DirectorySearch,
  EMPTY_SEARCH,
  EVERYWHERE,
  parseSearch,
  readPhrase,
  searchUrl,
  showsResults,
} from './search'
import { useResults } from './useResults'

const PLACE_KEY = 'lunas-place'
/** How long a search waits for the list of places on a weak signal. */
const PLACES_PATIENCE_MS = 5000

/** The city stays chosen until the tab closes, so a guide's "find near you"
 * does not ask again. Only its public id is kept, on this device. */
function rememberPlace(place: string | null) {
  try {
    // The whole country is an answer to one search, not where the visitor is.
    if (place && place !== EVERYWHERE) window.sessionStorage.setItem(PLACE_KEY, place)
    else window.sessionStorage.removeItem(PLACE_KEY)
  } catch {
    // Storage is optional.
  }
}

function rememberedPlace(): string | null {
  try {
    return parseSearch(`place=${window.sessionStorage.getItem(PLACE_KEY) ?? ''}`).place
  } catch {
    return null
  }
}

/** A readable name while the place list is missing: "cebu-city" is Cebu City. */
const nameFromId = (id: string) =>
  id
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')

const chipClass = (active: boolean) =>
  cn(
    'min-h-11 rounded-full border-2 px-4 font-bold',
    active
      ? 'border-primary bg-primary text-primary-foreground'
      : 'border-input bg-card hover:border-primary hover:text-primary',
  )

const secondaryClass =
  'inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-xl border-2 border-primary bg-card px-2 leading-tight text-lg font-bold text-primary hover:bg-accent'

function nameTab(title: string) {
  document.title = title
}

/** Where the visitor was in a list before opening a facility. */
function leftAt(): { y: number; rows: number } | null {
  const { y, rows } = (window.history.state ?? {}) as { y?: unknown; rows?: unknown }
  return typeof y === 'number' && typeof rows === 'number' ? { y, rows } : null
}

function EmergencyAlert() {
  return (
    <div className="mt-3 rounded-xl bg-need p-4 text-white" data-hue="red" role="alert">
      <p className="text-xl font-extrabold leading-snug">
        <T
          en="This may be an emergency. Call 911, or go to the nearest emergency room now."
          fil="Baka emergency ito. Tumawag sa 911, o pumunta agad sa pinakamalapit na emergency room."
        />
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <a
          className="flex min-h-14 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xl font-extrabold text-need focus-visible:outline-white"
          href={`tel:${EMERGENCY_NUMBER}`}
        >
          <Phone aria-hidden="true" className="size-6" />
          <T en={`Call ${EMERGENCY_NUMBER}`} fil={`Tawagan ang ${EMERGENCY_NUMBER}`} />
        </a>
        <a
          className="flex min-h-14 items-center justify-center rounded-xl border-2 border-white px-4 text-lg font-bold focus-visible:outline-white"
          href="/emergency"
        >
          <T en="Other emergency numbers" fil="Iba pang emergency number" />
        </a>
      </div>
    </div>
  )
}

/**
 * The home page's search. It asks at most two things, what and where, and then
 * shows the list. The URL holds the search, so Back, reload and a shared link
 * all work. `hero` and `children` are the home page around the search field;
 * they hide while a list is open.
 */
export function FacilityDiscovery({ hero, children }: { hero: ReactNode; children: ReactNode }) {
  const { t } = useLanguage()
  const [search, setSearch] = useState<DirectorySearch>(EMPTY_SEARCH)
  const [text, setText] = useState('')
  const [names, setNames] = useState<FacilityRow[]>([])
  const [places, setPlaces] = useState<Place[] | null>(null)
  const [placesFailed, setPlacesFailed] = useState(false)
  /** Where the phone says the visitor is. A rough position has no origin. */
  const [located, setLocated] = useState<{ origin: GeoOrigin | null; place: string } | null>(null)
  const [locateStatus, setLocateStatus] = useState<LocateStatus>('idle')
  const [choosingPlace, setChoosingPlace] = useState(false)
  const [reading, setReading] = useState(false)
  const [showMap, setShowMap] = useState(false)
  const [wide, setWide] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const whereRef = useRef<HTMLHeadingElement>(null)
  const homePlaceRef = useRef<HTMLParagraphElement>(null)

  const here = located?.place === search.place ? located : null
  const origin = here?.origin ?? null
  const open = showsResults(search)
  const askPlace =
    choosingPlace || (search.need !== null && !search.text && !search.place && !origin)
  const { results, error, loading, canLoadMore, atLimit, loadMore, retry } = useResults(
    search,
    origin,
    places,
    open && !askPlace,
  )

  const need = careNeed(search.need)
  const guide = careGuide(need?.guide)
  const placeById = (id: string | null) => places?.find((place) => place.id === id) ?? null
  const chosenPlace = placeById(search.place)
  const shownPlace = placeById(results?.place ?? null)
  const widened =
    results !== null && results.place !== (search.place === EVERYWHERE ? null : search.place)
  // With a filter or typed words on, "nothing listed there" would be wrong.
  const narrowed = Boolean(search.owner || search.level || search.text)
  const wider = placeById(shownPlace?.wider ?? null)

  const needPlaces = useCallback(() => {
    setPlacesFailed(false)
    loadPlaces().then(setPlaces, () => setPlacesFailed(true))
  }, [])

  // The question offers the biggest cities as buttons.
  useEffect(() => {
    if (askPlace) needPlaces()
  }, [askPlace, needPlaces])

  const choosePlace = useCallback(() => {
    needPlaces()
    setChoosingPlace(true)
    // The tapped button is gone, so move to the question that replaced it.
    requestAnimationFrame(() => whereRef.current?.focus())
  }, [needPlaces])

  /** Counts what the visitor asked for, so that an older, slower answer stops. */
  const turn = useRef(0)

  /** Every change of the search goes through here, so the URL always agrees. */
  const go = useCallback((next: DirectorySearch, how: 'push' | 'replace' = 'push') => {
    turn.current += 1
    setReading(false)
    setSearch(next)
    setText(next.text)
    setChoosingPlace(false)
    setNames([])
    rememberPlace(next.place)
    window.history[how === 'push' ? 'pushState' : 'replaceState'](null, '', searchUrl(next))
    if (how === 'push') {
      window.scrollTo({ top: 0 })
      // Tell screen readers that the page now shows something else.
      requestAnimationFrame(() =>
        (headingRef.current ?? homePlaceRef.current)?.focus({ preventScroll: true }),
      )
    }
  }, [])

  // The list is drawn after the page loads, so the browser cannot return to the
  // right card by itself. Remember the spot, and wait for the same rows.
  const [spot, setSpot] = useState<ReturnType<typeof leftAt>>(null)
  const loadedRows = useRef(0)
  const nextCard = useRef<number | null>(null)
  loadedRows.current = results?.rows.length ?? 0
  useEffect(() => {
    if (showsResults(parseSearch(window.location.search))) setSpot(leftAt())
    const onLeave = () => {
      if (loadedRows.current === 0) return
      const state = { y: Math.round(window.scrollY), rows: loadedRows.current }
      window.history.replaceState(state, '')
    }
    window.addEventListener('pagehide', onLeave)
    return () => window.removeEventListener('pagehide', onLeave)
  }, [])
  useEffect(() => {
    const row = nextCard.current === null ? undefined : results?.rows[nextCard.current]
    if (!row) return
    nextCard.current = null
    document.querySelector<HTMLElement>(`[data-card="${row.facilityId}"] a`)?.focus()
  }, [results])
  useEffect(() => {
    if (!spot || !results || loading) return
    if (canLoadMore && !error && results.rows.length < spot.rows) {
      loadMore()
      return
    }
    setSpot(null)
    window.scrollTo({ top: spot.y })
  }, [spot, results, loading, canLoadMore, error, loadMore])

  // Open the search a link describes, and follow Back and Forward.
  useEffect(() => {
    const read = (back?: Event) => {
      const linked = parseSearch(window.location.search)
      // A link from a relative names the city, so the next need keeps it too.
      if (linked.place && linked.place !== EVERYWHERE) rememberPlace(linked.place)
      // Going back to "Where are you?" must ask again, not fill in the answer.
      const asking = back !== undefined && showsResults(linked)
      const next = { ...linked, place: linked.place ?? (asking ? null : rememberedPlace()) }
      setSearch(next)
      setText(next.text)
      setChoosingPlace(false)
      if (back) requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }))
      if (next.place && next.place !== EVERYWHERE) needPlaces()
    }
    read()
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [needPlaces])

  useEffect(() => {
    document.documentElement.dataset.view = open ? 'results' : 'home'
    return () => {
      delete document.documentElement.dataset.view
    }
  }, [open])

  // The need tiles are ordinary links in the server's HTML. Once this runs, a
  // tap keeps the visitor's city and skips the page load.
  const searchRef = useRef(search)
  searchRef.current = search
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[data-need]')
      const slug = link?.dataset.need
      if (!slug) return
      event.preventDefault()
      go({ ...EMPTY_SEARCH, need: slug, place: searchRef.current.place })
      needPlaces()
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [go, needPlaces])

  // The map is a large download. Phones get it only when it is asked for.
  useEffect(() => {
    const media = window.matchMedia('(min-width: 64rem)')
    const update = () => setWide(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  // Facility names that match what is being typed.
  useEffect(() => {
    const typed = text.trim()
    if (typed.length < 3 || typed === search.text) {
      setNames([])
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      searchFacilities({ query: typed, limit: 4 }, controller.signal).then(
        (page) => {
          if (!controller.signal.aborted) setNames(page.rows)
        },
        () => setNames([]),
      )
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [text, search.text])

  const suggestions = useMemo<Suggestion[]>(() => {
    if (text.trim().length < 2) return []
    // "ospital sa tagum": tapping Hospital must not forget Tagum.
    const phrase = readPhrase(text, places)
    return [
      ...(matchEmergency(text)
        ? [
            {
              key: 'emergency',
              icon: (
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-need text-white"
                  data-hue="red"
                >
                  <Phone aria-hidden="true" className="size-6" />
                </span>
              ),
              label: (
                <T
                  en={`Emergency? Call ${EMERGENCY_NUMBER}`}
                  fil={`Emergency? Tumawag sa ${EMERGENCY_NUMBER}`}
                />
              ),
              detail: <T en="Numbers and danger signs" fil="Mga numero at senyales ng panganib" />,
              select: () => window.location.assign('/emergency'),
            },
          ]
        : []),
      ...suggestNeeds(text).map((entry) => ({
        key: `need-${entry.slug}`,
        icon: (
          <span
            className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-need text-white"
            data-hue={entry.hue}
          >
            <Pictogram className="size-7" sign={entry.sign} />
          </span>
        ),
        label: <T {...entry.name} />,
        detail: <T {...entry.hint} />,
        select: () =>
          go({
            ...EMPTY_SEARCH,
            need: entry.slug,
            place: phrase?.place ?? search.place,
            // "heart attack": the list still leads with 911.
            urgent: phrase?.urgent ?? false,
          }),
      })),
      ...matchPlaces(places ?? [], text, 3).map((place) =>
        placeSuggestion(place, () =>
          go({ ...EMPTY_SEARCH, need: search.need ?? ANY_NEED, place: place.id }),
        ),
      ),
      ...names.map((facility) => ({
        key: facility.facilityId,
        icon: <Building2 aria-hidden="true" className="size-7 shrink-0 text-muted-foreground" />,
        label: facility.name,
        detail: `${facility.cityMunicipality}, ${facility.province}`,
        select: () =>
          window.location.assign(`/facilities/${encodeURIComponent(facility.facilityId)}`),
      })),
    ]
  }, [text, places, names, go, search.need, search.place])

  const submit = async () => {
    const typed = text.trim()
    if (!typed) return
    /** Opens what the words mean, and returns the search that is now open. */
    const answer = (list: readonly Place[] | null, how?: 'replace') => {
      const phrase = readPhrase(typed, list)
      const next: DirectorySearch = phrase
        ? {
            ...EMPTY_SEARCH,
            // Only a city was typed: keep looking for the same kind of care.
            need: phrase.need === ANY_NEED ? (search.need ?? ANY_NEED) : phrase.need,
            place: phrase.place ?? search.place,
            urgent: phrase.urgent,
          }
        : { ...EMPTY_SEARCH, text: typed, place: search.place }
      go(next, how)
      return next
    }
    if (places) {
      answer(places)
      return
    }
    turn.current += 1
    const mine = turn.current
    const before = searchRef.current
    setReading(true)
    // 911 must not wait for a list of cities.
    const known = await placesWithin(matchEmergency(typed) ? 1000 : PLACES_PATIENCE_MS)
    // Something else was typed or tapped meanwhile.
    if (turn.current !== mine) return
    setReading(false)
    if (searchRef.current !== before) return
    const opened = answer(known)
    if (known) {
      setPlaces(known)
      return
    }
    // Without the list a city's name meant nothing. Read the words again with it.
    loadPlaces().then(
      (list) => {
        setPlaces(list)
        const phrase = readPhrase(typed, list)
        const better = phrase !== null && (opened.text !== '' || phrase.place !== null)
        if (better && searchRef.current === opened) answer(list, 'replace')
      },
      () => setPlacesFailed(true),
    )
  }

  /** The next best answer is a typed city, so put that field in front. */
  const typeInstead = (status: LocateStatus) => {
    setLocateStatus(status)
    choosePlace()
  }

  const locate = () => {
    if (!('geolocation' in navigator)) {
      typeInstead('failed')
      return
    }
    setLocateStatus('locating')
    const before = search.place
    // The phone can be slow. A place chosen meanwhile stays chosen.
    const chosen = () => searchRef.current.place !== before
    const give = (status: LocateStatus) =>
      chosen() ? setLocateStatus('idle') : typeInstead(status)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const position = { latitude: coords.latitude, longitude: coords.longitude }
        // A computer is often placed by its internet address, in another city.
        if (coords.accuracy > 10_000) return give('far')
        // The city is worked out here, on the device, from the public list.
        loadPlaces().then(
          (list) => {
            setPlaces(list)
            const city = nearestCity(list, position)
            if (!city) return give('far')
            setLocateStatus('idle')
            if (chosen()) return
            // With a rough position, distances would only mislead.
            const rough = coords.accuracy > 2000
            setLocated({ origin: rough ? null : position, place: city.id })
            go({ ...searchRef.current, place: city.id })
          },
          // The question that opens says that the connection failed.
          () => give('idle'),
        )
      },
      (failure) => give(failure.code === failure.PERMISSION_DENIED ? 'denied' : 'failed'),
      { maximumAge: 600_000, timeout: 10_000 },
    )
  }

  const change = (part: Partial<DirectorySearch>) => go({ ...search, ...part }, 'replace')

  const title = need
    ? need.places
    : search.text
      ? { en: `“${search.text}”`, fil: `“${search.text}”` }
      : { en: 'All health facilities', fil: 'Lahat ng pagamutan' }
  const everywhere = { en: 'All of the Philippines', fil: 'Buong Pilipinas' }
  const chosenId = search.place === EVERYWHERE ? null : search.place
  const placeName = chosenPlace?.name ?? (chosenId ? nameFromId(chosenId) : null)
  // Many towns share a name, so say which one. A position gives only the
  // nearest city that the lists put on the map, which may be the next town.
  const around =
    placeName && chosenPlace?.kind === 'city' ? `${placeName}, ${chosenPlace.within}` : placeName
  const placeLabel = around ? (
    here ? (
      <T en={`Around ${around}`} fil={`Malapit sa ${around}`} />
    ) : (
      around
    )
  ) : null
  // Only hospitals record a level and beds; for a clinic these say nothing.
  const sized = !need || need.slug === 'hospital'

  useEffect(() => {
    if (!open) return
    const before = document.title
    nameTab([t(title), placeName, 'Lunas'].filter(Boolean).join(' — '))
    return () => nameTab(before)
  })

  const mapped = useMemo(() => {
    const near = results?.near ?? []
    const seen = new Set(near.map((row) => row.facilityId))
    return [
      ...near,
      ...(results?.rows ?? []).filter(
        (row) => row.latitude !== null && row.longitude !== null && !seen.has(row.facilityId),
      ),
    ]
  }, [results])
  const nearIds = new Set(results?.near.map((row) => row.facilityId))
  const rest = (results?.rows ?? []).filter((row) => !nearIds.has(row.facilityId))
  const count = results ? results.total || results.near.length : 0
  const number = count.toLocaleString('en-PH')
  const counted = `${number} ${count === 1 ? 'place' : 'places'}`
  // "Near you" can include the next town, so say what the number counts.
  const countText = !results?.near.length
    ? { en: `${counted} found.`, fil: `${number} lugar ang nahanap.` }
    : results.total && shownPlace
      ? { en: `${counted} in ${shownPlace.name}.`, fil: `${number} lugar sa ${shownPlace.name}.` }
      : { en: `${counted} near you.`, fil: `${number} lugar na malapit sa iyo.` }

  const cards = (rows: readonly FacilityRow[]) => (
    <ul className={cn('grid gap-3', mapped.length === 0 && 'md:grid-cols-2')}>
      {rows.map((facility) => (
        <li data-card={facility.facilityId} key={facility.facilityId}>
          <FacilityCard
            distanceKm={facility.distanceKm}
            facility={facility}
            need={need?.slug ?? null}
          />
        </li>
      ))}
    </ul>
  )

  const whereHeading = (
    <h2 className="mb-3 text-2xl outline-hidden" ref={whereRef} tabIndex={-1}>
      <T en="Where are you?" fil="Nasaan ka?" />
    </h2>
  )
  const placePicker = (
    <PlacePicker
      failed={placesFailed && !places}
      onLocate={locate}
      onNeedPlaces={needPlaces}
      onPick={(place) => go({ ...search, place })}
      places={places}
      status={locateStatus}
    />
  )

  return (
    <div>
      <div data-home="">{hero}</div>
      <div className="max-w-3xl" data-requires-js="">
        <SuggestInput
          hideLabel
          id="facility-search"
          label={
            <T
              en="What do you need, or which hospital?"
              fil="Ano ang kailangan mo, o anong ospital?"
            />
          }
          listLabel={t({ en: 'Suggestions', fil: 'Mga mungkahi' })}
          onChange={setText}
          onFocus={needPlaces}
          onSubmit={() => void submit()}
          placeholder={t({ en: 'Hospital, dog bite, city…', fil: 'Ospital, kagat ng aso…' })}
          submit={{
            label: <T en="Search" fil="Hanapin" />,
            icon: <Search aria-hidden="true" className="size-6" />,
          }}
          suggestions={suggestions}
          value={text}
        />
        {reading ? (
          <p className="mt-2 text-lg font-bold" role="status">
            <T en="Searching…" fil="Naghahanap…" />
          </p>
        ) : null}
      </div>

      {open ? null : (
        <div className="mt-3 max-w-3xl" data-requires-js="">
          {placeName && !choosingPlace ? (
            <div className="flex min-h-13 items-center justify-between gap-3 rounded-xl bg-accent px-4 text-accent-foreground">
              <p
                className="flex min-w-0 items-center gap-2 text-lg font-bold outline-hidden"
                ref={homePlaceRef}
                tabIndex={-1}
              >
                <MapPin aria-hidden="true" className="size-6 shrink-0" />
                <span className="min-w-0 leading-tight wrap-anywhere">{placeLabel}</span>
              </p>
              <button
                className="min-h-11 shrink-0 px-2 font-bold underline underline-offset-4"
                onClick={choosePlace}
                type="button"
              >
                <T en="Change" fil="Palitan" />
              </button>
            </div>
          ) : choosingPlace ? (
            <div className="rounded-xl border border-border bg-card p-4">
              {whereHeading}
              {placePicker}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <LocateButton onLocate={locate} status={locateStatus} />
                <button className={secondaryClass} onClick={choosePlace} type="button">
                  <MapPin aria-hidden="true" className="size-6 shrink-0" />
                  <T en="Choose city" fil="Pumili ng lugar" />
                </button>
              </div>
              <LocateMessage status={locateStatus} />
            </>
          )}
        </div>
      )}

      <div data-home="">{children}</div>

      <section aria-label={t({ en: 'Search results', fil: 'Mga resulta' })} data-results="">
        {open ? (
          <div className="mt-4" data-hue={need?.hue ?? 'teal'}>
            <div
              className={cn(
                'flex gap-4 rounded-xl bg-need p-4 text-white',
                askPlace ? 'items-center' : 'items-start',
              )}
            >
              <Pictogram className="size-14 max-sm:size-12" sign={need?.sign ?? 'hospital'} />
              <div className="min-w-0 flex-1">
                <h1
                  className="text-2xl outline-hidden wrap-anywhere sm:text-3xl"
                  ref={headingRef}
                  tabIndex={-1}
                >
                  <T {...title} />
                </h1>
                {askPlace ? null : (
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 text-lg">
                    <span className="flex items-center gap-1.5">
                      <MapPin aria-hidden="true" className="size-5 shrink-0" />
                      {placeLabel ?? <T {...everywhere} />}
                    </span>
                    <button
                      className="min-h-11 font-bold underline underline-offset-4 focus-visible:outline-white"
                      onClick={choosePlace}
                      type="button"
                    >
                      <T en="Change" fil="Palitan" />
                    </button>
                  </p>
                )}
              </div>
            </div>

            {search.urgent ? <EmergencyAlert /> : null}
            {guide?.urgent ? (
              <p className="mt-3 rounded-xl border-2 border-destructive bg-card p-4 text-lg font-bold">
                <T {...guide.urgent} />
              </p>
            ) : null}
            {need?.note ? (
              <p className="mt-3 text-lg">
                <T {...need.note} />
              </p>
            ) : null}
            {need?.also ? (
              <button
                className={cn(secondaryClass, 'mt-3 px-4')}
                onClick={() => go({ ...EMPTY_SEARCH, need: need.also!.need, place: search.place })}
                type="button"
              >
                <Pictogram
                  className="size-8 shrink-0"
                  sign={careNeed(need.also.need)?.sign ?? 'hospital'}
                />
                <T {...need.also.label} />
              </button>
            ) : null}
            {guide ? (
              <a
                className="mt-3 flex min-h-12 items-center gap-3 rounded-xl bg-need-soft px-4 py-2 text-lg font-bold leading-tight text-need-ink hover:underline"
                href={`/benefits/${guide.slug}`}
              >
                <Pictogram className="size-7" sign="card" />
                <span className="flex-1">
                  <T en="Cost and what to bring" fil="Magkano at ano ang dadalhin" />
                </span>
                <ChevronRight aria-hidden="true" className="size-6 shrink-0" />
              </a>
            ) : null}

            {askPlace ? (
              <div className="mt-4 max-w-3xl rounded-xl border border-border bg-card p-4 sm:p-6">
                {whereHeading}
                {placePicker}
                <button
                  className="mt-4 min-h-11 font-bold text-primary underline underline-offset-4"
                  onClick={() => go({ ...search, place: EVERYWHERE })}
                  type="button"
                >
                  <T en="Show the whole Philippines" fil="Ipakita ang buong Pilipinas" />
                </button>
                {choosingPlace && (search.place || search.text) ? (
                  <button
                    className={cn(secondaryClass, 'mt-3')}
                    onClick={() => setChoosingPlace(false)}
                    type="button"
                  >
                    <ArrowLeft aria-hidden="true" className="size-6" />
                    <T en="Back to the list" fil="Bumalik sa listahan" />
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <div
                    aria-label={t({ en: 'Government or private', fil: 'Gobyerno o pribado' })}
                    className="flex flex-wrap gap-2"
                    role="group"
                  >
                    {(
                      [
                        ['', { en: 'All', fil: 'Lahat' }],
                        ['Government', { en: 'Government', fil: 'Gobyerno' }],
                        ['Private', { en: 'Private', fil: 'Pribado' }],
                      ] as const
                    ).map(([owner, label]) => (
                      <button
                        aria-pressed={search.owner === owner}
                        className={chipClass(search.owner === owner)}
                        key={label.en}
                        onClick={() => change({ owner })}
                        type="button"
                      >
                        <T {...label} />
                      </button>
                    ))}
                  </div>
                </div>
                {sized ? (
                  <details className="group mt-2">
                    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 font-bold text-primary">
                      <T en="More choices" fil="Iba pang pagpipilian" />
                      <ChevronDown
                        aria-hidden="true"
                        className="size-5 transition-transform group-open:rotate-180"
                      />
                    </summary>
                    <div className="mt-1 grid max-w-3xl gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2">
                      <label className="font-bold">
                        <T en="Size of hospital" fil="Laki ng ospital" />
                        <select
                          className="mt-1 h-12 w-full rounded-lg border border-input bg-card px-3 font-normal"
                          onChange={(event) =>
                            change({ level: event.target.value as DirectorySearch['level'] })
                          }
                          value={search.level}
                        >
                          <option value="">{t({ en: 'Any size', fil: 'Kahit anong laki' })}</option>
                          <option value="Level 1">
                            {t({ en: 'Level 1: basic', fil: 'Level 1: basic' })}
                          </option>
                          <option value="Level 2">
                            {t({ en: 'Level 2: has an ICU', fil: 'Level 2: may ICU' })}
                          </option>
                          <option value="Level 3">
                            {t({ en: 'Level 3: most complete', fil: 'Level 3: pinakakumpleto' })}
                          </option>
                        </select>
                      </label>
                      <label className="font-bold">
                        <T en="Order" fil="Pagkakasunod-sunod" />
                        <select
                          className="mt-1 h-12 w-full rounded-lg border border-input bg-card px-3 font-normal"
                          onChange={(event) =>
                            change({ sort: event.target.value as DirectorySearch['sort'] })
                          }
                          value={search.sort}
                        >
                          <option value="name-asc">
                            {t({ en: 'Name, A to Z', fil: 'Pangalan, A–Z' })}
                          </option>
                          <option value="name-desc">
                            {t({ en: 'Name, Z to A', fil: 'Pangalan, Z–A' })}
                          </option>
                          <option value="beds-desc">
                            {t({ en: 'Most beds first', fil: 'Pinakamaraming kama ang una' })}
                          </option>
                        </select>
                      </label>
                    </div>
                  </details>
                ) : null}

                <div aria-live="polite" className="mt-3">
                  {results ? (
                    <>
                      {widened ? (
                        <p className="mb-2 rounded-xl bg-accent p-3 font-bold text-accent-foreground">
                          <T
                            en={`${narrowed ? `None in ${placeName ?? 'your town'} match your choices` : `Nothing listed in ${placeName ?? 'your town'}`}. Showing ${shownPlace?.name ?? 'the whole Philippines'}.`}
                            fil={`${narrowed ? `Walang tugma sa mga pinili mo sa ${placeName ?? 'bayan mo'}` : `Walang nakalista sa ${placeName ?? 'bayan mo'}`}. Ito ang mga nasa ${shownPlace?.name ?? 'buong Pilipinas'}.`}
                          />
                        </p>
                      ) : null}
                      <p className="text-lg">
                        <strong>
                          <T {...countText} />
                        </strong>{' '}
                        {count > 0 ? (
                          <T
                            en="Call before you go. The lists do not say opening hours."
                            fil="Tumawag muna bago pumunta. Wala sa listahan kung anong oras sila bukas."
                          />
                        ) : null}
                      </p>
                      {here && results.total > 0 && !results.near.length && !results.nearFailed ? (
                        <p className="mt-1 text-lg">
                          <T
                            en="We do not know which one is closest to you. This list is by name."
                            fil="Hindi namin alam kung alin ang pinakamalapit sa iyo. Ayon sa pangalan ang listahang ito."
                          />
                        </p>
                      ) : null}
                      {results.nearFailed ? (
                        <p className="mt-1 text-lg">
                          <T
                            en="We could not load the places closest to you. This list is by name. Try again in one minute."
                            fil="Hindi na-load ang mga pinakamalapit sa iyo. Ayon sa pangalan ang listahang ito. Subukan ulit pagkalipas ng isang minuto."
                          />
                        </p>
                      ) : null}
                    </>
                  ) : loading ? (
                    <p className="text-lg font-bold">
                      <T en="Searching…" fil="Naghahanap…" />
                    </p>
                  ) : null}
                </div>

                {mapped.length > 0 ? (
                  <button
                    aria-pressed={showMap}
                    className={cn(secondaryClass, 'mt-3 lg:hidden')}
                    onClick={() => setShowMap((shown) => !shown)}
                    type="button"
                  >
                    {showMap ? (
                      <List aria-hidden="true" className="size-6" />
                    ) : (
                      <MapIcon aria-hidden="true" className="size-6" />
                    )}
                    {showMap ? (
                      <T en="Show the list" fil="Ipakita ang listahan" />
                    ) : (
                      <T en="Show on a map" fil="Ipakita sa mapa" />
                    )}
                  </button>
                ) : null}

                <div
                  className={cn(
                    'mt-4 grid items-start gap-6',
                    mapped.length > 0 && 'lg:grid-cols-[1fr_24rem] xl:grid-cols-[1fr_30rem]',
                  )}
                >
                  <div className={cn(showMap && mapped.length > 0 && 'max-lg:hidden')}>
                    {results ? (
                      <div className="grid gap-6">
                        {results.near.length > 0 ? (
                          <div>
                            <h2 className="mb-1 text-xl">
                              <T en="Near you" fil="Malapit sa iyo" />
                            </h2>
                            {rest.length > 0 ? (
                              <p className="mb-3 text-lg">
                                <T
                                  en="Look at the list below too. One of those may be closer: the official lists do not say where most of them are on the map."
                                  fil="Tingnan din ang listahan sa ibaba. Baka may mas malapit doon: hindi nakalagay sa opisyal na listahan kung nasaan sa mapa ang karamihan sa kanila."
                                />
                              </p>
                            ) : null}
                            {cards(results.near)}
                          </div>
                        ) : null}
                        {rest.length > 0 ? (
                          <div>
                            <h2 className={results.near.length > 0 ? 'mb-3 text-xl' : 'sr-only'}>
                              {results.near.length > 0 ? (
                                <T
                                  en={`More in ${shownPlace?.name ?? 'the Philippines'}`}
                                  fil={`Iba pa sa ${shownPlace?.name ?? 'Pilipinas'}`}
                                />
                              ) : (
                                <T en="The list" fil="Ang listahan" />
                              )}
                            </h2>
                            {cards(rest)}
                          </div>
                        ) : null}
                        {count === 0 ? (
                          <div>
                            {search.urgent ? null : (
                              <p className="mb-3 text-lg font-bold">
                                <T en="In an emergency, " fil="Kung emergency, " />
                                <a
                                  className="inline-flex min-h-11 items-center text-destructive underline underline-offset-4"
                                  href={`tel:${EMERGENCY_NUMBER}`}
                                >
                                  <T
                                    en={`call ${EMERGENCY_NUMBER}`}
                                    fil={`tumawag sa ${EMERGENCY_NUMBER}`}
                                  />
                                </a>
                              </p>
                            )}
                            <h2 className="mb-3 text-xl">
                              <T
                                en="Nothing found. Tap what you need:"
                                fil="Walang nahanap. Pindutin ang kailangan mo:"
                              />
                            </h2>
                            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
                              {MAIN_NEEDS.flatMap((slug) => careNeed(slug) ?? []).map((entry) => (
                                <li key={entry.slug}>
                                  <NeedTile need={entry} />
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    ) : loading ? (
                      <div aria-hidden="true" className="grid gap-3">
                        {Array.from({ length: 4 }, (_, index) => (
                          <div
                            className="h-48 animate-pulse rounded-xl border border-border bg-card"
                            key={index}
                          />
                        ))}
                      </div>
                    ) : null}

                    {error ? (
                      <div
                        className="mt-4 rounded-xl border-2 border-destructive bg-card p-4"
                        role="alert"
                      >
                        <p className="text-lg font-bold">
                          {error === 'busy' ? (
                            <T
                              en="Too many searches from this connection. Wait one minute, then try again."
                              fil="Masyado nang maraming search mula sa koneksyong ito. Maghintay ng isang minuto, tapos subukan ulit."
                            />
                          ) : (
                            <T
                              en="No connection. Check your signal or load, then try again. In an emergency, call 911."
                              fil="Walang koneksyon. Tingnan ang signal o load, tapos subukan ulit. Kung emergency, tumawag sa 911."
                            />
                          )}
                        </p>
                        <button
                          className={cn(secondaryClass, 'mt-3')}
                          onClick={() => {
                            headingRef.current?.focus({ preventScroll: true })
                            retry()
                          }}
                          type="button"
                        >
                          <T en="Try again" fil="Subukan ulit" />
                        </button>
                      </div>
                    ) : null}

                    <div className="mt-4 grid gap-3">
                      {canLoadMore && !error ? (
                        <button
                          className={secondaryClass}
                          aria-disabled={loading}
                          onClick={(event) => {
                            if (loading) return
                            // From the keyboard, go on to the first new place.
                            nextCard.current = event.detail === 0 ? loadedRows.current : null
                            loadMore()
                          }}
                          type="button"
                        >
                          {loading ? (
                            <T en="Loading…" fil="Naglo-load…" />
                          ) : (
                            <T en="Show more" fil="Ipakita pa ang iba" />
                          )}
                        </button>
                      ) : null}
                      {atLimit ? (
                        <p className="text-muted-foreground">
                          <T
                            en="There are more. Choose a smaller place to see them all."
                            fil="Marami pang iba. Pumili ng mas maliit na lugar para makita ang lahat."
                          />
                        </p>
                      ) : null}
                      {results && wider && !canLoadMore ? (
                        <button
                          className={secondaryClass}
                          onClick={() => go({ ...search, place: wider.id })}
                          type="button"
                        >
                          <T
                            en={`Look in all of ${wider.name}`}
                            fil={`Maghanap sa buong ${wider.name}`}
                          />
                        </button>
                      ) : null}
                      <a className={cn(secondaryClass, 'border-transparent')} href="/">
                        <ArrowLeft aria-hidden="true" className="size-6" />
                        <T en="Back to the first page" fil="Bumalik sa unang pahina" />
                      </a>
                    </div>
                  </div>
                  {mapped.length > 0 && results && (wide || showMap) ? (
                    <div className="lg:sticky lg:top-20">
                      <ResultsMap
                        mappedTotal={results.mappedTotal}
                        origin={origin}
                        rows={mapped}
                        total={results.total}
                      />
                    </div>
                  ) : null}
                </div>
              </>
            )}
          </div>
        ) : (
          // Seen only when a link opens a search and the scripts are slow or lost.
          <div className="mt-6 grid max-w-3xl gap-3 text-lg">
            <p className="text-2xl font-bold">
              <T en="Searching…" fil="Naghahanap…" />
            </p>
            <div className="show-late grid gap-3">
              <p>
                <T
                  en="Still waiting? Your signal may be weak. These pages open without the search:"
                  fil="Naghihintay pa rin? Baka mahina ang signal. Bukas ang mga ito kahit walang search:"
                />
              </p>
              <a className={secondaryClass} href="/categories">
                <T en="All kinds of care" fil="Lahat ng serbisyo" />
              </a>
              <a className={secondaryClass} href="/emergency">
                <T en="Emergency numbers" fil="Mga emergency number" />
              </a>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
