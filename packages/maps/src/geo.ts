export interface MappableFacility {
  facilityId: string
  latitude: number | null
  longitude: number | null
}

export interface GeoOrigin {
  latitude: number
  longitude: number
}

export interface GeoBounds {
  southWest: GeoOrigin
  northEast: GeoOrigin
}

export interface FacilityWithDistance<T extends MappableFacility> {
  facility: T
  distanceKm: number
}

const EARTH_RADIUS_KM = 6371.0088

/**
 * Great-circle distance between two coordinates in kilometers. Runs only in
 * the visitor's browser for nearest-facility ranking: the app's server never
 * receives a guest's coordinates.
 */
export function haversineKm(a: GeoOrigin, b: GeoOrigin): number {
  const toRadians = Math.PI / 180
  const sinLat = Math.sin((b.latitude - a.latitude) * toRadians * 0.5)
  const sinLon = Math.sin((b.longitude - a.longitude) * toRadians * 0.5)
  const cosProduct = Math.cos(a.latitude * toRadians) * Math.cos(b.latitude * toRadians)
  const h = sinLat * sinLat + cosProduct * sinLon * sinLon
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Ranks mapped facilities by distance from the origin, closest first.
 * Unmapped facilities are skipped; equal distances tiebreak deterministically
 * by facilityId so the shortlist is stable across renders.
 */
export function nearestFacilities<T extends MappableFacility>(
  facilities: T[],
  origin: GeoOrigin,
  limit = 5,
): Array<FacilityWithDistance<T>> {
  return facilities
    .filter(
      (facility): facility is T & { latitude: number; longitude: number } =>
        facility.latitude !== null && facility.longitude !== null,
    )
    .map((facility) => ({
      facility,
      distanceKm: haversineKm(origin, {
        latitude: facility.latitude,
        longitude: facility.longitude,
      }),
    }))
    .sort(
      (a, b) =>
        a.distanceKm - b.distanceKm ||
        (a.facility.facilityId < b.facility.facilityId
          ? -1
          : a.facility.facilityId > b.facility.facilityId
            ? 1
            : 0),
    )
    .slice(0, limit)
}

export function formatDistance(distanceKm: number): string {
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`
  }
  if (distanceKm < 10) {
    return `${distanceKm.toFixed(1)} km`
  }
  return `${Math.round(distanceKm)} km`
}

/**
 * Bounding box of the given points, or null when none are usable. Drives the
 * map's region-level default view: the camera frames the facilities actually
 * being shown instead of the whole country.
 */
export function boundsOfPoints(points: Array<GeoOrigin | null | undefined>): GeoBounds | null {
  const usable = points.filter(
    (point): point is GeoOrigin =>
      point !== null &&
      point !== undefined &&
      Number.isFinite(point.latitude) &&
      Number.isFinite(point.longitude),
  )
  const first = usable[0]
  if (!first) {
    return null
  }
  let minLat = first.latitude
  let maxLat = first.latitude
  let minLng = first.longitude
  let maxLng = first.longitude
  for (const point of usable) {
    minLat = Math.min(minLat, point.latitude)
    maxLat = Math.max(maxLat, point.latitude)
    minLng = Math.min(minLng, point.longitude)
    maxLng = Math.max(maxLng, point.longitude)
  }
  return {
    northEast: { latitude: maxLat, longitude: maxLng },
    southWest: { latitude: minLat, longitude: minLng },
  }
}
