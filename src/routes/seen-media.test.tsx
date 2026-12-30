// A private film's address works for an hour. A page that has been open for longer asks for a new one,
// as the reader it was sent to, and that is neither a visit nor a play.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { createRecipientsRoutes } from './recipients-routes.js'
import { memoryRecipientsStore } from '../artifacts/recipients-store.js'
import { mintRenderToken, ridSig } from '../artifacts/recipients.js'
import { GRANT_COOKIE, mintGrant } from '../artifacts/reader.js'
import { memoryArtifactStore } from './test-config.js'

const S = 's'.repeat(40), R = 'r'.repeat(40), ID = 'abcd2345'
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const markdown = [
  'It [works][^how].', '', '<!-- ![An old cut](private:old.0123abcd.mp4) -->', '',
  'We keep private:said.0123abcd.mp4 in a drawer.', '',
  '[^how]:', '    ![sound: A film](private:film.0123abcd.mp4 "poster: private:film.0123abcd.jpg captions: private:film.0123abcd.vtt")',
].join('\n')

async function setup(page: Record<string, unknown> = {}, assets: unknown = { privateUrl: async (id: string, s: string) => `https://signed.example.com/${id}/${s}?sig=${Date.now()}` }) {
  const recipients = memoryRecipientsStore()
  const [ana, owner] = await recipients.add(ID, [{ label: 'Ana' }, { label: 'Owner', owner: true }])
  const routes = createRecipientsRoutes({ store: memoryArtifactStore([{ id: ID, links: 'per-reader', privateMedia: true, markdown, ...page } as never]), recipients, recipientSecret: () => S, publishKey: () => 'k', pageUrl: (id) => `https://artifacts.example.com/${id}`, authed: () => false, assets: assets as never, readerSecret: () => R, isAdmin: (r) => r?.email === 'owner@example.com', siteUrl: 'https://artifacts.example.com' })
  const post = (body: Record<string, unknown>, ua = SAFARI, headers: Record<string, string> = {}) =>
    routes.SEEN(new NextRequest(`https://artifacts.example.com/api/artifacts/${ID}/seen`, { method: 'POST', body: JSON.stringify(body), headers: { 'user-agent': ua, 'content-type': 'application/json', ...headers } }), { params: Promise.resolve({ id: ID }) })
  const as = (rid: string) => ({ rid, sig: ridSig(S, ID, rid) })
  /** A visit that has counted, and what it asks with. */
  const visit = async (rid: string) => {
    const r = await post({ ...as(rid), event: 'view', token: mintRenderToken(S, ID, rid), session: 's1', device: 'd1' })
    const { beat } = await r.json() as { beat: string }
    return { ...as(rid), event: 'media', session: 's1', beat, media: 'film.0123abcd.mp4' }
  }
  return { recipients, ana, owner, post, as, visit }
}
afterEach(() => vi.useRealTimers())

describe('a fresh address for a film', () => {
  it('is given to a reader\'s live link and beat, hours after the page was opened, and counts as nothing', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { recipients, ana, post, visit } = await setup()
    const ask = await visit(ana.rid)
    const before = JSON.stringify(await recipients.views(ID))
    vi.setSystemTime(Date.now() + 30 * 3_600_000)
    const res = await post(ask)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ url: `https://signed.example.com/${ID}/film.0123abcd.mp4?sig=${Date.now()}` })
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(JSON.stringify(await recipients.views(ID))).toBe(before)
  })
  it('is given for the picture of a web page behind a claim, in a quotation too', async () => {
    for (const lead of ['    ', '    > ']) {
      const md = ['It [works][^how].', '', '[^how]:', ...['```page', 'caption: Numbers', 'live: no', 'picture: private:numbers.0123abcd.webp', '```'].map((l) => lead + l)].join('\n')
      const { ana, post, visit } = await setup({ markdown: md })
      const res = await post({ ...await visit(ana.rid), media: 'numbers.0123abcd.webp' })
      expect([lead, res.status]).toEqual([lead, 200])
    }
  })
  it('is refused for a name the page does not carry, a hidden comment\'s and a sentence\'s too', async () => {
    const { ana, post, visit } = await setup()
    const ask = await visit(ana.rid)
    for (const media of ['other.0123abcd.mp4', 'old.0123abcd.mp4', 'said.0123abcd.mp4', '../film.0123abcd.mp4', '', undefined, 7])
      expect((await post({ ...ask, media })).status).toBe(400)
  })
  it('is refused without the beat of that visit, and with a signature that is not the link\'s', async () => {
    const { ana, post, visit } = await setup()
    const ask = await visit(ana.rid)
    for (const wrong of [{ beat: undefined }, { beat: '1'.repeat(16) }, { session: 's2' }, { sig: '0'.repeat(16) }]) expect((await post({ ...ask, ...wrong })).status).toBe(403)
  })
  it('is gone with the link: revoked, past its date, or passed on by someone whose own link is revoked', async () => {
    const { recipients, ana, post, visit } = await setup()
    const ask = await visit(ana.rid)
    const [ben] = await recipients.add(ID, [{ label: 'Ben', parent: ana.rid } as never])
    const forwarded = await visit(ben.rid)
    expect((await post(forwarded)).status).toBe(200)
    await recipients.revoke(ID, [ana.rid])
    expect((await post(ask)).status).toBe(410)
    expect((await post(forwarded)).status).toBe(410)
    const late = await setup()
    const asked = await late.visit(late.ana.rid)
    await late.recipients.setExpiry(ID, '2026-01-01T00:00:00.000Z')
    expect((await late.post(asked)).status).toBe(410)
  })
  it('is given to the owner\'s link, which has no beat', async () => {
    const { recipients, owner, post, as } = await setup()
    const res = await post({ ...as(owner.rid), event: 'media', media: 'film.0123abcd.mp4' })
    expect(res.status).toBe(200)
    expect(await recipients.views(ID)).toEqual([])
  })
  it('is never given to a preview\'s fetcher', async () => {
    const { ana, post, visit } = await setup()
    const res = await post(await visit(ana.rid), 'WhatsApp/2.23.20.0')
    expect([res.status, await res.text()]).toEqual([204, ''])
  })
  it('is refused on a page that keeps nothing private, and where the host keeps no private store', async () => {
    const open = await setup({ privateMedia: undefined })
    expect((await open.post(await open.visit(open.ana.rid))).status).toBe(400)
    const none = await setup({}, { put: async () => '' })
    expect((await none.post(await none.visit(none.ana.rid))).status).toBe(501)
  })
  describe('with no link', () => {
    const ask = { event: 'media', media: 'film.0123abcd.mp4' }
    const signedIn = (email: string, more: Record<string, string> = {}) => ({ cookie: `${GRANT_COOKIE}=${mintGrant(R, { uid: 'u1', email, name: 'Ana' })}`, origin: 'https://artifacts.example.com', 'sec-fetch-site': 'same-origin', ...more })
    it('is given to the owner or an admin signed in, and records nothing', async () => {
      const { recipients, post } = await setup()
      const write = vi.spyOn(recipients, 'recordView')
      const res = await post(ask, SAFARI, signedIn('owner@example.com'))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ url: expect.stringContaining('/film.0123abcd.mp4?sig=') })
      expect(write).not.toHaveBeenCalled()
      expect(await recipients.views(ID)).toEqual([])
    })
    it('is refused to anybody else, and to them from another site', async () => {
      const { ana, post, as } = await setup()
      expect((await post(ask)).status).toBe(401)
      expect((await post(ask, SAFARI, signedIn('ben@example.com'))).status).toBe(403)
      expect((await post(ask, SAFARI, signedIn('owner@example.com', { origin: 'https://evil.example' }))).status).toBe(403)
      expect((await post(ask, SAFARI, signedIn('owner@example.com', { 'sec-fetch-site': 'cross-site' }))).status).toBe(403)
      // A link that is sent is the one that is judged, whoever is signed in.
      expect((await post({ ...ask, ...as(ana.rid), sig: '0'.repeat(16) }, SAFARI, signedIn('owner@example.com'))).status).toBe(403)
      expect((await post({ ...ask, rid: '' }, SAFARI, signedIn('owner@example.com'))).status).toBe(400)
    })
    it('is refused to the owner too for a name the page does not carry', async () => {
      const { post } = await setup()
      for (const media of ['other.0123abcd.mp4', 'old.0123abcd.mp4', undefined]) expect((await post({ ...ask, media }, SAFARI, signedIn('owner@example.com'))).status).toBe(400)
      const open = await setup({ privateMedia: undefined })
      expect((await open.post(ask, SAFARI, signedIn('owner@example.com'))).status).toBe(400)
    })
  })
})
