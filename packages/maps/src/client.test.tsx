// @vitest-environment jsdom
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// jsdom has no ResizeObserver; the client uses it to keep the canvas sized.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
;(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// the vi.mock factory for maplibre-gl also exports __instances and __markers,
// which the real module's type declarations don't include
declare module 'maplibre-gl' {
  export const __instances: unknown
  export const __markers: unknown
}

import { __instances, __markers } from 'maplibre-gl'
import { FacilityMap } from './client'

vi.mock('./index', () => ({
  registerPMTilesProtocol: vi.fn<() => void>(),
  useMaplibreWorkerAt: vi.fn<(workerUrl: string) => void>(),
  createLocalBasemapStyle: vi.fn<() => unknown>(() => ({
    version: 8,
    sources: {},
    layers: [],
  })),
}))

vi.mock('maplibre-gl', () => {
  const instances: FakeMap[] = []
  const markers: FakeMarker[] = []
  class FakeMap {
    handlers = new Map<string, Array<(...args: unknown[]) => void>>()
    sources: Array<{ id: string; data: unknown; setDataCalls: unknown[] }> = []
    layers: unknown[] = []
    paintProps = new Map<string, unknown>()
    filters = new Map<string, unknown>()
    controls: unknown[] = []
    sourceFeatures: Array<Record<string, unknown>> = []
    canvas = { style: { cursor: '' } }
    removed = 0
    flyToCalls: unknown[] = []
    fitBoundsCalls: Array<{ bounds: unknown; options: unknown }> = []

    on(event: string, layerOrHandler: unknown, maybeHandler?: unknown) {
      const handler = maybeHandler ?? layerOrHandler
      const list = this.handlers.get(event) ?? []
      list.push(handler as (...args: unknown[]) => void)
      this.handlers.set(event, list)
    }
    off(event: string, handler: unknown) {
      this.handlers.set(
        event,
        (this.handlers.get(event) ?? []).filter((item) => item !== handler),
      )
    }
    moving = false
    tilesLoaded = true
    isMoving() {
      return this.moving
    }
    areTilesLoaded() {
      return this.tilesLoaded
    }
    emit(event: string, ...args: unknown[]) {
      for (const handler of this.handlers.get(event) ?? []) {
        handler(...args)
      }
    }
    addSource(id: string, data: unknown) {
      this.sources.push({ id, data, setDataCalls: [] })
    }
    getSource(id: string) {
      const source = this.sources.find((entry) => entry.id === id)
      if (!source) return undefined
      return {
        setData: (data: unknown) => {
          source.data = data
          source.setDataCalls.push(data)
        },
      }
    }
    addLayer(layer: unknown) {
      this.layers.push(layer)
    }
    getLayer(id: string) {
      return this.layers.some((layer) => (layer as { id: string }).id === id)
    }
    setPaintProperty(id: string, prop: string, value: unknown) {
      // Keyed per layer: the pulse loop mutates the halo's paint on the same
      // tick that selection effects mutate the facilities circles.
      this.paintProps.set(`${id}:${prop}`, value)
    }
    setFilter(id: string, filter: unknown) {
      this.filters.set(id, filter)
    }
    addControl(control: unknown) {
      this.controls.push(control)
    }
    querySourceFeatures() {
      return this.sourceFeatures
    }
    fitBounds(bounds: unknown, options: unknown) {
      this.fitBoundsCalls.push({ bounds, options })
    }
    flyTo(options: unknown) {
      this.flyToCalls.push(options)
    }
    getCanvas() {
      return this.canvas
    }
    remove() {
      this.removed += 1
    }
    options: unknown
    constructor(options: unknown) {
      this.options = options
      instances.push(this)
    }
  }
  class FakeMarker {
    options: unknown
    lngLat: unknown = null
    added = false
    removedCount = 0
    constructor(options: unknown) {
      this.options = options
      markers.push(this)
    }
    setLngLat(lngLat: unknown) {
      this.lngLat = lngLat
      return this
    }
    addTo() {
      this.added = true
      return this
    }
    remove() {
      this.removedCount += 1
      return this
    }
  }
  return {
    Map: FakeMap,
    Marker: FakeMarker,
    NavigationControl: class {},
    __instances: instances,
    __markers: markers,
  }
})

interface FakeMap {
  handlers: Map<string, Array<(...args: unknown[]) => void>>
  emit: (event: string, ...args: unknown[]) => void
  moving: boolean
  tilesLoaded: boolean
  addSource: (id: string, data: unknown) => void
  getSource: (id: string) => { setData: (data: unknown) => void } | undefined
  addLayer: (layer: unknown) => void
  getLayer: (id: string) => boolean
  setPaintProperty: (id: string, prop: string, value: unknown) => void
  setFilter: (id: string, filter: unknown) => void
  addControl: (control: unknown) => void
  querySourceFeatures: () => Array<Record<string, unknown>>
  fitBounds: (bounds: unknown, options: unknown) => void
  flyTo: (options: unknown) => void
  flyToCalls: unknown[]
  fitBoundsCalls: Array<{ bounds: unknown; options: unknown }>
  getCanvas: () => { style: { cursor: string } }
  remove: () => void
  sources: Array<{ id: string; data: unknown; setDataCalls: unknown[] }>
  layers: unknown[]
  paintProps: Map<string, unknown>
  filters: Map<string, unknown>
  controls: unknown[]
  sourceFeatures: Array<Record<string, unknown>>
  canvas: { style: { cursor: string } }
  removed: number
  options: Record<string, unknown>
}

interface FakeMarker {
  options: unknown
  lngLat: unknown
  added: boolean
  removedCount: number
}

const FACILITIES_OK = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [121, 14.6] },
      properties: { facilityId: 'f-1', name: 'Center A' },
    },
  ],
}

let host: HTMLDivElement
let root: Root
let maps: FakeMap[]
let markers: FakeMarker[]
type FetchMock = ReturnType<
  typeof vi.fn<() => Promise<{ ok: boolean; status?: number; json: () => Promise<unknown> }>>
>
let fetchMock: FetchMock

async function renderMap(props: Record<string, unknown> = {}) {
  await act(async () => {
    root.render(
      <FacilityMap basemapUrl="/basemap.pmtiles" facilitiesUrl="/facilities.json" {...props} />,
    )
  })
  maps = __instances as FakeMap[]
  markers = __markers as FakeMarker[]
  return maps
}

function statusText(): string {
  return host.querySelector('[role="status"]')?.textContent ?? ''
}

// addSource stores the GeoJSON source spec (collection nested in .data) while
// setData overwrites the entry with the raw collection; normalize both shapes.
function sourceCollection(source: { data: unknown } | undefined): unknown {
  const spec = source?.data as { type?: string; data?: unknown } | undefined
  return spec?.type === 'geojson' ? spec.data : source?.data
}

beforeEach(() => {
  document.body.innerHTML = ''
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  maps = []
  markers = []
  fetchMock = vi.fn<() => Promise<{ ok: boolean; status?: number; json: () => Promise<unknown> }>>()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(async () => {
  await act(async () => {
    root.unmount()
  })
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function lastMap(): FakeMap {
  return maps[maps.length - 1] as FakeMap
}

async function loadSuccessfully(collection: unknown = FACILITIES_OK) {
  fetchMock.mockResolvedValue({ ok: true, json: async () => collection })
  await renderMap()
  const map = lastMap()
  await act(async () => {
    map.emit('load')
    map.emit('render')
  })
  return map
}

describe('FacilityMap', () => {
  it('shows a loading status before the map reports load', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await renderMap()
    expect(statusText()).toBe('Loading map.')
  })

  it('waits for the fitted camera and its tiles before reporting a loaded map', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await renderMap()
    const map = lastMap()
    await act(async () => {
      map.emit('load')
      map.moving = true
      map.emit('render')
    })
    expect(statusText()).toBe('Loading map.')
    await act(async () => {
      map.moving = false
      map.tilesLoaded = false
      map.emit('render')
    })
    expect(statusText()).toBe('Loading map.')
    await act(async () => {
      map.tilesLoaded = true
      map.emit('render')
    })
    expect(statusText()).toBe('Map loaded.')
  })

  it('adds the facilities and user-location sources, emphasis layers, and zoom controls after load', async () => {
    const map = await loadSuccessfully()
    expect(map.sources).toHaveLength(2)
    expect(map.sources[0]).toMatchObject({ id: 'facilities' })
    expect(map.sources[1]).toMatchObject({ id: 'user-location' })
    expect(map.layers.map((layer) => (layer as { id: string }).id)).toEqual([
      'user-location-ring',
      'selection-halo',
      'hover-ring',
      'facilities-circle',
      'user-location-circle',
    ])
    expect(map.controls).toHaveLength(1)
    expect(statusText()).toBe('Map loaded.')
  })

  it('fades the settled status pill after a delay but keeps error states visible', async () => {
    vi.useFakeTimers()
    try {
      const map = await loadSuccessfully()
      const pill = host.querySelector('[role="status"]')
      expect(pill?.getAttribute('data-hidden')).toBeNull()

      await act(async () => {
        vi.advanceTimersByTime(2_000)
      })
      expect(pill?.getAttribute('data-hidden')).toBe('true')
      // The accessible text stays in the DOM; only the visual fades.
      expect(statusText()).toBe('Map loaded.')

      // An error after settling must surface again, never stay faded.
      await act(async () => {
        map.emit('error', { error: new Error('tile fetch aborted') })
      })
      expect(pill?.getAttribute('data-hidden')).toBeNull()
      expect(statusText()).toBe('The map failed to load. (tile fetch aborted)')
    } finally {
      vi.useRealTimers()
    }
  })

  it('renders the selected facility through the circle-color case expression', async () => {
    const map = await loadSuccessfully()
    const layer = map.layers.find(
      (entry) => (entry as { id: string }).id === 'facilities-circle',
    ) as {
      paint: { 'circle-color': unknown[] }
    }
    const expression = layer.paint['circle-color'] as unknown[]
    expect(expression[0]).toBe('case')
    expect(expression[2]).toBe('#f59e0b')
    await act(async () => {
      root.render(
        <FacilityMap
          basemapUrl="/basemap.pmtiles"
          facilitiesUrl="/facilities.json"
          selectedFacilityId="f-9"
        />,
      )
    })
    expect(map.paintProps.get('facilities-circle:circle-color')).toEqual([
      'case',
      ['==', ['get', 'facilityId'], ['literal', 'f-9']],
      '#f59e0b',
      '#2563eb',
    ])
  })

  it('dims non-selected facilities and targets the halo while a selection is active', async () => {
    const map = await loadSuccessfully()
    await act(async () => {
      root.render(
        <FacilityMap
          basemapUrl="/basemap.pmtiles"
          facilitiesUrl="/facilities.json"
          selectedFacilityId="f-1"
        />,
      )
    })
    expect(map.paintProps.get('facilities-circle:circle-opacity')).toEqual([
      'case',
      ['==', ['get', 'facilityId'], ['literal', 'f-1']],
      1,
      0.3,
    ])
    expect(map.filters.get('selection-halo')).toEqual([
      '==',
      ['get', 'facilityId'],
      ['literal', 'f-1'],
    ])

    await act(async () => {
      root.render(<FacilityMap basemapUrl="/basemap.pmtiles" facilitiesUrl="/facilities.json" />)
    })
    expect(map.paintProps.get('facilities-circle:circle-opacity')).toBe(1)
    expect(map.filters.get('selection-halo')).toEqual([
      '==',
      ['get', 'facilityId'],
      ['literal', false],
    ])
  })

  it('labels the selected facility with a name chip and removes it on clear', async () => {
    const map = await loadSuccessfully()
    map.sourceFeatures = [
      {
        geometry: { type: 'Point', coordinates: [121, 14.6] },
        properties: { facilityId: 'f-1', name: 'Center A' },
      },
    ]
    expect(markers).toHaveLength(0)
    await act(async () => {
      root.render(
        <FacilityMap
          basemapUrl="/basemap.pmtiles"
          facilitiesUrl="/facilities.json"
          selectedFacilityId="f-1"
        />,
      )
    })
    expect(markers).toHaveLength(1)
    expect(markers[0]?.added).toBe(true)
    expect(markers[0]?.lngLat).toEqual([121, 14.6])
    const chipOptions = markers[0]?.options as { element: HTMLElement } | undefined
    expect(chipOptions?.element.textContent).toBe('Center A')

    await act(async () => {
      root.render(<FacilityMap basemapUrl="/basemap.pmtiles" facilitiesUrl="/facilities.json" />)
    })
    expect(markers[0]?.removedCount).toBe(1)
  })

  it('applies a hover ring on layer mousemove and clears it on mouseleave', async () => {
    const map = await loadSuccessfully()
    await act(async () => {
      map.emit('mousemove', { features: [{ properties: { facilityId: 'f-1' } }] })
    })
    expect(map.filters.get('hover-ring')).toEqual(['==', ['get', 'facilityId'], ['literal', 'f-1']])
    await act(async () => {
      map.emit('mouseleave')
    })
    expect(map.filters.get('hover-ring')).toEqual(['==', ['get', 'facilityId'], ['literal', false]])
  })

  it('reports fetch and format failures as an error status', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => null })
    await renderMap()
    await act(async () => {
      lastMap().emit('load')
    })
    expect(statusText()).toBe('Failed to load facility locations. (HTTP 500)')

    // A changed facilities URL triggers a fresh fetch; a malformed payload
    // surfaces as an error even though the basemap itself loaded fine.
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ type: 'nope' }) })
    await renderMap({ facilitiesUrl: '/facilities-broken.json' })
    expect(statusText()).toBe(
      'Failed to load facility locations. (Unexpected facility data format)',
    )
  })

  it('surfaces map runtime errors with the underlying message', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await renderMap()
    await act(async () => {
      lastMap().emit('error', { error: new Error('tile fetch aborted') })
    })
    expect(statusText()).toBe('The map failed to load. (tile fetch aborted)')
  })

  it('selects a facility on layer click and shows pointer cursor on hover', async () => {
    const onSelectFacility = vi.fn<(facilityId: string) => void>()
    const map = await loadSuccessfully()
    await act(async () => {
      map.emit('mouseenter')
    })
    expect(map.getCanvas().style.cursor).toBe('pointer')
    await act(async () => {
      map.emit('click', { features: [{ properties: { facilityId: 'f-1' } }] })
    })
    expect(onSelectFacility).not.toHaveBeenCalled()
    await act(async () => {
      root.render(
        <FacilityMap
          basemapUrl="/basemap.pmtiles"
          facilitiesUrl="/facilities.json"
          onSelectFacility={onSelectFacility}
        />,
      )
    })
    await act(async () => {
      map.emit('click', { features: [{ properties: { facilityId: 'f-1' } }] })
    })
    expect(onSelectFacility).toHaveBeenCalledWith('f-1')
    await act(async () => {
      map.emit('click', { features: [{ properties: {} }] })
    })
    expect(onSelectFacility).toHaveBeenCalledTimes(1)
    await act(async () => {
      map.emit('mouseleave')
    })
    expect(map.getCanvas().style.cursor).toBe('')
  })

  it('removes the map on unmount', async () => {
    const map = await loadSuccessfully()
    await act(async () => {
      root.unmount()
    })
    expect(map.removed).toBe(1)
    root = createRoot(host)
  })

  it('swaps source data in place when facilitiesUrl changes, without recreating the map', async () => {
    const map = await loadSuccessfully()
    expect(map.removed).toBe(0)

    const nextCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [123.9, 10.3] },
          properties: { facilityId: 'f-2', name: 'Center B' },
        },
      ],
    }
    fetchMock.mockResolvedValue({ ok: true, json: async () => nextCollection })
    await act(async () => {
      root.render(
        <FacilityMap basemapUrl="/basemap.pmtiles" facilitiesUrl="/facilities-filtered.json" />,
      )
    })
    await act(async () => {})
    expect(map.removed).toBe(0)
    expect(map.sources).toHaveLength(2)
    expect(sourceCollection(map.sources[0])).toEqual(nextCollection)
    expect(map.sources[0]?.setDataCalls).toHaveLength(1)
    expect(statusText()).toBe('Map loaded.')
  })

  it('parks data fetched before the style loads and attaches it on load', async () => {
    // The fetch resolves immediately; the map only gets its source on 'load'.
    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await renderMap()
    expect(lastMap().sources).toHaveLength(0)
    await act(async () => {
      lastMap().emit('load')
      lastMap().emit('render')
    })
    expect(lastMap().sources).toHaveLength(2)
    expect((lastMap().sources[0] as { data: { data: unknown } }).data.data).toEqual(FACILITIES_OK)
    expect(statusText()).toBe('Map loaded.')
  })

  it('omits the user-location point when the prop is absent and renders it when given', async () => {
    const map = await loadSuccessfully()
    const userSource = map.sources.find((source) => source.id === 'user-location')
    expect(sourceCollection(userSource)).toEqual({ type: 'FeatureCollection', features: [] })

    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await act(async () => {
      root.render(
        <FacilityMap
          basemapUrl="/basemap.pmtiles"
          facilitiesUrl="/facilities.json"
          userLocation={{ latitude: 14.6, longitude: 121.0 }}
        />,
      )
    })
    await act(async () => {})
    expect(map.removed).toBe(0)
    expect(userSource?.setDataCalls).toHaveLength(1)
    expect(sourceCollection(userSource)).toEqual({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [121.0, 14.6] },
          properties: {},
        },
      ],
    })
  })

  it('reads userLocation given before load and swaps it in place afterwards', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await renderMap({ userLocation: { latitude: 10.3, longitude: 123.9 } })
    const map = lastMap()
    // No source before load; the load handler reads the ref instead.
    expect(map.sources).toHaveLength(0)
    await act(async () => {
      map.emit('load')
    })
    const userSource = map.sources.find((source) => source.id === 'user-location')
    expect(sourceCollection(userSource)).toMatchObject({
      features: [{ geometry: { coordinates: [123.9, 10.3] } }],
    })

    await act(async () => {
      root.render(
        <FacilityMap
          basemapUrl="/basemap.pmtiles"
          facilitiesUrl="/facilities.json"
          userLocation={{ latitude: 14.6, longitude: 121.0 }}
        />,
      )
    })
    await act(async () => {})
    expect(map.removed).toBe(0)
    expect(userSource?.setDataCalls).toHaveLength(1)
    expect(sourceCollection(userSource)).toMatchObject({
      features: [{ geometry: { coordinates: [121.0, 14.6] } }],
    })
  })

  it('names the visitor position in the given language and drops the name with it', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    const userLocation = { latitude: 10.3, longitude: 123.9 }
    await renderMap({ userLocation, userLocationLabel: 'You' })
    const before = markers.length
    await act(async () => {
      lastMap().emit('load')
    })
    const labels = () =>
      markers.slice(before).map((marker) => ({
        text: (marker.options as { element: HTMLElement }).element.textContent,
        at: marker.lngLat,
        shown: marker.removedCount === 0,
      }))
    expect(labels()).toEqual([{ text: 'You', at: [123.9, 10.3], shown: true }])

    await renderMap({ userLocation, userLocationLabel: 'Ikaw' })
    expect(labels().filter((label) => label.shown)).toEqual([
      { text: 'Ikaw', at: [123.9, 10.3], shown: true },
    ])

    await renderMap({ userLocation: null, userLocationLabel: 'Ikaw' })
    expect(labels().filter((label) => label.shown)).toEqual([])
  })

  it('leaves the visitor position without a name when no label is given', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await renderMap({ userLocation: { latitude: 10.3, longitude: 123.9 } })
    const before = markers.length
    await act(async () => {
      lastMap().emit('load')
    })
    expect(markers).toHaveLength(before)
  })

  it('opens on the wanted view, so the zoom levels on the way are never downloaded', async () => {
    const focusBounds = {
      southWest: { latitude: 5, longitude: 117 },
      northEast: { latitude: 19, longitude: 127 },
    }
    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await renderMap({ focusBounds })
    expect(lastMap().options).toMatchObject({
      bounds: [
        [117, 5],
        [127, 19],
      ],
      fitBoundsOptions: { padding: 48, maxZoom: 13 },
    })
    await act(async () => {
      root.unmount()
    })
    root = createRoot(host)
    await renderMap({ focusBounds, focusCenter: { latitude: 14.6, longitude: 121, zoom: 15 } })
    expect(lastMap().options).toMatchObject({ center: [121, 14.6], zoom: 15 })
    expect(lastMap().options).not.toHaveProperty('bounds')
  })

  it('goes to focusCenter on load instead of the nationwide bounds and flies there on later changes', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await renderMap({ focusCenter: { latitude: 14.6, longitude: 121.0, zoom: 14 } })
    const map = lastMap()
    await act(async () => {
      map.emit('load')
    })
    expect(map.flyToCalls).toEqual([
      { center: [121.0, 14.6], zoom: 14, duration: 0, essential: true },
    ])

    await act(async () => {
      root.render(
        <FacilityMap
          basemapUrl="/basemap.pmtiles"
          facilitiesUrl="/facilities.json"
          focusCenter={{ latitude: 10.3, longitude: 123.9 }}
        />,
      )
    })
    expect(map.removed).toBe(0)
    expect(map.flyToCalls).toHaveLength(2)
    expect(map.flyToCalls[1]).toEqual({
      center: [123.9, 10.3],
      zoom: 12,
      duration: 900,
      essential: true,
    })
  })

  it('keeps the current view when focusCenter is cleared', async () => {
    const map = await loadSuccessfully()
    expect(map.flyToCalls).toHaveLength(0)

    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await act(async () => {
      root.render(
        <FacilityMap
          basemapUrl="/basemap.pmtiles"
          facilitiesUrl="/facilities.json"
          focusCenter={{ latitude: 14.6, longitude: 121.0 }}
        />,
      )
    })
    expect(map.flyToCalls).toHaveLength(1)
    await act(async () => {
      root.render(<FacilityMap basemapUrl="/basemap.pmtiles" facilitiesUrl="/facilities.json" />)
    })
    expect(map.flyToCalls).toHaveLength(1)
    expect(map.removed).toBe(0)
  })

  it('frames focusBounds on load and refits when the scope changes', async () => {
    const bounds = {
      southWest: { latitude: 5, longitude: 117 },
      northEast: { latitude: 19, longitude: 127 },
    }
    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await renderMap({ focusBounds: bounds })
    const map = lastMap()
    await act(async () => {
      map.emit('load')
    })
    expect(map.flyToCalls).toHaveLength(0)
    expect(map.fitBoundsCalls).toHaveLength(1)
    expect(map.fitBoundsCalls[0]?.bounds).toEqual([
      [117, 5],
      [127, 19],
    ])
    expect(map.fitBoundsCalls[0]?.options).toMatchObject({
      padding: 48,
      maxZoom: 13,
      duration: 0,
    })

    const nextBounds = {
      southWest: { latitude: 9, longitude: 120 },
      northEast: { latitude: 12, longitude: 124 },
    }
    await act(async () => {
      root.render(
        <FacilityMap
          basemapUrl="/basemap.pmtiles"
          facilitiesUrl="/facilities.json"
          focusBounds={nextBounds}
        />,
      )
    })
    expect(map.removed).toBe(0)
    expect(map.fitBoundsCalls).toHaveLength(2)
    expect(map.fitBoundsCalls[1]?.bounds).toEqual([
      [120, 9],
      [124, 12],
    ])
    expect(map.fitBoundsCalls[1]?.options).toMatchObject({ duration: 900 })
  })

  it('prefers focusCenter over focusBounds on load', async () => {
    const bounds = {
      southWest: { latitude: 5, longitude: 117 },
      northEast: { latitude: 19, longitude: 127 },
    }
    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await renderMap({
      focusCenter: { latitude: 14.6, longitude: 121.0 },
      focusBounds: bounds,
    })
    const map = lastMap()
    await act(async () => {
      map.emit('load')
    })
    expect(map.flyToCalls).toHaveLength(1)
    expect(map.fitBoundsCalls).toHaveLength(0)
  })

  it('keeps the current view when focusBounds is cleared', async () => {
    const bounds = {
      southWest: { latitude: 5, longitude: 117 },
      northEast: { latitude: 19, longitude: 127 },
    }
    const map = await loadSuccessfully()
    expect(map.fitBoundsCalls).toHaveLength(1) // nationwide fallback only
    await act(async () => {
      root.render(
        <FacilityMap
          basemapUrl="/basemap.pmtiles"
          facilitiesUrl="/facilities.json"
          focusBounds={bounds}
        />,
      )
    })
    expect(map.fitBoundsCalls).toHaveLength(2)
    await act(async () => {
      root.render(<FacilityMap basemapUrl="/basemap.pmtiles" facilitiesUrl="/facilities.json" />)
    })
    expect(map.fitBoundsCalls).toHaveLength(2)
    expect(map.removed).toBe(0)
  })

  it('uses zero-duration camera moves when the visitor prefers reduced motion', async () => {
    // jsdom has no matchMedia; stub it so the client sees a reduce preference.
    vi.stubGlobal(
      'matchMedia',
      vi.fn<(query: string) => { matches: boolean }>().mockReturnValue({ matches: true }),
    )
    fetchMock.mockResolvedValue({ ok: true, json: async () => FACILITIES_OK })
    await renderMap({
      focusCenter: { latitude: 14.6, longitude: 121.0 },
      focusBounds: {
        southWest: { latitude: 5, longitude: 117 },
        northEast: { latitude: 19, longitude: 127 },
      },
    })
    const map = lastMap()
    await act(async () => {
      map.emit('load')
    })
    await renderMap({ focusCenter: { latitude: 10.3, longitude: 123.9 } })
    await renderMap({
      focusBounds: {
        southWest: { latitude: 9, longitude: 120 },
        northEast: { latitude: 12, longitude: 124 },
      },
    })
    expect(map.flyToCalls.at(-1)).toMatchObject({ center: [123.9, 10.3], duration: 0 })
    expect(map.fitBoundsCalls.at(-1)?.options).toMatchObject({ duration: 0 })
  })

  it('lets the map come to rest while a facility is selected', async () => {
    const frame = vi.fn<() => number>(() => 1)
    vi.stubGlobal('requestAnimationFrame', frame)
    const map = await loadSuccessfully()
    await renderMap({ selectedFacilityId: 'f-1' })
    expect(map.filters.get('selection-halo')).toEqual([
      '==',
      ['get', 'facilityId'],
      ['literal', 'f-1'],
    ])
    expect(frame).not.toHaveBeenCalled()
  })
})
