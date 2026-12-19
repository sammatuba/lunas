import { readFileSync } from 'node:fs'
import path from 'node:path'

export interface FacilityProfile {
  facilityId: string
  description: string
  facilities: string[]
  services: string[]
}

export interface FacilityProfilesFile {
  note: string
  profiles: FacilityProfile[]
}

let profilesCache: Map<string, FacilityProfile> | null = null

/**
 * Site-provided editorial profiles, read from the committed artifact at build
 * time (the static export renders every detail page during `next build`).
 * Joined by facilityId; never a registry source; rendered only with
 * attribution. See deployed-artifacts/facility-profiles.json.
 */
export function loadFacilityProfiles(): Map<string, FacilityProfile> {
  if (profilesCache) {
    return profilesCache
  }
  const artifactsDir =
    process.env.MAP_ARTIFACTS_DIR ?? path.join(process.cwd(), 'deployed-artifacts')
  const raw = readFileSync(path.join(artifactsDir, 'facility-profiles.json'), 'utf8')
  const parsed = JSON.parse(raw) as FacilityProfilesFile
  profilesCache = new Map(parsed.profiles.map((profile) => [profile.facilityId, profile]))
  return profilesCache
}
