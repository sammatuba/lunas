import { describe, expect, it } from 'vitest'
import { createLocalBasemapStyle, registerPMTilesProtocol } from './index'

describe('createLocalBasemapStyle', () => {
  const style = createLocalBasemapStyle('.local/artifacts/basemap.pmtiles')

  it('filters out every symbol layer so no glyphs are ever requested', () => {
    expect(style.layers.length).toBeGreaterThan(0)
    expect(style.layers.filter((layer) => layer.type === 'symbol')).toHaveLength(0)
  })

  it('omits the glyphs key entirely', () => {
    expect(Object.hasOwn(style, 'glyphs')).toBe(false)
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
