import { googleMapsDirectionsUrl, SAKAY_APP_URL } from '@lunas/maps/navigation'
import { describe, expect, it } from 'vitest'

describe('googleMapsDirectionsUrl', () => {
  it('builds a keyless driving navigate link from recorded coordinates', () => {
    const url = googleMapsDirectionsUrl({
      destination: { latitude: 10.3157, longitude: 123.8854 },
      travelmode: 'driving',
    })
    expect(url.startsWith('https://www.google.com/maps/dir/?')).toBe(true)
    expect(url).toContain('destination=10.3157%2C123.8854')
    expect(url).not.toContain('origin=')
    const params = new URL(url).searchParams
    expect(params.get('api')).toBe('1')
    expect(params.get('destination')).toBe('10.3157,123.8854')
    expect(params.get('travelmode')).toBe('driving')
    expect(params.get('dir_action')).toBe('navigate')
  })

  it('builds transit directions without the navigate action', () => {
    const url = googleMapsDirectionsUrl({
      destination: { latitude: 10.3157, longitude: 123.8854 },
      travelmode: 'transit',
    })
    const params = new URL(url).searchParams
    expect(params.get('travelmode')).toBe('transit')
    expect(params.has('dir_action')).toBe(false)
  })

  it('includes the origin only when the visitor shared their location', () => {
    const withOrigin = googleMapsDirectionsUrl({
      destination: { latitude: 10.3157, longitude: 123.8854 },
      travelmode: 'driving',
      origin: { latitude: 10.72, longitude: 122.56 },
    })
    expect(withOrigin).toContain('origin=10.72%2C122.56')

    const nullOrigin = googleMapsDirectionsUrl({
      destination: { latitude: 10.3157, longitude: 123.8854 },
      travelmode: 'driving',
      origin: null,
    })
    expect(nullOrigin).not.toContain('origin=')
  })
})

describe('SAKAY_APP_URL', () => {
  it('points at the sakay.ph trip planner', () => {
    expect(SAKAY_APP_URL).toBe('https://sakay.ph/app/')
  })
})
