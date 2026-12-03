// Where readers' answers live. Beside the pages, per tenant:
//
//   <base>State/<page>__<slot>__<readerKey>   shape one, one document per reader per slot
//   <base>State/<auto>                        shape many, one document per entry
//   <base>StateRate/<page>__<ipHash>__<min>   anonymous write counter, one per minute, with an
//                                             `expireAt` a day ahead for a Firestore TTL policy
//
// One document per answer keeps every page far from Firestore's 1 MiB document cap, which the
// lightpaper hit on 2026-09-24 when history lived on the page document. Values are stored as a
// JSON STRING (`json`), because Firestore refuses nested arrays and a form answer can hold one.
//
// The Firestore implementation has no emulator test here; it is proven on the live host after
// each release that changes it. The memory implementation carries the contract tests.
import { randomUUID } from 'node:crypto'
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore'
import { MAX_MANY_PER_READER, type Shape } from './state.js'
import { applyReaction } from './reactions.js'

export type Writer = { key: string; uid?: string; email?: string; name: string | null; anonymous: boolean }
export type StateEntry = { id: string; artifactId: string; slot: string; shape: Shape; readerKey: string; writer: Omit<Writer, 'key'>; value: unknown; at: string }

export interface StateStore {
  entries(artifactId: string): Promise<StateEntry[]>
  set(input: { artifactId: string; slot: string; writer: Writer; value: unknown }): Promise<StateEntry>
  append(input: { artifactId: string; slot: string; writer: Writer; value: unknown }): Promise<StateEntry | { full: true }>
  remove(input: { artifactId: string; slot: string; readerKey: string; entryId?: string }): Promise<number>
  removeReader(artifactId: string, readerKey: string): Promise<number>
  /** Moves every answer on every page from one reader key to another, not just the page the
   *  reader signed in from: an anonymous reader who answered several pages before signing in
   *  must not have the rest stranded under the cookie that is about to be cleared. */
  moveReader(fromKey: string, to: Writer): Promise<number>
  /** Records one anonymous write and returns the count for that minute. The Firestore store
   *  stamps each counter with `expireAt` a day ahead, for a TTL policy to sweep. */
  countAnonWrite(artifactId: string, ipHash: string, minute: number): Promise<number>
  /** Every reader's entries in one slot on one page, for MAX_ENTRIES_PER_SLOT. */
  countSlot(artifactId: string, slot: string): Promise<number>
  /** Does this reader already hold a `one` answer in this slot? One document read. Optional so a
   *  host's own store keeps working; without it the route falls back to loading the page. */
  hasOne?(artifactId: string, slot: string, readerKey: string): Promise<boolean>
  /** Replace the value of one of THIS reader's own `many` entries (editing a comment), keeping its
   *  id and time. Null when no such entry is theirs. Optional so a host's own store keeps working;
   *  without it an edit answers 501. */
  replace?(input: { artifactId: string; slot: string; readerKey: string; entryId: string; value: unknown }): Promise<StateEntry | null>
  /** Every entry in one slot across ALL of this tenant's pages written strictly after `after` (an
   *  ISO time, compared as the stored `at` string), oldest first, at most `limit`. The comments
   *  feed reads it. Optional so a host's own store keeps working; without it the feed answers 501.
   *  The Firestore query needs a composite index on <base>State: slot ASC, at ASC. */
  slotSince?(slot: string, after: string, limit: number): Promise<StateEntry[]>
  /** Set or clear `resolved` on one `many` entry's value, whoever wrote it (resolving a comment
   *  thread, 0.33.0). Keeps the entry's id, writer and time. Null when the entry is not on this page
   *  in this slot. Only the resolve route calls it, after its own check of who is asking. Optional
   *  so a host's own store keeps working; without it the resolve route answers 501. */
  setResolved?(input: { artifactId: string; slot: string; entryId: string; resolved: unknown | null }): Promise<StateEntry | null>
  /** Add or take away one reader's emoji mark on one `many` entry's value, whoever wrote it (a
   *  reaction on a comment). Keeps the entry's id, writer and time; `by` is the reactor's reader key.
   *  Null when the entry is not on this page in this slot; `full` past a cap in reactions.ts. Only
   *  the state POST calls it, after its own check that the reactor may comment and can see the
   *  comment. The Firestore store runs it in a transaction, so two readers reacting at once both
   *  land. Optional so a host's own store keeps working; without it a reaction answers 501. */
  setReaction?(input: { artifactId: string; slot: string; entryId: string; by: string; emoji: string; on: boolean }): Promise<StateEntry | { full: true } | null>
}

export const readerKeyFor = {
  signedIn: (uid: string) => `u:${uid}`,
  anonymous: (id: string) => `a:${id}`,
  recipient: (rid: string) => `r:${rid}`,
  /** One browser on a group link, on a page with `comment_name: required`: the link and the id
   *  `browserIdFor` derives. `ridOfReaderKey` reads the link back out of either `r:` shape. */
  groupBrowser: (rid: string, browser: string) => `r:${rid}.${browser}`,
  /** The publisher's one reply in a thread, keyed by the thread's top comment. */
  publisher: (entryId: string) => `p:${entryId}`,
}

const writerOf = (w: Writer): Omit<Writer, 'key'> => ({
  ...(w.uid ? { uid: w.uid } : {}), ...(w.email ? { email: w.email } : {}), name: w.name, anonymous: w.anonymous,
})
/** The value with `resolved` set to the given resolution, or removed when it is null. */
const withResolved = (value: unknown, resolved: unknown | null): unknown => {
  const base = value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as Record<string, unknown>) } : {}
  if (resolved === null) delete base.resolved
  else base.resolved = structuredClone(resolved)
  return base
}
const oneId = (artifactId: string, slot: string, readerKey: string) => `${artifactId}__${slot}__${readerKey}`

type Stored = Omit<StateEntry, 'id' | 'value'> & { json: string }
const toEntry = (id: string, d: Stored): StateEntry => {
  const { json, ...rest } = d
  return { id, ...rest, value: JSON.parse(json) }
}
const toStored = (e: StateEntry): Stored => {
  const { id: _id, value, ...rest } = e
  return { ...rest, json: JSON.stringify(value) }
}

export function createStateStore(db: Firestore, base: string): StateStore {
  const col = () => db.collection(`${base}State`)
  const rate = () => db.collection(`${base}StateRate`)
  const load = async (q: FirebaseFirestore.Query) => (await q.get()).docs.map((d) => toEntry(d.id, d.data() as Stored))
  const store: StateStore = {
    entries: (artifactId) => load(col().where('artifactId', '==', artifactId)),
    async set({ artifactId, slot, writer, value }) {
      const e: StateEntry = { id: oneId(artifactId, slot, writer.key), artifactId, slot, shape: 'one', readerKey: writer.key, writer: writerOf(writer), value, at: new Date().toISOString() }
      await col().doc(e.id).set(toStored(e))
      return e
    },
    async append({ artifactId, slot, writer, value }) {
      const n = (await col().where('artifactId', '==', artifactId).where('slot', '==', slot).where('readerKey', '==', writer.key).count().get()).data().count
      if (n >= MAX_MANY_PER_READER) return { full: true }
      const ref = col().doc()
      const e: StateEntry = { id: ref.id, artifactId, slot, shape: 'many', readerKey: writer.key, writer: writerOf(writer), value, at: new Date().toISOString() }
      await ref.set(toStored(e))
      return e
    },
    async remove({ artifactId, slot, readerKey, entryId }) {
      const mine = (await load(col().where('artifactId', '==', artifactId).where('readerKey', '==', readerKey)))
        .filter((e) => e.slot === slot && (!entryId || e.id === entryId))
      await Promise.all(mine.map((e) => col().doc(e.id).delete()))
      return mine.length
    },
    async removeReader(artifactId, readerKey) {
      const mine = await load(col().where('artifactId', '==', artifactId).where('readerKey', '==', readerKey))
      await Promise.all(mine.map((e) => col().doc(e.id).delete()))
      return mine.length
    },
    async moveReader(fromKey, to) {
      const from = await load(col().where('readerKey', '==', fromKey))
      let moved = 0
      for (const e of from) {
        if (e.shape === 'one') {
          const target = col().doc(oneId(e.artifactId, e.slot, to.key))
          // The signed-in answer wins over one given anonymously on this device.
          if (!(await target.get()).exists) {
            await target.set(toStored({ ...e, id: target.id, readerKey: to.key, writer: writerOf(to) }))
            moved++
          }
          await col().doc(e.id).delete()
        } else {
          await col().doc(e.id).update({ readerKey: to.key, writer: writerOf(to) })
          moved++
        }
      }
      return moved
    },
    async countAnonWrite(artifactId, ipHash, minute) {
      const ref = rate().doc(`${artifactId}__${ipHash}__${minute}`)
      await ref.set({ count: FieldValue.increment(1), at: new Date().toISOString(), expireAt: Timestamp.fromMillis(Date.now() + 86_400_000) }, { merge: true })
      return ((await ref.get()).data()?.count as number) ?? 1
    },
    async countSlot(artifactId, slot) {
      return (await col().where('artifactId', '==', artifactId).where('slot', '==', slot).count().get()).data().count
    },
    hasOne: async (artifactId, slot, readerKey) => (await col().doc(oneId(artifactId, slot, readerKey)).get()).exists,
    async replace({ artifactId, slot, readerKey, entryId, value }) {
      const ref = col().doc(entryId)
      const snap = await ref.get()
      if (!snap.exists) return null
      const e = toEntry(snap.id, snap.data() as Stored)
      if (e.artifactId !== artifactId || e.slot !== slot || e.readerKey !== readerKey || e.shape !== 'many') return null
      await ref.update({ json: JSON.stringify(value) })
      return { ...e, value }
    },
    // One indexed range query over the tenant's whole collection: equality on slot, range and
    // order on at. Needs the composite index (slot ASC, at ASC) on <base>State, or Firestore
    // refuses the query with FAILED_PRECONDITION and a link that creates it.
    slotSince: (slot, after, limit) => load(col().where('slot', '==', slot).where('at', '>', after).orderBy('at').limit(limit)),
    async setResolved({ artifactId, slot, entryId, resolved }) {
      const ref = col().doc(entryId)
      const snap = await ref.get()
      if (!snap.exists) return null
      const e = toEntry(snap.id, snap.data() as Stored)
      if (e.artifactId !== artifactId || e.slot !== slot || e.shape !== 'many') return null
      const value = withResolved(e.value, resolved)
      await ref.update({ json: JSON.stringify(value) })
      return { ...e, value }
    },
    setReaction: ({ artifactId, slot, entryId, by, emoji, on }) => db.runTransaction(async (tx) => {
      const ref = col().doc(entryId)
      const snap = await tx.get(ref)
      if (!snap.exists) return null
      const e = toEntry(snap.id, snap.data() as Stored)
      if (e.artifactId !== artifactId || e.slot !== slot || e.shape !== 'many') return null
      const r = applyReaction(e.value, { by, emoji, on, at: new Date().toISOString() })
      if ('full' in r) return { full: true as const }
      if (r.changed) tx.update(ref, { json: JSON.stringify(r.value) })
      return { ...e, value: r.value }
    }),
  }
  return store
}

/** The same contract in memory: for tests, and for hosts' own tests. */
export function createMemoryStateStore(): StateStore {
  const docs = new Map<string, StateEntry>()
  const counts = new Map<string, number>()
  const of = (artifactId: string, readerKey?: string) =>
    [...docs.values()].filter((e) => e.artifactId === artifactId && (!readerKey || e.readerKey === readerKey))
  return {
    entries: async (artifactId) => of(artifactId).map((e) => structuredClone(e)),
    async set({ artifactId, slot, writer, value }) {
      const e: StateEntry = { id: oneId(artifactId, slot, writer.key), artifactId, slot, shape: 'one', readerKey: writer.key, writer: writerOf(writer), value: structuredClone(value), at: new Date().toISOString() }
      docs.set(e.id, e)
      return structuredClone(e)
    },
    async append({ artifactId, slot, writer, value }) {
      if (of(artifactId, writer.key).filter((e) => e.slot === slot).length >= MAX_MANY_PER_READER) return { full: true }
      const e: StateEntry = { id: randomUUID(), artifactId, slot, shape: 'many', readerKey: writer.key, writer: writerOf(writer), value: structuredClone(value), at: new Date().toISOString() }
      docs.set(e.id, e)
      return structuredClone(e)
    },
    async remove({ artifactId, slot, readerKey, entryId }) {
      const mine = of(artifactId, readerKey).filter((e) => e.slot === slot && (!entryId || e.id === entryId))
      for (const e of mine) docs.delete(e.id)
      return mine.length
    },
    async removeReader(artifactId, readerKey) {
      const mine = of(artifactId, readerKey)
      for (const e of mine) docs.delete(e.id)
      return mine.length
    },
    async moveReader(fromKey, to) {
      let moved = 0
      for (const e of [...docs.values()].filter((e) => e.readerKey === fromKey)) {
        docs.delete(e.id)
        if (e.shape === 'one') {
          const id = oneId(e.artifactId, e.slot, to.key)
          if (docs.has(id)) continue
          docs.set(id, { ...e, id, readerKey: to.key, writer: writerOf(to) })
        } else {
          docs.set(e.id, { ...e, readerKey: to.key, writer: writerOf(to) })
        }
        moved++
      }
      return moved
    },
    async countAnonWrite(artifactId, ipHash, minute) {
      const k = `${artifactId}__${ipHash}__${minute}`
      const n = (counts.get(k) ?? 0) + 1
      counts.set(k, n)
      return n
    },
    countSlot: async (artifactId, slot) => of(artifactId).filter((e) => e.slot === slot).length,
    hasOne: async (artifactId, slot, readerKey) => docs.has(oneId(artifactId, slot, readerKey)),
    async replace({ artifactId, slot, readerKey, entryId, value }) {
      const e = docs.get(entryId)
      if (!e || e.artifactId !== artifactId || e.slot !== slot || e.readerKey !== readerKey || e.shape !== 'many') return null
      const next = { ...e, value: structuredClone(value) }
      docs.set(entryId, next)
      return structuredClone(next)
    },
    async setResolved({ artifactId, slot, entryId, resolved }) {
      const e = docs.get(entryId)
      if (!e || e.artifactId !== artifactId || e.slot !== slot || e.shape !== 'many') return null
      const next = { ...e, value: withResolved(e.value, resolved) }
      docs.set(entryId, next)
      return structuredClone(next)
    },
    async setReaction({ artifactId, slot, entryId, by, emoji, on }) {
      const e = docs.get(entryId)
      if (!e || e.artifactId !== artifactId || e.slot !== slot || e.shape !== 'many') return null
      const r = applyReaction(e.value, { by, emoji, on, at: new Date().toISOString() })
      if ('full' in r) return { full: true }
      const next = { ...e, value: structuredClone(r.value) }
      docs.set(entryId, next)
      return structuredClone(next)
    },
    slotSince: async (slot, after, limit) => [...docs.values()]
      .filter((e) => e.slot === slot && e.at > after)
      .sort((x, y) => x.at.localeCompare(y.at) || x.id.localeCompare(y.id))
      .slice(0, limit)
      .map((e) => structuredClone(e)),
  }
}
