import type { LayerSpecification, SymbolLayerSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { createLocalBasemapStyle, registerPMTilesProtocol } from './index'

describe('createLocalBasemapStyle', () => {
  const style = createLocalBasemapStyle('.local/artifacts/basemap.pmtiles')

  const names = (style.layers as LayerSpecification[]).filter((layer) => layer.type === 'symbol')

  it('gives towns the most room, then main roads, neighbourhoods and streets', () => {
    // MapLibre places the last layer first; the others keep clear of its names.
    expect(names.map((layer) => layer.id)).toEqual([
      'street-names',
      'neighbourhood-names',
      'main-road-names',
      'town-names',
    ])
    expect(style.layers.at(-1)?.id).toBe('town-names')
  })

  it('needs no font files and no icon sheet for its names', () => {
    // Without a glyphs URL, MapLibre draws the letters with a font of the page.
    expect(Object.hasOwn(style, 'glyphs')).toBe(false)
    expect(Object.hasOwn(style, 'sprite')).toBe(false)
    for (const layer of names) expect(layer.layout).not.toHaveProperty('icon-image')
  })

  it('draws names with the given font, in bold for places', () => {
    const styled = createLocalBasemapStyle('/a.pmtiles', '"Site Font", system-ui, sans-serif')
    const fontOf = (id: string) => {
      const layer = styled.layers.find((entry) => entry.id === id) as SymbolLayerSpecification
      return layer.layout?.['text-font']
    }
    expect(fontOf('street-names')).toEqual(['"Site Font"', 'system-ui', 'sans-serif'])
    expect(fontOf('town-names')).toEqual([
      'map-names-bold',
      '"Site Font"',
      'system-ui',
      'sans-serif',
    ])
  })

  it('points the basemap vector source at the pmtiles protocol url', () => {
    expect(style.sources.basemap).toEqual({
      type: 'vector',
      url: 'pmtiles://.local/artifacts/basemap.pmtiles',
      attribution: expect.any(String),
    })
  })

  it('attributes Protomaps and OpenStreetMap', () => {
    const { attribution } = style.sources.basemap
    expect(attribution).toContain('Protomaps')
    expect(attribution).toContain('OpenStreetMap')
  })

  it('names every non-background layer after the single basemap source', () => {
    const sources = style.layers.flatMap((layer) => ('source' in layer ? [layer.source] : []))
    expect(sources.every((source) => source === 'basemap')).toBe(true)
  })

  it('paints the background as ocean so area outside the basemap archive reads as water', () => {
    const background = style.layers.find((layer) => layer.type === 'background') as {
      paint: Record<string, unknown>
    }
    const water = style.layers.find((layer) => layer.id === 'water') as {
      paint: Record<string, unknown>
    }
    expect(background.paint['background-color']).toBe(water.paint['fill-color'])
  })
})

describe('registerPMTilesProtocol', () => {
  it('is idempotent and safe to call repeatedly', () => {
    expect(() => {
      registerPMTilesProtocol()
      registerPMTilesProtocol()
    }).not.toThrow()
  })
})
