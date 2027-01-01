import { DANGER_SIGNS, EMERGENCY_NUMBER, EMERGENCY_RIGHTS, HOTLINES } from './emergency'
import { GUIDES_CHECKED } from './guides'
import { careNeed } from './needs'
import type { Bilingual, CareGuide, Language } from './types'

const WORDS = {
  first: { en: 'Do this first', fil: 'Gawin muna ito' },
  get: { en: 'What you get', fil: 'Ano ang makukuha mo' },
  cost: { en: 'What you pay', fil: 'Magkano ang babayaran mo' },
  who: { en: 'Who can use it', fil: 'Sino ang puwede' },
  steps: { en: 'What to do', fil: 'Ano ang gagawin' },
  bring: { en: 'What to bring', fil: 'Ano ang dadalhin' },
  know: { en: 'Good to know', fil: 'Dapat malaman' },
  find: { en: 'Find a place', fil: 'Maghanap ng mapupuntahan' },
  sources: { en: 'Official sources', fil: 'Opisyal na pinagkunan' },
  checked: { en: 'Checked', fil: 'Huling sinuri' },
  call: { en: 'Numbers to call', fil: 'Mga numerong tatawagan' },
  danger: {
    en: 'Go to an emergency room now for',
    fil: 'Pumunta agad sa emergency room kung may ganito',
  },
  rights: { en: 'Your rights in an emergency', fil: 'Mga karapatan mo kapag emergency' },
  emergency: { en: 'Emergency', fil: 'Emergency' },
} satisfies Record<string, Bilingual>

export { WORDS as GUIDE_WORDS }

/** One guide as Markdown, for AI agents and for the .md copy of each page. */
export function guideMarkdown(
  guide: CareGuide,
  siteUrl: string,
  language: Language = 'en',
): string {
  const t = (text: Bilingual) => text[language]
  const list = (items: readonly Bilingual[]) => items.map((item) => `- ${t(item)}`).join('\n')
  const need = careNeed(guide.need)
  return [
    `# ${t(guide.title)}`,
    t(guide.summary),
    guide.urgent ? `**${t(WORDS.first)}:** ${t(guide.urgent)}` : null,
    `## ${t(WORDS.get)}\n\n${list(guide.get)}`,
    `## ${t(WORDS.cost)}\n\n${t(guide.cost)}`,
    `## ${t(WORDS.who)}\n\n${t(guide.who)}`,
    `## ${t(WORDS.steps)}\n\n${guide.steps.map((step, i) => `${i + 1}. ${t(step)}`).join('\n')}`,
    `## ${t(WORDS.bring)}\n\n${list(guide.bring)}`,
    guide.know.length > 0 ? `## ${t(WORDS.know)}\n\n${list(guide.know)}` : null,
    need ? `## ${t(WORDS.find)}\n\n[${t(need.places)}](${siteUrl}/?category=${need.slug})` : null,
    `## ${t(WORDS.sources)}\n\n${guide.sources
      .map((source) => `- [${source.label}](${source.url})`)
      .join('\n')}\n\n${t(WORDS.checked)}: ${GUIDES_CHECKED}. ${siteUrl}/benefits/${guide.slug}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

export function emergencyMarkdown(siteUrl: string, language: Language = 'en'): string {
  const t = (text: Bilingual) => text[language]
  return [
    `# ${t(WORDS.emergency)}: ${EMERGENCY_NUMBER}`,
    `## ${t(WORDS.call)}\n\n${HOTLINES.map(
      (line) =>
        `- **${t(line.name)}**: ${line.numbers.map((number) => number.label).join(', ')}. ${t(line.use)}`,
    ).join('\n')}`,
    `## ${t(WORDS.danger)}\n\n${DANGER_SIGNS.map(
      (group) => `**${t(group.title)}**\n\n${group.signs.map((sign) => `- ${t(sign)}`).join('\n')}`,
    ).join('\n\n')}`,
    `## ${t(WORDS.rights)}\n\n${EMERGENCY_RIGHTS.points.map((point) => `- ${t(point)}`).join('\n')}`,
    `${t(WORDS.checked)}: ${GUIDES_CHECKED}. ${siteUrl}/emergency`,
  ].join('\n\n')
}
