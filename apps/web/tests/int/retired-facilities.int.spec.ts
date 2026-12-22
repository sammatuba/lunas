import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { retiredFacilityRedirects } from '../../scripts/retired-facilities.mjs'

const HEADER = 'primaryId,secondaryId,result,name,primaryPlace,secondaryPlace'
const app = path.resolve(import.meta.dirname, '../..')

describe('retired facility redirects', () => {
  it('sends every merged PhilHealth id to its published DOH page', () => {
    const csv = readFileSync(path.join(app, 'data/doh-philhealth-crosswalk.csv'), 'utf8')
    const facilities: { facilityId: string; secondaryRecord: unknown }[] = JSON.parse(
      readFileSync(path.join(app, 'deployed-artifacts/facilities.json'), 'utf8'),
    )
    const lines = retiredFacilityRedirects(csv, new Set(facilities.map((row) => row.facilityId)))
      .trim()
      .split('\n')
    expect(lines).toHaveLength(facilities.filter((row) => row.secondaryRecord).length)
    expect(lines).toContain('/facilities/PH92EC18F7EB /facilities/DOH000000000000002 301')
  })

  it('refuses a missing target or a page that still exists', () => {
    const csv = `${HEADER}\nDOH1,PH1,phone,A,B,C\n`
    expect(() => retiredFacilityRedirects(csv, new Set())).toThrow('DOH1 is not published')
    expect(() => retiredFacilityRedirects(csv, new Set(['DOH1', 'PH1']))).toThrow(
      'PH1 is still published',
    )
  })
})
