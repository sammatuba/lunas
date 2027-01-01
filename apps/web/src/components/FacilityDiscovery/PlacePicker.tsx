'use client'

import { LocateFixed, MapPin, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { T } from '@/components/T'
import { useLanguage } from '@/providers/Language'
import { matchPlaces, type Place } from '@/utilities/places'
import { SuggestInput, type Suggestion } from './SuggestInput'

export type LocateStatus = 'idle' | 'locating' | 'denied' | 'failed' | 'far'

export function placeSuggestion(place: Place, select: () => void): Suggestion {
  return {
    key: `place-${place.id}`,
    icon: <MapPin aria-hidden="true" className="size-7 shrink-0 text-primary" />,
    label: place.name,
    detail:
      place.kind === 'province' ? (
        <>
          <T en="Whole province" fil="Buong probinsya" /> · {place.within}
        </>
      ) : place.kind === 'region' ? (
        <T en="Whole region" fil="Buong rehiyon" />
      ) : (
        place.within
      ),
    select,
  }
}

export function LocateButton({ status, onLocate }: { status: LocateStatus; onLocate: () => void }) {
  return (
    <button
      className="inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-xl border-2 border-primary bg-card px-2 text-lg leading-tight font-bold text-primary hover:bg-accent aria-disabled:opacity-70"
      // Not "disabled": that would throw the keyboard focus away.
      aria-disabled={status === 'locating'}
      id="locate-me"
      onClick={() => {
        if (status !== 'locating') onLocate()
      }}
      type="button"
    >
      <LocateFixed aria-hidden="true" className="size-6 shrink-0" />
      {status === 'locating' ? (
        <T en="Finding you…" fil="Hinahanap ka…" />
      ) : (
        <T en="Near me" fil="Malapit sa akin" />
      )}
    </button>
  )
}

export function LocateMessage({ status }: { status: LocateStatus }) {
  if (status === 'idle') return null
  if (status === 'locating') {
    return (
      <p className="mt-2 font-bold" role="status">
        <T
          en="If your phone asks, tap Allow. Or type your city."
          fil="Kapag nagtanong ang phone mo, pindutin ang Allow o Payagan. O i-type ang lungsod o bayan mo."
        />
      </p>
    )
  }
  return (
    <p className="mt-2 font-bold text-destructive" role="status">
      {status === 'denied' ? (
        <T
          en="Your phone did not share your location. Type your city instead."
          fil="Hindi ibinigay ng phone mo ang lokasyon mo. I-type na lang ang lungsod o bayan mo."
        />
      ) : status === 'far' ? (
        <T
          en="We could not match your location to a city. Type your city instead."
          fil="Hindi namin malaman kung nasaang lungsod ka. I-type na lang ang lungsod o bayan mo."
        />
      ) : (
        <T
          en="We could not find your location. Type your city instead."
          fil="Hindi mahanap ang lokasyon mo. I-type na lang ang lungsod o bayan mo."
        />
      )}
    </p>
  )
}

interface PlacePickerProps {
  places: readonly Place[] | null
  /** The list of places did not arrive, so typing a city finds nothing yet. */
  failed: boolean
  status: LocateStatus
  onLocate: () => void
  onPick: (place: string) => void
  onNeedPlaces: () => void
}

/** Asks one question: where are you? By phone location, by typing, or by tap. */
export function PlacePicker(props: PlacePickerProps) {
  const { places, onPick } = props
  const { t } = useLanguage()
  const [text, setText] = useState('')
  const matches = useMemo(() => matchPlaces(places ?? [], text, 7), [places, text])
  const biggest = useMemo(
    () => (places ?? []).filter((place) => place.kind === 'city').slice(0, 6),
    [places],
  )
  return (
    <div>
      <LocateButton onLocate={props.onLocate} status={props.status} />
      <LocateMessage status={props.status} />
      <p className="mt-2 text-muted-foreground">
        <T
          en="Your exact location stays on your phone. We only use your city and the places around it."
          fil="Nananatili sa phone mo ang eksaktong lokasyon mo. Ang lungsod mo at mga lugar sa paligid nito lang ang ginagamit namin."
        />
      </p>
      <div className="mt-4">
        <SuggestInput
          id="place-search"
          label={<T en="Or type your city or town" fil="O i-type ang lungsod o bayan mo" />}
          listLabel={t({ en: 'Matching places', fil: 'Mga tugmang lugar' })}
          onChange={setText}
          onFocus={props.onNeedPlaces}
          onSubmit={() => {
            if (matches[0]) onPick(matches[0].id)
            else if (!places) props.onNeedPlaces()
          }}
          placeholder={t({ en: 'Example: Dasmariñas', fil: 'Halimbawa: Dasmariñas' })}
          submit={{
            label: <T en="Go" fil="Sige" />,
            icon: <Search aria-hidden="true" className="size-6" />,
          }}
          suggestions={matches.map((place) => placeSuggestion(place, () => onPick(place.id)))}
          value={text}
        />
        {props.failed ? (
          <div className="mt-3 rounded-xl border-2 border-destructive p-3" role="alert">
            <p className="font-bold">
              <T
                en="No connection. Check your signal or load, then try again. In an emergency, call 911."
                fil="Walang koneksyon. Tingnan ang signal o load, tapos subukan ulit. Kung emergency, tumawag sa 911."
              />
            </p>
            <button
              className="mt-2 min-h-11 rounded-xl border-2 border-primary px-4 font-bold text-primary hover:bg-accent"
              onClick={props.onNeedPlaces}
              type="button"
            >
              <T en="Try again" fil="Subukan ulit" />
            </button>
          </div>
        ) : null}
        {text.trim().length > 1 && !places && !props.failed ? (
          <p className="mt-2 font-bold" role="status">
            <T en="Loading the list of cities…" fil="Nilo-load ang listahan ng mga lungsod…" />
          </p>
        ) : null}
        {text.trim().length > 1 && places && matches.length === 0 ? (
          <p className="mt-2 font-bold" role="status">
            <T
              en="No place by that name. Try the city or province."
              fil="Walang lugar na ganoon ang pangalan. Subukan ang lungsod o probinsya."
            />
          </p>
        ) : null}
      </div>
      {biggest.length > 0 && !text ? (
        <ul
          aria-label={t({
            en: 'Cities with many places',
            fil: 'Mga lungsod na maraming pagamutan',
          })}
          className="mt-4 flex flex-wrap gap-2"
        >
          {biggest.map((place) => (
            <li key={place.id}>
              <button
                className="min-h-11 rounded-full border border-input bg-card px-4 font-bold hover:border-primary hover:text-primary"
                onClick={() => onPick(place.id)}
                type="button"
              >
                {place.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
