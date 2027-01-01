import { googleMapsDirectionsUrl } from '@lunas/maps/navigation'

interface Destination {
  name: string
  address?: string | null
  cityMunicipality: string
  province: string
  latitude: number | null
  longitude: number | null
}

/**
 * Directions to the recorded coordinates. Nine in ten facilities have none, so
 * those open a Google Maps search for the recorded name and town instead.
 */
export function directionsUrl(
  facility: Destination,
  travelmode: 'driving' | 'transit' = 'driving',
): string {
  const { latitude, longitude } = facility
  if (latitude !== null && longitude !== null) {
    return googleMapsDirectionsUrl({ destination: { latitude, longitude }, travelmode })
  }
  const query = [facility.name, facility.cityMunicipality, facility.province]
    .filter(Boolean)
    .join(', ')
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}
