// Registry phone fields are free text: "0917 325 7885/(034)273-1056",
// "047 222 5833 to 36", "8711-6465 loc. 102". A call link needs exactly one
// number. These rules only split and dial what is recorded. A missing area
// code is never guessed.

export interface RecordedPhone {
  /** The number as recorded, for showing. */
  text: string
  /** The digits to dial. */
  tel: string
  mobile: boolean
  /** Recorded without an area code, so a mobile phone may not reach it. */
  local: boolean
}

/** Provincial area codes, which many records write without the leading zero. */
const AREA_CODE = /^(?:3[2-68]|4[2-9]|5[2-6]|6[2-58]|7[24578]|8[2-8])/

function dialable(text: string, metroManila: boolean): Omit<RecordedPhone, 'text'> | null {
  // "+63 2113700" is the country code and seven digits. The area code is missing.
  const digits = text
    .replace(/\D/g, '')
    .replace(/^63(?=[2-8]\d{6}$)/, text.startsWith('+') ? '' : '63')
  // 09171234567, 639171234567 and 9171234567 are the same mobile number.
  const mobile = digits.match(/^(?:0|63|630)?(9\d{9})$/)?.[1]
  if (mobile) return { tel: `0${mobile}`, mobile: true, local: false }
  const domestic = digits.replace(/^63(?=[2-8]\d{8}$)/, '0')
  // Area code and number: 02 8XXX XXXX, or 0XX XXX XXXX.
  if (/^0[2-8]\d{8}$/.test(domestic)) return { tel: domestic, mobile: false, local: false }
  // In Metro Manila nine digits are a typing mistake, not another province.
  if (!metroManila && digits.length === 9 && AREA_CODE.test(digits)) {
    return { tel: `0${digits}`, mobile: false, local: false }
  }
  if (/^1800\d{6,9}$/.test(digits)) return { tel: digits, mobile: false, local: false }
  // Metro Manila moved to eight digits in 2019, all under area code 02. Its old
  // seven-digit numbers reach nobody.
  if (metroManila) {
    return /^[2-8]\d{7}$/.test(digits) ? { tel: `02${digits}`, mobile: false, local: false } : null
  }
  if (/^[2-8]\d{6}$|^[2-8]\d{7}$/.test(digits)) return { tel: digits, mobile: false, local: true }
  return null
}

/** Every number a phone can dial, in recorded order. */
export function recordedPhones(
  value: string | null | undefined,
  metroManila = false,
): RecordedPhone[] {
  // A spreadsheet turned some numbers into "6.39388E+11". Those digits are lost.
  if (!value || /\dE\+/i.test(value)) return []
  const found = new Map<string, RecordedPhone>()
  const add = (part: string): boolean => {
    const text = part
      // Drop extensions and ranges: "loc 102", "loc1118", "to 36", "471-1881-85".
      .replace(/\s*(?:(?:loc(?:al)?|ext)(?![a-z])|\b(?:trunk ?line|to)\b|x(?=\d)).*$/i, '')
      .replace(/^(\D*\d{3}-?\d{4})\s*-\s*\d{2}$/, '$1')
      .replace(/^[^\d(+]+|[^\d)]+$/g, '')
      .trim()
    const number = dialable(text, metroManila)
    if (number && !found.has(number.tel)) found.set(number.tel, { text, ...number })
    return number !== null
  }
  for (const part of value.split(/[/;,|&\n]|\bor\b|\band\b/i)) {
    // "09171234567 09181234567" and "0917-123-4567 - 0918-123-4567".
    if (!add(part)) for (const piece of part.split(/\s+-\s+|\s{2,}|\s(?=\(?\+?0\d)/)) add(piece)
  }
  return [...found.values()]
}

/** The parts of a facility record that say how to call it. */
export interface PhoneSource {
  region?: string | null
  phone?: string | null
  /** From the search index: the number in the matched PhilHealth record. */
  altPhone?: string | null
  /** From the registry: the matched PhilHealth record itself. */
  secondaryRecord?: { phone: string | null } | null
}

/** Numbers to offer, best first. The PhilHealth list helps only when the main
 * record has no complete number, as for many large Metro Manila hospitals. */
export function facilityPhones(facility: PhoneSource): RecordedPhone[] {
  const metroManila = /\(NCR\)/.test(facility.region ?? '')
  const own = recordedPhones(facility.phone, metroManila)
  const other = own.some((phone) => !phone.local)
    ? []
    : recordedPhones(facility.altPhone ?? facility.secondaryRecord?.phone, metroManila)
  const seen = new Set(own.map((phone) => phone.tel))
  const all = [...own, ...other.filter((phone) => !seen.has(phone.tel))]
  return [...all.filter((phone) => !phone.local), ...all.filter((phone) => phone.local)]
}
