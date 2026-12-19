export type GoogleMapsTravelMode = 'driving' | 'transit' | 'walking' | 'bicycling'

export const SAKAY_APP_URL = 'https://sakay.ph/app/'

interface LatLng {
  latitude: number
  longitude: number
}

export interface GoogleMapsDirectionsOptions {
  destination: LatLng
  travelmode: GoogleMapsTravelMode
  /**
   * The guest's in-browser location. Included only when the visitor shared it
   * with the page this session; it is sent to Google Maps solely because the
   * visitor clicked a navigation hand-off.
   */
  origin?: LatLng | null
}

/**
 * Builds a documented Google Maps directions deep link (no API key needed):
 * https://developers.google.com/maps/documentation/urls/get-started.
 * Driving links launch turn-by-turn navigation; transit links open the
 * directions list instead, because navigate mode does not apply to transit.
 */
export function googleMapsDirectionsUrl(options: GoogleMapsDirectionsOptions): string {
  const params = new URLSearchParams()
  params.set('api', '1')
  if (options.origin) {
    params.set('origin', `${options.origin.latitude},${options.origin.longitude}`)
  }
  params.set('destination', `${options.destination.latitude},${options.destination.longitude}`)
  params.set('travelmode', options.travelmode)
  if (options.travelmode === 'driving') {
    params.set('dir_action', 'navigate')
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`
}
