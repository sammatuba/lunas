// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import summary from '../../deployed-artifacts/summary.json'
import { checkPublicFiles } from '../../scripts/release-guard.mjs'

const places = {
  places: [['cebu-city', 'Cebu City', 'c', 'Cebu', 'cebu-province', 120, 10.3, 123.9]],
}

describe('release boundary', () => {
  let root: string
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'lunas-release-'))
    mkdirSync(path.join(root, 'data'))
    writeFileSync(path.join(root, 'data/summary.json'), JSON.stringify(summary))
    writeFileSync(path.join(root, 'data/places.json'), JSON.stringify(places))
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('allows aggregate counts, then detects private fields even under the same filename', () => {
    expect(() => checkPublicFiles(root)).not.toThrow()
    writeFileSync(path.join(root, 'data/summary.json'), JSON.stringify({ ...summary, rows: [] }))
    expect(() => checkPublicFiles(root)).toThrow(/aggregate/)
  })

  it('allows place names with counts, and nothing about a facility beside them', () => {
    for (const extra of [
      { ...places, facilities: [] },
      { places: [[...places.places[0], '(02) 8123 4567']] },
      { places: [{ facilityId: 'DOH0001' }] },
      { places: [['cebu-city', 'Clinic (02) 8123 4567', 'c', 'Cebu', null, 1, null, null]] },
      { places: [['cebu-city', 'Cebu City', 'c', 'clinic@example.com', null, 1, null, null]] },
    ]) {
      writeFileSync(path.join(root, 'data/places.json'), JSON.stringify(extra))
      expect(() => checkPublicFiles(root)).toThrow(/place names/)
    }
  })

  it('allows the Markdown copies of the guides and no other Markdown', () => {
    mkdirSync(path.join(root, 'benefits'))
    for (const page of ['benefits/free-medicine', 'emergency']) {
      writeFileSync(path.join(root, `${page}.html`), '')
      writeFileSync(path.join(root, `${page}.md`), '# Guide')
    }
    expect(() => checkPublicFiles(root)).not.toThrow()
    // A note in the same folder has no page of its own.
    writeFileSync(path.join(root, 'benefits/draft-notes.md'), '')
    expect(() => checkPublicFiles(root)).toThrow('benefits/draft-notes.md')
    rmSync(path.join(root, 'benefits/draft-notes.md'))
    writeFileSync(path.join(root, 'NOTES.md'), '')
    expect(() => checkPublicFiles(root)).toThrow('NOTES.md')
  })

  it.each([
    'data/facilities.json',
    'data/places-full.json',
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
    for (const bundled of [contents, JSON.stringify(contents)]) {
      writeFileSync(path.join(root, 'bundle.js'), 'const index=' + bundled)
      expect(() => checkPublicFiles(root)).toThrow(/registry/)
    }
  })

  it('detects a list of facilities with public fields only, in any text file', () => {
    const cards = Array.from({ length: 101 }, (_, id) => ({ facilityId: `DOH${id}`, name: 'A' }))
    for (const name of ['cards.js', 'cards.svg', 'emergency.md']) {
      writeFileSync(path.join(root, 'emergency.html'), '')
      writeFileSync(path.join(root, name), JSON.stringify(cards))
      expect(() => checkPublicFiles(root)).toThrow(name)
      rmSync(path.join(root, name))
    }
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
