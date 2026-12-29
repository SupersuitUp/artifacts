import { describe, it, expect } from 'vitest'
import { memoryRecipientsStore, summarizeViews, createRecipientsStore, type RecipientsStore } from './recipients-store.js'

/** The smallest Firestore the store touches: collection().doc().get/set/delete, where().get. */
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x) && !(x instanceof Date)
/** Firestore's merge: nested maps merge key by key, everything else is replaced. */
function deepMerge(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k] as Record<string, unknown>, v) : v
  return out
}

function fakeDb(onRead?: (path: string) => Promise<void> | void) {
  const data = new Map<string, Record<string, unknown>>()
  const doc = (path: string) => ({
    path,
    get: async () => { const copy = structuredClone(data.get(path)); const snap = { exists: data.has(path), data: () => copy }; await onRead?.(path); return snap },
    set: async (v: Record<string, unknown>, o?: { merge?: boolean }) => { data.set(path, o?.merge ? deepMerge(data.get(path) ?? {}, v) : v) },
    create: async (v: Record<string, unknown>) => { if (data.has(path)) throw Object.assign(new Error('exists'), { code: 6 }); data.set(path, v) },
    delete: async () => { data.delete(path) },
  })
  /** As Firestore: a write under a record that changed since it was read is thrown away, and all runs again. */
  const runTransaction = async (run: (tx: unknown) => Promise<unknown>) => {
    for (let tries = 0; tries < 5; tries++) {
      const read = new Map<string, string>(), writes: (() => Promise<void>)[] = []
      const now = (path: string) => JSON.stringify(data.get(path) ?? null)
      const out = await run({
        get: async (ref: ReturnType<typeof doc> & { path: string }) => { read.set(ref.path, now(ref.path)); return ref.get() },
        set: (ref: ReturnType<typeof doc>, v: Record<string, unknown>) => { writes.push(() => ref.set(v)) },
      })
      if ([...read].some(([path, was]) => now(path) !== was)) continue
      for (const w of writes) await w()
      return out
    }
    throw new Error('too much contention')
  }
  const where = (col: string, field: string, op: string, val: unknown) => ({
    get: async () => ({ docs: [...data.entries()].filter(([p, v]) => p.startsWith(`${col}/`) && (op === '==' ? v[field] === val : String(v[field] ?? '') !== '' && String(v[field]) <= String(val)))
      .map(([p, v]) => ({ id: p.slice(col.length + 1), data: () => v, ref: doc(p) })) }),
  })
  return { data, db: { runTransaction, collection: (col: string) => ({ doc: (id: string) => doc(`${col}/${id}`), where: (f: string, op: string, v: unknown) => where(col, f, op, v) }) } }
}

for (const [name, make] of [['memory', () => memoryRecipientsStore()], ['firestore', () => createRecipientsStore(fakeDb().db as never, 'tenants/t/artifact')]] as const) {
  describe(`recipients store (${name})`, () => {
    let s: RecipientsStore
    it('adds readers with their own rids and labels, and revokes one without touching the others', async () => {
      s = make()
      const [ada, bea] = await s.add('abcd2345', [{ label: 'Reader A', note: 'For Reader A: this one is yours.' }, { label: 'Reader B' }])
      expect(ada.rid).not.toBe(bea.rid)
      expect(await s.revoke('abcd2345', [ada.rid])).toEqual([ada.rid])
      const r = (await s.get('abcd2345'))!
      expect(r.recipients[ada.rid].revokedAt).toBeTruthy()
      expect(r.recipients[bea.rid].revokedAt).toBeUndefined()
      expect(r.recipients[ada.rid].note).toBe('For Reader A: this one is yours.')
    })
    it('revoking everyone shuts every rid', async () => {
      s = make()
      const added = await s.add('abcd2345', [{ label: 'A' }, { label: 'B' }])
      expect((await s.revoke('abcd2345', '*')).sort()).toEqual(added.map((x) => x.rid).sort())
    })
    it('refuses an empty label', async () => {
      s = make()
      await expect(s.add('abcd2345', [{ label: '   ' }])).rejects.toThrow('label')
    })
    it('revoking an already-revoked rid does not re-stamp it', async () => {
      s = make()
      const [a] = await s.add('abcd2345', [{ label: 'Reader A' }])
      await s.revoke('abcd2345', [a.rid])
      const first = (await s.get('abcd2345'))!.recipients[a.rid].revokedAt
      await new Promise((r) => setTimeout(r, 5))
      expect(await s.revoke('abcd2345', [a.rid])).toEqual([])
      expect((await s.get('abcd2345'))!.recipients[a.rid].revokedAt).toBe(first)
    })
    it('a render token is accepted exactly once', async () => {
      s = make()
      expect(await s.useToken('k1', Date.now() + 1000)).toBe(true)
      expect(await s.useToken('k1', Date.now() + 1000)).toBe(false)
    })
    it('a reader carries a feedback window that can be moved or cleared; the owner never gets one', async () => {
      s = make()
      const [a, o] = await s.add('abcd2345', [{ label: 'Reader A', closesAt: '2026-10-16T12:00:00.000Z' }, { label: 'Me', owner: true }])
      expect((await s.get('abcd2345'))!.recipients[a.rid].closesAt).toBe('2026-10-16T12:00:00.000Z')
      expect(await s.setCloses!('abcd2345', '*', '2026-10-20T12:00:00.000Z')).toEqual([a.rid])
      const rec = (await s.get('abcd2345'))!
      expect(rec.recipients[a.rid].closesAt).toBe('2026-10-20T12:00:00.000Z')
      expect(rec.recipients[o.rid].closesAt ?? null).toBeNull()
      expect(await s.setCloses!('abcd2345', [a.rid], null)).toEqual([a.rid])
      expect((await s.get('abcd2345'))!.recipients[a.rid].closesAt ?? null).toBeNull()
      expect(await s.setCloses!('zzzz9999', '*', null)).toEqual([])
    })
    it('a link is marked sent once: the earliest send stands, and the owner is never marked', async () => {
      s = make()
      const [a, o] = await s.add('abcd2345', [{ label: 'Reader A' }, { label: 'Me', owner: true }])
      expect(await s.setSent!('abcd2345', '*', '2026-10-25T20:33:35.000Z')).toEqual([a.rid])
      // A resend later never moves it: views between the two sends were the reader's.
      expect(await s.setSent!('abcd2345', [a.rid], '2026-10-26T09:00:00.000Z')).toEqual([])
      // An earlier time does (a correction of a stamp written late).
      expect(await s.setSent!('abcd2345', [a.rid], '2026-10-25T20:33:30.000Z')).toEqual([a.rid])
      const rec = (await s.get('abcd2345'))!
      expect(rec.recipients[a.rid].sentAt).toBe('2026-10-25T20:33:30.000Z')
      expect(rec.recipients[o.rid].sentAt ?? null).toBeNull()
      expect(await s.setSent!('zzzz9999', '*', '2026-10-25T20:33:30.000Z')).toEqual([])
    })
    it('the owner is never given a window: one named when they are added is dropped', async () => {
      s = make()
      const [o, a] = await s.add('abcd2345', [{ label: 'Me', owner: true, closesAt: '2020-01-01T00:00:00.000Z' }, { label: 'Reader A', closesAt: '2020-01-01T00:00:00.000Z' }])
      expect(o.closesAt ?? null).toBeNull()
      const rec = (await s.get('abcd2345'))!
      expect('closesAt' in rec.recipients[o.rid]).toBe(false)
      expect(rec.recipients[a.rid].closesAt).toBe('2020-01-01T00:00:00.000Z')
    })
    it('the views summary carries each reader\'s window', async () => {
      s = make()
      const [a] = await s.add('abcd2345', [{ label: 'Reader A', closesAt: '2026-10-16T12:00:00.000Z' }, { label: 'Reader B' }])
      const sum = summarizeViews((await s.get('abcd2345'))!, [], [])
      expect(sum.find((x) => x.rid === a.rid)!.closesAt).toBe('2026-10-16T12:00:00.000Z')
      expect(sum.find((x) => x.label === 'Reader B')!.closesAt).toBeNull()
    })
    it('views accumulate per session, plays per media, and expiry lists the pages due', async () => {
      s = make()
      await s.add('abcd2345', [{ label: 'A' }])
      const rid = Object.keys((await s.get('abcd2345'))!.recipients)[0]
      await s.recordView({ artifactId: 'abcd2345', rid, session: 's1', device: 'd1', at: '2026-10-11T10:00:00.000Z', addSeconds: 2 })
      await s.recordView({ artifactId: 'abcd2345', rid, session: 's1', device: 'd1', at: '2026-10-11T10:00:15.000Z', addSeconds: 13, play: 'river.mp4' })
      const [v] = await s.views('abcd2345')
      expect(v).toMatchObject({ activeSeconds: 15, plays: { 'river.mp4': 1 }, firstAt: '2026-10-11T10:00:00.000Z' })
      await s.setExpiry('abcd2345', '2026-10-12T00:00:00.000Z')
      expect(await s.expiring('2026-10-13T00:00:00.000Z')).toEqual(['abcd2345'])
      await s.setExpiry('abcd2345', null)
      expect(await s.expiring('2026-10-13T00:00:00.000Z')).toEqual([])
      await s.forget('abcd2345')
      expect(await s.get('abcd2345')).toBeNull()
      expect(await s.views('abcd2345')).toEqual([])
    })
  })
}

it('counts the plays of a recording that is named as something every object has', async () => {
  const s = memoryRecipientsStore()
  const play = { artifactId: 'a', rid: 'r', session: 's1', device: 'd1', at: '2026-12-20T10:00:00.000Z', addSeconds: 0, play: 'constructor' }
  await s.recordView(play)
  await s.recordView(play)
  expect(Object.entries((await s.views('a'))[0].plays)).toEqual([['constructor', 2]])
})

describe('a visit whose signals arrive together', () => {
  const v = (more: object) => ({ artifactId: 'abcd2345', rid: 'r1', session: 's1', device: 'd1', at: '2026-12-29T10:00:00.000Z', addSeconds: 15, ...more })
  const deck = (report: number) => ({ report, version: 1, places: { what: 5 }, live: {}, opened: [{ place: 'what/knows', how: 'tap' as const }], at: 'what' })
  it('keeps both, on any page', async () => {
    let wait = true
    const { db } = fakeDb(async () => { if (wait) await new Promise((r) => setTimeout(r, 5)) })
    const s = createRecipientsStore(db as never, 'a')
    await Promise.all([s.recordView(v({})), s.recordView(v({ addSeconds: 0, play: 'river.mp4' }))])
    wait = false
    expect(await s.views('abcd2345')).toEqual([{ artifactId: 'abcd2345', rid: 'r1', session: 's1', device: 'd1', firstAt: '2026-12-29T10:00:00.000Z', lastAt: '2026-12-29T10:00:00.000Z', activeSeconds: 15, plays: { 'river.mp4': 1 } }])
  })
  it('counts two reports from a deck once each, however often the store runs them again', async () => {
    const { db } = fakeDb(async () => { await new Promise((r) => setTimeout(r, 5)) })
    const s = createRecipientsStore(db as never, 'a')
    await Promise.all([1, 2, 1].map((n) => s.recordView(v({ deck: deck(n) }))))
    const [d] = await s.views('abcd2345')
    expect(d).toMatchObject({ activeSeconds: 30, places: { what: 10 }, last: 'what' })
    expect([...d.reports!].sort()).toEqual([1, 2])
    expect(d.opened).toHaveLength(2)
  })
  it("counts in a host's own stand-in that has no transactions", async () => {
    const { db } = fakeDb()
    const s = createRecipientsStore({ collection: db.collection } as never, 'a')
    for (const n of [1, 2, 2]) await s.recordView(v({ deck: deck(n) }))
    expect(await s.views('abcd2345')).toMatchObject([{ activeSeconds: 30, places: { what: 10 } }])
  })
  it('says so when the store cannot write, and leaves the record as it was', async () => {
    const { db, data } = fakeDb()
    const s = createRecipientsStore({ ...db, runTransaction: async () => { throw new Error('unavailable') } } as never, 'a')
    await expect(s.recordView(v({ deck: deck(1) }))).rejects.toThrow('unavailable')
    expect(data.size).toBe(0)
  })
})

describe('recipients store (firestore) under a concurrent Keep', () => {
  it('add and revoke leave a Keep that lands between their read and write alone', async () => {
    let s: RecipientsStore | undefined
    let once: (() => Promise<void>) | undefined
    const { db } = fakeDb(async (path) => { if (path.startsWith('tenants/t/artifactRecipients/') && once) { const f = once; once = undefined; await f() } })
    s = createRecipientsStore(db as never, 'tenants/t/artifact')
    const [a] = await s.add('abcd2345', [{ label: 'A' }])
    await s.setExpiry('abcd2345', '2026-10-12T00:00:00.000Z')
    once = () => s!.setExpiry('abcd2345', null)
    await s.add('abcd2345', [{ label: 'B' }])
    expect((await s.get('abcd2345'))).toMatchObject({ keep: true, expireAt: null })
    once = () => s!.setExpiry('abcd2345', null)
    await s.setExpiry('abcd2345', '2026-10-12T00:00:00.000Z')
    once = () => s!.setExpiry('abcd2345', null)
    await s.revoke('abcd2345', [a.rid])
    const r = (await s.get('abcd2345'))!
    expect(r).toMatchObject({ keep: true, expireAt: null })
    expect(r.recipients[a.rid].revokedAt).toBeTruthy()
    expect(Object.keys(r.recipients)).toHaveLength(2)
  })
  it('a render token is stored with a real Date so a TTL policy can read it', async () => {
    const f = fakeDb()
    await createRecipientsStore(f.db as never, 'tenants/t/artifact').useToken('k1', Date.now() + 1000)
    expect(f.data.get('tenants/t/artifactRecipientTokens/k1')?.expireAt).toBeInstanceOf(Date)
  })
})

describe('summarizeViews', () => {
  const rec = { expireAt: null, keep: false, recipients: {
    aaaaaaaaaaaa: { rid: 'aaaaaaaaaaaa', label: 'Reader A', addedAt: 'x' },
    bbbbbbbbbbbb: { rid: 'bbbbbbbbbbbb', label: 'Example Group', group: true as const, addedAt: 'x' },
    oooooooooooo: { rid: 'oooooooooooo', label: 'Owner', owner: true as const, addedAt: 'x' },
  } }
  const v = (rid: string, session: string, device: string, firstAt: string, secs = 10, plays = {}) =>
    ({ artifactId: 'p', rid, session, device, firstAt, lastAt: firstAt, activeSeconds: secs, plays })
  it('opened, came back the next day, plays, devices and comments, per reader; the owner is never listed', () => {
    const out = summarizeViews(rec, [
      v('aaaaaaaaaaaa', 's1', 'd1', '2026-10-11T10:00:00.000Z', 30, { 'river.mp4': 2 }),
      v('aaaaaaaaaaaa', 's2', 'd2', '2026-10-12T09:00:00.000Z', 5),
      v('bbbbbbbbbbbb', 's3', 'd3', '2026-10-11T11:00:00.000Z'),
      v('bbbbbbbbbbbb', 's4', 'd4', '2026-10-11T11:10:00.000Z'),
      v('oooooooooooo', 's5', 'd5', '2026-10-11T11:10:00.000Z'),
    ], [{ readerKey: 'r:aaaaaaaaaaaa', at: '2026-10-11T10:01:00.000Z', text: 'Wow' }])
    expect(out.map((r) => r.label)).toEqual(['Reader A', 'Example Group'])
    expect(out[0]).toMatchObject({ opened: true, cameBack: true, plays: 2, devices: 2, activeSeconds: 35, firstOpenAt: '2026-10-11T10:00:00.000Z', comments: [{ text: 'Wow' }] })
    expect(out[1]).toMatchObject({ group: true, devices: 2, cameBack: false })
  })
  it('a group link lists every browser\'s comment under the link, and never a key that only starts like its rid', () => {
    const out = summarizeViews(rec, [], [
      { readerKey: 'r:bbbbbbbbbbbb', at: '2026-10-11T10:01:00.000Z', text: 'Before the line' },
      { readerKey: `r:bbbbbbbbbbbb.${'0'.repeat(24)}`, at: '2026-10-11T10:02:00.000Z', text: 'From Kit' },
      { readerKey: `r:bbbbbbbbbbbb.${'f'.repeat(24)}`, at: '2026-10-11T10:03:00.000Z', text: 'From Robin' },
      { readerKey: 'r:bbbbbbbbbbbbx', at: '2026-10-11T10:04:00.000Z', text: 'Not this link' },
      { readerKey: 'p:bbbbbbbbbbbb', at: '2026-10-11T10:05:00.000Z', text: 'A publisher reply' },
    ])
    expect(out[1].comments.map((c) => c.text)).toEqual(['Before the line', 'From Kit', 'From Robin'])
    expect(out[0].comments).toEqual([])
  })
  it('a session that began before the link was sent is never the reader, nor is any later session on its device', () => {
    // 2026-10-25: a per-reader link was opened on the sender's side while the send was still
    // waiting on approval, and the reader was reported as having opened it before it reached them.
    const sent = { ...rec, recipients: { ...rec.recipients, aaaaaaaaaaaa: { ...rec.recipients.aaaaaaaaaaaa, sentAt: '2026-10-25T20:33:35.000Z' } } }
    const out = summarizeViews(sent, [
      v('aaaaaaaaaaaa', 'pre', 'dsender', '2026-10-25T20:32:34.000Z', 647),
      v('aaaaaaaaaaaa', 'again', 'dsender', '2026-10-25T21:10:00.000Z', 40),
    ], [])
    expect(out[0]).toMatchObject({ sentAt: '2026-10-25T20:33:35.000Z', opened: false, firstOpenAt: null, activeSeconds: 0, devices: 0,
      beforeSend: { sessions: 2, devices: 1, activeSeconds: 687, firstAt: '2026-10-25T20:32:34.000Z' } })
    // The reader's own open, after the send, on their own device, always counts.
    const real = summarizeViews(sent, [
      v('aaaaaaaaaaaa', 'pre', 'dsender', '2026-10-25T20:32:34.000Z', 647),
      v('aaaaaaaaaaaa', 'theirs', 'dreader', '2026-10-25T22:00:00.000Z', 90),
    ], [])
    expect(real[0]).toMatchObject({ opened: true, firstOpenAt: '2026-10-25T22:00:00.000Z', activeSeconds: 90, devices: 1, beforeSend: { sessions: 1 } })
    // A link with no recorded send is read exactly as before.
    const unsent = summarizeViews(rec, [v('aaaaaaaaaaaa', 's1', 'd1', '2026-10-25T20:32:34.000Z', 5)], [])
    expect(unsent[0]).toMatchObject({ sentAt: null, opened: true, beforeSend: null })
  })
  it('marks a revoked reader as revoked', () => {
    const out = summarizeViews({ ...rec, recipients: { ...rec.recipients, aaaaaaaaaaaa: { ...rec.recipients.aaaaaaaaaaaa, revokedAt: 'y' } } }, [], [])
    expect(out[0]).toMatchObject({ revoked: true, opened: false })
    expect(out[1].revoked).toBe(false)
  })
})
