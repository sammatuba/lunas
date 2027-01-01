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

/** Also skipped inside a danger phrase: "hindi siya makahinga", "my chest is painful". */
const SMALL_WORDS = new Set([
  ...FILLER,
  ...'is are was am he she his her him we with has have had having siya sya niya nya yung yong kami naman ba'.split(
    ' ',
  ),
])

const meaningful = (words: string[]) => words.filter((word) => !SMALL_WORDS.has(word))

const BLEEDING = [
  'bleeding',
  'dinudugo',
  'dumudugo',
  'nagdurugo',
  'nagdudugo',
  'pagdurugo',
  'pagdudugo',
]

/** Bleeding that no longer fits the advice to wash the wound first. */
const HEAVY = new Set(
  'heavy heavily severe stop stopping lot profuse malakas matindi grabe tumitigil tumigil titigil'.split(
    ' ',
  ),
)

/** Phrases that need their small words: "end of life care" is not one of them. */
const WHOLE_PHRASES =
  /\b(?:(?:end|ending|take|taking) (?:my|his|her) (?:own )?life|pain (?:in|on|at) (?:(?:my|the|his|her) )?chest)\b/

/** Words for something that cannot wait for a list of clinics. People who are
 * frightened do not phrase it well, so one clear word is enough where no other
 * care uses it. "Dibdib" is not one: it is also the breast. */
const EMERGENCY_TERMS = [
  'heart attack',
  'stroke',
  'nastroke',
  'nagstroke',
  'chest pain',
  'chest pains',
  'chest hurts',
  'chest painful',
  'painful chest',
  'chest tightness',
  'tight chest',
  'cannot breathe',
  'cannot breath',
  'can t breathe',
  'can t breath',
  'cant breathe',
  'cant breath',
  'not breathing',
  'trouble breathing',
  'difficulty breathing',
  'hard to breathe',
  'shortness of breath',
  'choking',
  'unconscious',
  'fainted',
  'passed out',
  'not wake up',
  'not waking up',
  'wont wake up',
  'won t wake up',
  'cant wake up',
  'can t wake up',
  'seizure',
  'seizures',
  'convulsion',
  'convulsions',
  ...BLEEDING,
  'vomiting blood',
  'throwing up blood',
  'coughing blood',
  'coughing up blood',
  'poison',
  'poisoned',
  'poisoning',
  'overdose',
  'suicide',
  'suicidal',
  'kill myself',
  'killing myself',
  'hurt myself',
  'want to die',
  'electrocuted',
  'drowning',
  'drowned',
  'snake',
  'snakebite',
  'head injury',
  'gunshot',
  'stabbed',
  'accident',
  'atake sa puso',
  'inatake',
  'hirap huminga',
  'hirap makahinga',
  'hirap paghinga',
  'nahihirapang huminga',
  'nahihirapan huminga',
  'hindi makahinga',
  'di makahinga',
  'masakit dibdib',
  'sakit dibdib',
  'sumasakit dibdib',
  'dibdib masakit',
  'dibdib sumasakit',
  'paninikip dibdib',
  'naninikip dibdib',
  'sumisikip dibdib',
  'masikip dibdib',
  'kumikirot dibdib',
  'makahinga',
  'huminga',
  'humihinga',
  'paghinga',
  'hinihingal',
  'nabulunan',
  'nabubulunan',
  'nawalan ng malay',
  'walang malay',
  'hinimatay',
  'nahimatay',
  'hindi magising',
  'di magising',
  'ayaw magising',
  'hindi nagigising',
  'kumbulsyon',
  'kombulsyon',
  'kinukumbulsyon',
  'kinokombulsyon',
  'nangingisay',
  'sumusuka ng dugo',
  'umuubo ng dugo',
  'dugo sa plema',
  'lason',
  'nalason',
  'mamatay',
  'magpakamatay',
  'nagpakamatay',
  'nakuryente',
  'nalunod',
  'nalulunod',
  'ahas',
  'tuklaw',
  'natuklaw',
  'tinuklaw',
  'naaksidente',
  'aksidente',
  'nabaril',
  'nasaksak',
  'nasunog',
]
  .map((term) => meaningful(plainWords(term)))
  // The longest phrase explains the most words.
  .sort((a, b) => b.length - a.length)

/** What is left of a phrase that describes an emergency, or null when it does
 * not. It is about words only, so it can never tell someone they are fine. */
export function matchEmergency(text: string): string[] | null {
  const typed = plainWords(text)
  const said = typed.join(' ')
  if (WHOLE_PHRASES.test(said)) return meaningful(plainWords(said.replace(WHOLE_PHRASES, ' ')))
  const words = meaningful(typed)
  for (const term of EMERGENCY_TERMS) {
    for (let start = 0; start + term.length <= words.length; start += 1) {
      if (term.every((word, offset) => words[start + offset] === word)) {
        return [...words.slice(0, start), ...words.slice(start + term.length)]
      }
    }
  }
  return null
}

/** Where an emergency goes: a hospital. A dog bite that bleeds keeps the bite
 * centers, whose advice is to wash the wound first. A snake bite does not, and
 * neither does bleeding that will not stop. */
export function emergencyNeed(text: string): 'hospital' | 'animal-bite' {
  const words = plainWords(text)
  const besides = words.filter((word) => !BLEEDING.includes(word)).join(' ')
  const bite = matchNeed(text)?.need.slug === 'animal-bite'
  const worse = words.some((word) => HEAVY.has(word)) || matchEmergency(besides) !== null
  return bite && !worse ? 'animal-bite' : 'hospital'
}

/** Needs whose words start with what has been typed so far. */
export function suggestNeeds(text: string, limit = 3): CareNeed[] {
  const words = plainWords(text)
  const last = words.at(-1)
  if (!last || last.length < 2) return []
  // "nakagat ng ahas" must not offer the rabies centers.
  if (matchEmergency(text)) return CARE_NEEDS.filter(({ slug }) => slug === emergencyNeed(text))
  const found = new Set<CareNeed>()
  const whole = matchNeed(text)
  if (whole) found.add(whole.need)
  for (const { need, words: term } of TERMS) {
    if (found.size >= limit) break
    if (words.every((word) => term.some((part) => part.startsWith(word)))) found.add(need)
  }
  return [...found].slice(0, limit)
}
