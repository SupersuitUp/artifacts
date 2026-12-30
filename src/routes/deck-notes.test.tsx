// The presenter's notes: who gets them, and that nothing else a host sends out holds them.
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) },
}))
import { NextRequest } from 'next/server'
import { prerender } from 'react-dom/static.edge'
import { createArtifactRoutes, type ArtifactRoutesConfig } from './artifacts.js'
import { memoryArtifactStore, testConfig } from './test-config.js'
import { memoryRecipientsStore } from '../artifacts/recipients-store.js'
import { ridSig } from '../artifacts/recipients.js'
import { GRANT_COOKIE, mintGrant, mintPass, type Reader } from '../artifacts/reader.js'
import type { ReadersStore } from '../artifacts/readers-store.js'
import type { ArtifactRecord } from '../artifacts/store.js'

const ID = 'dckn2345'
const SECRET = 's'.repeat(40)
const markdown = [
  'Words on the cover. <!-- say this slowly -->', '',
  '## What it is {#what}', '<!-- look at Ben here -->', 'It [works][^how] for Ana.', '',
  '## The end', '',
  '[^how]:', '    <!-- source: the handbook, page 4 -->', '    <!-- ask: does it break -->', '    <!-- only when they ask -->', '    ### How', '', '    So.', '',
].join('\n')
const PRIVATE = /say this slowly|look at Ben|only when they ask|handbook/
const rec: Partial<ArtifactRecord> = { id: ID, title: 'A deck', summary: 'Three slides.', format: 'deck', markdown }

const dana: Reader = { uid: 'u2', email: 'dana@example.com', name: 'Dana', member: true }
const casey: Reader = { uid: 'u3', email: 'casey@example.com', name: 'Casey', member: true }
const ana: Reader = { uid: 'u1', email: 'ana@example.com', name: 'Ana', member: false }

type Asked = { over?: Partial<ArtifactRecord>; query?: Record<string, string>; who?: Reader; config?: Partial<ArtifactRoutesConfig> }
const site = ({ over = {}, who, config = {} }: Asked) => {
  const store = memoryArtifactStore([{ ...rec, ...over }])
  store.bumpViews = vi.fn(async () => {})
  const routes = createArtifactRoutes(testConfig({
    store, decks: true, readerSecret: () => 'rs', ownerEmail: 'dana@example.com', admins: ['casey@example.com'], signInOrigin: 'https://accounts.example.com',
    readCookie: async (n) => (who && n === GRANT_COOKIE ? mintGrant('rs', who) : undefined), readHeader: async () => 'a browser', recipientSecret: () => SECRET, ...config,
  }))
  return { store, routes }
}
const at = (query: Record<string, string>) => ({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve(query) })
/** As a host sends it, with what is loaded on its own already there. */
const drawn = async (node: React.ReactNode) => new Response((await prerender(node)).prelude).text()
const serve = async (asked: Asked = {}) => drawn(await site(asked).routes.Page(at(asked.query ?? {})))
const links = async () => {
  const recipients = memoryRecipientsStore()
  const [reader, owner] = await recipients.add(ID, [{ label: 'Ana' }, { label: 'Dana', owner: true }])
  const r = (rid: string) => `${rid}.${ridSig(SECRET, ID, rid)}`
  return { recipients, reader: r(reader.rid), owner: r(owner.rid) }
}
const PER_READER = { links: 'per-reader' as const }
const menuOf = (html: string) => /data-page-menu-items="([^"]*)"/.exec(html)?.[1].split(' ')

describe('the notes of a deck', () => {
  it('open for its owner and an admin who are signed in, and count no view', async () => {
    for (const who of [dana, casey]) for (const over of [{}, PER_READER, { access: 'invite' as const }, { password: 'k' }]) {
      const { store, routes } = site({ over, who })
      const html = await drawn(await routes.Page(at({ notes: '1' })))
      expect(html).toContain('data-deck-notes')
      expect(html).toContain('say this slowly')
      expect(html).not.toMatch(/data-deck=|data-page-menu/)
      expect(store.bumpViews).not.toHaveBeenCalled()
    }
  })
  it('are behind the sign-in door for everyone else, whatever link they hold, and the door says nothing of them', async () => {
    const { recipients, reader, owner } = await links()
    const asked: Asked[] = [
      {}, { over: { password: 'k' }, query: { key: 'k' } }, { over: { access: 'invite' } },
      ...[reader, owner, 'zz.zz'].map((r) => ({ over: PER_READER, query: { r }, config: { recipients } })), { over: PER_READER, config: { recipients } },
    ]
    for (const a of asked) {
      const html = await serve({ ...a, query: { ...a.query, notes: '1' } })
      expect(html).toContain(`https://accounts.example.com/artifact/sign-in?to=${encodeURIComponent(`https://artifacts.example.com/${ID}`)}"`)
      expect(html).not.toMatch(PRIVATE)
      expect(html).not.toMatch(/\bnotes?\b|presenter|A deck|does it break/i)
    }
  })
  it('stay shut for someone signed in who is not the owner, who can change account', async () => {
    const html = await serve({ who: ana, query: { notes: '1' } })
    expect(html).toContain('ana@example.com')
    expect(html).toContain('switch=1')
    expect(html).not.toMatch(PRIVATE)
    expect(html).not.toMatch(/\bnotes?\b|presenter/i)
  })
  it('are nowhere on the deck: not for a reader, not on the owner\'s own link, not in its address or preview', async () => {
    const { recipients, reader, owner } = await links()
    for (const a of [{}, { query: { view: 'page' } }, { who: ana }, { who: dana, query: { as: 'reader' } }, { over: PER_READER, who: dana, query: { as: 'reader' } }, ...[reader, owner].map((r) => ({ over: PER_READER, query: { r }, config: { recipients } }))] as Asked[])
      expect(await serve(a)).not.toMatch(PRIVATE)
    for (const who of [undefined, dana]) for (const query of [{}, { notes: '1' }])
      expect(JSON.stringify(await site({ who }).routes.generateMetadata(at(query as Record<string, string>)))).not.toMatch(PRIVATE)
  })
  it('do not open for a page that is no deck, a host with decks off, or a past version', async () => {
    const plain = { over: { format: undefined }, who: dana }
    expect(await serve({ ...plain, query: { notes: '1' } })).toBe(await serve(plain))
    const off = { who: dana, config: { decks: undefined } }
    expect(await serve({ ...off, query: { notes: '1' } })).toBe(await serve(off))
    expect(await serve({ who: dana, query: { notes: '0' } })).not.toContain('data-deck-notes')
    const store = { ...memoryArtifactStore([{ ...rec, version: 2 }]), version: async () => ({ version: 1, at: '2026-10-11T00:00:00.000Z', markdown }) }
    const { routes } = site({ config: { store, history: 'everyone' } })
    const old = await drawn(await routes.VersionPage({ params: Promise.resolve({ id: ID, n: '1' }), searchParams: Promise.resolve({ notes: '1' } as never) }))
    expect(old).toContain('data-version-banner')
    expect(old).not.toMatch(PRIVATE)
  })
})

describe('the page menu\'s way to them', () => {
  it('is there on a deck for the owner, an admin and the owner\'s own link, and for nobody else', async () => {
    const { recipients, reader, owner } = await links()
    const link = (r: string, config = {}) => serve({ over: PER_READER, query: { r }, config: { recipients, ...config } })
    for (const html of [await serve({ who: dana }), await serve({ who: casey }), await serve({ over: PER_READER, who: dana }), await link(owner)]) expect(menuOf(html)).toContain('notes')
    for (const html of [await serve(), await serve({ who: ana }), await serve({ who: dana, query: { as: 'reader' } }), await link(reader), await serve({ who: dana, over: { format: undefined } })]) {
      expect(menuOf(html)).not.toContain('notes')
      expect(html).not.toMatch(/notes=1|presenter/i)
    }
    // Where nobody can sign in, the door would open for no one.
    expect(menuOf(await link(owner, { signInOrigin: undefined }))).not.toContain('notes')
  })
})

describe('the way back from the sign-in', () => {
  const enter = async (who: Reader, cookie: string | null, to = `/${ID}`) => {
    const pass = mintPass('rs', who, Math.floor(Date.now() / 1000) + 60)
    return site({}).routes.ENTER(new NextRequest(`https://artifacts.example.com/api/reader/enter?to=${to}&pass=${pass}`, cookie ? { headers: { cookie } } : {}))
  }
  it('lands the owner on the notes when their door sent them, once', async () => {
    const door = await serve({ query: { notes: '1' } })
    const set = /document\.cookie="([^"]+)"/.exec(door)![1]
    expect(set).toMatch(/; Path=\/api\/reader; Max-Age=\d+; SameSite=Lax; Secure$/)
    const res = await enter(dana, set.split(';')[0])
    expect(res.headers.get('location')).toBe(`https://artifacts.example.com/${ID}?notes=1`)
    expect(res.headers.getSetCookie().find((c) => c.startsWith(`${set.split('=')[0]}=;`))).toContain('Max-Age=0')
  })
  it('lands everyone else, and every other sign-in, on the page', async () => {
    const set = /document\.cookie="([^;]+)/.exec(await serve({ query: { notes: '1' } }))![1]
    expect((await enter(ana, set)).headers.get('location')).toBe(`https://artifacts.example.com/${ID}`)
    expect((await enter(dana, null)).headers.get('location')).toBe(`https://artifacts.example.com/${ID}`)
    expect((await enter(dana, set, '/abcd2345')).headers.get('location')).toBe('https://artifacts.example.com/abcd2345')
  })
})
