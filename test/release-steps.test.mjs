// The release steps (issue #11): 0.60.0 was tagged before any full local run, its publish run failed
// on the golden page test, and a tag cannot move, so the version was burned. The steps in CLAUDE.md
// run the full suite before the tag, and say which test a page markup change trips.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const md = readFileSync(join(import.meta.dirname, '..', 'CLAUDE.md'), 'utf8')
const steps = md.slice(md.indexOf('**The release is a tag push:**'))
const block = steps.slice(steps.indexOf('```bash'), steps.indexOf('```', steps.indexOf('```bash') + 3))

describe('release steps', () => {
  it('run the full suite before the tag', () => {
    expect(block).toMatch(/\nnpm test\b/)
    expect(block.indexOf('\nnpm test')).toBeLessThan(block.indexOf('git tag'))
  })
  it('name the golden page test a markup change needs to rewrite on purpose', () => {
    expect(md).toMatch(/unchanged-default\.test\.tsx[^\n]*\n?[^\n]*WRITE_GOLDEN=1/)
  })
})
