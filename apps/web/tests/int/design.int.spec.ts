// @vitest-environment node
import { readFileSync } from 'node:fs'
import { CARE_GUIDES, CARE_NEEDS } from '@lunas/care-guides'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('../../src/app/(frontend)/globals.css', import.meta.url), 'utf8')

/** Relative luminance of an oklch colour, clipped to sRGB like a screen does. */
function luminance([l, c, h]: readonly [number, number, number]): number {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  const clip = (value: number) => Math.min(1, Math.max(0, value))
  return (
    0.2126 * clip(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S) +
    0.7152 * clip(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S) +
    0.0722 * clip(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S)
  )
}
const contrast = (one: number, two: number) =>
  (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05)

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`)
  if (start < 0) throw new Error(`No ${selector} in globals.css`)
  return css.slice(start, css.indexOf('}', start))
}
function token(selector: string, name: string): readonly [number, number, number] {
  const match = block(selector).match(
    new RegExp(`--${name}: oklch\\(([\\d.]+)% ([\\d.]+) ([\\d.]+)deg\\)`),
  )
  if (!match) throw new Error(`No --${name} in ${selector}`)
  return [Number(match[1]) / 100, Number(match[2]), Number(match[3])]
}
function hue(name: string): readonly [number, number, number] {
  const read = (key: string) =>
    Number(
      (block(`[data-hue='${name}']`).match(new RegExp(`--need-${key}: ([\\d.]+)`)) ??
        block('[data-hue]').match(new RegExp(`--need-${key}: ([\\d.]+)`)))?.[1],
    )
  return [read('l') / 100, read('c'), read('h')]
}

const HUES = [...new Set([...CARE_NEEDS, ...CARE_GUIDES].map((entry) => entry.hue)), 'red']

describe('colours of care', () => {
  it.each(HUES)('%s carries white text, and reads as text in both themes', (name) => {
    const [l, c, h] = hue(name)
    expect(contrast(1, luminance([l, c, h]))).toBeGreaterThan(5)
    // As text: the same colour by day, a lighter one by night.
    expect(contrast(luminance([l, c, h]), luminance(token(':root', 'background')))).toBeGreaterThan(
      4.5,
    )
    expect(
      contrast(luminance([0.82, c * 0.65, h]), luminance(token("[data-theme='dark']", 'card'))),
    ).toBeGreaterThan(4.5)
  })

  it('the text and link colours pass in both themes', () => {
    for (const theme of [':root', "[data-theme='dark']"]) {
      for (const back of ['background', 'card']) {
        for (const text of ['foreground', 'muted-foreground', 'primary', 'destructive']) {
          expect(
            contrast(luminance(token(theme, text)), luminance(token(theme, back))),
            `${text} on ${back} in ${theme}`,
          ).toBeGreaterThan(4.5)
        }
      }
    }
  })
})

describe('pictograms', () => {
  it('has a drawing for every need and guide', () => {
    const sprite = readFileSync(new URL('../../public/pictograms.svg', import.meta.url), 'utf8')
    for (const { sign } of [...CARE_NEEDS, ...CARE_GUIDES]) {
      expect(sprite).toContain(`id="${sign}"`)
    }
  })
})
