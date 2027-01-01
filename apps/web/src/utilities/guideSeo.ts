import {
  type CareGuide,
  DANGER_SIGNS,
  EMERGENCY_RIGHTS,
  GUIDE_WORDS,
  GUIDES_CHECKED,
} from '@lunas/care-guides'
import type { JsonLdObject } from './facilitySeo'

interface Answer {
  question: string
  answer: string
}

function faqPage(name: string, path: string, answers: Answer[], baseUrl: string): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    name,
    url: `${baseUrl}${path}`,
    inLanguage: ['en', 'fil'],
    isAccessibleForFree: true,
    dateModified: GUIDES_CHECKED,
    mainEntity: answers.map(({ question, answer }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  }
}

const sentences = (items: ReadonlyArray<{ en: string }>) => items.map((item) => item.en).join(' ')

/** The guide as questions and answers. It says only what the page says. */
export function buildGuideJsonLd(guide: CareGuide, baseUrl: string): JsonLdObject {
  const ask = (question: string, answer: string): Answer => ({
    question: `${guide.title.en}: ${question}`,
    answer,
  })
  return {
    ...faqPage(
      guide.title.en,
      `/benefits/${guide.slug}`,
      [
        ...(guide.urgent ? [ask(GUIDE_WORDS.first.en, guide.urgent.en)] : []),
        ask(GUIDE_WORDS.get.en, sentences(guide.get)),
        ask(GUIDE_WORDS.cost.en, guide.cost.en),
        ask(GUIDE_WORDS.who.en, guide.who.en),
        ask(GUIDE_WORDS.steps.en, sentences(guide.steps)),
        ask(GUIDE_WORDS.bring.en, sentences(guide.bring)),
      ],
      baseUrl,
    ),
    description: guide.summary.en,
    citation: guide.sources.map((source) => source.url),
  }
}

export function buildEmergencyJsonLd(baseUrl: string): JsonLdObject {
  return faqPage(
    'Emergency numbers and danger signs in the Philippines',
    '/emergency',
    [
      ...DANGER_SIGNS.map((group) => ({
        question: `${GUIDE_WORDS.danger.en}: ${group.title.en}`,
        answer: `${group.signs.map((sign) => sign.en).join('. ')}.`,
      })),
      { question: GUIDE_WORDS.rights.en, answer: sentences(EMERGENCY_RIGHTS.points) },
    ],
    baseUrl,
  )
}
