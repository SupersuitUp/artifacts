// "Shared with you" (issue #15): a signed-in reader's home lists the pages this hub would open for
// them, on the hub's shelves, decided by decide() itself. Memory stores only.
import { describe, expect, it, vi } from 'vitest'
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) },
}))
import { renderToStaticMarkup } from 'react-dom/server'
import { NextRequest } from 'next/server'
import { createArtifactRoutes } from './artifacts.js'
import { memoryArtifactStore, testConfig } from './test-config.js'
import { GRANT_COOKIE, mintGrant, type AllowEntry, type Reader } from '../artifacts/reader.js'
import type { SessionDoc } from '../artifacts/readers-store.js'
import { listOfKind } from '../artifacts/store.js'
import { parseArtifactSource } from '../artifacts/front-matter.js'

const RS = 'rs'
const NOW = Date.now()
const ago = (d: number) => new Date(NOW - d * 86_400_000).toISOString()
const owner: Reader = { uid: 'u1', email: 'robin@example.com', name: 'Robin', member: true }
const dana: Reader = { uid: 'u3', email: 'dana@example.com', name: 'Dana', member: false }
const sam: Reader = { uid: 'u4', email: 'sam@example.com', name: 'Sam', member: false }
const member: Reader = { uid: 'u5', email: 'lee@example.com', name: 'Lee', member: true }

const PAGES = [
  { id: 'prop2345', title: 'The proposal', summary: 'For Dana', access: 'invite' as const, shelf: 'proposals', updatedAt: ago(30), createdAt: ago(30) },
  { id: 'next2345', title: 'Next steps', summary: 'Fresh', access: 'invite' as const, shelf: 'proposals', updatedAt: ago(1), createdAt: ago(1) },
  { id: 'seen2345', title: 'Already read', summary: '', access: 'invite' as const, updatedAt: ago(2), createdAt: ago(2) },
  { id: 'samm2345', title: 'Sam only', summary: '', access: 'invite' as const, shelf: 'proposals', updatedAt: ago(1), createdAt: ago(1) },
  { id: 'memb2345', title: 'For members', summary: '', access: 'freedom' as const, shelf: 'guides', updatedAt: ago(3), createdAt: ago(3) },
  { id: 'pass2345', title: 'Password page', summary: '', access: 'invite' as const, password: 'k', updatedAt: ago(1), createdAt: ago(1) },
  { id: 'perr2345', title: 'Per reader', summary: '', access: 'invite' as const, links: 'per-reader' as const, updatedAt: ago(1), createdAt: ago(1) },
  { id: 'gone2345', title: 'Unpublished', summary: '', access: 'invite' as const, unpublishedAt: ago(1), updatedAt: ago(1), createdAt: ago(1) },
  { id: 'publ2345', title: 'Public', summary: '', shelf: 'proposals', updatedAt: ago(1), createdAt: ago(1) },
]
const ALLOW: Record<string, AllowEntry[]> = {
  prop2345: [{ email: 'dana@example.com' }], next2345: [{ email: 'Dana@example.com' }], seen2345: [{ email: 'dana@example.com' }],
  samm2345: [{ email: 'sam@example.com' }], pass2345: [{ email: 'dana@example.com' }], perr2345: [{ email: 'dana@example.com' }],
  gone2345: [{ email: 'dana@example.com' }],
}
const SESSIONS: Record<string, SessionDoc[]> = {
  seen2345: [{ artifactId: 'seen2345', session: 's', email: 'dana@example.com', name: null, member: false, startedAt: ago(1), lastAt: ago(1), activeSeconds: 30, maxScroll: 1 }],
}

function routes(who: Reader | null, over: Record<string, unknown> = {}) {
  return createArtifactRoutes(testConfig({
    store: memoryArtifactStore(PAGES),
    readers: { allowList: async (id: string) => ALLOW[id] ?? [], sessions: async (id: string) => SESSIONS[id] ?? [] } as never,
    readerSecret: () => RS, ownerEmail: 'robin@example.com',
    shelves: [{ name: 'guides', title: 'Guides' }, { name: 'proposals', title: 'Proposals' }],
    readCookie: async (n: string) => (who && n === GRANT_COOKIE ? mintGrant(RS, who) : undefined),
    ...over,
  }))
}
const html = async (who: Reader | null, sp: Record<string, string> = {}) => {
  const out = await routes(who).ReaderHome({ searchParams: Promise.resolve(sp) })
  return out === null ? null : new DOMParser().parseFromString(renderToStaticMarkup(out), 'text/html')
}
const shelves = (d: Document) => [...d.querySelectorAll('[data-shelf]')].map((s) => [s.getAttribute('data-shelf'), [...s.querySelectorAll('[data-shelf-page]')].map((p) => p.getAttribute('data-shelf-page'))])

describe('ReaderHome', () => {
  it('lists exactly the pages shared with a reader, on the hub\'s shelves, newest first', async () => {
    const d = (await html(dana))!
    expect(d.querySelector('h1')!.textContent).toBe('Shared with you')
    expect(shelves(d)).toEqual([['proposals', ['next2345', 'prop2345']], ['', ['seen2345']]])
    expect(d.querySelector('[data-shelf="proposals"] h2')!.textContent).toBe('Proposals')
    expect(d.querySelector('[data-shelf=""] h2')!.textContent).toBe('Other pages')
    expect(d.querySelector('[data-shelf-page="next2345"] a')!.getAttribute('href')).toBe('https://artifacts.example.com/next2345')
  })
  it('never shows one reader another reader\'s page, and never a password, per-reader, unpublished or public page', async () => {
    const all = [...(await html(dana))!.querySelectorAll('[data-shelf-page]')].map((p) => p.getAttribute('data-shelf-page'))
    for (const id of ['samm2345', 'pass2345', 'perr2345', 'gone2345', 'publ2345', 'memb2345']) expect(all).not.toContain(id)
    expect(shelves((await html(sam))!)).toEqual([['proposals', ['samm2345']]])
  })
  it('opens freedom pages to a Supersuit user, as their door does', async () => {
    expect(shelves((await html(member))!)).toEqual([['guides', ['memb2345']]])
  })
  it('marks NEW a page updated in the last 14 days that this reader has not opened since', async () => {
    const d = (await html(dana))!
    expect(d.querySelector('[data-shelf-page="next2345"] [data-new]')).not.toBeNull()
    expect(d.querySelector('[data-shelf-page="seen2345"] [data-new]')).toBeNull()
    expect(d.querySelector('[data-shelf-page="prop2345"] [data-new]')).toBeNull()
  })
  it('says so when nothing is shared', async () => {
    const d = (await html({ uid: 'x', email: 'nobody@example.com', name: null, member: false }))!
    expect(d.querySelector('[data-shelves-empty]')).not.toBeNull()
  })
  it('is null signed out, and for the owner unless they pass ?as=<email> to see that reader\'s home', async () => {
    expect(await html(null)).toBeNull()
    expect(await html(owner)).toBeNull()
    const as = (await html(owner, { as: 'dana@example.com' }))!
    expect(shelves(as)).toEqual(shelves((await html(dana))!))
    expect(as.querySelector('[data-viewing-as]')).not.toBeNull()
    // A reader's own ?as= is ignored: it never shows them another reader's home.
    expect(shelves((await html(dana, { as: 'sam@example.com' }))!)).toEqual(shelves((await html(dana))!))
  })
})

describe('GET /api/shelves', () => {
  const req = (q: string, headers: Record<string, string> = {}) => new NextRequest(`https://artifacts.example.com/api/shelves${q}`, { headers })
  it('answers 401 with no key, and the reader\'s shelves with it', async () => {
    expect((await routes(null).SHELVES(req('?as=dana@example.com'))).status).toBe(401)
    const r = await routes(null).SHELVES(req('?as=dana@example.com', { authorization: 'Bearer test-key' }))
    expect(r.status).toBe(200)
    const body = await r.json()
    expect(body.shelves.map((s: { name: string | null; pages: { id: string }[] }) => [s.name, s.pages.map((p) => p.id)])).toEqual([['proposals', ['next2345', 'prop2345']], [null, ['seen2345']]])
    expect(JSON.stringify(body)).not.toContain('"k"')
    expect((await routes(null).SHELVES(req('?as=lee@example.com&member=1', { authorization: 'Bearer test-key' })).then((x) => x.json())).shelves[0].pages[0].id).toBe('memb2345')
    expect((await routes(null).SHELVES(req('', { authorization: 'Bearer test-key' }))).status).toBe(400)
  })
})

describe('shelf: front matter and the listing', () => {
  it('parses a short lowercase name and refuses anything else', () => {
    const ok = parseArtifactSource('---\ntitle: T\nsummary: S\nshelf: board-papers\n---\nx')
    expect(ok.ok && ok.meta.shelf).toBe('board-papers')
    for (const bad of ['Board', 'a b', '-x', 'x'.repeat(33)]) expect(parseArtifactSource(`---\ntitle: T\nsummary: S\nshelf: ${bad}\n---\nx`).ok).toBe(false)
  })
  it('a listing carries access, links, shelf, locked and unpublished, never the password', () => {
    const items = listOfKind(PAGES.map((p) => ({ ...p, markdown: 'x', views: 0 })), 'document')
    expect(items.find((p) => p.id === 'pass2345')).toMatchObject({ access: 'invite', locked: true })
    expect(items.find((p) => p.id === 'perr2345')).toMatchObject({ links: 'per-reader' })
    expect(items.find((p) => p.id === 'gone2345')).toMatchObject({ unpublished: true })
    expect(items.find((p) => p.id === 'prop2345')).toMatchObject({ shelf: 'proposals' })
    expect(JSON.stringify(items)).not.toContain('"password"')
  })
})
