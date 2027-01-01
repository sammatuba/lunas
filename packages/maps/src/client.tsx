'use client'

import type {
  CircleLayerSpecification,
  ExpressionSpecification,
  GeoJSONSource,
  LngLatBoundsLike,
  MapOptions,
  MapSourceDataEvent,
} from 'maplibre-gl'
// MapLibre's stylesheet positions every DOM overlay (zoom controls, HTML
// markers such as the selection chip). Without it the canvas renders fine but
// the overlays fall into flow and are clipped behind the canvas container.
import 'maplibre-gl/dist/maplibre-gl.css'
import { Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { createLocalBasemapStyle, registerPMTilesProtocol, useMaplibreWorkerAt } from './index'

registerPMTilesProtocol()
useMaplibreWorkerAt('/maplibre/maplibre-gl-worker.mjs')

export interface FacilityMapUserLocation {
  latitude: number
  longitude: number
}

export interface FacilityMapFocus {
  latitude: number
  longitude: number
  zoom?: number
}

/** A geographic scope the map should frame, in latitude/longitude terms. */
export interface FacilityMapBounds {
  southWest: FacilityMapUserLocation
  northEast: FacilityMapUserLocation
}

export interface FacilityMapProps {
  basemapUrl: string
  facilitiesUrl: string
  selectedFacilityId?: string | null
  onSelectFacility?: (facilityId: string) => void
  /** Optional "you are here" marker, rendered distinctly and not selectable. */
  userLocation?: FacilityMapUserLocation | null
  /** Short text under that marker, such as "You", in the visitor's language. */
  userLocationLabel?: string
  /**
   * Cluster dense point sets (supercluster in the GeoJSON source): nationwide
   * coverage renders as a handful of count bubbles instead of thousands of
   * overlapping dots; tapping a bubble expands it. Individual points keep
   * their hover/select behavior. Off by default — sibling apps with sparse
   * shortlists keep the plain circle rendering.
   */
  cluster?: boolean
  /**
   * Optional view control. The map opens there instead of on the default
   * nationwide bounds, and flies there on every change afterwards. Pass a
   * memoized object: a new object identity triggers a new fly-to.
   */
  focusCenter?: FacilityMapFocus | null
  /**
   * Optional geographic scope to frame (fit bounds), used for region-level
   * zooms and shortlist overviews. The map opens on it when focusCenter is
   * absent, and moves on every identity change afterwards. A selection always
   * outranks a scope: when focusCenter is set, later scope changes still
   * re-frame, but a stable selection is never yanked by a stable scope.
   */
  focusBounds?: FacilityMapBounds | null
}

interface FacilityFeatureProperties {
  facilityId: string
  name?: string
}

type FacilityFeatureCollection = GeoJSON.FeatureCollection<GeoJSON.Point, FacilityFeatureProperties>

const FACILITIES_SOURCE_ID = 'facilities'
const FACILITIES_LAYER_ID = 'facilities-circle'
const CLUSTERS_LAYER_ID = 'facilities-clusters'
const SELECTION_HALO_LAYER_ID = 'selection-halo'
const HOVER_RING_LAYER_ID = 'hover-ring'
const EMPTY_COLLECTION: FacilityFeatureCollection = { type: 'FeatureCollection', features: [] }
const DEFAULT_COLOR = '#2563eb'
const SELECTED_COLOR = '#f59e0b'

/**
 * Apps re-brand the map through CSS variables on :root (--maps-marker,
 * --maps-selected, --maps-user-location for paint, which need concrete colors
 * resolved at layer-build time; --maps-overlay-background/foreground/border
 * and --maps-status-error for the DOM status pill, consumed live through
 * var() so theme switches restyle it without a remount). The hex fallbacks
 * keep the package neutral and the tests deterministic.
 */
function cssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') {
    return fallback
  }
  const value = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value.length > 0 ? value : fallback
}
const USER_LOCATION_SOURCE_ID = 'user-location'
const USER_LOCATION_RING_LAYER_ID = 'user-location-ring'
const USER_LOCATION_LAYER_ID = 'user-location-circle'
const USER_LOCATION_COLOR = '#16a34a'
const DEFAULT_FOCUS_ZOOM = 12
const FLY_TO_DURATION_MS = 900
const FIT_BOUNDS_DURATION_MS = 900
const SCOPE_BOUNDS_PADDING = 48
const SCOPE_BOUNDS_MAX_ZOOM = 13
const STATUS_FADE_DELAY_MS = 1600
const STATUS_FADE_MS = 400
const PHILIPPINES_BOUNDS: LngLatBoundsLike = [
  [116, 4],
  [127, 22],
]

type UserLocationCollection = GeoJSON.FeatureCollection<GeoJSON.Point>

type MapStatus =
  | { state: 'loading' | 'loaded'; message: null }
  | { state: 'error'; message: string }

function isFacilityCollection(value: unknown): value is FacilityFeatureCollection {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const candidate = value as Partial<FacilityFeatureCollection>
  return candidate.type === 'FeatureCollection' && Array.isArray(candidate.features)
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/** Without an id it matches nothing: a cluster has no id either, so null would match it. */
function facilityMatches(facilityId: string | null | undefined): ExpressionSpecification {
  return ['==', ['get', 'facilityId'], ['literal', facilityId ?? false]]
}

/** Parks the emphasis layers until something is picked. */
const NO_MATCH_FILTER = facilityMatches(null)

/** Filter matching the individual (non-cluster) points of a clustered source. */
const UNCLUSTERED_POINTS: ExpressionSpecification = ['!', ['has', 'point_count']]

function clusterCircleLayer(): CircleLayerSpecification {
  return {
    id: CLUSTERS_LAYER_ID,
    type: 'circle',
    source: FACILITIES_SOURCE_ID,
    filter: ['has', 'point_count'],
    paint: {
      'circle-radius': ['step', ['get', 'point_count'], 15, 25, 21, 100, 27],
      'circle-color': [
        'step',
        ['get', 'point_count'],
        cssVar('--maps-cluster', '#1d4ed8'),
        25,
        cssVar('--maps-cluster-medium', '#1e40af'),
        100,
        cssVar('--maps-cluster-large', '#1e3a8a'),
      ],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
      'circle-opacity': 1,
    },
  }
}

interface ClusterLabel {
  id: number
  count: number
  lngLat: [number, number]
}

function createClusterLabelElement(count: number): HTMLDivElement {
  const element = document.createElement('div')
  element.dataset.clusterCount = String(count)
  element.textContent = count.toLocaleString('en-PH')
  element.setAttribute('aria-hidden', 'true')
  Object.assign(element.style, {
    color: '#ffffff',
    font: '700 12px/1 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    pointerEvents: 'none',
    textAlign: 'center',
    textShadow: '0 1px 2px rgba(15, 23, 42, 0.35)',
    transform: 'translateY(-0.5px)',
    whiteSpace: 'nowrap',
  })
  return element
}

/**
 * Sync DOM count labels over the rendered cluster bubbles. A text layer would
 * drop numbers that collide with a name; rendered clusters are bounded by the
 * viewport, keeping the marker count small.
 */
function syncClusterLabels(map: MapLibreMap, markers: Map<number, Marker>): void {
  const rendered = map.queryRenderedFeatures({ layers: [CLUSTERS_LAYER_ID] })
  const wanted = new Map<number, ClusterLabel>()
  for (const feature of rendered) {
    const id = feature.properties?.cluster_id
    const count = feature.properties?.point_count
    if (typeof id !== 'number' || typeof count !== 'number') {
      continue
    }
    if (feature.geometry.type !== 'Point') {
      continue
    }
    wanted.set(id, {
      count,
      id,
      lngLat: [feature.geometry.coordinates[0]!, feature.geometry.coordinates[1]!],
    })
  }
  for (const [id, marker] of markers) {
    if (!wanted.has(id)) {
      marker.remove()
      markers.delete(id)
    }
  }
  for (const [id, label] of wanted) {
    const existing = markers.get(id)
    if (existing && existing.getElement().dataset.clusterCount === String(label.count)) {
      existing.setLngLat(label.lngLat)
      continue
    }
    existing?.remove()
    const marker = new Marker({
      element: createClusterLabelElement(label.count),
      anchor: 'center',
    })
    marker.setLngLat(label.lngLat).addTo(map)
    markers.set(id, marker)
  }
}

function userLocationCollection(
  location: FacilityMapUserLocation | null | undefined,
): UserLocationCollection {
  if (!location) {
    return { type: 'FeatureCollection', features: [] }
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [location.longitude, location.latitude] },
        properties: {},
      },
    ],
  }
}

function userLocationCircleLayer(): CircleLayerSpecification {
  return {
    id: USER_LOCATION_LAYER_ID,
    type: 'circle',
    source: USER_LOCATION_SOURCE_ID,
    paint: {
      'circle-radius': 9,
      'circle-color': cssVar('--maps-user-location', USER_LOCATION_COLOR),
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 4,
    },
  }
}

/** Soft halo behind the visitor's location so it reads as "you are here". */
function userLocationRingLayer(): CircleLayerSpecification {
  return {
    id: USER_LOCATION_RING_LAYER_ID,
    type: 'circle',
    source: USER_LOCATION_SOURCE_ID,
    paint: {
      'circle-radius': 24,
      'circle-color': cssVar('--maps-user-location', USER_LOCATION_COLOR),
      'circle-opacity': 0.25,
      'circle-stroke-width': 0,
    },
  }
}

/**
 * A still ring around the selected point. A moving one would repaint the map
 * without end, and MapLibre places every name again on each of those frames.
 */
function selectionHaloLayer(): CircleLayerSpecification {
  return {
    id: SELECTION_HALO_LAYER_ID,
    type: 'circle',
    source: FACILITIES_SOURCE_ID,
    filter: NO_MATCH_FILTER,
    paint: {
      'circle-radius': 18,
      'circle-color': cssVar('--maps-selected', SELECTED_COLOR),
      'circle-opacity': 0.35,
      'circle-stroke-width': 0,
    },
  }
}

function hoverRingLayer(): CircleLayerSpecification {
  return {
    id: HOVER_RING_LAYER_ID,
    type: 'circle',
    source: FACILITIES_SOURCE_ID,
    filter: NO_MATCH_FILTER,
    paint: {
      'circle-radius': 13,
      'circle-color': cssVar('--maps-marker', DEFAULT_COLOR),
      'circle-opacity': 0.18,
      'circle-stroke-width': 0,
    },
  }
}

function facilitiesCircleLayer(
  selectedFacilityId: string | null | undefined,
): CircleLayerSpecification {
  const selected = facilityMatches(selectedFacilityId)
  return {
    id: FACILITIES_LAYER_ID,
    type: 'circle',
    source: FACILITIES_SOURCE_ID,
    paint: {
      'circle-radius': ['case', selected, 10, 6],
      'circle-color': [
        'case',
        selected,
        cssVar('--maps-selected', SELECTED_COLOR),
        cssVar('--maps-marker', DEFAULT_COLOR),
      ],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': ['case', selected, 3, 1.5],
      'circle-opacity': selectedFacilityId ? ['case', selected, 1, 0.3] : 1,
    },
  }
}

function boundsLiteral(bounds: FacilityMapBounds): LngLatBoundsLike {
  return [
    [bounds.southWest.longitude, bounds.southWest.latitude],
    [bounds.northEast.longitude, bounds.northEast.latitude],
  ]
}

const SCOPE_FIT = { padding: SCOPE_BOUNDS_PADDING, maxZoom: SCOPE_BOUNDS_MAX_ZOOM }

const focusCamera = (focus: FacilityMapFocus) => ({
  center: [focus.longitude, focus.latitude] as [number, number],
  zoom: focus.zoom ?? DEFAULT_FOCUS_ZOOM,
})

/**
 * Where the map opens. A map that starts on the whole world and then moves
 * downloads the tiles of every zoom level on the way.
 */
function openingCamera(
  focus: FacilityMapFocus | null | undefined,
  bounds: FacilityMapBounds | null | undefined,
): Partial<MapOptions> {
  if (focus) return focusCamera(focus)
  if (bounds) return { bounds: boundsLiteral(bounds), fitBoundsOptions: SCOPE_FIT }
  return { bounds: PHILIPPINES_BOUNDS, fitBoundsOptions: { padding: 24 } }
}

function fitScope(map: MapLibreMap, bounds: FacilityMapBounds, animate: boolean): void {
  const duration = animate && !prefersReducedMotion() ? FIT_BOUNDS_DURATION_MS : 0
  map.fitBounds(boundsLiteral(bounds), { ...SCOPE_FIT, duration, essential: true })
}

function flyToFocus(map: MapLibreMap, focus: FacilityMapFocus, animate: boolean): void {
  const duration = animate && !prefersReducedMotion() ? FLY_TO_DURATION_MS : 0
  map.flyTo({ ...focusCamera(focus), duration, essential: true })
}

function createChipElement(name: string): HTMLDivElement {
  const chip = document.createElement('div')
  chip.textContent = name
  chip.setAttribute('aria-hidden', 'true')
  Object.assign(chip.style, {
    background: 'var(--maps-chip-background, rgba(15, 23, 42, 0.92))',
    borderRadius: '9999px',
    boxShadow: '0 2px 6px rgba(15, 23, 42, 0.35)',
    color: 'var(--maps-chip-foreground, #ffffff)',
    font: '600 12px/1.4 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    maxWidth: '240px',
    overflow: 'hidden',
    padding: '3px 10px',
    pointerEvents: 'none',
    textAlign: 'center',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  })
  return chip
}

/**
 * Labels the selected facility with a floating name chip anchored above the
 * point. The name comes from the source features themselves. The source may
 * not be queryable yet right after a setData; in that case the chip is simply
 * skipped and re-applied by the next selection or data effect.
 */
function applySelectionMarker(
  map: MapLibreMap,
  facilityId: string | null | undefined,
  markerRef: { current: Marker | null },
  focus: FacilityMapFocus | null | undefined,
): void {
  markerRef.current?.remove()
  markerRef.current = null
  if (!facilityId) {
    return
  }
  const feature = map
    .querySourceFeatures(FACILITIES_SOURCE_ID)
    .find((candidate) => candidate.properties?.facilityId === facilityId)
  const name = feature?.properties?.name
  // Anchor on the fly target when available: querySourceFeatures returns
  // tile-clipped geometry that can sit hundreds of pixels off the point at
  // high zoom, while the focus center is the coordinate the camera flew to.
  const coordinates: [number, number] | undefined = focus
    ? [focus.longitude, focus.latitude]
    : feature?.geometry.type === 'Point'
      ? (feature.geometry.coordinates as [number, number])
      : undefined
  if (typeof name !== 'string' || name.length === 0 || coordinates === undefined) {
    return
  }
  const marker = new Marker({
    anchor: 'bottom',
    element: createChipElement(name),
    offset: [0, -12],
  })
  marker.setLngLat(coordinates as [number, number]).addTo(map)
  markerRef.current = marker
}

/** Names the visitor's own dot, below it, clear of the chip above a facility. */
function applyUserLocationLabel(
  map: MapLibreMap,
  location: FacilityMapUserLocation | null | undefined,
  label: string | undefined,
  markerRef: { current: Marker | null },
): void {
  markerRef.current?.remove()
  markerRef.current = null
  if (!location || !label) {
    return
  }
  const element = createChipElement(label)
  Object.assign(element.style, {
    background: `var(--maps-user-location, ${USER_LOCATION_COLOR})`,
    border: '2px solid #ffffff',
    color: '#ffffff',
    fontSize: '14px',
    fontWeight: '700',
  })
  const marker = new Marker({ anchor: 'top', element, offset: [0, 14] })
  marker.setLngLat([location.longitude, location.latitude]).addTo(map)
  markerRef.current = marker
}

export function FacilityMap({
  basemapUrl,
  facilitiesUrl,
  selectedFacilityId,
  onSelectFacility,
  userLocation,
  userLocationLabel,
  cluster = false,
  focusCenter,
  focusBounds,
}: FacilityMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const clusterMarkersRef = useRef<Map<number, Marker>>(new Map())
  const selectedFacilityRef = useRef<string | null | undefined>(selectedFacilityId)
  const selectFacilityRef = useRef<FacilityMapProps['onSelectFacility']>(onSelectFacility)
  const userLocationRef = useRef<FacilityMapUserLocation | null | undefined>(userLocation)
  const userLocationLabelRef = useRef<string | undefined>(userLocationLabel)
  const focusCenterRef = useRef<FacilityMapFocus | null | undefined>(focusCenter)
  const focusBoundsRef = useRef<FacilityMapBounds | null | undefined>(focusBounds)
  const selectionMarkerRef = useRef<Marker | null>(null)
  const userLocationMarkerRef = useRef<Marker | null>(null)
  const [status, setStatus] = useState<MapStatus>({ state: 'loading', message: null })
  // The settled pill is dev-noise on a finished map: keep the text in the DOM
  // (screen readers already announced it; tests read it) but fade it out.
  // Errors never fade.
  const [statusVisible, setStatusVisible] = useState(true)

  // Facility data fetched before the style finishes loading is parked here and
  // attached to the source on 'load'.
  const pendingCollectionRef = useRef<FacilityFeatureCollection | null>(null)
  const loadedRef = useRef(false)

  selectedFacilityRef.current = selectedFacilityId
  selectFacilityRef.current = onSelectFacility
  userLocationRef.current = userLocation
  userLocationLabelRef.current = userLocationLabel
  focusCenterRef.current = focusCenter
  focusBoundsRef.current = focusBounds

  useEffect(() => {
    if (status.state !== 'loaded') {
      setStatusVisible(true)
      return
    }
    const timer = window.setTimeout(() => setStatusVisible(false), STATUS_FADE_DELAY_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [status])

  // Map lifecycle follows the basemap only. Facility data is a mutable source
  // (see the effect below): recreating the whole map on every filter change
  // would drop the view to a blank world until tiles re-fetch.
  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }

    setStatus({ state: 'loading', message: null })
    loadedRef.current = false

    let cancelled = false

    const failWith = (message: string) => {
      if (!cancelled) {
        setStatus({ state: 'error', message })
      }
    }

    const clusterMarkers = clusterMarkersRef.current
    const map = new MapLibreMap({
      container,
      // Names on the map use the font of the page around it.
      style: createLocalBasemapStyle(
        basemapUrl,
        window.getComputedStyle(container).fontFamily || undefined,
      ),
      attributionControl: { compact: true },
      ...openingCamera(focusCenterRef.current, focusBoundsRef.current),
    })
    mapRef.current = map

    // The map canvas keeps its initial pixel size; without this, layout
    // shifts after initialization (list data arriving, pane toggles) leave a
    // dead strip the canvas never fills.
    const resizeObserver = new ResizeObserver(() => {
      map.resize()
    })
    resizeObserver.observe(container)

    map.on('error', (event) => {
      failWith(`The map failed to load.${event.error?.message ? ` (${event.error.message})` : ''}`)
    })

    map.on('load', () => {
      map.addSource(FACILITIES_SOURCE_ID, {
        type: 'geojson',
        data: pendingCollectionRef.current ?? EMPTY_COLLECTION,
        ...(cluster ? { cluster: true, clusterRadius: 45, clusterMaxZoom: 13 } : {}),
      })
      map.addSource(USER_LOCATION_SOURCE_ID, {
        type: 'geojson',
        data: userLocationCollection(userLocationRef.current),
      })
      // The wide soft ring goes under the pins, the dot itself on top of them.
      map.addLayer(userLocationRingLayer())
      if (cluster) {
        map.addLayer(clusterCircleLayer())
        // A new query can finish tiling after the camera has stopped. Read
        // the rendered features on the next frame, once per batch of tiles.
        let pending = false
        const refreshLabels = () => {
          if (pending) return
          pending = true
          map.once('render', () => {
            pending = false
            if (!cancelled) syncClusterLabels(map, clusterMarkers)
          })
        }
        map.on('moveend', refreshLabels)
        map.on('sourcedata', (event) => {
          if (event.sourceId === FACILITIES_SOURCE_ID && event.isSourceLoaded) refreshLabels()
        })
        map.on('click', CLUSTERS_LAYER_ID, (event) => {
          const clusterFeature = event.features?.[0]
          const clusterId = clusterFeature?.properties?.cluster_id
          if (typeof clusterId !== 'number' || !clusterFeature) {
            return
          }
          const source = map.getSource(FACILITIES_SOURCE_ID) as GeoJSONSource | undefined
          const center =
            clusterFeature.geometry.type === 'Point'
              ? (clusterFeature.geometry.coordinates as [number, number])
              : undefined
          void source
            ?.getClusterExpansionZoom(clusterId)
            .then((zoom) => {
              if (center) {
                map.easeTo({
                  center,
                  zoom: Math.min(zoom + 0.5, 17),
                  duration: prefersReducedMotion() ? 0 : 600,
                  essential: true,
                })
              }
            })
            .catch(() => {
              /* a stale cluster id after a data swap: ignore */
            })
        })
      }
      // Emphasis layers sit under the facility circles so rings read as halos.
      // In cluster mode the point layers only draw individual (non-cluster)
      // features; the cluster bubble layer above owns the aggregated ones.
      map.addLayer(selectionHaloLayer())
      map.addLayer(hoverRingLayer())
      map.addLayer(facilitiesCircleLayer(selectedFacilityRef.current))
      if (cluster) {
        map.setFilter(FACILITIES_LAYER_ID, UNCLUSTERED_POINTS)
        syncClusterLabels(map, clusterMarkers)
      }
      map.addLayer(userLocationCircleLayer())
      applyUserLocationLabel(
        map,
        userLocationRef.current,
        userLocationLabelRef.current,
        userLocationMarkerRef,
      )
      map.addControl(new NavigationControl({ showCompass: false }), 'top-right')

      map.on('mousemove', FACILITIES_LAYER_ID, (event) => {
        const facilityId = event.features?.[0]?.properties?.facilityId
        map.setFilter(
          HOVER_RING_LAYER_ID,
          typeof facilityId === 'string' ? facilityMatches(facilityId) : NO_MATCH_FILTER,
        )
      })
      map.on('mouseleave', FACILITIES_LAYER_ID, () => {
        map.setFilter(HOVER_RING_LAYER_ID, NO_MATCH_FILTER)
      })
      map.on('click', FACILITIES_LAYER_ID, (event) => {
        const facilityId = event.features?.[0]?.properties?.facilityId
        if (typeof facilityId === 'string') {
          selectFacilityRef.current?.(facilityId)
        }
      })
      map.on('mouseenter', FACILITIES_LAYER_ID, () => {
        map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', FACILITIES_LAYER_ID, () => {
        map.getCanvas().style.cursor = ''
      })

      // The map already opened on this view, unless the props changed or the
      // container was resized while the style was loading.
      const focus = focusCenterRef.current
      const bounds = focusBoundsRef.current
      if (focus) {
        flyToFocus(map, focus, false)
      } else if (bounds) {
        fitScope(map, bounds, false)
      } else {
        map.fitBounds(PHILIPPINES_BOUNDS, { padding: 24, duration: 0 })
      }
      applySelectionMarker(
        map,
        selectedFacilityRef.current,
        selectionMarkerRef,
        focusCenterRef.current,
      )
      if (selectedFacilityRef.current && selectionMarkerRef.current === null) {
        // A selection present at load (detail pages) queries the source before
        // the worker finishes tiling the GeoJSON; retry once the source is
        // loaded.
        const onSourceData = (event: MapSourceDataEvent) => {
          if (event.sourceId !== FACILITIES_SOURCE_ID || !event.isSourceLoaded) {
            return
          }
          map.off('sourcedata', onSourceData)
          if (!cancelled) {
            applySelectionMarker(
              map,
              selectedFacilityRef.current,
              selectionMarkerRef,
              focusCenterRef.current,
            )
          }
        }
        map.on('sourcedata', onSourceData)
      }

      loadedRef.current = true
      // 'load' covers the opening view. A camera change above can request
      // another set of tiles.
      const firstView = () => {
        if (cancelled || map.isMoving() || !map.areTilesLoaded()) return
        map.off('render', firstView)
        setStatus((current) =>
          current.state === 'error' ? current : { state: 'loaded', message: null },
        )
      }
      map.on('render', firstView)
    })

    return () => {
      cancelled = true
      resizeObserver.disconnect()
      selectionMarkerRef.current = null
      userLocationMarkerRef.current = null
      clusterMarkers.clear()
      map.remove()
      mapRef.current = null
    }
    // cluster is a per-mount prop (consumed by the 'load' handler below);
    // listing it keeps the linter honest about the map's true lifecycle.
  }, [basemapUrl, cluster])

  // Facility data follows facilitiesUrl: fetch, validate, and swap the source
  // data in place. Data arriving before the style loads is parked until the
  // 'load' handler attaches the source.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const response = await fetch(facilitiesUrl)
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }
        const collection: unknown = await response.json()
        if (!isFacilityCollection(collection)) {
          throw new Error('Unexpected facility data format')
        }
        if (cancelled) {
          return
        }
        const map = mapRef.current
        if (map !== null && loadedRef.current) {
          void (map.getSource(FACILITIES_SOURCE_ID) as GeoJSONSource | undefined)?.setData(
            collection,
          )
          // New source data may resolve a pending selection's name chip.
          applySelectionMarker(
            map,
            selectedFacilityRef.current,
            selectionMarkerRef,
            focusCenterRef.current,
          )
        } else {
          pendingCollectionRef.current = collection
        }
      } catch (error) {
        if (!cancelled) {
          setStatus({
            state: 'error',
            message: `Failed to load facility locations.${
              error instanceof Error && error.message ? ` (${error.message})` : ''
            }`,
          })
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [facilitiesUrl])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !map.getLayer(FACILITIES_LAYER_ID)) {
      return
    }
    const selected = facilityMatches(selectedFacilityId)
    map.setPaintProperty(FACILITIES_LAYER_ID, 'circle-color', [
      'case',
      selected,
      cssVar('--maps-selected', SELECTED_COLOR),
      cssVar('--maps-marker', DEFAULT_COLOR),
    ])
    map.setPaintProperty(FACILITIES_LAYER_ID, 'circle-radius', ['case', selected, 10, 6])
    map.setPaintProperty(FACILITIES_LAYER_ID, 'circle-stroke-width', ['case', selected, 3, 1.5])
    map.setPaintProperty(
      FACILITIES_LAYER_ID,
      'circle-opacity',
      selectedFacilityId ? ['case', selected, 1, 0.3] : 1,
    )
    map.setFilter(SELECTION_HALO_LAYER_ID, selected)
    applySelectionMarker(map, selectedFacilityId, selectionMarkerRef, focusCenterRef.current)
  }, [selectedFacilityId])

  // The user-location marker swaps its source data in place; the map instance
  // is never recreated for it. Before the style loads, the load handler above
  // reads the ref, so no parking is needed here.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !loadedRef.current) {
      return
    }
    void (map.getSource(USER_LOCATION_SOURCE_ID) as GeoJSONSource | undefined)?.setData(
      userLocationCollection(userLocation),
    )
    applyUserLocationLabel(map, userLocation, userLocationLabel, userLocationMarkerRef)
  }, [userLocation, userLocationLabel])

  // View control: an animated fly-to per focusCenter change; null keeps the
  // current view. Before load, the load handler applies the ref instead.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !loadedRef.current || !focusCenter) {
      return
    }
    flyToFocus(map, focusCenter, true)
  }, [focusCenter])

  // Scope control: an animated fitBounds per focusBounds change; null keeps
  // the current view. A selection flies on its own effect; when both exist at
  // once the most recent change wins, which keeps region switches responsive.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !loadedRef.current || !focusBounds) {
      return
    }
    fitScope(map, focusBounds, true)
  }, [focusBounds])

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: '320px',
        overflow: 'hidden',
      }}
    >
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />
      <div
        role="status"
        aria-live="polite"
        data-hidden={statusVisible ? undefined : 'true'}
        style={{
          position: 'absolute',
          left: '8px',
          bottom: '8px',
          maxWidth: 'calc(100% - 16px)',
          padding: status.state === 'error' ? '8px 12px' : '4px 8px',
          borderRadius: '6px',
          background: 'var(--maps-overlay-background, rgba(255, 255, 255, 0.92))',
          border:
            status.state === 'error'
              ? '1px solid var(--maps-status-error, #fca5a5)'
              : '1px solid var(--maps-overlay-border, rgba(0,0,0,0.08))',
          color:
            status.state === 'error'
              ? 'var(--maps-status-error, #b91c1c)'
              : 'var(--maps-overlay-foreground, #334155)',
          font: '500 14px/1.4 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
          opacity: statusVisible ? 1 : 0,
          transition: `opacity ${STATUS_FADE_MS}ms ease`,
          pointerEvents: statusVisible ? 'auto' : 'none',
        }}
      >
        {status.state === 'loading' ? 'Loading map.' : null}
        {status.state === 'loaded' ? 'Map loaded.' : null}
        {status.state === 'error' ? status.message : null}
      </div>
    </div>
  )
}
