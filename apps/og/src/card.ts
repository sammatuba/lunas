// Pure card-string logic for the OG lane (no wasm imports, so the app
// tsconfig's test graph can import it): XML escaping of registry strings,
// character-budget word wrap, and the SVG template. index.ts rasterizes
// these with resvg-wasm.
export function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

/** Naive character-budget word wrap: DejaVu at `fontSize`px averages ~0.62em
 * per glyph, so the per-line budget is conservative and clipping-safe. */
export function wrapLine(value: string, maxChars: number, maxLines: number): string[] {
  const words = value.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length > maxChars && current) {
      lines.push(current)
      current = word
      if (lines.length === maxLines) {
        break
      }
    } else {
      current = candidate
    }
  }
  if (lines.length < maxLines && current) {
    lines.push(current)
  }
  if (lines.length === maxLines) {
    const consumed = lines.join(' ').length
    if (consumed < value.trim().length) {
      lines[maxLines - 1] = `${lines[maxLines - 1]
        .trimEnd()
        .slice(0, maxChars - 1)
        .trimEnd()}…`
    }
  }
  return lines
}

export function cardSvg(name: string, subtitle: string): string {
  const nameLines = wrapLine(name, 30, 3)
  const subtitleLine = subtitle.length > 52 ? `${subtitle.slice(0, 51).trimEnd()}…` : subtitle
  // Bottom-anchor the name block so the subtitle keeps a fixed position no
  // matter how many lines the name wraps to (1–3).
  const SUBTITLE_Y = 464
  const nameStartY = SUBTITLE_Y - 28 - nameLines.length * 76
  const nameLinesY = nameLines.map(
    (line, index) =>
      `<text x="72" y="${nameStartY + index * 76}" font-family="DejaVu Sans" font-size="58" font-weight="bold" fill="#e2e8f0">${xmlEscape(line)}</text>`,
  )
  return `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="630" fill="#0b1120"/>
  <rect x="72" y="64" width="72" height="6" fill="#38bdf8"/>
  <text x="72" y="132" font-family="DejaVu Sans" font-size="30" fill="#7dd3fc" letter-spacing="6">LUNAS · PHILIPPINE HEALTH DIRECTORY</text>
  ${nameLinesY.join('\n  ')}
  <text x="72" y="${SUBTITLE_Y}" font-family="DejaVu Sans" font-size="34" fill="#94a3b8">${xmlEscape(subtitleLine)}</text>
  <text x="72" y="560" font-family="DejaVu Sans" font-size="24" fill="#64748b">Official DOH / PhilHealth registry record — no added claims</text>
</svg>`
}

// The POC stand-in font (DejaVu Sans, free license — see poc/README.md),
// decoded from the generated base64 module. index.ts hands it to resvg.
import { FONT_TTF_BASE64 } from './font-data'

export function fontData(): Uint8Array {
  const binary = atob(FONT_TTF_BASE64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}
