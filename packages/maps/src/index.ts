import { namedFlavor, layers as protomapsLayers } from '@protomaps/basemaps'
import { addProtocol, type StyleSpecification, setWorkerUrl } from 'maplibre-gl'
import { Protocol } from 'pmtiles'
import { nameLayers } from './names'

const BASEMAP_SOURCE_ID = 'basemap'
const BASEMAP_FLAVOR = 'light'
const ATTRIBUTION =
  '<a href="https://protomaps.com" target="_blank" rel="noopener">Protomaps</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'

let protocolRegistered = false

/** Fallback ocean color when the flavor's water layer carries no constant. */
const DEFAULT_OCEAN_COLOR = '#80deea'

export function registerPMTilesProtocol(): void {
  if (protocolRegistered) {
    return
  }
  addProtocol('pmtiles', new Protocol().tile)
  protocolRegistered = true
}

/**
 * Points MapLibre's tile worker at a same-origin script. MapLibre's built-in
 * worker URL resolution only works when the module is served over http(s)
 * un-bundled, so bundler-based apps must ship `maplibre-gl-worker.mjs`
 * (plus `maplibre-gl-shared.mjs`) from the package dist under their public
 * directory and configure this path.
 */
export function useMaplibreWorkerAt(workerUrl: string): void {
  setWorkerUrl(workerUrl)
}

export interface LocalBasemapSourceSpecification {
  type: 'vector'
  url: string
  attribution: string
}

export interface LocalBasemapStyle {
  version: 8
  sources: { basemap: LocalBasemapSourceSpecification }
  layers: StyleSpecification['layers']
}

/**
 * `fontFamily` is a CSS font-family list for the names on the map. The style
 * has no `glyphs` or `sprite`, so nothing is fetched besides the archive.
 */
export function createLocalBasemapStyle(
  basemapUrl: string,
  fontFamily = 'sans-serif',
): LocalBasemapStyle {
  // Without a language, Protomaps leaves out its own name layers. Those need
  // glyph files and an icon sheet; nameLayers() needs neither.
  const basemapLayers = protomapsLayers(
    BASEMAP_SOURCE_ID,
    namedFlavor(BASEMAP_FLAVOR),
  ) as LocalBasemapStyle['layers']

  // The pinned basemap archive covers its clipped region only (for a local
  // build: the Philippines box), so a wide camera renders untiled area as the
  // style background. Painting that background with the flavor's own water
  // color makes uncovered area read as open ocean instead of flat gray.
  const waterPaint = basemapLayers.find((layer) => layer.id === 'water')?.paint as
    | Record<string, unknown>
    | undefined
  const waterColor = waterPaint?.['fill-color']
  const oceanColor = typeof waterColor === 'string' ? waterColor : DEFAULT_OCEAN_COLOR

  return {
    version: 8,
    sources: {
      [BASEMAP_SOURCE_ID]: {
        type: 'vector',
        // Source-URL form: the pmtiles protocol expands tiles/minzoom/maxzoom
        // itself; a bare tiles array without {z}/{x}/{y} is rejected by the
        // protocol's tile-URL parser.
        url: `pmtiles://${basemapUrl}`,
        attribution: ATTRIBUTION,
      },
    },
    layers: [
      ...basemapLayers.map((layer) =>
        layer.type === 'background'
          ? { ...layer, paint: { ...layer.paint, 'background-color': oceanColor } }
          : layer,
      ),
      ...nameLayers(BASEMAP_SOURCE_ID, fontFamily),
    ],
  }
}
