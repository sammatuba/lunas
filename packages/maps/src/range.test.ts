import { describe, expect, it } from 'vitest'
import { parseByteRange } from './range'

describe('parseByteRange', () => {
  it('treats a missing header as the full file', () => {
    expect(parseByteRange(undefined, 100)).toEqual({ kind: 'none' })
    expect(parseByteRange(null, 100)).toEqual({ kind: 'none' })
    expect(parseByteRange('', 100)).toEqual({ kind: 'none' })
    expect(parseByteRange('   ', 100)).toEqual({ kind: 'none' })
  })

  it('parses a full closed range and clamps the end to the file size', () => {
    expect(parseByteRange('bytes=0-99', 100)).toEqual({
      kind: 'range',
      range: { start: 0, end: 99 },
    })
    expect(parseByteRange('bytes=10-25', 100)).toEqual({
      kind: 'range',
      range: { start: 10, end: 25 },
    })
    expect(parseByteRange('bytes=90-500', 100)).toEqual({
      kind: 'range',
      range: { start: 90, end: 99 },
    })
  })

  it('parses an open-ended range from start to end of file', () => {
    expect(parseByteRange('bytes=10-', 100)).toEqual({
      kind: 'range',
      range: { start: 10, end: 99 },
    })
    expect(parseByteRange('bytes=0-', 100)).toEqual({ kind: 'range', range: { start: 0, end: 99 } })
    const lastByteOnly = parseByteRange('bytes=5-', 6)
    expect(lastByteOnly).toEqual({ kind: 'range', range: { start: 5, end: 5 } })
  })

  it('parses a suffix range as the final bytes of the file', () => {
    expect(parseByteRange('bytes=-1', 100)).toEqual({
      kind: 'range',
      range: { start: 99, end: 99 },
    })
    expect(parseByteRange('bytes=-10', 100)).toEqual({
      kind: 'range',
      range: { start: 90, end: 99 },
    })
    expect(parseByteRange('bytes=-500', 100)).toEqual({
      kind: 'range',
      range: { start: 0, end: 99 },
    })
  })

  it('rejects malformed ranges', () => {
    for (const header of [
      'chunks=0-4',
      'bytes',
      'bytes=',
      'bytes=-',
      'bytes=a-b',
      'bytes=1-x',
      'bytes=x-9',
      'bytes=--5',
      'bytes=20-10',
      'bytes=0-4,10-19',
    ]) {
      expect(parseByteRange(header, 100)).toEqual({ kind: 'invalid' })
    }
  })

  it('tolerates surrounding whitespace on the header value', () => {
    expect(parseByteRange('bytes=0-4 ', 100)).toEqual({
      kind: 'range',
      range: { start: 0, end: 4 },
    })
    expect(parseByteRange(' bytes=0-4', 100)).toEqual({
      kind: 'range',
      range: { start: 0, end: 4 },
    })
  })

  it('rejects ranges outside the file size', () => {
    expect(parseByteRange('bytes=100-', 100)).toEqual({ kind: 'unsatisfiable' })
    expect(parseByteRange('bytes=150-200', 100)).toEqual({ kind: 'unsatisfiable' })
    expect(parseByteRange('bytes=-0', 100)).toEqual({ kind: 'unsatisfiable' })
    expect(parseByteRange('bytes=0-', 0)).toEqual({ kind: 'unsatisfiable' })
    expect(parseByteRange('bytes=-10', 0)).toEqual({ kind: 'unsatisfiable' })
    expect(parseByteRange('bytes=0-0', 0)).toEqual({ kind: 'unsatisfiable' })
  })

  it('produces ranges whose length matches expected sizes', () => {
    const cases: Array<[string, number]> = [
      ['bytes=0-0', 1],
      ['bytes=-7', 7],
      ['bytes=-100', 100],
      ['bytes=40-', 60],
      ['bytes=0-999', 100],
    ]
    for (const [header, size] of cases) {
      const parsed = parseByteRange(header, 100)
      if (parsed.kind !== 'range') {
        throw new Error(`expected a range for ${header}`)
      }
      expect(parsed.range.end - parsed.range.start + 1).toBe(size)
    }
  })
})
