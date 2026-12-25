'use client'

import { boundsOfPoints, type GeoOrigin } from '@lunas/maps/geo'
import type { LucideIcon } from 'lucide-react'
import {
  Baby,
  Check,
  HeartHandshake,
  HeartPulse,
  List,
  Map as MapIcon,
  MapPin,
  Microscope,
  Navigation,
  Search,
  SearchX,
  ShieldPlus,
  Siren,
  SlidersHorizontal,
  Stethoscope,
  X,
} from 'lucide-react'
import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FacilityCard } from '@/components/FacilityCard'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  type CategoryGroupId,
  categoryGroup,
  categoryLabel,
  FACILITY_CATEGORIES,
} from '@/utilities/categories'
import { type RegistrySummary } from '@/utilities/discoveryData'
import {
  DirectoryBusy,
  type FacilityRow,
  filterOptions,
  MAX_RESULTS,
  nearbyFacilities,
  PAGE_SIZE,
  type SortOption,
  searchFacilities,
} from '@/utilities/facilitiesQuery'
import { basemapUrl } from '@/utilities/mapArtifacts'
import { canonicalRegionCounts, resolveRegion } from '@/utilities/regions'

// FacilityMap is client-only (maplibre WebGL); Next.js requires ssr:false via
// dynamic() so the server never imports the map bundle.
const FacilityMap = dynamic(() => import('@lunas/maps/client').then((m) => m.FacilityMap), {
  ssr: false,
})

export interface FacilityDiscoveryProps {
  /** Registry build timestamp, prerendered into the HTML. */
  registryBuiltAt: string | null
  /** Server-prerendered summary (totals + category groups) from summary.json. */
  summary: RegistrySummary | null
}

const GROUP_ICONS: Record<CategoryGroupId, LucideIcon> = {
  hospitals: Stethoscope,
  emergency: Siren,
  everyday: HeartHandshake,
  'mother-child': Baby,
  chronic: HeartPulse,
  infectious: ShieldPlus,
  diagnostics: Microscope,
}

interface MapFeatureCollection {
  type: 'FeatureCollection'
  features: Array<{
    type: 'Feature'
    geometry: { type: 'Point'; coordinates: [number, number] }
    properties: { facilityId: string; name: string }
  }>
}

type ActivePane = 'list' | 'map'
type SelectionSource = 'list' | 'map'
type GeoStatus = 'idle' | 'locating' | 'granted' | 'denied' | 'unsupported' | 'error'

const SUGGESTION_LIMIT = 5
const SUGGESTION_MIN_QUERY_LENGTH = 2
const WINDOW_STEP = PAGE_SIZE
const NO_FILTER = ''
const UNRECORDED_CAPABILITY = '~unrecorded'
const UNRECORDED_OWNERSHIP = '~unrecorded'

/** Result ordering (ported from the retired dhf sort selector). */
const SORT_OPTIONS: Array<{ label: string; value: SortOption }> = [
  { label: 'Name (A–Z)', value: 'name-asc' },
  { label: 'Name (Z–A)', value: 'name-desc' },
  { label: 'Bed capacity (high–low)', value: 'beds-desc' },
]

function detectWebGLSupport(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}

function formatBuildDate(builtAt: string): string {
  const parsed = new Date(builtAt)
  if (Number.isNaN(parsed.getTime())) {
    return builtAt
  }
  return new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'UTC' }).format(parsed)
}

function buildFeatureCollection(rows: FacilityRow[]): MapFeatureCollection {
  return {
    features: rows
      .filter((row) => row.latitude !== null && row.longitude !== null)
      .map((row) => ({
        geometry: {
          coordinates: [row.longitude ?? 0, row.latitude ?? 0],
          type: 'Point',
        },
        properties: { facilityId: row.facilityId, name: row.name },
        type: 'Feature',
      })),
    type: 'FeatureCollection',
  }
}

interface Filters {
  query: string
  group: CategoryGroupId | 'all'
  category: string | null
  region: string
  province: string
  serviceCapability: string
  ownership: string
  sort: SortOption
}

const NO_FILTERS: Filters = {
  query: '',
  group: 'all',
  category: null,
  region: NO_FILTER,
  province: NO_FILTER,
  serviceCapability: NO_FILTER,
  ownership: NO_FILTER,
  sort: 'name-asc',
}

function hasIntent(filters: Filters, userOrigin: GeoOrigin | null): boolean {
  return (
    filters.query.trim().length > 0 ||
    filters.group !== 'all' ||
    filters.region !== NO_FILTER ||
    filters.province !== NO_FILTER ||
    filters.serviceCapability !== NO_FILTER ||
    filters.ownership !== NO_FILTER ||
    userOrigin !== null
  )
}

function filtersSignature(filters: Filters, userOrigin: GeoOrigin | null): string {
  return JSON.stringify([filters, userOrigin?.latitude ?? null, userOrigin?.longitude ?? null])
}

export function FacilityDiscovery({ registryBuiltAt, summary }: FacilityDiscoveryProps) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [rows, setRows] = useState<FacilityRow[] | null>(null)
  const [mappedRows, setMappedRows] = useState<FacilityRow[]>([])
  const [total, setTotal] = useState(0)
  const [mappedTotal, setMappedTotal] = useState(0)
  const [resultsLoading, setResultsLoading] = useState(false)
  const [resultsError, setResultsError] = useState<false | 'busy' | 'offline'>(false)
  const [retry, setRetry] = useState(0)
  const [visibleCount, setVisibleCount] = useState(WINDOW_STEP)
  const [suggestions, setSuggestions] = useState<FacilityRow[]>([])
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [provinces, setProvinces] = useState<string[]>([])
  const [capabilities, setCapabilities] = useState<string[]>([])
  const [ownerships, setOwnerships] = useState<string[]>([])
  const [activePane, setActivePane] = useState<ActivePane>('list')
  const [mapRequested, setMapRequested] = useState(false)
  const [webglSupported, setWebglSupported] = useState<boolean | null>(null)
  const [userOrigin, setUserOrigin] = useState<GeoOrigin | null>(null)
  const [geoStatus, setGeoStatus] = useState<GeoStatus>('idle')
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null)
  const [selectionSource, setSelectionSource] = useState<SelectionSource | null>(null)

  const intent = hasIntent(filters, userOrigin)
  useEffect(() => {
    setWebglSupported(detectWebGLSupport())
    // Deep links (?region=…, ?category=…) carry filter intent; surface the
    // filters panel so the applied filter is visible rather than hidden.
    const searchParams = new URLSearchParams(window.location.search)
    // Older links carry a recorded region name instead of the slug.
    const regionParam = resolveRegion(searchParams.get('region'))
    if (regionParam) {
      setFilters((current) => ({ ...current, region: regionParam.slug }))
      setFiltersOpen(true)
    }
    const categoryParam = searchParams.get('category')
    if (categoryParam && FACILITY_CATEGORIES.some((entry) => entry.slug === categoryParam)) {
      const group = categoryGroup(categoryParam) ?? 'all'
      setFilters((current) => ({ ...current, group, category: categoryParam }))
    }
  }, [])

  const runQuery = useCallback(
    async (
      currentFilters: Filters,
      origin: GeoOrigin | null,
      limit: number,
      signal: AbortSignal,
    ) => {
      setResultsLoading(true)
      setResultsError(false)
      // A category group constrains the query to any of its category slugs;
      // a specific category narrows further. Both search and near-me honor
      // the same filter set.
      const categoryAny =
        currentFilters.category === null && currentFilters.group !== 'all'
          ? FACILITY_CATEGORIES.filter((entry) => entry.group === currentFilters.group).map(
              (entry) => entry.slug,
            )
          : null
      try {
        const filtersToApply = {
          query: currentFilters.query,
          category: currentFilters.category,
          categoryAny,
          region: currentFilters.region || null,
          province: currentFilters.province || null,
          serviceCapability: currentFilters.serviceCapability || null,
          ownership: currentFilters.ownership || null,
        }
        // Near-me ranks inside this browser: the origin never leaves the
        // device. It ignores the sort because nearest-first is the ordering.
        const page = origin
          ? await nearbyFacilities(
              { ...filtersToApply, ...origin, offset: limit - WINDOW_STEP },
              signal,
            )
          : await searchFacilities(
              { ...filtersToApply, sort: currentFilters.sort, offset: limit - WINDOW_STEP },
              signal,
            )
        if (signal.aborted) return
        const append = limit > WINDOW_STEP
        setRows((prev) => (append ? [...(prev ?? []), ...page.rows] : page.rows))
        setMappedRows((prev) => (append ? [...prev, ...page.mapped] : page.mapped))
        setTotal(page.total)
        setMappedTotal(page.mappedTotal)
      } catch (error) {
        if (!signal.aborted) setResultsError(error instanceof DirectoryBusy ? 'busy' : 'offline')
      } finally {
        if (!signal.aborted) setResultsLoading(false)
      }
    },
    [],
  )

  // Cancel obsolete requests before they can replace newer search results.
  const signature = filtersSignature(filters, userOrigin)
  const signatureRef = useRef(signature)
  useEffect(() => {
    if (signatureRef.current !== signature) {
      signatureRef.current = signature
      setRows(null)
      setMappedRows([])
      setTotal(0)
      setMappedTotal(0)
      setSelectedFacilityId(null)
      setResultsError(false)
      setResultsLoading(false)
      if (visibleCount !== WINDOW_STEP) {
        setVisibleCount(WINDOW_STEP)
        return
      }
    }
    if (!intent) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void runQuery(filters, userOrigin, visibleCount, controller.signal)
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signature covers all inputs
  }, [signature, visibleCount, runQuery, intent, retry])

  // Live search suggestions through the same search.
  useEffect(() => {
    const normalized = filters.query.trim()
    if (normalized.length < SUGGESTION_MIN_QUERY_LENGTH) {
      setSuggestions([])
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void searchFacilities({ query: normalized, limit: SUGGESTION_LIMIT }, controller.signal)
        .then((page) => {
          if (!controller.signal.aborted) setSuggestions(page.rows)
        })
        .catch(() => {
          if (!controller.signal.aborted) setSuggestions([])
        })
    }, 240)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [filters.query])

  // Desktop defers the map bundle to browser idle time so it never competes
  // with hydration (existing pattern, kept from the pre-pivot UI).
  const desktopMapScheduledRef = useRef(false)
  useEffect(() => {
    if (desktopMapScheduledRef.current) {
      return
    }
    if (webglSupported !== true) {
      return
    }
    if (!window.matchMedia('(min-width: 1024px)').matches) {
      return
    }
    desktopMapScheduledRef.current = true
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => setMapRequested(true), { timeout: 3500 })
    } else {
      setTimeout(() => setMapRequested(true), 1200)
    }
  }, [webglSupported])

  // Fetch filter labels only when the panel opens.
  useEffect(() => {
    if (!filtersOpen) {
      return
    }
    const controller = new AbortController()
    void filterOptions(filters.region || null, controller.signal)
      .then((options) => {
        if (controller.signal.aborted) return
        setProvinces(options.provinces)
        setCapabilities(options.capabilities)
        setOwnerships(options.ownerships)
      })
      .catch(() => {
        if (!controller.signal.aborted) setProvinces([])
      })
    return () => controller.abort()
  }, [filtersOpen, filters.region])

  const requestLocation = () => {
    if (!('geolocation' in navigator)) {
      setGeoStatus('unsupported')
      return
    }
    setGeoStatus('locating')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const origin = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }
        setUserOrigin(origin)
        setGeoStatus('granted')
        setSuggestionsOpen(false)
      },
      (error) => {
        setGeoStatus(error.code === error.PERMISSION_DENIED ? 'denied' : 'error')
      },
      { maximumAge: 600_000, timeout: 10_000 },
    )
  }

  const changeRegion = (value: string) => {
    setFilters((current) => ({ ...current, region: value, province: NO_FILTER }))
  }

  const setQuery = (value: string) => {
    setFilters((current) => ({ ...current, query: value }))
    setSuggestionsOpen(true)
  }

  const selectGroup = (group: CategoryGroupId | 'all') => {
    setFilters((current) => ({
      ...current,
      group,
      category: null,
    }))
    setVisibleCount(WINDOW_STEP)
  }

  const selectCategory = (slug: string) => {
    setFilters((current) => ({
      ...current,
      category: current.category === slug ? null : slug,
    }))
    setVisibleCount(WINDOW_STEP)
  }

  const resetFilters = () => {
    setFilters(NO_FILTERS)
    setVisibleCount(WINDOW_STEP)
  }

  const selectFacility = (facilityId: string, source: SelectionSource = 'list') => {
    setSelectedFacilityId(facilityId)
    setSelectionSource(source)
    setSuggestionsOpen(false)
  }

  const clearSelection = () => {
    setSelectedFacilityId(null)
    setSelectionSource(null)
  }

  const switchPane = (pane: ActivePane) => {
    setActivePane(pane)
    if (pane === 'map') {
      setMapRequested(true)
    }
  }

  const activeFilterCount =
    [filters.region, filters.province, filters.serviceCapability, filters.ownership].filter(
      (value) => value !== NO_FILTER,
    ).length + (filters.group !== 'all' ? 1 : 0)

  const selectedFacility = useMemo(
    () =>
      rows?.find((row) => row.facilityId === selectedFacilityId) ??
      mappedRows.find((row) => row.facilityId === selectedFacilityId) ??
      null,
    [rows, mappedRows, selectedFacilityId],
  )

  const focusCenter = useMemo(() => {
    const selected = selectedFacility
    if (selected && selected.latitude !== null && selected.longitude !== null) {
      return { latitude: selected.latitude, longitude: selected.longitude, zoom: 13 }
    }
    return null
  }, [selectedFacility])

  useEffect(() => {
    if (focusCenter && window.matchMedia('(min-width: 1024px)').matches) {
      setMapRequested(true)
    }
  }, [focusCenter])

  const featureJson = useMemo(
    () => JSON.stringify(buildFeatureCollection(mappedRows)),
    [mappedRows],
  )

  const [facilitiesDataUrl, setFacilitiesDataUrl] = useState<string | null>(null)

  useEffect(() => {
    if (webglSupported !== true || !mapRequested || !intent) {
      setFacilitiesDataUrl(null)
      return
    }
    const blob = new Blob([featureJson], { type: 'application/geo+json' })
    const url = URL.createObjectURL(blob)
    setFacilitiesDataUrl(url)
    // Give MapLibre time to finish reading this blob. Every superseded URL
    // gets its own cleanup, including on rapid edits and when leaving the page.
    return () => {
      setTimeout(() => URL.revokeObjectURL(url), 30_000)
    }
  }, [featureJson, mapRequested, webglSupported, intent])

  // Frame only the pins the browser has loaded. Nearby includes the visitor.
  const scopeBounds = useMemo(() => {
    const points = mappedRows.map((row) => ({
      latitude: row.latitude ?? 0,
      longitude: row.longitude ?? 0,
    }))
    return points.length > 0 ? boundsOfPoints(points) : null
  }, [mappedRows])

  const locatedBounds = useMemo(() => {
    if (!userOrigin) {
      return null
    }
    return boundsOfPoints([
      userOrigin,
      ...mappedRows.slice(0, 10).map((row) => ({
        latitude: row.latitude ?? 0,
        longitude: row.longitude ?? 0,
      })),
    ])
  }, [mappedRows, userOrigin])

  const focusBounds = locatedBounds ?? scopeBounds

  const totals = summary?.totals ?? null
  const totalCount = totals?.facilities ?? 0
  const mappedCount = totals?.withCoordinates ?? 0

  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setSuggestionsOpen(false)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      setSuggestionsOpen(false)
    }
  }

  const retrySearch = (
    <div role="status" className="mt-4 flex flex-col items-center gap-2 text-center">
      <p className="text-sm text-muted-foreground">
        {resultsError === 'busy'
          ? 'This connection has reached the search limit. Try again in a minute.'
          : rows
            ? 'The next results could not load. Your earlier matches are still here.'
            : 'Search is unavailable. Check your connection or try again in a minute.'}
      </p>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setResultsError(false)
          setResultsLoading(true)
          setRetry((attempt) => attempt + 1)
        }}
      >
        Try again
      </Button>
    </div>
  )

  const mapPaneVisible = activePane === 'map'
  const listPaneVisible = activePane === 'list'

  const pillButtonClass = (active: boolean) =>
    `inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
      active
        ? 'bg-accent text-accent-foreground ring-2 ring-ring'
        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
    }`

  const chipClass = (active: boolean) =>
    `inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full border px-3.5 py-1 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
      active
        ? 'border-transparent bg-accent text-accent-foreground ring-2 ring-ring'
        : 'border-input bg-background text-muted-foreground hover:border-primary hover:text-foreground'
    }`

  return (
    <section aria-label="Facility discovery">
      <div className="mb-5 grid gap-3 md:grid-cols-[2fr_1fr]">
        <div className="relative">
          <label className="mb-1 block text-sm font-medium" htmlFor="facility-search">
            Search by name, city, or province
          </label>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              autoComplete="off"
              className="h-12 w-full rounded-md border border-input bg-background pl-9 pr-3 shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              id="facility-search"
              onBlur={() => setSuggestionsOpen(false)}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={() => setSuggestionsOpen(true)}
              onKeyDown={onSearchKeyDown}
              placeholder="e.g. General Hospital, Cebu"
              type="search"
              maxLength={160}
              value={filters.query}
            />
          </div>
          {suggestionsOpen && suggestions.length > 0 ? (
            <ul
              aria-label="Facility suggestions"
              className="absolute z-10 mt-1 w-full rounded-lg border border-border bg-popover p-1 shadow-lg"
              id="facility-search-suggestions"
            >
              {suggestions.map((facility) => (
                <li key={facility.facilityId}>
                  <button
                    className="w-full rounded-md px-3 py-2.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={() => selectFacility(facility.facilityId)}
                    onMouseDown={(event) => event.preventDefault()}
                    type="button"
                  >
                    <span className="block font-medium">{facility.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {facility.facilityType} &middot; {facility.cityMunicipality},{' '}
                      {facility.province}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div>
          <span aria-hidden="true" className="mb-1 block text-sm font-medium">
            Or use your location
          </span>
          <Button
            aria-label="Nearest facilities to me"
            className="h-12 w-full"
            disabled={geoStatus === 'locating'}
            id="locate-me"
            onClick={requestLocation}
            size="lg"
            type="button"
            variant={geoStatus === 'granted' ? 'default' : 'outline'}
          >
            <MapPin aria-hidden="true" />
            {geoStatus === 'locating'
              ? 'Locating…'
              : geoStatus === 'granted'
                ? 'Showing facilities near you'
                : 'Facilities near me'}
          </Button>
        </div>
      </div>

      {/* Category browser: group row always visible; picking a group reveals
          its specific categories. Counts come from the prerendered summary. */}
      <div className="mb-4">
        <div aria-label="Browse by category" className="flex flex-wrap gap-2 pb-1" role="group">
          <button
            aria-pressed={filters.group === 'all'}
            className={chipClass(filters.group === 'all')}
            onClick={() => selectGroup('all')}
            type="button"
          >
            {filters.group === 'all' ? <Check aria-hidden="true" className="size-4" /> : null}
            All facilities
            {totalCount > 0 ? <span>{totalCount.toLocaleString('en-PH')}</span> : null}
          </button>
          {(summary?.groups ?? []).map((group) => {
            const Icon = GROUP_ICONS[group.slug as CategoryGroupId]
            const active = filters.group === group.slug
            return (
              <button
                aria-pressed={active}
                className={chipClass(active)}
                key={group.slug}
                onClick={() => selectGroup(group.slug as CategoryGroupId)}
                type="button"
              >
                {active ? (
                  <Check aria-hidden="true" className="size-4" />
                ) : Icon ? (
                  <Icon aria-hidden="true" className="size-4" />
                ) : null}
                {group.label}
                <span>{group.count.toLocaleString('en-PH')}</span>
              </button>
            )
          })}
        </div>
        {filters.group !== 'all' ? (
          <div
            aria-label={`${
              summary?.groups.find((group) => group.slug === filters.group)?.label ?? filters.group
            } categories`}
            className="mt-2 flex flex-wrap gap-2 pb-1"
            role="group"
          >
            {FACILITY_CATEGORIES.filter((category) => category.group === filters.group).map(
              (category) => {
                const active = filters.category === category.slug
                const count = summary?.groups
                  .find((group) => group.slug === filters.group)
                  ?.categories.find((entry) => entry.slug === category.slug)?.count
                return (
                  <button
                    aria-pressed={active}
                    className={chipClass(active)}
                    key={category.slug}
                    onClick={() => selectCategory(category.slug)}
                    type="button"
                  >
                    {active ? <Check aria-hidden="true" className="size-4" /> : null}
                    {categoryLabel(category.slug)}
                    {count !== undefined ? <span>{count.toLocaleString('en-PH')}</span> : null}
                  </button>
                )
              },
            )}
          </div>
        ) : null}
      </div>

      <Collapsible className="mb-4" onOpenChange={setFiltersOpen} open={filtersOpen}>
        <div className="flex items-center gap-2">
          <CollapsibleTrigger asChild>
            <Button className="min-h-11" variant="outline">
              <SlidersHorizontal aria-hidden="true" />
              Filters
              {activeFilterCount > 0 ? (
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {activeFilterCount}
                </span>
              ) : null}
            </Button>
          </CollapsibleTrigger>
          {activeFilterCount > 0 ? (
            <Button className="min-h-11" onClick={resetFilters} size="sm" variant="ghost">
              Reset
            </Button>
          ) : null}
        </div>
        <CollapsibleContent className="data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-1">
          <form
            aria-label="Filter facilities"
            className="mt-3 grid gap-3 md:grid-cols-3"
            onSubmit={(event) => event.preventDefault()}
            role="search"
          >
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="facility-region">
                Region
              </label>
              <select
                className="h-11 w-full rounded-md border border-input bg-background px-3 shadow-xs transition-colors focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                id="facility-region"
                onChange={(event) => changeRegion(event.target.value)}
                value={filters.region}
              >
                <option value={NO_FILTER}>All regions</option>
                {canonicalRegionCounts(summary?.regions ?? []).map(({ region }) => (
                  <option key={region.slug} value={region.slug}>
                    {region.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="facility-province">
                Province
              </label>
              <select
                className="h-11 w-full rounded-md border border-input bg-background px-3 shadow-xs transition-colors focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                id="facility-province"
                onChange={(event) =>
                  setFilters((current) => ({ ...current, province: event.target.value }))
                }
                value={filters.province}
              >
                <option value={NO_FILTER}>All provinces</option>
                {provinces.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="facility-capability">
                Service capability
              </label>
              <select
                className="h-11 w-full rounded-md border border-input bg-background px-3 shadow-xs transition-colors focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                id="facility-capability"
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    serviceCapability: event.target.value,
                  }))
                }
                value={filters.serviceCapability}
              >
                <option value={NO_FILTER}>All levels</option>
                {capabilities.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
                <option value={UNRECORDED_CAPABILITY}>Not recorded</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="facility-ownership">
                Ownership
              </label>
              <select
                className="h-11 w-full rounded-md border border-input bg-background px-3 shadow-xs transition-colors focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                id="facility-ownership"
                onChange={(event) =>
                  setFilters((current) => ({ ...current, ownership: event.target.value }))
                }
                value={filters.ownership}
              >
                <option value={NO_FILTER}>All ownership</option>
                {ownerships.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
                <option value={UNRECORDED_OWNERSHIP}>Not recorded</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="facility-sort">
                Sort
              </label>
              <select
                className="h-11 w-full rounded-md border border-input bg-background px-3 shadow-xs transition-colors focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                id="facility-sort"
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    sort: event.target.value as SortOption,
                  }))
                }
                value={filters.sort}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </form>
        </CollapsibleContent>
      </Collapsible>

      <p aria-live="polite" className="mb-6 text-sm font-medium">
        {intent
          ? rows === null
            ? resultsError
              ? 'Search is unavailable.'
              : 'Searching…'
            : `Matches ${total.toLocaleString('en-PH')} of ${totalCount.toLocaleString('en-PH')} facilities. ${rows.length.toLocaleString('en-PH')} loaded.`
          : `${totalCount.toLocaleString('en-PH')} facilities in the registry${
              mappedCount > 0 && mappedCount < totalCount
                ? ` · ${mappedCount.toLocaleString('en-PH')} with registry map coordinates`
                : ''
            }.`}
        {registryBuiltAt ? ` Registry data built ${formatBuildDate(registryBuiltAt)}.` : ''}
        {geoStatus === 'granted' && userOrigin
          ? ' Distances are ranked in your browser. Your coordinates stay on this device.'
          : ''}
        {geoStatus === 'locating' ? ' Asking your browser for your location…' : ''}
        {geoStatus === 'denied'
          ? ' Location was not available; still showing results for your filters.'
          : ''}
        {geoStatus === 'unsupported' ? ' Your browser does not support location sharing.' : ''}
        {geoStatus === 'error' ? ' Your location could not be determined.' : ''}
      </p>

      <div className="mb-3 lg:hidden">
        <div
          aria-label="Switch between list and map"
          className="mx-auto flex w-full max-w-[18rem] rounded-full border border-input bg-background p-1 shadow-xs"
          role="group"
        >
          <button
            aria-pressed={listPaneVisible}
            className={pillButtonClass(listPaneVisible)}
            onClick={() => switchPane('list')}
            type="button"
          >
            {listPaneVisible ? (
              <Check aria-hidden="true" className="size-4" />
            ) : (
              <List aria-hidden="true" className="size-4" />
            )}
            List
          </button>
          <button
            aria-pressed={mapPaneVisible}
            className={pillButtonClass(mapPaneVisible)}
            onClick={() => switchPane('map')}
            type="button"
          >
            {mapPaneVisible ? (
              <Check aria-hidden="true" className="size-4" />
            ) : (
              <MapIcon aria-hidden="true" className="size-4" />
            )}
            Map
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div
          aria-label="Facility list"
          className={`${listPaneVisible ? '' : 'hidden '}lg:block`}
          role="region"
        >
          {!intent ? (
            /* Default state: no wall of cards. The visitor picks a need
               (or searches) and the results appear. */
            <div className="flex flex-col gap-3">
              {(summary?.groups ?? []).map((group) => {
                const Icon = GROUP_ICONS[group.slug as CategoryGroupId]
                return (
                  <button
                    className="flex items-start gap-3 rounded-lg border border-input bg-card px-4 py-4 text-left shadow-xs transition-colors hover:border-primary hover:bg-accent/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                    key={group.slug}
                    onClick={() => selectGroup(group.slug as CategoryGroupId)}
                    type="button"
                  >
                    <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      {Icon ? <Icon aria-hidden="true" className="size-5" /> : null}
                    </span>
                    <span>
                      <span className="block font-semibold">{group.label}</span>
                      <span className="mt-1 block text-xs font-medium tabular-nums text-muted-foreground">
                        {group.count.toLocaleString('en-PH')} facilities
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          ) : resultsError && rows === null ? (
            retrySearch
          ) : rows === null ? (
            <div aria-hidden="true" className="flex flex-col gap-3">
              {Array.from({ length: 6 }, (_, index) => (
                <div
                  className="h-28 animate-pulse rounded-lg border border-border bg-muted/40"
                  key={index}
                />
              ))}
            </div>
          ) : rows.length === 0 && !resultsLoading ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-card py-10 text-center">
              <SearchX aria-hidden="true" className="size-6 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                No facilities match your search or filters. Clear some filters to see more of the
                registry.
              </p>
            </div>
          ) : (
            <>
              <ul className="flex flex-col gap-3">
                {rows.map((facility) => (
                  <li key={facility.facilityId}>
                    <FacilityCard
                      distanceKm={facility.distanceKm}
                      isSelected={selectedFacilityId === facility.facilityId}
                      onSelect={(facilityId) => selectFacility(facilityId, 'list')}
                      showNavigation
                      facility={facility}
                    />
                  </li>
                ))}
              </ul>
              {resultsLoading ? (
                <p role="status" className="mt-4 text-center text-sm text-muted-foreground">
                  Loading more results…
                </p>
              ) : null}
              {resultsError ? (
                retrySearch
              ) : total > rows.length && rows.length >= MAX_RESULTS ? (
                <p className="mt-4 text-center text-sm text-muted-foreground">
                  Narrow your search by place or category to see more matches.
                </p>
              ) : total > rows.length ? (
                <div className="mt-4 flex justify-center">
                  <Button
                    disabled={resultsLoading || visibleCount > rows.length}
                    onClick={() => setVisibleCount((count) => count + WINDOW_STEP)}
                    type="button"
                    variant="outline"
                  >
                    Show {Math.min(WINDOW_STEP, total - rows.length)} more
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </div>

        <div
          aria-label="Facility map"
          className={`${mapPaneVisible ? '' : 'hidden '}relative min-h-[320px] lg:block`}
          role="region"
        >
          {webglSupported === false ? (
            <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
              Interactive maps are unavailable in this browser because WebGL is disabled or
              unsupported. The list remains fully usable.
            </p>
          ) : webglSupported && facilitiesDataUrl && intent ? (
            <>
              <div className="h-[480px] overflow-hidden rounded-xl border border-border shadow-xs lg:sticky lg:top-20">
                <FacilityMap
                  basemapUrl={basemapUrl()}
                  cluster
                  facilitiesUrl={facilitiesDataUrl}
                  focusBounds={focusBounds}
                  focusCenter={focusCenter}
                  onSelectFacility={(facilityId) => selectFacility(facilityId, 'map')}
                  selectedFacilityId={selectedFacilityId}
                  userLocation={userOrigin}
                />
              </div>
              {selectedFacility && selectionSource === 'map' ? (
                <div
                  aria-label="Selected facility"
                  className="absolute inset-x-3 bottom-20 z-20 lg:inset-x-auto lg:bottom-9 lg:left-3 lg:w-[380px]"
                  role="region"
                  tabIndex={-1}
                >
                  <button
                    aria-label="Clear facility selection"
                    className="absolute -right-2 -top-2 z-10 flex size-8 items-center justify-center rounded-full border border-border bg-background shadow-md transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={clearSelection}
                    type="button"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                  <div className="rounded-lg shadow-lg">
                    <FacilityCard
                      distanceKm={selectedFacility.distanceKm}
                      facility={selectedFacility}
                      isSelected
                      showNavigation
                    />
                  </div>
                </div>
              ) : null}
            </>
          ) : webglSupported && !intent ? (
            <div className="flex h-[480px] flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-6 text-center">
              <Navigation aria-hidden="true" className="size-6 text-primary" />
              <p className="text-sm font-medium">The map follows your intent</p>
              <p className="text-sm text-muted-foreground">
                Share your location, pick a category, or search — mapped results appear here with
                clustered markers and in-browser distance ranking.
              </p>
            </div>
          ) : (
            <div
              aria-hidden="true"
              className="flex h-[480px] flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card"
            >
              <span className="size-2 animate-pulse rounded-full bg-primary" />
              <p className="text-sm text-muted-foreground">The map loads after the page settles.</p>
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            Basemap &copy; Protomaps &middot; Map data &copy; OpenStreetMap contributors
            {rows !== null && total > 0
              ? ` · ${mappedTotal.toLocaleString('en-PH')} of ${total.toLocaleString('en-PH')} matching facilities have registry coordinates. The map shows ${mappedRows.length.toLocaleString('en-PH')} from the loaded results.`
              : !intent && mappedCount > 0 && mappedCount < totalCount
                ? ` · ${mappedCount.toLocaleString('en-PH')} of ${totalCount.toLocaleString('en-PH')} facilities have registry coordinates. You can find the rest in the list.`
                : ''}
          </p>
        </div>
      </div>
    </section>
  )
}
