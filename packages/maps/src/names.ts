import type { ExpressionSpecification, SymbolLayerSpecification } from 'maplibre-gl'

// Dark ink with a white outline stays readable on every colour of the light
// basemap: land, water, parks and roads.
const PLACE_INK = '#1f2937'
const ROAD_INK = '#374151'
const OUTLINE = '#ffffff'

/** Roads up to this `min_zoom` in the archive are motorways, trunk and primary roads. */
const MAIN_ROAD_MIN_ZOOM = 8

/** The recorded name. One in another script (abroad) is shown by its English name. */
const NAME: ExpressionSpecification = [
  'case',
  ['has', 'script'],
  ['coalesce', ['get', 'name:en'], ''],
  ['coalesce', ['get', 'name'], ''],
]

/**
 * MapLibre reads the weight from the words in the first family name, so bold
 * names start with a family that exists only to say so.
 */
function fontStack(fontFamily: string, bold: boolean): string[] {
  // A "Fallback" face only borrows a font of the device. Where that font is
  // missing, as on most phones, MapLibre reports a failed download.
  const families = fontFamily
    .split(',')
    .map((family) => family.trim())
    .filter((family) => !/ fallback["']?$/i.test(family))
  return bold ? ['map-names-bold', ...families] : families
}

const kindIn = (...kinds: string[]): ExpressionSpecification => [
  'in',
  ['get', 'kind'],
  ['literal', kinds],
]

/**
 * The names on the map. Without a `glyphs` URL in the style, MapLibre draws the
 * letters in the browser with the given CSS font, so names download nothing.
 *
 * Where two names collide, the later layer wins: towns, then main roads, then
 * neighbourhoods, then streets.
 */
export function nameLayers(source: string, fontFamily: string): SymbolLayerSpecification[] {
  const alongRoad = {
    'symbol-placement': 'line',
    'text-field': NAME,
    'text-font': fontStack(fontFamily, false),
    // More places to try along a winding road than the default of 250.
    'symbol-spacing': 180,
    'text-padding': 4,
  } satisfies SymbolLayerSpecification['layout']
  const atPlace = {
    'text-field': NAME,
    'text-font': fontStack(fontFamily, true),
    'text-max-width': 8,
    'text-padding': 6,
    // Of two towns that collide, the larger one keeps its name.
    'symbol-sort-key': [
      '-',
      ['*', 100, ['coalesce', ['get', 'min_zoom'], 15]],
      ['coalesce', ['get', 'population_rank'], 0],
    ],
  } satisfies SymbolLayerSpecification['layout']
  const roadPaint = {
    'text-color': ROAD_INK,
    'text-halo-color': OUTLINE,
    'text-halo-width': 2,
  } satisfies SymbolLayerSpecification['paint']
  const placePaint = { ...roadPaint, 'text-color': PLACE_INK }

  return [
    {
      id: 'street-names',
      type: 'symbol',
      source,
      'source-layer': 'roads',
      minzoom: 14.5,
      filter: [
        'all',
        ['has', 'name'],
        kindIn('major_road', 'minor_road'),
        ['>', ['get', 'min_zoom'], MAIN_ROAD_MIN_ZOOM],
      ],
      layout: { ...alongRoad, 'text-size': 14 },
      paint: roadPaint,
    },
    {
      id: 'neighbourhood-names',
      type: 'symbol',
      source,
      'source-layer': 'places',
      minzoom: 13,
      filter: ['all', ['has', 'name'], kindIn('macrohood', 'neighbourhood')],
      layout: { ...atPlace, 'text-size': 14 },
      paint: { ...placePaint, 'text-color': ROAD_INK },
    },
    {
      id: 'main-road-names',
      type: 'symbol',
      source,
      'source-layer': 'roads',
      minzoom: 12,
      filter: [
        'all',
        ['has', 'name'],
        kindIn('highway', 'major_road'),
        // A ramp carries the name of its road and would bend it out of shape.
        ['!', ['has', 'is_link']],
        ['<=', ['get', 'min_zoom'], MAIN_ROAD_MIN_ZOOM],
      ],
      layout: {
        ...alongRoad,
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 14, 16, 16],
      },
      paint: { ...roadPaint, 'text-color': PLACE_INK },
    },
    {
      id: 'town-names',
      type: 'symbol',
      source,
      'source-layer': 'places',
      filter: ['all', ['has', 'name'], kindIn('locality')],
      layout: {
        ...atPlace,
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, 14, 9, 16, 14, 20],
      },
      paint: placePaint,
    },
  ]
}
