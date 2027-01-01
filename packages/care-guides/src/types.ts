/** Every line a visitor reads exists in English and in everyday Filipino. */
export interface Bilingual {
  en: string
  fil: string
}

export type Language = keyof Bilingual

/** Colour families. The website maps each one to a token pair; see globals.css. */
export type Hue =
  | 'blue'
  | 'orange'
  | 'green'
  | 'teal'
  | 'pink'
  | 'violet'
  | 'brown'
  | 'sky'
  | 'slate'
  | 'red'

/** Symbol ids in apps/web/public/pictograms.svg. */
export type Sign =
  | 'hospital'
  | 'dog'
  | 'emergency'
  | 'ambulance'
  | 'checkup'
  | 'medicine'
  | 'pregnant'
  | 'dialysis'
  | 'cough'
  | 'tooth'
  | 'glasses'
  | 'ribbon'
  | 'hiv'
  | 'family-planning'
  | 'ultrasound'
  | 'baby'
  | 'microscope'
  | 'lab'
  | 'mosquito'
  | 'virus'
  | 'isolation'
  | 'nutrition'
  | 'card'
  | 'surgery'
  | 'vaccine'
  | 'heart'

/** A registry care category in words a patient would use. */
export interface CareNeed {
  /** The registry category slug. */
  slug: string
  name: Bilingual
  hint: Bilingual
  /** Heading for a list of these facilities. */
  places: Bilingual
  sign: Sign
  hue: Hue
  /** Everyday words that mean this need, lowercase and without accents. */
  terms: readonly string[]
  /** Slug of the guide that explains the benefit. */
  guide?: string
  /** What to know before choosing a place from the list. */
  note?: Bilingual
  /** Another kind of place, needed first or instead. */
  also?: { need: string; label: Bilingual }
}

export interface Source {
  label: string
  url: string
}

/** A plain-language explanation of one benefit or right. */
export interface CareGuide {
  slug: string
  title: Bilingual
  /** A few words for lists. */
  hook: Bilingual
  /** The answer in one or two sentences. */
  summary: Bilingual
  sign: Sign
  hue: Hue
  /** The registry category to look for, when there is a place to go. */
  need?: string
  /** Do this first. Shown in red. */
  urgent?: Bilingual
  get: readonly Bilingual[]
  cost: Bilingual
  who: Bilingual
  steps: readonly Bilingual[]
  bring: readonly Bilingual[]
  /** Limits and exceptions, so nobody is surprised at the counter. */
  know: readonly Bilingual[]
  sources: readonly Source[]
}

export interface Hotline {
  id: string
  name: Bilingual
  use: Bilingual
  numbers: ReadonlyArray<{ label: string; tel: string }>
  source: Source
}

export interface DangerSigns {
  id: string
  title: Bilingual
  sign: Sign
  signs: readonly Bilingual[]
  sources: readonly Source[]
}
