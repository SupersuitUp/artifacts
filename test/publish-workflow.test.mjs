// The publish workflow and the hosts (issue #2). It used to send a `repository_dispatch` to each host
// with HOSTS_DISPATCH_TOKEN, which was never set. Nothing listens for it any more: the host's update
// workflow was removed on 2026-10-15 (its org could no longer start Actions jobs), so a token would
// only deliver an event no one handles. A release reaches a host only through
// `npm run update-artifacts -- <version>` run in it from the machine that cut the release, so the
// workflow sends nothing, needs no secret, and says that step plainly, never naming the hosts (this
// repo is public and its run logs are too).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const yml = readFileSync(join(import.meta.dirname, '..', '.github', 'workflows', 'publish.yml'), 'utf8')

describe('publish workflow: the hosts', () => {
  it('never tells the release it will reach the hosts on a scheduled check', () => {
    expect(yml).not.toMatch(/scheduled check instead|will update on its scheduled check/)
  })
  it('sends no dispatch and needs no dispatch secret, since no host listens for one', () => {
    expect(yml).not.toMatch(/HOSTS_DISPATCH_TOKEN/)
    expect(yml).not.toMatch(/\/dispatches/)
    expect(yml).not.toMatch(/CONSUMING_HOSTS \}\}|vars\.CONSUMING_HOSTS/)
  })
  it('ends a real publish by naming the step that does reach the hosts, with the version', () => {
    const at = yml.indexOf('- name: Update the hosts from the release machine')
    expect(at).toBeGreaterThan(yml.indexOf('- name: Publish'))
    const step = yml.slice(at, yml.indexOf('- name:', at + 10))
    expect(step).toMatch(/if: github\.event_name == 'push' \|\| inputs\.dry_run == false/)
    expect(step).toMatch(/npm run update-artifacts -- \$PKG/)
    expect(step).toMatch(/gh variable get CONSUMING_HOSTS/)
  })
})
