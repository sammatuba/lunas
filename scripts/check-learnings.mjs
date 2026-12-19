#!/usr/bin/env node
/**
 * Validates docs/agents/LEARNINGS.md: every learning entry must carry the
 * full field set, and every guardrail target must exist on disk. The ledger
 * is machine-checked so "a recurring failure without a guardrail is not
 * resolved" stays true.
 *
 * Usage: node ./scripts/check-learnings.mjs
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LEDGER_PATH = path.join(ROOT, 'docs', 'agents', 'LEARNINGS.md')

const REQUIRED_FIELDS = ['Date', 'Symptom', 'Root cause', 'Resolution', 'Guardrail', 'Status']
const SUBSTRATES = new Set(['doctor', 'check', 'verify', 'skill', 'procedural'])
const STATUSES = new Set(['automated', 'procedural'])

const raw = readFileSync(LEDGER_PATH, 'utf8')
// The format example lives in a fenced code block; only real sections count.
const body = raw.replace(/```[\s\S]*?```/g, '')
const sections = body.split(/^## /m).slice(1)

const errors = []
const seenIds = new Set()

if (sections.length === 0) {
  errors.push('ledger contains no learning entries')
}

for (const section of sections) {
  const id = /^L-\d+/.exec(section)?.[0]
  if (!id) {
    errors.push(`entry header does not start with an L-NNN id: ${section.slice(0, 60)}`)
    continue
  }
  if (seenIds.has(id)) {
    errors.push(`${id}: duplicate id`)
  }
  seenIds.add(id)

  for (const field of REQUIRED_FIELDS) {
    const line = new RegExp(`^- ${field}: (.+)$`, 'm').exec(section)
    if (!line || line[1].trim().length === 0) {
      errors.push(`${id}: missing or empty field "${field}"`)
      continue
    }
    if (field === 'Guardrail') {
      const match = /^- Guardrail: (\w+) — (.+)$/m.exec(section)
      if (!match) {
        errors.push(`${id}: guardrail must be "Guardrail: <substrate> — <target>"`)
        continue
      }
      const [, substrate, target] = match
      if (!SUBSTRATES.has(substrate)) {
        errors.push(
          `${id}: unknown guardrail substrate "${substrate}" (${[...SUBSTRATES].join(', ')})`,
        )
      }
      const targetPath = target.trim()
      if (!existsSync(path.join(ROOT, targetPath))) {
        errors.push(`${id}: guardrail target does not exist: ${targetPath}`)
      }
    }
    if (field === 'Status' && !STATUSES.has(line[1].trim())) {
      errors.push(`${id}: status must be ${[...STATUSES].join(' or ')}`)
    }
  }
}

if (errors.length > 0) {
  console.error(
    `Learnings ledger is invalid (${errors.length} problem${errors.length === 1 ? '' : 's'}):`,
  )
  for (const error of errors) {
    console.error(`  - ${error}`)
  }
  process.exit(1)
}

console.log(`Learnings ledger is valid: ${sections.length} entries, all guardrail targets exist.`)
