// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import summary from '../../deployed-artifacts/summary.json'
import { checkPublicFiles } from '../../scripts/release-guard.mjs'

describe('release boundary', () => {
  let root: string
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'lunas-release-'))
    mkdirSync(path.join(root, 'data'))
    writeFileSync(path.join(root, 'data/summary.json'), JSON.stringify(summary))
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('allows aggregate counts, then detects private fields even under the same filename', () => {
    expect(() => checkPublicFiles(root)).not.toThrow()
    writeFileSync(path.join(root, 'data/summary.json'), JSON.stringify({ ...summary, rows: [] }))
    expect(() => checkPublicFiles(root)).toThrow(/aggregate/)
  })

  it.each([
    'data/facilities.json',
    'renamed.json',
    'archive.zip',
    '.env.local',
    'debug.js.map',
    'dump.sql',
    'registry.parquet',
    'data/summary.js',
  ])('excludes %s', (name) => {
    writeFileSync(path.join(root, name), '')
    expect(() => checkPublicFiles(root)).toThrow(name)
  })

  it('detects an index bundled in a browser asset', () => {
    const contents = JSON.stringify({
      columns: { secondaryAddress: [], secondaryCityMunicipality: [] },
    })
    writeFileSync(path.join(root, 'bundle.js'), 'const index=' + contents)
    expect(() => checkPublicFiles(root)).toThrow(/registry/)
  })

  it('rejects nested registry records in a renamed script even when serialized twice', () => {
    const raw = readFileSync(
      new URL('../../deployed-artifacts/facilities.json', import.meta.url),
      'utf8',
    )
    const rows = (JSON.parse(raw) as object[]).slice(0, 101)
    expect(rows.some((row) => 'secondaryRecord' in row)).toBe(true)
    writeFileSync(path.join(root, 'chunk.js'), 'const data=' + JSON.stringify(JSON.stringify(rows)))
    expect(() => checkPublicFiles(root)).toThrow(/registry/)
  })

  it('never follows a symlink into another directory', () => {
    symlinkSync(path.join(root, 'data'), path.join(root, 'alias'), 'junction')
    expect(() => checkPublicFiles(root)).toThrow(/alias/)
  })
})
