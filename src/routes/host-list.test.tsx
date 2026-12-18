// Who may make a reader link (supersuit-dev#6557): the pass proves who is asking, and the host's own
// list says whether they may, on every mint. Run through the real route table.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { createArtifactRoutes } from './artifacts.js'
import { memoryArtifactStore, testConfig } from './test-config.js'
import { memoryRecipientsStore, LEGACY_KEY } from '../artifacts/recipients-store.js'
import { mintPublisherPass } from '../artifacts/publisher.js'
import type { ArtifactRoutesConfig } from './artifacts.js'

const OWN = 'own-hub-secret', HOST = 'artifacts.example.com', ID = 'abcd2345'
const later = () => Math.floor(Date.now() / 1000) + 3600
const passFor = (who: string, { secret = OWN, host = HOST, exp = later() } = {}) => mintPublisherPass(secret, { uid: `uid-${who}`, email: `${who}@example.com`, name: null, host }, exp)
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
afterEach(() => warn.mockClear())

function hub(over: Partial<ArtifactRoutesConfig> = {}) {
  const recipients = over.recipients ?? memoryRecipientsStore()
  const routes = createArtifactRoutes(testConfig({
    store: memoryArtifactStore([{ id: ID, links: 'per-reader' }]), recipients, recipientSecret: () => 's'.repeat(40),
    ownerEmail: 'Owner@example.com', admins: ['helper@example.com'], ownPassSecret: () => OWN, ...over,
  }))
  const call = (bearer: string, body?: unknown) => routes.RECIPIENTS(
    new NextRequest(`https://${HOST}/api/artifacts/${ID}/recipients`, { method: body ? 'POST' : 'GET', ...(body ? { body: JSON.stringify(body) } : {}), headers: { authorization: `Bearer ${bearer}` } }),
    { params: Promise.resolve({ id: ID }) })
  return { recipients, routes, call, mint: (bearer: string) => call(bearer, { add: [{ label: 'Reader A' }] }) }
}
const links = async (r: ReturnType<typeof hub>['recipients']) => Object.values((await r.get(ID))?.recipients ?? {})

describe('a personal hub and its own list', () => {
  it('its owner, and anyone the owner added, make a link on their sign-in, recorded by account id and never by email', async () => {
    const h = hub()
    for (const who of ['owner', 'helper']) expect((await h.mint(passFor(who))).status).toBe(200)
    const made = await links(h.recipients)
    expect(made.map((r) => r.mintedBy).sort()).toEqual(['uid-helper', 'uid-owner'])
    expect(JSON.stringify(made)).not.toContain('@')
    const listed = await (await h.call(passFor('owner'))).json()
    expect(listed.recipients.map((r: { mintedBy: string }) => r.mintedBy).sort()).toEqual(['uid-helper', 'uid-owner'])
  })
  it('a signed-in person who is not on the list is refused, nothing is made, and the attempt is kept', async () => {
    const h = hub()
    const res = await h.mint(passFor('stranger'))
    expect(res.status).toBe(403)
    expect((await res.json()).error).toMatch(/not on this hub's list/)
    expect(await links(h.recipients)).toEqual([])
    expect(await h.recipients.refusals!(ID)).toEqual([{ artifactId: ID, by: 'uid-stranger', reason: 'not-on-the-list', at: expect.any(String) }])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0])).not.toMatch(/p1\.|@/)
  })
  it('someone taken off the list is refused on their next mint, with the same pass still inside its hour', async () => {
    const pass = passFor('helper'), recipients = memoryRecipientsStore()
    expect((await hub({ recipients }).mint(pass)).status).toBe(200)
    expect((await hub({ recipients, admins: [] }).mint(pass)).status).toBe(403)
    expect(await links(recipients)).toHaveLength(1)
  })
  it('a refusal the store cannot keep is still a refusal', async () => {
    const recipients = { ...memoryRecipientsStore(), recordRefusal: async () => { throw new Error('down') } }
    const h = hub({ recipients })
    expect((await h.mint(passFor('stranger'))).status).toBe(403)
    expect(await links(recipients)).toEqual([])
    expect(warn).toHaveBeenCalledTimes(1)
  })
  it('a pass for another hub, signed with another secret, expired or altered is refused, and so is every pass with no secret set', async () => {
    const h = hub(), good = passFor('owner')
    for (const bad of [passFor('owner', { host: 'other.example.com' }), passFor('owner', { secret: 'x' }), passFor('owner', { exp: 1 }), good.slice(0, -1) + (good.endsWith('0') ? '1' : '0'), ''])
      expect((await h.mint(bad)).status).toBe(401)
    for (const ownPassSecret of [undefined, () => undefined, () => '']) expect((await hub({ ownPassSecret }).mint(good)).status).toBe(401)
    expect(await links(h.recipients)).toEqual([])
  })
  it('the list holds on every other route that takes the key', async () => {
    const { routes } = hub({ store: memoryArtifactStore([{ id: ID }]) })
    const read = (who: string) => routes.GET(new NextRequest(`https://${HOST}/api/artifacts/${ID}`, { headers: { authorization: `Bearer ${passFor(who)}` } }), { params: Promise.resolve({ id: ID }) })
    expect((await read('owner')).status).toBe(200)
    expect((await read('stranger')).status).toBe(401)
    const feed = (who: string) => routes.COMMENTS_FEED(new NextRequest(`https://${HOST}/api/comments?since=2026-12-01T00:00:00Z`, { headers: { authorization: `Bearer ${passFor(who)}` } }))
    expect((await feed('stranger')).status).toBe(401)
    expect((await feed('owner')).status).not.toBe(401)
  })
  it('the publish key keeps working beside the pass, and its links say so', async () => {
    const h = hub()
    expect((await h.mint('test-key')).status).toBe(200)
    expect((await links(h.recipients)).map((r) => r.mintedBy)).toEqual([LEGACY_KEY])
  })
})

describe('a company hub that asks its list elsewhere', () => {
  const company = (checkMinter?: ArtifactRoutesConfig['checkMinter']) => hub({ ownPassSecret: undefined, ownerEmail: undefined, admins: [], publisherSecret: () => 'company', publisherHost: HOST, checkMinter })
  const pass = () => passFor('founder', { secret: 'company' })
  it('asks on every mint and records the account the list names', async () => {
    const asked: string[] = []
    const h = company(async (p) => { asked.push(p); return { allowed: true, uid: 'canonical' } })
    const p = pass()
    await h.mint(p); await h.mint(p)
    expect(asked).toEqual([p, p])
    expect((await links(h.recipients)).map((r) => r.mintedBy)).toEqual(['canonical', 'canonical'])
  })
  it('someone removed is refused on the next mint: 403, nothing made, the attempt kept', async () => {
    let on = true
    const h = company(async () => (on ? { allowed: true, uid: 'u' } : { allowed: false, reason: 'not-on-the-list' }))
    const p = pass()
    expect((await h.mint(p)).status).toBe(200)
    on = false
    expect((await h.mint(p)).status).toBe(403)
    expect(await links(h.recipients)).toHaveLength(1)
    expect((await h.recipients.refusals!(ID)).map((r) => [r.by, r.reason])).toEqual([['uid-founder', 'not-on-the-list']])
  })
  it('a pass the list will not take is a 401, and a list that cannot be reached is a 503; neither makes a link', async () => {
    const bad = company(async () => ({ allowed: false, reason: 'bad-pass', status: 401 }))
    expect((await bad.mint(pass())).status).toBe(401)
    const down = company(async () => { throw new Error('timeout') })
    expect((await down.mint(pass())).status).toBe(503)
    for (const h of [bad, down]) { expect(await links(h.recipients)).toEqual([]); expect(await h.recipients.refusals!(ID)).toHaveLength(1) }
  })
  it('the key never asks the list, and a host with no list to ask takes a pass as it did before', async () => {
    const h = company(async () => { throw new Error('asked') })
    expect((await h.mint('test-key')).status).toBe(200)
    const old = company()
    expect((await old.mint(pass())).status).toBe(200)
    expect((await links(old.recipients)).map((r) => r.mintedBy)).toEqual(['uid-founder'])
  })
})
