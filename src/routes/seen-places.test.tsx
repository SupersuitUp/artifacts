// What a beat from a deck adds to a visit's record. The browser that sends it is anybody's, so every
// part of it is held to its shape and its size, and never to the page's words.
import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { createRecipientsRoutes } from './recipients-routes.js'
import { MAX_OPENED, MAX_PLACES, MAX_PLAYED, memoryRecipientsStore, type ViewDoc } from '../artifacts/recipients-store.js'
import { ridSig, mintRenderToken } from '../artifacts/recipients.js'
import { memoryArtifactStore } from './test-config.js'

const S = 's'.repeat(40)
const ID = 'abcd2345'
async function setup() {
  const recipients = memoryRecipientsStore()
  const [ana, owner] = await recipients.add(ID, [{ label: 'Ana' }, { label: 'Owner', owner: true }])
  const store = { ...memoryArtifactStore([]), get: async () => { throw new Error('the page was read') } }
  const routes = createRecipientsRoutes({ store: store as never, recipients, recipientSecret: () => S, publishKey: () => 'k', pageUrl: (id) => `https://artifacts.example.com/${id}`, authed: () => false })
  const seen = (body: Record<string, unknown>) =>
    routes.SEEN(new NextRequest(`https://artifacts.example.com/api/artifacts/${ID}/seen`, { method: 'POST', body: JSON.stringify(body), headers: { 'user-agent': 'Mozilla/5.0 Safari/604.1', 'content-type': 'application/json' } }), { params: Promise.resolve({ id: ID }) })
  const as = (rid: string) => ({ rid, sig: ridSig(S, ID, rid), session: 's1', device: 'd1' })
  const { beat } = await (await seen({ ...as(ana.rid), event: 'view', token: mintRenderToken(S, ID, ana.rid) })).json()
  const send = (body: Record<string, unknown>) => seen({ ...as(ana.rid), event: 'beat', beat, seconds: 0, ...body })
  const doc = async (): Promise<ViewDoc> => (await recipients.views(ID))[0]
  return { recipients, ana, owner, as, seen, send, doc }
}
const report = (n: number, more: Record<string, unknown> = {}) => ({ report: n, version: 8, seconds: 15, places: { what: 6, 'what/knows': 9 }, live: {}, opened: [{ place: 'what/knows', how: 'tap' }], at: 'what/knows', ...more })

describe('a beat from a deck', () => {
  it('adds each slide\'s and claim\'s seconds to the record, and says what was opened and where they are', async () => {
    const { send, doc } = await setup()
    const before = Date.now()
    expect((await send(report(4))).status).toBe(200)
    expect((await send(report(5, { seconds: 10, places: { what: 3, sees: 0 }, live: { 'what/numbers': 7 }, opened: [{ place: 'what/knows', how: 'search' }], at: 'sees' }))).status).toBe(200)
    const d = await doc()
    expect(d).toMatchObject({ activeSeconds: 27, version: 8, places: { what: 9, 'what/knows': 9, sees: 0 }, live: { 'what/numbers': 7 }, last: 'sees', reports: [4, 5] })
    expect(d.opened!.map(({ place, how }) => [place, how])).toEqual([['what/knows', 'tap'], ['what/knows', 'search']])
    for (const o of d.opened!) expect(Date.parse(o.at)).toBeGreaterThanOrEqual(before)
    // Nothing else is kept.
    expect(Object.keys(d).sort()).toEqual(['activeSeconds', 'artifactId', 'device', 'firstAt', 'last', 'lastAt', 'live', 'opened', 'places', 'plays', 'reports', 'rid', 'session', 'version'])
    expect(Object.keys(d.opened![0]).sort()).toEqual(['at', 'how', 'place'])
  })
  it('counts one that arrives twice once, and two that arrive together both', async () => {
    const { send, doc } = await setup()
    await Promise.all([send(report(1)), send(report(2)), send(report(1))])
    expect((await send(report(2))).status).toBe(200)
    expect(await doc()).toMatchObject({ activeSeconds: 32, places: { what: 12, 'what/knows': 18 }, reports: [1, 2] })
    expect((await doc()).opened).toHaveLength(2)
  })
  it('keeps the newest version it heard of', async () => {
    const { send, doc } = await setup()
    await send(report(1, { version: 9 })); await send(report(2, { version: 8 }))
    expect((await doc()).version).toBe(9)
  })
  const many = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`s${i}`, 1]))
  it.each<[string, Record<string, unknown>]>([
    ['a name that is no place', { places: { 'What?': 1 } }],
    ['a name that is too long', { places: { [`a${'b'.repeat(48)}`]: 1 } }],
    ['a name of three parts', { places: { 'a/b/c': 1 } }],
    ['more than 60 places', { places: many(61) }],
    ['more than 60 live places', { live: many(61) }],
    ['a list for the places', { places: [1] }],
    ['a second count over 20', { places: { what: 21 } }],
    ['a second count below 0', { places: { what: -1 } }],
    ['a live second count over 20', { live: { 'what/numbers': 21 } }],
    ['a part of a second', { places: { what: 0.5 } }],
    ['a second count that is a word', { places: { what: '5' } }],
    ['more than 20 openings', { opened: Array.from({ length: 21 }, () => ({ place: 'what/knows', how: 'tap' })) }],
    ['an opening of a slide', { opened: [{ place: 'what', how: 'tap' }] }],
    ['an opening nobody knows the way of', { opened: [{ place: 'what/knows', how: 'move' }] }],
    ['an opening that is nothing', { opened: [null] }],
    ['openings that are no list', { opened: { place: 'what/knows', how: 'tap' } }],
    ['a place now that is none', { at: 'no place' }],
    ['no report number', { report: undefined }],
    ['a report number that is none', { report: 1.5 }],
    ['no version', { version: undefined }],
    ['a version that is none', { version: -1 }],
    ['seconds over 20', { seconds: 21 }],
    ['seconds below 0', { seconds: -1 }],
  ])('with %s is refused, and changes nothing', async (_, more) => {
    const { send, doc } = await setup()
    const before = await doc()
    expect((await send(report(1, more))).status).toBe(400)
    expect(await doc()).toEqual(before)
  })
  it('takes a name that an object has already, like constructor', async () => {
    const { send, doc } = await setup()
    await send(report(1, { places: { constructor: 5 }, live: { 'constructor/x': 5 } }))
    await send(report(2, { places: { constructor: 5 } }))
    const d = await doc()
    expect(d.places!.constructor).toBe(10)
    expect(d.live).toEqual({ 'constructor/x': 5 })
  })
  it('without the key that its view earned is refused, and one of the owner\'s own link counts nothing', async () => {
    const { recipients, seen, as, owner, send } = await setup()
    expect((await send({ ...report(1), beat: '1'.repeat(16) })).status).toBe(403)
    expect((await seen({ ...as(owner.rid), event: 'beat', beat: '1'.repeat(16), ...report(1) })).status).toBe(204)
    expect(await recipients.views(ID)).toHaveLength(1)
    expect((await recipients.views(ID))[0].places).toBeUndefined()
  })
})

describe('an ordinary page\'s beat', () => {
  it('records what it always did, and nothing more', async () => {
    const { send, doc, ana } = await setup()
    await send({ seconds: 15 }); await send({ seconds: 99 }); await send({ seconds: -4 })
    const d = await doc()
    expect(d).toEqual({ artifactId: ID, rid: ana.rid, session: 's1', device: 'd1', firstAt: d.firstAt, lastAt: d.lastAt, activeSeconds: 37, plays: {} })
  })
})

describe('the record of one visit', () => {
  /** As Firestore counts it: a string is its bytes and 1, a number is 8, a field is its name and its value. */
  const sizeOf = (v: unknown): number => typeof v === 'string' ? Buffer.byteLength(v) + 1 : typeof v === 'number' ? 8
    : Array.isArray(v) ? v.reduce((n: number, x) => n + sizeOf(x), 0) : Object.entries(v as object).reduce((n, [k, x]) => n + Buffer.byteLength(k) + 1 + sizeOf(x), 0)
  it('stops growing long before the store\'s limit of 1 MiB, whatever is sent', async () => {
    const recipients = memoryRecipientsStore()
    const name = (i: number, l = 'a') => `${l}${String(i).padStart(47, '0')}`
    const base = { artifactId: 'a'.repeat(64), rid: 'r'.repeat(12), session: 's'.repeat(32), device: 'd'.repeat(32), addSeconds: 20 }
    for (let r = 0; r < 60; r++) {
      const names = Array.from({ length: 60 }, (_, i) => `${name(r * 60 + i)}/${name(r * 60 + i, 'b')}`)
      const secs = Object.fromEntries(names.map((n) => [n, 20]))
      await recipients.recordView({ ...base, at: `2026-12-29T10:00:${String(r).padStart(2, '0')}.000Z`, deck: { report: r + 1, version: 1, places: secs, live: secs, opened: names.slice(0, 20).map((place) => ({ place, how: 'search' as const })), at: names[0] } })
    }
    for (let i = 0; i < 1200; i++) await recipients.recordView({ ...base, addSeconds: 0, at: '2026-12-29T10:02:00.000Z', play: `${i}`.padStart(141, 'p'), click: `${i}`.padStart(64, 'c'), listened: `${i}`.padStart(141, 'p') })
    const [d] = await recipients.views(base.artifactId)
    expect([Object.keys(d.places!).length, Object.keys(d.live!).length, d.opened!.length, Object.keys(d.plays).length]).toEqual([MAX_PLACES, MAX_PLACES, MAX_OPENED, MAX_PLAYED])
    expect(d.reports!.length).toBeLessThanOrEqual(100)
    // The first openings stay, and a place that is known goes on counting.
    expect(d.opened![0].at).toBe('2026-12-29T10:00:00.000Z')
    const known = Object.keys(d.places!)[0]
    await recipients.recordView({ ...base, at: '2026-12-29T10:03:00.000Z', deck: { report: 999, version: 1, places: { [known]: 5, new: 5 }, live: {}, opened: [], at: known } })
    const after = (await recipients.views(base.artifactId))[0]
    expect([after.places![known], Object.hasOwn(after.places!, 'new')]).toEqual([25, false])
    expect(sizeOf(d)).toBeLessThan(500_000)
  })
})
