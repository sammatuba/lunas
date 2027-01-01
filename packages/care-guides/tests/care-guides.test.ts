import { describe, expect, it } from 'vitest'
import {
  CARE_GUIDES,
  CARE_NEEDS,
  careGuide,
  careNeed,
  DANGER_SIGNS,
  EMERGENCY_RIGHTS,
  emergencyMarkdown,
  emergencyNeed,
  GUIDES_CHECKED,
  guideMarkdown,
  HOTLINES,
  MAIN_NEEDS,
  matchEmergency,
  matchNeed,
  suggestNeeds,
} from '../src/index'

/** Every {en, fil} pair anywhere in a value. */
function pairs(value: unknown): Array<{ en: string; fil: string }> {
  if (typeof value !== 'object' || value === null) return []
  const own = 'en' in value && 'fil' in value ? [value as { en: string; fil: string }] : []
  return [...own, ...Object.values(value).flatMap(pairs)]
}

describe('care guides', () => {
  it('says everything in both languages', () => {
    const all = pairs([CARE_NEEDS, CARE_GUIDES, HOTLINES, DANGER_SIGNS, EMERGENCY_RIGHTS])
    expect(all.length).toBeGreaterThan(200)
    for (const { en, fil } of all) {
      expect(en.trim()).not.toBe('')
      expect(fil.trim()).not.toBe('')
    }
  })

  it('names an official or first-hand source for every guide, hotline and danger sign', () => {
    const sources = [
      ...CARE_GUIDES.map((guide) => guide.sources),
      ...DANGER_SIGNS.map((group) => group.sources),
      ...HOTLINES.map((line) => [line.source]),
    ]
    for (const list of sources) {
      expect(list.length).toBeGreaterThan(0)
      for (const source of list) expect(source.url).toMatch(/^https:\/\//)
    }
    expect(GUIDES_CHECKED).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('links needs and guides to each other', () => {
    expect(CARE_NEEDS.filter((need) => need.guide && !careGuide(need.guide))).toEqual([])
    expect(CARE_GUIDES.filter((guide) => guide.need && !careNeed(guide.need))).toEqual([])
    expect(CARE_NEEDS.filter((need) => need.also && !careNeed(need.also.need))).toEqual([])
    for (const slug of MAIN_NEEDS) expect(careNeed(slug)?.guide).toBeTruthy()
    expect(new Set(CARE_GUIDES.map((guide) => guide.slug)).size).toBe(CARE_GUIDES.length)
  })

  it('never says that all bites, hospitals or pharmacies are free', () => {
    const bite = careGuide('animal-bite')
    expect(bite?.cost.en).toContain('Ask the center')
    expect(bite?.urgent?.en).toContain('15 minutes')
    expect(
      careGuide('hospital-bill')
        ?.know.map((line) => line.en)
        .join(' '),
    ).toContain('Most city and provincial hospitals are not part of it yet')
    expect(
      careGuide('free-medicine')
        ?.know.map((line) => line.en)
        .join(' '),
    ).toContain('2 days')
  })

  it('writes hotline numbers a phone can dial', () => {
    for (const line of HOTLINES) {
      for (const { label, tel } of line.numbers) {
        expect(tel).toMatch(/^\d{3,11}$/)
        expect(label.replace(/\D/g, '')).toBe(tel)
      }
    }
  })
})

describe('matchNeed', () => {
  it.each([
    ['kagat ng aso', 'animal-bite', []],
    ['Nakagat ng aso sa Cebu', 'animal-bite', ['cebu']],
    ['dialysis quezon city', 'dialysis', ['quezon', 'city']],
    ['buntis', 'maternity', []],
    ['libreng gamot', 'gamot', []],
    ['ubo', 'tb-dots', []],
    ['masakit ang ngipin', 'dental', []],
    ['animal bite center near me', 'animal-bite', []],
    ['Ospital', 'hospital', []],
    ['cancer screening', 'cancer-screening', []],
  ])('reads "%s"', (text, slug, rest) => {
    expect(matchNeed(text)).toMatchObject({ need: { slug }, rest })
  })

  it('leaves ordinary names alone', () => {
    expect(matchNeed('St. Luke’s')).toBeNull()
    expect(matchNeed('')).toBeNull()
  })
})

describe('matchEmergency', () => {
  it('knows the danger signs in both languages and keeps the place', () => {
    expect(matchEmergency('heart attack')).toEqual([])
    expect(matchEmergency('Hirap huminga ang nanay, Tagum')).toEqual(['nanay', 'tagum'])
    expect(matchEmergency('can’t breathe')).toEqual([])
  })

  it.each([
    'hindi ako makahinga',
    'nahihirapang huminga',
    'masakit po ang dibdib',
    'my chest hurts',
    'nastroke',
    'hindi magising',
    'gusto ko na mamatay',
    'nakagat ng ahas',
    'snakebite',
    'my child has fever and seizure',
  ])('knows "%s" the way people say it, and sends it to a hospital', (text) => {
    expect(matchEmergency(text)).not.toBeNull()
    expect(emergencyNeed(text)).toBe('hospital')
    expect(suggestNeeds(text).map(({ slug }) => slug)).toEqual(['hospital'])
  })

  it('keeps the washing advice for a dog bite that bleeds, and only for that', () => {
    expect(emergencyNeed('nakagat ng aso, dumudugo')).toBe('animal-bite')
    expect(emergencyNeed('dog bite, not breathing')).toBe('hospital')
    expect(emergencyNeed('dog bite, bleeding will not stop')).toBe('hospital')
    expect(emergencyNeed('nakagat ng aso, hindi tumitigil ang pagdurugo')).toBe('hospital')
    expect(emergencyNeed('kagat ng ahas, dumudugo')).toBe('hospital')
  })

  it('does not fire on ordinary care', () => {
    for (const text of [
      'bukol sa dibdib',
      'nakagat ng aso',
      'chest x-ray',
      'back pain, chest x-ray',
      'end of life care',
      'blood bank',
    ]) {
      expect(matchEmergency(text)).toBeNull()
    }
    expect(matchEmergency('pain in my chest, Cebu')).toEqual(['cebu'])
    expect(matchEmergency('I want to end my life')).not.toBeNull()
    for (const { name } of CARE_NEEDS) {
      expect(matchEmergency(name.en)).toBeNull()
      expect(matchEmergency(name.fil)).toBeNull()
    }
    expect(matchEmergency('Philippine Heart Center')).toBeNull()
  })
})

describe('suggestNeeds', () => {
  it('helps from the first letters', () => {
    expect(suggestNeeds('kag')[0]?.slug).toBe('animal-bite')
    expect(suggestNeeds('dial')[0]?.slug).toBe('dialysis')
    expect(suggestNeeds('x')).toEqual([])
  })
})

describe('markdown', () => {
  it('carries the whole guide in either language', () => {
    const guide = careGuide('free-medicine')
    if (!guide) throw new Error('missing guide')
    const en = guideMarkdown(guide, 'https://example.test')
    expect(en).toContain('# Free medicine')
    expect(en).toContain('https://example.test/?category=gamot')
    expect(en).toContain('https://example.test/benefits/free-medicine')
    expect(guideMarkdown(guide, 'https://example.test', 'fil')).toContain('# Libreng gamot')
    expect(emergencyMarkdown('https://example.test')).toContain('911')
  })
})
