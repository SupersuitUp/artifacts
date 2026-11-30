// The publish workflow's host notice (issue #2): with HOSTS_DISPATCH_TOKEN unset it logged "hosts will
// update on their scheduled check instead", but host Actions, and their scheduled check, stopped on
// 2026-10-15. A release reaches a host only through `npm run update-artifacts` run in it, so the
// workflow must say that and never promise a check that does not run.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const yml = readFileSync(join(import.meta.dirname, '..', '.github', 'workflows', 'publish.yml'), 'utf8')

describe('publish workflow: notifying the hosts', () => {
  it('never tells the release it will reach the hosts on a scheduled check', () => {
    expect(yml).not.toMatch(/scheduled check instead|will update on its scheduled check/)
  })
  it('names the step that does reach them when the dispatch cannot run', () => {
    const step = yml.slice(yml.indexOf('- name: Notify consuming hosts'))
    expect(step).toMatch(/HOSTS_DISPATCH_TOKEN is not set[^\n]*update-artifacts/)
    expect(step).toMatch(/could not dispatch to \$repo[^\n]*update-artifacts/)
  })
})
