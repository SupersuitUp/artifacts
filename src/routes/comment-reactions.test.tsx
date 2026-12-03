// Reactions on shared comments through the state API: { slot: 'comments', op: 'react', entry,
// value: { emoji, on } }. Who may react is who may comment; a reaction lands only on a comment the
// reactor can see; readers are shown counts and their own marks, never who else reacted.
import { describe, it, expect, vi } from 'vitest'
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))
import { NextRequest } from 'next/server'
import { createArtifactRoutes } from './artifacts.js'
import { freedomDefault } from '../brand/pack.js'
import type { ArtifactStore, ArtifactRecord } from '../artifacts/store.js'
import type { ReadersStore } from '../artifacts/readers-store.js'
import { createMemoryStateStore } from '../artifacts/state-store.js'
import { GRANT_COOKIE, mintGrant, type Reader } from '../artifacts/reader.js'
import { memoryRecipientsStore } from '../artifacts/recipients-store.js'
import { ridSig } from '../artifacts/recipients.js'
import { mergeCommentsState, type CommentsMode, type CommentsVisible } from '../artifacts/comments.js'

const SECRET = 'sekrit'
const t = '2026-12-03T00:00:00Z'
const page = (id: string, comments: CommentsMode, visible: CommentsVisible, extra: Partial<ArtifactRecord> = {}): ArtifactRecord => {
  const merged = mergeCommentsState(extra.state, comments, visible)
  if (!merged.ok) throw new Error(merged.error)
  return {
    id, title: 'Page', summary: 'S', template: 'document', markdown: 'The river runs north.', createdAt: t, updatedAt: t, version: 2, views: 0,
    comments, commentsVisible: visible, ...extra, ...(merged.state ? { state: merged.state } : {}),
  }
}
const RECORDS: Record<string, ArtifactRecord> = {
  rea23456: page('rea23456', 'anyone', 'readers'),
  ree23456: page('ree23456', 'signed-in', 'readers'),
  rew23456: page('rew23456', 'anyone', 'owner'),
  rex23456: page('rex23456', 'off', 'owner', { state: { writers: 'anyone', visibility: 'private', slots: { vote: { shape: 'one' } } } }),
  rep23456: page('rep23456', 'anyone', 'owner', { links: 'per-reader' }),
}
function build(extra: Partial<Parameters<typeof createArtifactRoutes>[0]> = {}) {
  const state = createMemoryStateStore()
  const store = { get: vi.fn(async (id: string) => RECORDS[id] ?? null) } as unknown as ArtifactStore
  const readers = { allowList: vi.fn(async () => []), acknowledged: vi.fn(async () => true) } as unknown as ReadersStore
  const routes = createArtifactRoutes({
    readCookie: async () => undefined,
    store, state, readers, brand: freedomDefault, siteUrl: 'https://artifacts.example.com', publishKey: () => 'k',
    readerSecret: () => SECRET, signInOrigin: 'https://accounts.example.com', ownerEmail: 'owner@example.com', ...extra,
  })
  return { routes, state }
}

const owner: Reader = { uid: 'u0', email: 'owner@example.com', name: 'Olive Owner', member: true }
const sam: Reader = { uid: 'u3', email: 'sam@example.com', name: 'Sam Reader', member: false }
const jo: Reader = { uid: 'u5', email: 'jo@example.com', name: 'Jo Other', member: true }
const grant = (r: Reader) => `${GRANT_COOKIE}=${mintGrant(SECRET, r)}`
const params = (id: string) => ({ params: Promise.resolve({ id }) })
const get = (id: string, cookie?: string) =>
  new NextRequest(`https://artifacts.example.com/api/artifacts/${id}/state`, { headers: cookie ? { cookie } : {} })
const post = (id: string, body: unknown, cookie?: string) =>
  new NextRequest(`https://artifacts.example.com/api/artifacts/${id}/state`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.7', ...(cookie ? { cookie } : {}) },
  })
const anchor = { kind: 'text', quote: 'river', prefix: 'The ', suffix: ' runs north.' }
const comment = (body: string, extra: Record<string, unknown> = {}) => ({ slot: 'comments', op: 'append', value: { anchor, body, version: 2, ...extra } })
const react = (entry: string, emoji: unknown, on: unknown = true) => ({ slot: 'comments', op: 'react', entry, value: { emoji, on } })
const anonCookieOf = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0]
type Row = { id: string; value: Record<string, unknown>; reactions?: { emoji: string; count: number; mine: boolean }[] }
type Body = { slots: { comments: { mine: Row[]; shared?: Row[] } } }
const rowOf = (b: Body, id: string) => [...(b.slots.comments.shared ?? []), ...b.slots.comments.mine].find((r) => r.id === id)!

async function samComments(routes: ReturnType<typeof build>['routes'], id = 'ree23456') {
  const res = await routes.STATE_POST(post(id, comment('Which river?'), grant(sam)), params(id))
  const b = (await res.json()) as Body
  if (!b.slots) throw new Error(`${res.status} ${JSON.stringify(b)}`)
  return b.slots.comments.mine[0].id
}

describe('reacting to a comment', () => {
  it('a reader reacts to another reader\'s comment; both see the count, only the reactor sees it as theirs', async () => {
    const { routes } = build()
    const id = await samComments(routes)
    const res = await routes.STATE_POST(post('ree23456', react(id, '❤️'), grant(jo)), params('ree23456'))
    expect(res.status).toBe(200)
    expect(rowOf((await res.json()) as Body, id).reactions).toEqual([{ emoji: '❤️', count: 1, mine: true }])
    const samView = (await (await routes.STATE_GET(get('ree23456', grant(sam)), params('ree23456'))).json()) as Body
    expect(rowOf(samView, id).reactions).toEqual([{ emoji: '❤️', count: 1, mine: false }])
  })

  it('tapping your own reaction again takes it away; adding it twice counts once', async () => {
    const { routes } = build()
    const id = await samComments(routes)
    await routes.STATE_POST(post('ree23456', react(id, '🔥'), grant(jo)), params('ree23456'))
    const twice = (await (await routes.STATE_POST(post('ree23456', react(id, '🔥'), grant(jo)), params('ree23456'))).json()) as Body
    expect(rowOf(twice, id).reactions).toEqual([{ emoji: '🔥', count: 1, mine: true }])
    const off = (await (await routes.STATE_POST(post('ree23456', react(id, '🔥', false), grant(jo)), params('ree23456'))).json()) as Body
    expect(rowOf(off, id).reactions).toEqual([])
  })

  it('any one emoji, not only the quick picks; one person may add several different ones', async () => {
    const { routes } = build()
    const id = await samComments(routes)
    await routes.STATE_POST(post('ree23456', react(id, '🦄'), grant(jo)), params('ree23456'))
    await routes.STATE_POST(post('ree23456', react(id, '🙏'), grant(jo)), params('ree23456'))
    const b = (await (await routes.STATE_POST(post('ree23456', react(id, '🙏'), grant(sam)), params('ree23456'))).json()) as Body
    expect(rowOf(b, id).reactions).toEqual([{ emoji: '🙏', count: 2, mine: true }, { emoji: '🦄', count: 1, mine: false }])
  })

  it('a reply takes reactions too', async () => {
    const { routes } = build()
    const top = await samComments(routes)
    const r = (await (await routes.STATE_POST(post('ree23456', comment('North of town.', { parent: top }), grant(jo)), params('ree23456'))).json()) as Body
    const reply = r.slots.comments.mine.find((x) => x.value.parent === top)!.id
    const b = (await (await routes.STATE_POST(post('ree23456', react(reply, '😂'), grant(sam)), params('ree23456'))).json()) as Body
    expect(rowOf(b, reply).reactions).toEqual([{ emoji: '😂', count: 1, mine: true }])
  })

  it('the stored marks stay on the comment, and no reader is ever handed a reader key or the raw marks', async () => {
    const { routes, state } = build()
    const id = await samComments(routes, 'rea23456')
    const anon = await routes.STATE_POST(post('rea23456', react(id, '❤️')), params('rea23456'))
    expect(anon.status).toBe(200)
    const cookie = anonCookieOf(anon)
    const stored = (await state.entries('rea23456')).find((e) => e.id === id)!
    const marks = (stored.value as { reactions: { by: string }[] }).reactions
    expect(marks.map((m) => m.by)).toEqual([`a:${cookie.split('=')[1]}`])
    for (const res of [
      await routes.STATE_GET(get('rea23456', grant(sam)), params('rea23456')),
      await routes.STATE_GET(get('rea23456', cookie), params('rea23456')),
      await routes.STATE_GET(get('rea23456', grant(owner)), params('rea23456')),
    ]) {
      const text = await res.text()
      expect(text).not.toContain(cookie.split('=')[1])
      expect(text).not.toContain('"by":"a:')
      expect(text).not.toContain('u:u3')
    }
    const back = (await (await routes.STATE_GET(get('rea23456', cookie), params('rea23456'))).json()) as Body
    expect(rowOf(back, id).reactions).toEqual([{ emoji: '❤️', count: 1, mine: true }])
    expect(rowOf(back, id).value).not.toHaveProperty('reactions')
  })

  it('an edit by the comment\'s writer keeps its reactions, and a reader cannot write reactions into a comment', async () => {
    const { routes, state } = build()
    const id = await samComments(routes)
    await routes.STATE_POST(post('ree23456', react(id, '😮'), grant(jo)), params('ree23456'))
    const edit = await routes.STATE_POST(post('ree23456', { slot: 'comments', op: 'replace', entry: id, value: { anchor, body: 'Which river, exactly?', version: 2 } }, grant(sam)), params('ree23456'))
    expect(edit.status).toBe(200)
    expect(rowOf((await edit.json()) as Body, id).reactions).toEqual([{ emoji: '😮', count: 1, mine: false }])
    const forged = await routes.STATE_POST(post('ree23456', comment('Forged', { reactions: [{ by: 'u:u5', emoji: '❤️', at: t }] }), grant(sam)), params('ree23456'))
    expect(forged.status).toBe(400)
    expect((await state.entries('ree23456')).filter((e) => e.slot === 'comments')).toHaveLength(1)
  })
})

describe('what a reaction is refused for, in plain words', () => {
  it('anything but one emoji', async () => {
    const { routes } = build()
    const id = await samComments(routes)
    for (const bad of ['hi', '❤️❤️', '', 'x'.repeat(40), 7, null]) {
      const res = await routes.STATE_POST(post('ree23456', react(id, bad), grant(jo)), params('ree23456'))
      expect(res.status, String(bad)).toBe(400)
      expect(((await res.json()) as { error: string }).error).toBe('A reaction is one emoji.')
    }
    const noOn = await routes.STATE_POST(post('ree23456', { slot: 'comments', op: 'react', entry: id, value: { emoji: '❤️' } }, grant(jo)), params('ree23456'))
    expect(noOn.status).toBe(400)
  })

  it('a comment that is not there, or that the reader was never shown', async () => {
    const { routes } = build()
    const missing = await routes.STATE_POST(post('ree23456', react('nope', '❤️'), grant(jo)), params('ree23456'))
    expect(missing.status).toBe(404)
    expect(((await missing.json()) as { error: string }).error).toBe('That comment is not here any more.')
    // Owner-only page: Jo cannot see Sam's comment, so cannot react to it; the owner can.
    const id = await samComments(routes, 'rew23456')
    expect((await routes.STATE_POST(post('rew23456', react(id, '❤️'), grant(jo)), params('rew23456'))).status).toBe(404)
    expect((await routes.STATE_POST(post('rew23456', react(id, '❤️'), grant(owner)), params('rew23456'))).status).toBe(200)
  })

  it('the same people who may comment: signed in where the page asks, and nobody where comments are off', async () => {
    const { routes } = build()
    const id = await samComments(routes)
    expect((await routes.STATE_POST(post('ree23456', react(id, '❤️')), params('ree23456'))).status).toBe(401)
    expect((await routes.STATE_POST(post('rex23456', react(id, '❤️')), params('rex23456'))).status).toBe(400)
  })

  it('a host whose store cannot keep reactions says so', async () => {
    const { routes, state } = build()
    const id = await samComments(routes)
    delete (state as { setReaction?: unknown }).setReaction
    const res = await routes.STATE_POST(post('ree23456', react(id, '❤️'), grant(jo)), params('ree23456'))
    expect(res.status).toBe(501)
  })
})

describe('through a per-reader link', () => {
  const RS = 'r'.repeat(40)
  const reply = (id: string, body: unknown) => new NextRequest(`https://artifacts.example.com/api/artifacts/${id}/reply`, {
    method: 'POST', headers: { authorization: 'Bearer k', 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  it('a reader reacts to the publisher\'s reply to their own comment, and never to another reader\'s comment', async () => {
    const recipients = memoryRecipientsStore()
    const [ada] = await recipients.add('rep23456', [{ label: 'Reader A' }])
    const [bea] = await recipients.add('rep23456', [{ label: 'Reader B' }])
    const { routes, state } = build({ recipients, recipientSecret: () => RS })
    const cookie = (r: { rid: string }) => `artifact_r_rep23456=${r.rid}.${ridSig(RS, 'rep23456', r.rid)}`
    await routes.STATE_POST(post('rep23456', comment('Which river?'), cookie(ada)), params('rep23456'))
    const [mine] = (await state.entries('rep23456')).filter((e) => e.slot === 'comments')
    const made = await (await routes.REPLY(reply('rep23456', { entry: mine.id, body: 'The Hudson.' }), params('rep23456'))).json()
    const ok = await routes.STATE_POST(post('rep23456', react(made.entry, '🙏'), cookie(ada)), params('rep23456'))
    expect(ok.status).toBe(200)
    expect(rowOf((await ok.json()) as Body, made.entry).reactions).toEqual([{ emoji: '🙏', count: 1, mine: true }])
    expect((await routes.STATE_POST(post('rep23456', react(mine.id, '❤️'), cookie(bea)), params('rep23456'))).status).toBe(404)
  })
})
