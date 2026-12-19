import { describe, expect, it } from 'vitest'
import { cardSvg, wrapLine, xmlEscape } from '../src/card'

describe('Lunas OG card string logic (apps/og/src/card.ts)', () => {
  it('XML-escapes registry strings', () => {
    expect(xmlEscape('A & B <Clinic> "Annex" \u2019')).toBe(
      'A &amp; B &lt;Clinic&gt; &quot;Annex&quot; \u2019',
    )
    const svg = cardSvg('M. NAPÉ&<S MULTISPECIALTY', 'Hospital · Manila')
    expect(svg).toContain('M. NAPÉ&amp;&lt;S MULTISPECIALTY')
    expect(svg).not.toContain('M. NAPÉ&<S')
  })

  it('wraps long names to at most three lines with an ellipsis tail', () => {
    const lines = wrapLine(
      'Eastern Visayas Regional Medical Center Extended Outpatient Consultation and Diagnostics',
      30,
      3,
    )
    expect(lines.length).toBe(3)
    expect(lines.every((line) => line.length <= 30)).toBe(true)
    expect(lines[2]).toMatch(/…$/)
  })

  it('keeps a short name on one line without truncation', () => {
    expect(wrapLine('Sample General Hospital', 30, 3)).toEqual(['Sample General Hospital'])
  })

  it('builds the 1200x630 SVG with Lunas brand mark and provenance line', () => {
    const svg = cardSvg('Sample General Hospital', 'Hospital · Manila, Metro Manila')
    expect(svg).toContain('width="1200"')
    expect(svg).toContain('height="630"')
    expect(svg).toContain('LUNAS')
    expect(svg).toContain('no added claims')
    expect(svg).toContain('Sample General Hospital')
    expect(svg).toContain('Hospital · Manila, Metro Manila')
  })
})
