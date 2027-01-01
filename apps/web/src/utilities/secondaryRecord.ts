import type { Bilingual } from '@lunas/care-guides'
import type { HospitalFacility } from '@lunas/contracts'

/**
 * Display rules for facilities that both DOH and PhilHealth record. DOH values
 * lead; a PhilHealth value is shown beside one only when it says something
 * different, so formatting alone ("0919-000-1504" vs "09190001504") adds no noise.
 */

type ComparedField =
  | 'address'
  | 'bedCapacity'
  | 'cityMunicipality'
  | 'email'
  | 'phone'
  | 'province'
  | 'serviceCapability'

const FILLED_FIELD_LABELS: Record<string, Bilingual> = {
  accreditationExpiries: { en: 'accreditation dates', fil: 'petsa ng akreditasyon' },
  address: { en: 'address', fil: 'address' },
  bedCapacity: { en: 'bed capacity', fil: 'bilang ng kama' },
  categories: { en: 'care categories', fil: 'uri ng serbisyo' },
  email: { en: 'email', fil: 'email' },
  ownership: { en: 'ownership', fil: 'may-ari' },
  phone: { en: 'phone', fil: 'telepono' },
  serviceCapability: { en: 'service capability', fil: 'antas ng serbisyo' },
}

function plain(value: number | string): string {
  return String(value)
    .normalize('NFKD')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase()
}

/** Last seven digits of every number listed, so area-code styles compare equal. */
function phoneTails(value: string): string[] {
  return value
    .split(/[/;,]| or /i)
    .map((part) => part.replace(/\D/g, ''))
    .filter((digits) => digits.length >= 7)
    .map((digits) => digits.slice(-7))
}

/** "CITY OF SANTIAGO", "SANTIAGO CITY (Capital)" and "SANTIAGO CITY" are one name. */
function cityName(value: string): string {
  return value.replace(/\(.*?\)|\bcity\b|\bof\b/gi, '')
}

function saysTheSame(field: ComparedField, first: number | string, second: number | string) {
  if (field === 'phone') {
    const known = phoneTails(String(first))
    const listed = phoneTails(String(second))
    if (listed.length > 0) {
      return listed.every((tail) => known.includes(tail))
    }
  }
  if (field === 'cityMunicipality') {
    return plain(cityName(String(first))) === plain(cityName(String(second)))
  }
  return plain(first) === plain(second)
}

/** The line shown under a DOH value, or null when there is nothing to add. */
export function philHealthNote(facility: HospitalFacility, field: ComparedField): Bilingual | null {
  const record = facility.secondaryRecord
  const listed = record?.[field]
  if (!record || listed === null || listed === undefined) {
    return null
  }
  if (record.filledFields.includes(field)) {
    return {
      en: 'From PhilHealth; DOH records none.',
      fil: 'Galing sa PhilHealth; walang nakatala sa DOH.',
    }
  }
  const own = facility[field]
  if (own !== null && own !== undefined && saysTheSame(field, own, listed)) {
    return null
  }
  return { en: `PhilHealth lists ${listed}`, fil: `Sa PhilHealth: ${listed}` }
}

/** Which details PhilHealth supplied because DOH leaves them blank. */
export function philHealthFilledLabels(facility: HospitalFacility): Bilingual[] {
  return (facility.secondaryRecord?.filledFields ?? []).flatMap(
    (field) => FILLED_FIELD_LABELS[field] ?? [],
  )
}
