import { CARE_NEEDS } from './needs'
import type { CareNeed } from './types'

/** Lowercase words without accents or punctuation. */
export function plainWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
}

/** Words that carry no meaning in "kagat ng aso sa Cebu" or "dentist near me". */
const FILLER = new Set(
  (
    'a an the by in at near me my for of to and i need find where is open now hour hours 24 7 free cheap ' +
    'sa ng ang mga na para po ako ko akin saan may malapit dito pinakamalapit bukas ngayon oras libre libreng mura murang ' +
    'nearest clinic center centre'
  ).split(' '),
)

const TERMS = CARE_NEEDS.flatMap((need) =>
  [need.name.en, need.name.fil, ...need.terms].map((term) => ({ need, words: plainWords(term) })),
).sort((a, b) => b.words.length - a.words.length)

export interface NeedMatch {
  need: CareNeed
  /** What is left of the text, such as a place or a facility name. */
  rest: string[]
}

/** Finds the need a phrase asks for: the longest known term wins. */
export function matchNeed(text: string): NeedMatch | null {
  const words = plainWords(text)
  for (const { need, words: term } of TERMS) {
    for (let start = 0; start + term.length <= words.length; start += 1) {
      if (term.every((word, offset) => words[start + offset] === word)) {
        const rest = [...words.slice(0, start), ...words.slice(start + term.length)]
        // "nakagat ako ng aso": the dog belongs to the bite, not to a place.
        const own = new Set([need.name.en, need.name.fil, ...need.terms].flatMap(plainWords))
        return { need, rest: rest.filter((word) => !FILLER.has(word) && !own.has(word)) }
      }
    }
  }
  return null
}

/** Words for something that cannot wait for a list of clinics. */
const EMERGENCY_TERMS = [
  'heart attack',
  'stroke',
  'chest pain',
  'cannot breathe',
  'can t breathe',
  'cant breathe',
  'not breathing',
  'trouble breathing',
  'difficulty breathing',
  'hard to breathe',
  'shortness of breath',
  'choking',
  'unconscious',
  'fainted',
  'passed out',
  'will not wake up',
  'seizure',
  'convulsion',
  'convulsions',
  'heavy bleeding',
  'bleeding',
  'vomiting blood',
  'coughing blood',
  'poison',
  'poisoned',
  'poisoning',
  'overdose',
  'suicide',
  'suicidal',
  'kill myself',
  'electrocuted',
  'drowning',
  'drowned',
  'snake bite',
  'head injury',
  'gunshot',
  'stabbed',
  'car accident',
  'accident',
  'atake sa puso',
  'inatake',
  'masakit ang dibdib',
  'masakit dibdib',
  'sakit sa dibdib',
  'sakit ng dibdib',
  'paninikip ng dibdib',
  'naninikip ang dibdib',
  'hirap huminga',
  'hirap sa paghinga',
  'hindi makahinga',
  'di makahinga',
  'nabulunan',
  'nabubulunan',
  'nawalan ng malay',
  'walang malay',
  'hinimatay',
  'nahimatay',
  'kumbulsyon',
  'kombulsyon',
  'kinukumbulsyon',
  'kinokombulsyon',
  'dinudugo',
  'dumudugo',
  'pagdurugo',
  'sumusuka ng dugo',
  'umuubo ng dugo',
  'dugo sa plema',
  'nalason',
  'nakainom ng lason',
  'magpakamatay',
  'nagpakamatay',
  'nakuryente',
  'nalunod',
  'nalulunod',
  'tuklaw ng ahas',
  'natuklaw',
  'kagat ng ahas',
  'naaksidente',
  'aksidente',
  'nabaril',
  'nasaksak',
  'nasunog',
].map((term) => plainWords(term))

/** What is left of a phrase that describes an emergency, or null when it does
 * not. It is about words only, so it can never tell someone they are fine. */
export function matchEmergency(text: string): string[] | null {
  const words = plainWords(text)
  for (const term of EMERGENCY_TERMS) {
    for (let start = 0; start + term.length <= words.length; start += 1) {
      if (term.every((word, offset) => words[start + offset] === word)) {
        const rest = [...words.slice(0, start), ...words.slice(start + term.length)]
        return rest.filter((word) => !FILLER.has(word))
      }
    }
  }
  return null
}

/** Needs whose words start with what has been typed so far. */
export function suggestNeeds(text: string, limit = 3): CareNeed[] {
  const words = plainWords(text)
  const last = words.at(-1)
  if (!last || last.length < 2) return []
  const found = new Set<CareNeed>()
  const whole = matchNeed(text)
  if (whole) found.add(whole.need)
  for (const { need, words: term } of TERMS) {
    if (found.size >= limit) break
    if (words.every((word) => term.some((part) => part.startsWith(word)))) found.add(need)
  }
  return [...found].slice(0, limit)
}
