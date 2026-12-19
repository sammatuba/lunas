export interface ByteRange {
  start: number
  end: number
}

export type ByteRangeParseResult =
  | { kind: 'none' }
  | { kind: 'range'; range: ByteRange }
  | { kind: 'invalid' }
  | { kind: 'unsatisfiable' }

const DIGITS_ONLY = /^\d+$/

function parseDigits(value: string): number | null {
  if (!DIGITS_ONLY.test(value)) {
    return null
  }
  return Number.parseInt(value, 10)
}

export function parseByteRange(
  header: string | null | undefined,
  fileSize: number,
): ByteRangeParseResult {
  if (header === undefined || header === null || header.trim() === '') {
    return { kind: 'none' }
  }

  const value = header.trim()
  if (!value.startsWith('bytes=')) {
    return { kind: 'invalid' }
  }

  const spec = value.slice('bytes='.length)
  if (spec.includes(',')) {
    return { kind: 'invalid' }
  }

  const dashIndex = spec.indexOf('-')
  if (dashIndex === -1) {
    return { kind: 'invalid' }
  }

  const rawStart = spec.slice(0, dashIndex).trim()
  const rawEnd = spec.slice(dashIndex + 1).trim()

  const lastByte = fileSize - 1

  if (rawStart === '' && rawEnd === '') {
    return { kind: 'invalid' }
  }

  if (rawStart === '') {
    const suffixLength = parseDigits(rawEnd)
    if (suffixLength === null) {
      return { kind: 'invalid' }
    }
    if (fileSize === 0 || suffixLength === 0) {
      return { kind: 'unsatisfiable' }
    }
    return {
      kind: 'range',
      range: { start: Math.max(0, fileSize - suffixLength), end: lastByte },
    }
  }

  const start = parseDigits(rawStart)
  if (start === null) {
    return { kind: 'invalid' }
  }

  if (rawEnd === '') {
    if (start >= fileSize) {
      return { kind: 'unsatisfiable' }
    }
    return { kind: 'range', range: { start, end: lastByte } }
  }

  const end = parseDigits(rawEnd)
  if (end === null) {
    return { kind: 'invalid' }
  }
  if (start > end) {
    return { kind: 'invalid' }
  }
  if (start >= fileSize || fileSize === 0) {
    return { kind: 'unsatisfiable' }
  }
  return { kind: 'range', range: { start, end: Math.min(end, lastByte) } }
}
