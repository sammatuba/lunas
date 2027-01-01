// @vitest-environment node
import { describe, expect, it } from 'vitest'
import registry from '../../deployed-artifacts/facilities.json'
import index from '../../deployed-artifacts/facilities-index.json'
import {
  decodeIndex,
  type FacilityIndexFile,
  filterFacilities,
} from '../../src/utilities/facilitiesQuery'
import { buildPlaces, matchPlaces, nearestCity, type PlaceSource } from '../../src/utilities/places'
import { decodePlaces, encodePlaces } from '../../src/utilities/placesFile'
import { CANONICAL_REGIONS } from '../../src/utilities/regions'

const rows = registry as unknown as PlaceSource[]
const { places, rowsByPlace } = buildPlaces(rows)
const byId = new Map(places.map((place) => [place.id, place]))
const names = (typed: string) => matchPlaces(places, typed, 5).map((place) => place.name)

describe('places', () => {
  it('reach every facility, through ids that never clash', () => {
    expect(byId.size).toBe(places.length)
    const regions = places.filter((place) => place.kind === 'region')
    expect(regions).toHaveLength(17)
    // PhilHealth files Batangas and Rizal under MIMAROPA. Both regions find them.
    const inRegions = new Set(regions.flatMap((place) => rowsByPlace.get(place.id) ?? []))
    expect(inRegions.size).toBe(rows.length)
    // Every row also has a city. Manila's districts count for Manila too.
    const inCities = new Set(
      places.flatMap((place) => (place.kind === 'city' ? (rowsByPlace.get(place.id) ?? []) : [])),
    )
    expect(inCities.size).toBe(rows.length)
  })

  it('keep the region slugs, so old region links still open the same list', () => {
    for (const region of CANONICAL_REGIONS) expect(byId.get(region.slug)?.kind).toBe('region')
  })

  it('always lead to a wider place, up to the region', () => {
    for (const place of places) {
      let step = place
      for (let hops = 0; step.wider; hops += 1) {
        expect(hops).toBeLessThan(3)
        const wider = byId.get(step.wider)
        if (!wider) throw new Error(`${step.id} points to a missing place`)
        expect(wider.count).toBeGreaterThanOrEqual(step.count)
        step = wider
      }
      expect(step.kind).toBe('region')
    }
  })

  it('join the spellings of one city and keep two towns with one name apart', () => {
    expect(places.filter((place) => /^tagum\b/i.test(place.name))).toHaveLength(1)
    expect(places.filter((place) => place.name === 'Quezon City')).toHaveLength(1)
    const sanJuans = places.filter((place) => place.kind === 'city' && /^San Juan/.test(place.name))
    expect(sanJuans.length).toBeGreaterThan(1)
    expect(new Set(sanJuans.map((place) => `${place.name}|${place.within}`)).size).toBe(
      sanJuans.length,
    )
  })

  it('are found without accents, by the start of a word, biggest first', () => {
    expect(names('dasmarinas')[0]).toBe('Dasmariñas City')
    expect(names('PARAÑ')[0]).toMatch(/^Parañaque/)
    expect(names('cebu')).toEqual(expect.arrayContaining(['Cebu City', 'Cebu']))
    expect(names('zzzz')).toEqual([])
    expect(names('sta rosa')[0]).toBe('Santa Rosa City')
    expect(names('Sto. Tomas')[0]).toMatch(/^Santo Tomas/)
    expect(names('ncr')[0]).toBe('Metro Manila (NCR)')
  })

  it('join a misspelled city, and find it under both spellings', () => {
    expect(places.filter((place) => /^Ozami[sz]/.test(place.name))).toHaveLength(1)
    expect(names('ozamis')).toEqual(names('ozamiz'))
    expect(names('ozamiz')[0]).toBe('Ozamiz City')
  })

  it('keep the ids that MCP links use', () => {
    for (const id of [
      'cebu-city',
      'cebu-province',
      'manila',
      'naga-city-camarines-sur',
      'mountain-province-province',
      'ozamiz-city',
    ]) {
      expect(byId.get(id)?.id).toBe(id)
    }
  })

  it('are found when one or two letters are wrong', () => {
    expect(names('dasmarinyas')[0]).toBe('Dasmariñas City')
    expect(names('cabanatwan')[0]).toBe('Cabanatuan City')
    // Too short to guess: one other letter is often another town.
    expect(names('cebo')).toEqual([])
  })

  it('widen to a region that still has the whole province', () => {
    const wide = new Set(rowsByPlace.get('calabarzon'))
    for (const province of ['batangas-province', 'rizal-province']) {
      expect(byId.get(province)?.wider).toBe('calabarzon')
      expect(rowsByPlace.get(province)?.filter((row) => !wide.has(row))).toEqual([])
    }
  })

  it('name the city around a position, and none far out at sea', () => {
    const at = (latitude: number, longitude: number) =>
      nearestCity(places, { latitude, longitude })?.name
    expect(at(14.3294, 120.9367)).toBe('Dasmariñas City')
    expect(at(10.3157, 123.8854)).toBe('Cebu City')
    expect(at(7.1907, 125.4553)).toBe('Davao City')
    expect(at(15, 135)).toBeUndefined()
  })

  it('survive the trip through the public file, which names no facility', () => {
    const file = encodePlaces(places)
    expect(decodePlaces(JSON.parse(JSON.stringify(file)))).toEqual(places)
    expect(JSON.stringify(file)).not.toMatch(/facilityId|phone|address/)
  })

  it('filter the directory to exactly the facilities they count', () => {
    const facilities = decodeIndex(index as FacilityIndexFile)
    for (const id of ['dasmarinas-city', 'cebu-city', 'ncr', 'calabarzon']) {
      expect(filterFacilities(facilities, { place: id })).toHaveLength(byId.get(id)?.count ?? -1)
    }
    expect(filterFacilities(facilities, { place: 'atlantis' })).toEqual([])
  })
})
