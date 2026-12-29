import { createHmac } from 'node:crypto'
import { describe, it, expect, vi } from 'vitest'
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) },
}))
import { renderToStaticMarkup } from 'react-dom/server'
import { perReaderGate, withPrivateUrls, UNAVAILABLE, NO_LINK } from './per-reader.js'
import { memoryRecipientsStore } from '../artifacts/recipients-store.js'
import { ridSig } from '../artifacts/recipients.js'
import { createArtifactRoutes } from './artifacts.js'
import { testConfig, memoryArtifactStore } from './test-config.js'
import { GRANT_COOKIE, mintGrant } from '../artifacts/reader.js'
import { NextRequest } from 'next/server'
import { ridCookieName } from '../artifacts/recipients.js'

const S = 's'.repeat(40)
async function seeded() {
  const recipients = memoryRecipientsStore()
  const [ada, bea] = await recipients.add('abcd2345', [{ label: 'Reader A', note: 'You were there.' }, { label: 'Reader B' }])
  return { recipients, ada, bea, link: (rid: string) => `${rid}.${ridSig(S, 'abcd2345', rid)}` }
}

describe('perReaderGate', () => {
  it('opens for a valid link, and for the cookie that link set', async () => {
    const { recipients, ada, link } = await seeded()
    const a = await perReaderGate({ id: 'abcd2345', param: link(ada.rid), cookie: undefined, secret: S, recipients })
    expect(a).toMatchObject({ state: 'open', label: 'Reader A', note: 'You were there.', fromLink: true })
    const b = await perReaderGate({ id: 'abcd2345', param: undefined, cookie: link(ada.rid), secret: S, recipients })
    expect(b).toMatchObject({ state: 'open', fromLink: false })
  })
  it('is shut with no link, a forged link, a revoked rid, an expired page, or no secret', async () => {
    const { recipients, ada, bea, link } = await seeded()
    expect(await perReaderGate({ id: 'abcd2345', param: undefined, cookie: undefined, secret: S, recipients })).toEqual({ state: 'shut', why: 'no-link' })
    expect(await perReaderGate({ id: 'abcd2345', param: `${ada.rid}.0000000000000000`, cookie: undefined, secret: S, recipients })).toEqual({ state: 'shut', why: 'no-link' })
    await recipients.revoke('abcd2345', [ada.rid])
    expect(await perReaderGate({ id: 'abcd2345', param: link(ada.rid), cookie: undefined, secret: S, recipients })).toEqual({ state: 'shut', why: 'revoked' })
    expect((await perReaderGate({ id: 'abcd2345', param: link(bea.rid), cookie: undefined, secret: S, recipients })).state).toBe('open')
    await recipients.setExpiry('abcd2345', '2026-01-01T00:00:00.000Z')
    expect(await perReaderGate({ id: 'abcd2345', param: link(bea.rid), cookie: undefined, secret: S, recipients, now: Date.parse('2026-02-01') })).toEqual({ state: 'shut', why: 'expired' })
    expect(await perReaderGate({ id: 'abcd2345', param: link(bea.rid), cookie: undefined, secret: undefined, recipients })).toEqual({ state: 'shut', why: 'closed' })
  })
  it('never treats an empty secret as valid, even for a link signed with the empty string', async () => {
    const { recipients, ada } = await seeded()
    const forged = `${ada.rid}.${createHmac('sha256', '').update(`abcd2345\n${ada.rid}`).digest('hex').slice(0, 16)}`
    expect(await perReaderGate({ id: 'abcd2345', param: forged, cookie: undefined, secret: '', recipients })).toEqual({ state: 'shut', why: 'closed' })
  })
})

describe('fail-closed edges', () => {
  it('a malformed expireAt is expired, not unlimited', async () => {
    const { recipients, bea, link } = await seeded()
    await recipients.setExpiry('abcd2345', 'not-a-date')
    expect(await perReaderGate({ id: 'abcd2345', param: link(bea.rid), cookie: undefined, secret: S, recipients })).toEqual({ state: 'shut', why: 'expired' })
  })
  it('a revoked rid held only in the cookie is refused', async () => {
    const { recipients, ada, link } = await seeded()
    await recipients.revoke('abcd2345', [ada.rid])
    expect(await perReaderGate({ id: 'abcd2345', param: undefined, cookie: link(ada.rid), secret: S, recipients })).toEqual({ state: 'shut', why: 'revoked' })
  })
})

describe('withPrivateUrls', () => {
  it('rewrites only private: refs, through the signer', async () => {
    const md = '![sound: River](private:river-1234abcd.mp4)\n\n![Cover](https://cdn.example.com/c.jpg)'
    const out = await withPrivateUrls(md, 'abcd2345', async (_id, s) => `https://signed.example.com/${s}?sig=1`)
    expect(out).toContain('](https://signed.example.com/river-1234abcd.mp4?sig=1)')
    expect(out).toContain('](https://cdn.example.com/c.jpg)')
  })
  // 2026-12-15: a video with a preview image is written `![sound: x](private:v.mp4 "poster: private:v.jpg")`
  // by the publisher. The ref was matched only when `)` followed it, so the title left the video unsigned:
  // it drew as a broken image with no src, and its poster stayed `private:` too.
  it('signs a video whose image title carries a private poster, and the poster too', async () => {
    const md = '![sound: Film](private:film-1234abcd.mp4 "poster: private:film-1234abcd.poster.jpg")'
    const out = await withPrivateUrls(md, 'abcd2345', async (_id, s) => `https://signed.example.com/${s}?sig=1`)
    expect(out).toBe('![sound: Film](https://signed.example.com/film-1234abcd.mp4?sig=1 "poster: https://signed.example.com/film-1234abcd.poster.jpg?sig=1")')
  })
  it('signs the captions in a film\'s title, before or after the poster', async () => {
    const sign = async (_id: string, s: string) => `https://signed.example.com/${s}?sig=1`
    for (const [a, b] of [['poster: private:f.jpg', 'captions: private:f.vtt'], ['captions: private:f.vtt', 'poster: private:f.jpg']]) {
      const out = await withPrivateUrls(`![sound: Film](private:f.mp4 "${a} ${b}")`, 'abcd2345', sign)
      expect(out).toContain('captions: https://signed.example.com/f.vtt?sig=1')
      expect(out).toContain('poster: https://signed.example.com/f.jpg?sig=1')
      expect(out).not.toContain('private:')
    }
    expect(await withPrivateUrls('![Film](private:f.mp4 "Captions: private:f.vtt")', 'abcd2345', sign)).not.toContain('private:')
  })
  it('signs the picture of a page block, and leaves the same words in a sentence', async () => {
    const block = '```page\nurl: https://example.com/\ncaption: The site\npicture: private:x.webp\n```'
    const out = await withPrivateUrls(`Write picture: private:x.webp yourself.\n\n[^a]:\n    ${block.replaceAll('\n', '\n    ')}\n\n${block}`, 'abcd2345', async (_id, s) => `https://signed.example.com/${s}?sig=1`)
    expect(out.match(/picture: https:\/\/signed\.example\.com\/x\.webp\?sig=1$/gm)).toHaveLength(2)
    expect(out).toContain('Write picture: private:x.webp yourself.')
  })
  it('says which file each address it signed is', async () => {
    const signed = new Map<string, string>()
    await withPrivateUrls('![Film](private:f.mp4 "captions: private:f.vtt")', 'abcd2345', async (_id, s) => `https://signed.example.com/${s}?sig=1`, signed)
    expect([...signed]).toEqual([['https://signed.example.com/f.mp4?sig=1', 'abcd2345/f.mp4'], ['https://signed.example.com/f.vtt?sig=1', 'abcd2345/f.vtt']])
  })
  it('without a signer a private ref renders as nothing playable', async () => {
    expect(await withPrivateUrls('![x](private:a-1234abcd.mp4)', 'abcd2345', undefined)).not.toContain('private:')
  })
})

describe('the page', () => {
  const page = { id: 'abcd2345', title: 'At the river', summary: 'Why I sent it.', links: 'per-reader' as const, privateMedia: true as const, markdown: '![sound: River](private:river-1234abcd.mp4)' }
  const props = (r?: string) => ({ params: Promise.resolve({ id: 'abcd2345' }), searchParams: Promise.resolve(r ? { r } : {}) })
  const routes = (recipients: unknown, over = {}) => createArtifactRoutes(testConfig({
    store: memoryArtifactStore([page]), recipients: recipients as never, recipientSecret: () => S,
    assets: { put: async () => '', privateUrl: async (_i: string, s: string) => `https://signed.example.com/${s}` } as never, ...over,
  }))
  it('a reader with a feedback window sees whose draft it is, the context line and the time left', async () => {
    const { recipients, link } = await seeded()
    const [cy] = await recipients.add('abcd2345', [{ label: 'Reader C', note: 'Is the ending earned?', closesAt: new Date(Date.now() + 3 * 86_400_000 + 60_000).toISOString() }])
    const html = renderToStaticMarkup(await routes(recipients, { owner: 'Robin Vale' }).Page(props(link(cy.rid))))
    expect(html).toContain('data-feedback-window')
    expect(html).toContain('A draft from Robin Vale, for Reader C')
    expect(html).toContain('Is the ending earned?')
    expect(html).toContain('Feedback is open: 3 days left.')
    expect(html).not.toContain('For Reader C:')
  })
  it('a revoked reader sees only that it is no longer available, and no media', async () => {
    const { recipients, ada, link } = await seeded()
    await recipients.revoke('abcd2345', [ada.rid])
    const html = renderToStaticMarkup(await routes(recipients).Page(props(link(ada.rid))))
    expect(html).toContain(UNAVAILABLE)
    expect(html).not.toContain('signed.example.com')
  })
  it('a valid reader sees their own note and the signed video, and never another reader\'s note', async () => {
    const { recipients, ada, bea, link } = await seeded()
    const r = routes(recipients)
    const adaHtml = renderToStaticMarkup(await r.Page(props(link(ada.rid))))
    expect(adaHtml).toContain('For Reader A: You were there.')
    expect(adaHtml).toContain('https://signed.example.com/river-1234abcd.mp4')
    const beaHtml = renderToStaticMarkup(await r.Page(props(link(bea.rid))))
    expect(beaHtml).not.toContain('You were there.')
    expect(beaHtml).not.toContain(ada.rid)
  })
  // supersuit-artifacts#30: the page was shut, and its recording, which says every word of it, was a public file.
  it('the recording of a private page is signed for a reader who is let in, and for nobody else', async () => {
    const { recipients, ada, link } = await seeded()
    const get = vi.fn(async () => new Response(JSON.stringify({ words: [{ w: 'At', s: 0, e: 1 }] })))
    vi.stubGlobal('fetch', get)
    try {
      const voiced = { ...page, markdown: 'At the river.', narration: 'private:narration-1.1234abcd.mp3', timings: 'private:narration-1.1234abcd.json' }
      const over = { store: memoryArtifactStore([voiced]) }
      const html = renderToStaticMarkup(await routes(recipients, over).Page(props(link(ada.rid))))
      expect(html).toContain('https://signed.example.com/narration-1.1234abcd.mp3')
      expect(html).not.toContain('private:narration')
      expect(get.mock.calls.flat()[0]).toBe('https://signed.example.com/narration-1.1234abcd.json')
      const shut = renderToStaticMarkup(await routes(recipients, over).Page(props()))
      const fetcher = renderToStaticMarkup(await routes(recipients, { ...over, readHeader: async () => 'WhatsApp/2.0' }).Page(props(link(ada.rid))))
      for (const out of [shut, fetcher]) expect(out).not.toContain('narration-1')
    } finally { vi.unstubAllGlobals() }
  })
  // A signed URL is minted on a real render that passed the gate, once per render, and never for
  // a reader the gate shut: a revoked or expired link costs the bucket nothing and leaks nothing.
  it('mints a fresh signed URL on every passing render, and none for a revoked or expired link', async () => {
    const { recipients, ada, bea, link } = await seeded()
    const signer = vi.fn(async (_i: string, s: string) => `https://signed.example.com/${s}`)
    const r = routes(recipients, { assets: { put: async () => '', privateUrl: signer } as never })
    await r.Page(props(link(ada.rid)))
    await r.Page(props(link(ada.rid)))
    expect(signer).toHaveBeenCalledTimes(2)
    signer.mockClear()
    await recipients.revoke('abcd2345', [ada.rid])
    expect(renderToStaticMarkup(await r.Page(props(link(ada.rid))))).toContain(UNAVAILABLE)
    expect(signer).not.toHaveBeenCalled()
    await recipients.setExpiry('abcd2345', '2026-01-01T00:00:00.000Z')
    expect(renderToStaticMarkup(await r.Page(props(link(bea.rid))))).toContain(UNAVAILABLE)
    expect(signer).not.toHaveBeenCalled()
  })
  it('no link, or no store, or no secret: shut to everyone', async () => {
    const { recipients, link, ada } = await seeded()
    expect(renderToStaticMarkup(await routes(recipients).Page(props()))).toContain(NO_LINK)
    expect(renderToStaticMarkup(await routes(undefined).Page(props(link(ada.rid))))).toContain(UNAVAILABLE)
    expect(renderToStaticMarkup(await routes(recipients, { recipientSecret: () => '' }).Page(props(link(ada.rid))))).toContain(UNAVAILABLE)
    expect(renderToStaticMarkup(await routes(recipients).Page(props(link(ada.rid))))).not.toContain(UNAVAILABLE)
  })
  // supersuit-dev#2834: Messages builds a link's preview card from og:url, so a per-reader page
  // whose og:url was the bare address turned a reader's ?r= link into the sign-in door on retry.
  it('keeps a valid reader link in og:url and canonical, and never echoes an invalid one', async () => {
    const { recipients, ada, bea, link } = await seeded()
    const r = routes(recipients)
    const meta = async (q?: string) => {
      const m = await r.generateMetadata(props(q))
      return { og: (m.openGraph as { url?: string }).url, canonical: m.alternates?.canonical }
    }
    const good = link(ada.rid)
    expect(await meta(good)).toEqual({ og: `https://artifacts.example.com/abcd2345?r=${good}`, canonical: `/abcd2345?r=${good}` })
    // No link, a forged link, junk and a revoked link all unfurl as the bare page, as before.
    for (const q of [undefined, `${ada.rid}.0000000000000000`, '<script>', `${good}.extra`]) {
      expect(await meta(q)).toEqual({ og: 'https://artifacts.example.com/abcd2345', canonical: '/abcd2345' })
    }
    await recipients.revoke('abcd2345', [ada.rid])
    expect(await meta(good)).toEqual({ og: 'https://artifacts.example.com/abcd2345', canonical: '/abcd2345' })
    expect((await meta(link(bea.rid))).og).toBe(`https://artifacts.example.com/abcd2345?r=${link(bea.rid)}`)
    // An open page never carries ?r=, even with a link that would verify on a per-reader page.
    const open = createArtifactRoutes(testConfig({ store: memoryArtifactStore([{ ...page, links: undefined }]), recipients: recipients as never, recipientSecret: () => S }))
    expect(((await open.generateMetadata(props(link(bea.rid)))).openGraph as { url?: string }).url).toBe('https://artifacts.example.com/abcd2345')
  })
  it('the owner signed in gets through without a link, with media but no reader note', async () => {
    const { recipients } = await seeded()
    const RS = 'rs'
    const owner = { uid: 'u1', email: 'robin@example.com', name: 'Robin', member: true }
    const r = routes(recipients, {
      readerSecret: () => RS, ownerEmail: 'robin@example.com',
      readCookie: async (n: string) => (n === GRANT_COOKIE ? mintGrant(RS, owner) : undefined),
    })
    const html = renderToStaticMarkup(await r.Page(props()))
    expect(html).not.toContain(NO_LINK)
    expect(html).toContain('https://signed.example.com/river-1234abcd.mp4')
    expect(html).not.toContain('You were there.')
  })
})

describe('owner bypass and settings', () => {
  const page = { id: 'abcd2345', title: 'T', summary: 'S', links: 'per-reader' as const, markdown: 'x' }
  const RS = 'rs'
  const cfg = (who: { uid: string; email: string; name: string; member: boolean } | null, recipients: unknown, over = {}) => testConfig({
    store: { ...memoryArtifactStore([page]), setSettings: async () => null, setAccess: async () => {} } as never,
    recipients: recipients as never, recipientSecret: () => S, readerSecret: () => RS, ownerEmail: 'robin@example.com', admins: ['casey@example.com'],
    readCookie: async (n: string) => (who && n === GRANT_COOKIE ? mintGrant(RS, who) : undefined), ...over,
  })
  const props = { params: Promise.resolve({ id: 'abcd2345' }), searchParams: Promise.resolve({}) }
  it('a signed-in reader who is neither owner nor admin does not get the bypass', async () => {
    const { recipients } = await seeded()
    const dana = { uid: 'u3', email: 'dana@example.com', name: 'Dana', member: true }
    expect(renderToStaticMarkup(await createArtifactRoutes(cfg(dana, recipients)).Page(props))).toContain(NO_LINK)
  })
  // A hub admin opened a per-reader page's bare address signed out and met a door with
  // no way in, though the host lets an admin through once signed in (2026-10-27).
  it('the no-link door offers sign-in to a signed-out visitor, so an owner or admin can get in', async () => {
    const { recipients } = await seeded()
    const html = renderToStaticMarkup(await createArtifactRoutes(cfg(null, recipients, { signInOrigin: 'https://signin.example.com' })).Page(props))
    expect(html).toContain(NO_LINK)
    expect(html).toContain('data-per-reader-sign-in')
    expect(html).toContain('https://signin.example.com')
  })
  it('a signed-in reader who is not owner or admin is not offered sign-in again', async () => {
    const { recipients } = await seeded()
    const dana = { uid: 'u3', email: 'dana@example.com', name: 'Dana', member: true }
    const html = renderToStaticMarkup(await createArtifactRoutes(cfg(dana, recipients, { signInOrigin: 'https://signin.example.com' })).Page(props))
    expect(html).toContain(NO_LINK)
    expect(html).not.toContain('data-per-reader-sign-in')
  })
  // The operator, 2026-11-08, on the old one-line door ("This page opens from the link it was sent with."):
  // "I should be able to log in if I believe that I should have access, or there should be some
  // kind of notification that you don't have permission." The door says what kind of page this is,
  // what to do, and who the visitor is signed in as.
  it('the no-link door says the page was shared with specific people and what to do', async () => {
    const { recipients } = await seeded()
    const html = renderToStaticMarkup(await createArtifactRoutes(cfg(null, recipients, { signInOrigin: 'https://signin.example.com' })).Page(props))
    expect(NO_LINK).toBe('This page was shared with specific people.')
    expect(html).toContain('own link')
    expect(html).toContain('ask the person who sent it')
    expect(html).toContain('Think you should have access?')
    expect(html).not.toContain('opens from the link it was sent with')
  })
  it('a signed-in reader who was not sent the page is told which account, offered another, and the attempt is recorded', async () => {
    const { recipients } = await seeded()
    const dana = { uid: 'u3', email: 'dana@example.com', name: 'Dana', member: true }
    const flag = vi.fn(async () => {})
    const readers = { flag } as never
    const html = renderToStaticMarkup(await createArtifactRoutes(cfg(dana, recipients, { signInOrigin: 'https://signin.example.com', readers })).Page(props))
    expect(html).toContain('dana@example.com')
    expect(html).toContain('was not shared with that account')
    expect(html).toContain('Use a different account')
    expect(html).toContain('/api/reader/leave?to=')
    expect(html).toContain('This attempt was recorded')
    expect(flag).toHaveBeenCalledWith(expect.objectContaining({ artifactId: 'abcd2345', kind: 'refused', reader: expect.objectContaining({ email: 'dana@example.com' }) }))
  })
  it('with no reader store, the door makes no claim that the attempt was recorded', async () => {
    const { recipients } = await seeded()
    const dana = { uid: 'u3', email: 'dana@example.com', name: 'Dana', member: true }
    const html = renderToStaticMarkup(await createArtifactRoutes(cfg(dana, recipients, { readers: undefined })).Page(props))
    expect(html).toContain('was not shared with that account')
    expect(html).not.toContain('This attempt was recorded')
  })
  it('a revoked or expired link says to ask for a new one', async () => {
    const { recipients, ada, link } = await seeded()
    await recipients.revoke('abcd2345', [ada.rid])
    const html = renderToStaticMarkup(await createArtifactRoutes(cfg(null, recipients)).Page({ ...props, searchParams: Promise.resolve({ r: link(ada.rid) }) }))
    expect(html).toContain(UNAVAILABLE)
    expect(html).toContain('ask the person who sent it for a new link')
  })
  it('a revoked rid opened by cookie only is refused on the page', async () => {
    const { recipients, ada, link } = await seeded()
    await recipients.revoke('abcd2345', [ada.rid])
    const r = createArtifactRoutes(cfg(null, recipients, { readCookie: async (n: string) => (n === ridCookieName('abcd2345') ? link(ada.rid) : undefined) }))
    expect(renderToStaticMarkup(await r.Page(props))).toContain(UNAVAILABLE)
  })
  it('settings refuses an access or password change on a per-reader page, in words', async () => {
    const { recipients } = await seeded()
    const owner = { uid: 'u1', email: 'robin@example.com', name: 'Robin', member: true }
    const site = 'https://artifacts.example.com'
    for (const body of [{ access: 'freedom' }, { password: 'on' }]) {
      const res = await createArtifactRoutes(cfg(owner, recipients, { readers: {} as never })).SETTINGS(
        new NextRequest(`${site}/api/artifacts/abcd2345/settings`, { method: 'POST', headers: { 'content-type': 'application/json', origin: site, cookie: `${GRANT_COOKIE}=${mintGrant(RS, owner)}` }, body: JSON.stringify(body) }),
        { params: Promise.resolve({ id: 'abcd2345' }) })
      expect(res.status).toBe(409)
      expect(((await res.json()) as { error: string }).error).toContain('per-reader page opens only from its own links')
    }
  })
  it('the access route refuses an access change on a per-reader page', async () => {
    const { recipients } = await seeded()
    const res = await createArtifactRoutes(cfg(null, recipients, { readers: {} as never })).ACCESS(
      new NextRequest('https://artifacts.example.com/api/artifacts/abcd2345/access', { method: 'POST', headers: { authorization: 'Bearer test-key', 'content-type': 'application/json' }, body: JSON.stringify({ access: 'invite' }) }),
      { params: Promise.resolve({ id: 'abcd2345' }) })
    expect(res.status).toBe(409)
  })
})
