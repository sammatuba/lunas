// @vitest-environment node
import { describe, expect, it } from 'vitest'
import registry from '../../deployed-artifacts/facilities.json'
import {
  EMPTY_SEARCH,
  parseSearch,
  readPhrase,
  searchUrl,
  showsResults,
} from '../../src/components/FacilityDiscovery/search'
import { buildPlaces, type PlaceSource } from '../../src/utilities/places'

const { places } = buildPlaces(registry as unknown as PlaceSource[])

describe('search links', () => {
  it.each([
    '/',
    '/?category=animal-bite',
    '/?category=dialysis&place=cebu-city&owner=Government',
    '/?category=hospital&place=ph&level=Level+3&sort=beds-desc',
    '/?category=any&place=ncr',
    '/?q=St.+Luke%27s',
    '/?place=cebu-city',
    '/?category=hospital&urgent=1',
  ])('%s opens the search it was made from', (url) => {
    expect(searchUrl(parseSearch(url.slice(1)))).toBe(url)
  })

  it('still open links from before places existed', () => {
    expect(parseSearch('?region=ncr')).toMatchObject({ need: 'any', place: 'ncr' })
    expect(parseSearch('?category=dialysis&region=calabarzon')).toMatchObject({
      need: 'dialysis',
      place: 'calabarzon',
    })
  })

  it('ignore values they do not know', () => {
    expect(
      parseSearch('?category=spa&place=<script>&owner=x&level=9&sort=price&region=atlantis'),
    ).toEqual(EMPTY_SEARCH)
    expect(parseSearch(`?q=${'a'.repeat(500)}`).text).toHaveLength(160)
  })

  it('open the list for a need or words, not for a place alone', () => {
    expect(showsResults(parseSearch('?category=any'))).toBe(true)
    expect(showsResults(parseSearch('?q=lukes'))).toBe(true)
    expect(showsResults(parseSearch('?place=ncr'))).toBe(false)
  })
})

describe('typed phrases', () => {
  it.each([
    ['dog bite', 'animal-bite', null],
    ['Kagat ng aso sa Cebu City', 'animal-bite', 'cebu-city'],
    ['dialysis near me', 'dialysis', null],
    ['libreng gamot', 'gamot', null],
    ['ospital sa Dasmariñas', 'hospital', 'dasmarinas-city'],
    ['quezon city', 'any', 'quezon-city'],
    ['NCR', 'any', 'ncr'],
    ['cebu', 'any', 'cebu-province'],
    ['ospital malapit sa akin', 'hospital', null],
    ['nakagat ako ng aso sa Tagum', 'animal-bite', 'tagum-city'],
    ['kinagat ng aso', 'animal-bite', null],
    ['libreng dialysis dasmarinyas', 'dialysis', 'dasmarinas-city'],
    ['ospital sa Sta. Rosa', 'hospital', 'santa-rosa-city'],
    // Districts people name by themselves. Alabang is not Malabang.
    ['ospital sa alabang', 'hospital', 'muntinlupa-city'],
    ['dialysis qc', 'dialysis', 'quezon-city'],
    ['dentist, Cubao, Quezon City', 'dental', 'quezon-city'],
  ])('"%s" means %s in %s', (typed, need, place) => {
    expect(readPhrase(typed, places)).toEqual({ need, place, urgent: false })
  })

  it.each([
    ['heart attack', null],
    ['Stroke', null],
    ['inatake sa puso ang tatay ko', null],
    ['my father has chest pain, Cebu City', 'cebu-city'],
    ['hirap huminga', null],
    ['kagat ng ahas', null],
  ])('"%s" is an emergency: hospitals, and 911 first', (typed, place) => {
    expect(readPhrase(typed, places)).toEqual({ need: 'hospital', place, urgent: true })
  })

  it('keep the bite centers for a dog bite that bleeds', () => {
    expect(readPhrase('nakagat ng aso dumudugo Cebu', places)).toEqual({
      need: 'animal-bite',
      place: 'cebu-province',
      urgent: true,
    })
    expect(readPhrase('nakagat ng ahas sa Palawan', places)).toEqual({
      need: 'hospital',
      place: 'palawan-province',
      urgent: true,
    })
  })

  it('that only say emergency also put 911 first', () => {
    expect(readPhrase('emergency', places)).toEqual({ need: 'hospital', place: null, urgent: true })
  })

  it('choose the biggest of the towns that share a name', () => {
    for (const [typed, within] of [
      ['hospital in calamba', 'Laguna'],
      ['naga', 'Camarines Sur'],
      ['san fernando', 'Pampanga'],
    ] as const) {
      const id = readPhrase(typed, places)?.place
      expect(places.find((place) => place.id === id)?.within).toBe(within)
    }
  })

  it('that name a facility stay a plain text search', () => {
    for (const typed of [
      'makati medical center',
      'philippine heart',
      'san lazaro hospital',
      'st lukes',
      'PGH',
      // One letter from the towns Bakun, Baganga and Malita.
      'bakuna',
      'bagang',
      'balita',
      // Names of built-in object properties.
      'constructor',
    ]) {
      expect(readPhrase(typed, places)).toBeNull()
    }
  })
})
