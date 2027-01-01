import { T } from '@/components/T'

const boxClass = 'flex h-full items-center justify-center p-4 text-center font-bold'

/** Fills the map's place while its files download. */
export function MapLoading() {
  return (
    <p className={boxClass}>
      <T en="Loading the map…" fil="Naglo-load ang mapa…" />
    </p>
  )
}

/** Takes the map's place when its files cannot be downloaded. */
export function MapUnavailable() {
  return (
    <p className={boxClass} role="status">
      <T
        en="The map did not load. Check your signal, then open the page again."
        fil="Hindi na-load ang mapa. Tingnan ang signal, tapos buksan ulit ang page."
      />
    </p>
  )
}
