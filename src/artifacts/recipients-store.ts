// Who a per-reader page was sent to, and what each link did with it. Host-side only, like the
// access list: the file never names a reader. Collections under `base`:
//   <base>Recipients/<artifactId>                 { recipients: { <rid>: Recipient }, expireAt, keep }
//   <base>RecipientViews/<artifactId>__<rid>__<session>  ViewDoc
//   <base>RecipientRefusals/<auto>                MintRefusal (supersuit-dev#6557)
//   <base>RecipientTokens/<key>                   { expireAt } (a Firestore TTL policy may sweep it)
import type { Firestore } from 'firebase-admin/firestore'
import { newRid, ridOfReaderKey } from './recipients.js'
import { readOfDeck, type DeckRead, type DeckVersions } from './deck-summary.js'
import { DEFAULT_GOAL, MAX_CLICKS_PER_SESSION, goalCta, outcomeThresholds, type ArtifactGoal, type Outcome, type OutcomeThresholds } from './goal.js'

/** `sentAt`: when the sender says the link reached the reader (the publish key marks it). A view
 *  that began before then was not the reader's, whoever rendered it. */
/** `mintedBy` (supersuit-dev#6557): the account id of whoever this host let make the link, or
 *  LEGACY_KEY for the shared publish key. Never an email. Absent on a link made before it was kept. */
export const LEGACY_KEY = 'legacy-key'
export type Recipient = { rid: string; label: string; note?: string; owner?: true; group?: true; addedAt: string; revokedAt?: string; closesAt?: string | null; sentAt?: string; provenance?: Provenance; parent?: string; forwardedBy?: ForwardedBy; mintedBy?: string }
/** A mint this host refused: which page, whose account (never an email), why and when. */
export type MintRefusal = { artifactId: string; by: string; reason: string; at: string }
/** Who made a forward link (0.56.0): the signed-in reader, or on a `forward: open` page the link
 *  they made it from. */
export type ForwardedBy = { uid: string; email: string; name: string | null } | { rid: string; label: string }
/** Who minted a link, on whose authority, and when (a superlink, 0.53.0): `actor` is a person by
 *  hand or "<person>'s Pluma"; `authority` is the request, recurrent or approval it acted under, with
 *  `link` to the session or message where one exists; `funnel` and `stage` name the funnel step the
 *  link was sent to move someone from, so a funnel move citing its opens has provenance. */
export type Provenance = { actor: string; authority: string; at: string; link?: string; funnel?: string; stage?: string; subject?: string }
export type RecipientsRecord = { recipients: Record<string, Recipient>; expireAt: string | null; keep: boolean; revokedAll?: string }
/** `clicks` (issue #12): each CTA the reader pressed in this session, in order. Absent on a view
 *  recorded before clicks existed, which reads as none. */
export type ViewDoc = { artifactId: string; rid: string; session: string; device: string; firstAt: string; lastAt: string; activeSeconds: number; plays: Record<string, number>; clicks?: { cta: string; at: string }[]
  /** (0.74.0) Each recording a play reached the last word of in this session, once each. */
  listened?: string[]
  /** What the beats of a deck add, and only they. `version` is the newest version that was read. `places` is
   *  the seconds on each slide (`<slide>`) and in each claim (`<slide>/<claim>`), 0 for one that was only
   *  passed. `live` is the seconds with a live web page in that claim, which are not in `places`. */
  version?: number; places?: Record<string, number>; live?: Record<string, number>
  /** Each claim that was opened, the first MAX_OPENED, at the server's own time. */
  opened?: { at: string; place: string; how: string }[]
  /** Where the reader was last. */
  last?: string
  /** The numbers of the last MAX_REPORTS beats, so that one which arrives twice counts once. */
  reports?: number[] }
/** What one beat of a deck says. The route has checked its shape and its size. */
export type DeckBeat = { report: number; version: number; places: Record<string, number>; live: Record<string, number>; opened: { place: string; how: 'tap' | 'key' | 'search' | 'link' }[]; at?: string }
/** The most that one visit keeps: names of slides and claims, openings, numbers of beats, and names of
 *  recordings. A browser that is not the page can send any name, and the store takes no record over 1 MiB. */
export const MAX_PLACES = 500
export const MAX_OPENED = 300
const MAX_REPORTS = 100
export const MAX_PLAYED = 1000
/** What rendered the link before it was sent: never counted as the reader, shown so a publisher
 *  can see it happened (usually themselves, checking the page). Null when no send was recorded. */
export type BeforeSend = { sessions: number; devices: number; activeSeconds: number; firstAt: string | null } | null
/** One reader's line. The fields from `lastOpenAt` on (issue #12) are the send's outcome, every one
 *  of them under the before-send rule: `opens` is each of the reader's sessions, `clicks` each CTA
 *  they pressed, `outcome` the highest rung of OUTCOMES the send reached, `succeeded` whether it
 *  reached the page's `goal`, and `daysSinceSent` whole days from `sentAt` (null with no send). */
export type RecipientSummary = { rid: string; label: string; group: boolean; revoked: boolean; closesAt: string | null; sentAt: string | null; provenance: Provenance | null; parent: string | null; forwardedBy: ForwardedBy | null; mintedBy: string | null; beforeSend: BeforeSend; opened: boolean; firstOpenAt: string | null; cameBack: boolean; activeSeconds: number; plays: number; devices: number; comments: { id: string | null; parent: string | null; at: string; text: string }[]
  lastOpenAt: string | null; sessions: number; opens: { at: string; activeSeconds: number; device: string }[]; clicks: { cta: string; at: string }[]
  /** (0.74.0) Whether a play of the page's recording reached its last word. */
  listened: boolean
  goal: ArtifactGoal; outcome: Outcome; succeeded: boolean; daysSinceSent: number | null
  /** On a deck, for a reader who opened it: what they read, by slide and by claim (deck-summary.ts). */
  deck?: DeckRead }
/** What summarizeViews measures outcomes by: the page's goal (default read), the thresholds (default
 *  OUTCOME_THRESHOLDS) and the clock `daysSinceSent` counts to (default now). `deck` is given on a deck
 *  alone (`deckVersions`), and then each reader who opened it has a `deck` too. */
export type SummarizeOptions = { goal?: ArtifactGoal; thresholds?: Partial<OutcomeThresholds>; now?: Date; deck?: DeckVersions }
type NewRecipient = { label: string; note?: string; owner?: boolean; group?: boolean; closesAt?: string; provenance?: Provenance; parent?: string; forwardedBy?: ForwardedBy; mintedBy?: string }
export interface RecipientsStore {
  get(artifactId: string): Promise<RecipientsRecord | null>
  add(artifactId: string, input: NewRecipient[]): Promise<Recipient[]>
  revoke(artifactId: string, rids: string[] | '*'): Promise<string[]>
  /** Set (an ISO time) or clear (null) the feedback window of the named readers, or of every reader
   *  with '*'. Never the owner's. Returns the rids changed. Optional so a host's own store keeps
   *  working; without it the recipients route answers 501 to a `closes` change. */
  setCloses?(artifactId: string, rids: string[] | '*', closesAt: string | null): Promise<string[]>
  /** Mark the named readers' links (or every non-owner's, with '*') as sent at `sentAt`. The
   *  earliest mark stands: a resend never moves it later. Returns the rids changed. Optional so a
   *  host's own store keeps working; without it the recipients route answers 501 to a `sent` mark. */
  setSent?(artifactId: string, rids: string[] | '*', sentAt: string): Promise<string[]>
  setExpiry(artifactId: string, expireAt: string | null): Promise<void>
  useToken(key: string, expiresAt: number): Promise<boolean>
  /** `click` (issue #12): a CTA id the reader pressed, kept on the session with its time. `deck`: what a
   *  beat from a deck says. One whose number is there already changes nothing. */
  recordView(v: { artifactId: string; rid: string; session: string; device: string; at: string; addSeconds: number; play?: string; click?: string; listened?: string; deck?: DeckBeat }): Promise<void>
  views(artifactId: string): Promise<ViewDoc[]>
  expiring(nowIso: string): Promise<string[]>
  forget(artifactId: string): Promise<void>
  /** Keep a refused mint. Optional so a host's own store keeps working; the route logs it either way. */
  recordRefusal?(r: MintRefusal): Promise<void>
  refusals?(artifactId: string): Promise<MintRefusal[]>
}

export const CAME_BACK_MS = 3_600_000
const LABEL_MAX = 60
const NOTE_MAX = 2000

function makeRecipients(input: NewRecipient[], taken: Set<string>): Recipient[] {
  const at = new Date().toISOString()
  return input.map((i) => {
    const label = String(i.label ?? '').trim().slice(0, LABEL_MAX)
    if (!label) throw new Error('a reader needs a label')
    let rid = newRid()
    while (taken.has(rid)) rid = newRid()
    taken.add(rid)
    const note = typeof i.note === 'string' && i.note.trim() ? i.note.trim().slice(0, NOTE_MAX) : undefined
    // The owner never carries a window: setCloses skips them and the page hides the closed state
    // from them, so one stored here would offer Share on their link and then refuse it.
    return { rid, label, addedAt: at, ...(note ? { note } : {}), ...(i.owner ? { owner: true as const } : {}), ...(i.group ? { group: true as const } : {}), ...(typeof i.closesAt === 'string' && !i.owner ? { closesAt: i.closesAt } : {}), ...(i.provenance ? { provenance: { ...i.provenance } } : {}), ...(i.parent ? { parent: i.parent } : {}), ...(i.forwardedBy ? { forwardedBy: { ...i.forwardedBy } } : {}), ...(i.mintedBy ? { mintedBy: i.mintedBy } : {}) }
  })
}

function revokeIn(rec: RecipientsRecord, rids: string[] | '*'): string[] {
  const at = new Date().toISOString()
  const hit: string[] = []
  for (const r of Object.values(rec.recipients)) {
    if (r.revokedAt || (rids !== '*' && !rids.includes(r.rid))) continue
    r.revokedAt = at
    hit.push(r.rid)
  }
  if (rids === '*') rec.revokedAll = at
  return hit
}

function closeIn(rec: RecipientsRecord, rids: string[] | '*', closesAt: string | null): string[] {
  const hit: string[] = []
  for (const r of Object.values(rec.recipients)) {
    if (r.owner || (rids !== '*' && !rids.includes(r.rid))) continue
    r.closesAt = closesAt
    hit.push(r.rid)
  }
  return hit
}

function sentIn(rec: RecipientsRecord, rids: string[] | '*', sentAt: string): string[] {
  const hit: string[] = []
  for (const r of Object.values(rec.recipients)) {
    if (r.owner || (rids !== '*' && !rids.includes(r.rid))) continue
    // Earliest wins. A later resend cannot hide opens that happened after the first send, and an
    // earlier time corrects a mark written late.
    if (r.sentAt && Date.parse(r.sentAt) <= Date.parse(sentAt)) continue
    r.sentAt = sentAt
    hit.push(r.rid)
  }
  return hit
}

/** Each name's seconds, added. A name can be one that every object has, like `constructor`. */
function addSeconds(prev: Record<string, number> | undefined, more: Record<string, number>): Record<string, number> {
  const all = new Map(Object.entries(prev ?? {}))
  for (const [name, n] of Object.entries(more)) if (all.has(name) || all.size < MAX_PLACES) all.set(name, (all.get(name) ?? 0) + n)
  return Object.fromEntries(all)
}

function addView(prev: ViewDoc | undefined, v: Parameters<RecipientsStore['recordView']>[0]): ViewDoc {
  if (prev && v.deck && prev.reports?.includes(v.deck.report)) return prev
  const doc: ViewDoc = prev ? { ...prev, plays: { ...prev.plays }, ...(prev.clicks ? { clicks: [...prev.clicks] } : {}), ...(prev.listened ? { listened: [...prev.listened] } : {}) } : { artifactId: v.artifactId, rid: v.rid, session: v.session, device: v.device, firstAt: v.at, lastAt: v.at, activeSeconds: 0, plays: {} }
  doc.activeSeconds += Math.max(0, Math.min(60, v.addSeconds))
  if (v.at > doc.lastAt) doc.lastAt = v.at
  if (v.play && (Object.hasOwn(doc.plays, v.play) || Object.keys(doc.plays).length < MAX_PLAYED)) doc.plays[v.play] = (Object.hasOwn(doc.plays, v.play) ? doc.plays[v.play] : 0) + 1
  if (v.click && (doc.clicks?.length ?? 0) < MAX_CLICKS_PER_SESSION) doc.clicks = [...(doc.clicks ?? []), { cta: v.click, at: v.at }]
  if (v.listened && !doc.listened?.includes(v.listened) && (doc.listened?.length ?? 0) < MAX_CLICKS_PER_SESSION) doc.listened = [...(doc.listened ?? []), v.listened]
  if (v.deck) {
    const { report, version, places, live, opened, at } = v.deck
    doc.version = Math.max(doc.version ?? 0, version)
    doc.places = addSeconds(doc.places, places)
    doc.live = addSeconds(doc.live, live)
    doc.opened = [...(doc.opened ?? []), ...opened.map(({ place, how }) => ({ at: v.at, place, how }))].slice(0, MAX_OPENED)
    if (at) doc.last = at
    doc.reports = [...(doc.reports ?? []), report].slice(-MAX_REPORTS)
  }
  return doc
}

const viewId = (artifactId: string, rid: string, session: string) => `${artifactId}__${rid}__${session}`

export function memoryRecipientsStore(): RecipientsStore {
  const recs = new Map<string, RecipientsRecord>()
  const views = new Map<string, ViewDoc>()
  const tokens = new Set<string>()
  const refused: MintRefusal[] = []
  return {
    async get(id) { const r = recs.get(id); return r ? structuredClone(r) : null },
    async add(id, input) {
      const rec = recs.get(id) ?? { recipients: {}, expireAt: null, keep: false }
      const out = makeRecipients(input, new Set(Object.keys(rec.recipients)))
      for (const r of out) rec.recipients[r.rid] = r
      recs.set(id, rec)
      return structuredClone(out)
    },
    async revoke(id, rids) { const rec = recs.get(id); return rec ? revokeIn(rec, rids) : [] },
    async setCloses(id, rids, closesAt) { const rec = recs.get(id); return rec ? closeIn(rec, rids, closesAt) : [] },
    async setSent(id, rids, sentAt) { const rec = recs.get(id); return rec ? sentIn(rec, rids, sentAt) : [] },
    async setExpiry(id, expireAt) {
      const rec = recs.get(id) ?? { recipients: {}, expireAt: null, keep: false }
      rec.expireAt = expireAt
      rec.keep = expireAt === null
      recs.set(id, rec)
    },
    async useToken(key) { if (tokens.has(key)) return false; tokens.add(key); return true },
    async recordView(v) { const k = viewId(v.artifactId, v.rid, v.session); views.set(k, addView(views.get(k), v)) },
    async views(id) { return [...views.values()].filter((v) => v.artifactId === id).map((v) => structuredClone(v)) },
    async expiring(now) { return [...recs.entries()].filter(([, r]) => r.expireAt && r.expireAt <= now).map(([id]) => id) },
    async forget(id) { recs.delete(id); for (const k of [...views.keys()]) if (k.startsWith(`${id}__`)) views.delete(k) },
    async recordRefusal(r) { refused.push({ ...r }) },
    async refusals(id) { return refused.filter((r) => r.artifactId === id).map((r) => ({ ...r })) },
  }
}

export function createRecipientsStore(db: Firestore, base: string): RecipientsStore {
  const recsCol = () => db.collection(`${base}Recipients`)
  const viewsCol = () => db.collection(`${base}RecipientViews`)
  const tokensCol = () => db.collection(`${base}RecipientTokens`)
  const refusalsCol = () => db.collection(`${base}RecipientRefusals`)
  const read = async (id: string): Promise<RecipientsRecord | null> => {
    const snap = await recsCol().doc(id).get()
    if (!snap.exists) return null
    const d = snap.data() as Partial<RecipientsRecord>
    return { recipients: d.recipients ?? {}, expireAt: d.expireAt ?? null, keep: d.keep === true, ...(d.revokedAll ? { revokedAll: d.revokedAll } : {}) }
  }
  return {
    get: read,
    async add(id, input) {
      const rec = (await read(id)) ?? { recipients: {}, expireAt: null, keep: false }
      const out = makeRecipients(input, new Set(Object.keys(rec.recipients)))
      // Write only the readers: a merge deep-merges the map and leaves expireAt/keep alone, so a
      // Keep that landed after the read above is never put back to keep:false.
      const patch: Record<string, unknown> = { recipients: Object.fromEntries(out.map((r) => [r.rid, r])) }
      await recsCol().doc(id).set(patch, { merge: true })
      return out
    },
    async revoke(id, rids) {
      const rec = await read(id)
      if (!rec) return []
      const hit = revokeIn(rec, rids)
      if (!hit.length && rids !== '*') return hit
      const patch: Record<string, unknown> = { recipients: Object.fromEntries(hit.map((rid) => [rid, { revokedAt: rec.recipients[rid].revokedAt }])) }
      if (rec.revokedAll) patch.revokedAll = rec.revokedAll
      await recsCol().doc(id).set(patch, { merge: true })
      return hit
    },
    async setCloses(id, rids, closesAt) {
      const rec = await read(id)
      if (!rec) return []
      const hit = closeIn(rec, rids, closesAt)
      if (!hit.length) return hit
      // A merge writes only this field on these readers: a revoke or an expiry that landed after the
      // read above is left alone. `null` clears the window (read back as no window).
      await recsCol().doc(id).set({ recipients: Object.fromEntries(hit.map((rid) => [rid, { closesAt }])) }, { merge: true })
      return hit
    },
    async setSent(id, rids, sentAt) {
      const rec = await read(id)
      if (!rec) return []
      const hit = sentIn(rec, rids, sentAt)
      if (!hit.length) return hit
      await recsCol().doc(id).set({ recipients: Object.fromEntries(hit.map((rid) => [rid, { sentAt }])) }, { merge: true })
      return hit
    },
    async setExpiry(id, expireAt) {
      await recsCol().doc(id).set({ expireAt, keep: expireAt === null }, { merge: true })
    },
    async useToken(key, expiresAt) {
      // A Date is a Firestore Timestamp, which is what a TTL policy on `expireAt` reads.
      try { await tokensCol().doc(key).create({ expireAt: new Date(expiresAt) }); return true }
      catch (e) { if ((e as { code?: number }).code === 6) return false; throw e }
    },
    async recordView(v) {
      const ref = viewsCol().doc(viewId(v.artifactId, v.rid, v.session))
      // Two signals of one visit can arrive together, and both count. The store runs this again when the
      // record changed under it, so it only reads, adds and writes. A host's own stand-in may have no
      // transactions; there two at the same moment can still lose one, and all the others count.
      if (typeof db.runTransaction !== 'function') {
        const snap = await ref.get()
        await ref.set(addView(snap.exists ? (snap.data() as ViewDoc) : undefined, v))
        return
      }
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref)
        tx.set(ref, addView(snap.exists ? (snap.data() as ViewDoc) : undefined, v))
      })
    },
    async views(id) {
      const snap = await viewsCol().where('artifactId', '==', id).get()
      return snap.docs.map((d) => d.data() as ViewDoc)
    },
    async expiring(now) {
      const snap = await recsCol().where('expireAt', '<=', now).get()
      return snap.docs.filter((d) => (d.data() as RecipientsRecord).expireAt).map((d) => d.id)
    },
    async forget(id) {
      await recsCol().doc(id).delete()
      const snap = await viewsCol().where('artifactId', '==', id).get()
      for (const d of snap.docs) await d.ref.delete()
    },
    async recordRefusal(r) { await refusalsCol().add({ ...r }) },
    async refusals(id) {
      const snap = await refusalsCol().where('artifactId', '==', id).get()
      return snap.docs.map((d) => d.data() as MintRefusal).sort((a, b) => a.at.localeCompare(b.at))
    },
  }
}

/** One reader's visits, oldest first, by whether the link had reached them.
 *  A RENDER BEFORE THE SEND IS NEVER THE READER (2026-10-25). The link was opened on the
 *  sender's side while the text waited on approval, and the reader was reported as having
 *  read a page that had not reached them. Nobody can have received a link before it was sent,
 *  so a session that began earlier is someone else's, and so is every session on that same
 *  device: the device had the link before the reader did. This decides by the send, not by
 *  guessing at user agents, so it holds for any renderer (a person checking the page, a
 *  preview that runs scripts) and costs a real reader nothing: their opens come after.
 *  Kept at read time, never by refusing to record, so a send marked late reclassifies. */
function bySend(r: Recipient, views: ViewDoc[]) {
  const all = views.filter((v) => v.rid === r.rid).sort((a, b) => a.firstAt.localeCompare(b.firstAt))
  const sentMs = r.sentAt ? Date.parse(r.sentAt) : NaN
  const pre = Number.isFinite(sentMs) ? all.filter((v) => Date.parse(v.firstAt) < sentMs) : []
  const preDevices = new Set(pre.map((v) => v.device))
  return { sentMs, preDevices, early: all.filter((v) => preDevices.has(v.device)), mine: all.filter((v) => !preDevices.has(v.device)) }
}

/** The visits that `summarizeViews` counts, of every reader: none of the owner's, and none from before the send. */
export const readerViews = (rec: RecipientsRecord, views: ViewDoc[]): ViewDoc[] =>
  Object.values(rec.recipients).filter((r) => !r.owner).flatMap((r) => bySend(r, views).mine)

/** One line per reader (never the owner), in the order they were added. */
export function summarizeViews(rec: RecipientsRecord, views: ViewDoc[], comments: { readerKey: string; id?: string | null; parent?: string | null; at: string; text: string }[], opts: SummarizeOptions = {}): RecipientSummary[] {
  const goal = opts.goal ?? DEFAULT_GOAL
  const t = outcomeThresholds(opts.thresholds)
  const nowMs = (opts.now ?? new Date()).getTime()
  const cta = goalCta(goal)
  return Object.values(rec.recipients).filter((r) => !r.owner).sort((a, b) => a.addedAt.localeCompare(b.addedAt)).map((r) => {
    const { sentMs, preDevices, early, mine } = bySend(r, views)
    const firsts = mine.map((v) => Date.parse(v.firstAt))
    const activeSeconds = mine.reduce((n, v) => n + v.activeSeconds, 0)
    const theirs = comments.filter((c) => ridOfReaderKey(c.readerKey) === r.rid)
    const clicks = mine.flatMap((v) => v.clicks ?? []).sort((a, b) => a.at.localeCompare(b.at))
    // The outcome, by the same rule: a comment written before the send was not the reader's either.
    const responded = theirs.some((c) => !Number.isFinite(sentMs) || !(Date.parse(c.at) < sentMs))
    const acted = goal === 'respond' ? responded : cta !== null && clicks.some((c) => c.cta === cta)
    const read = mine.length > 0 && activeSeconds >= t.readSeconds
    const returned = firsts.length > 1 && firsts[firsts.length - 1] - firsts[0] >= t.returnGapMs
    // A play to the last word, by the same rule: only the reader's own sessions count.
    const listened = mine.some((v) => (v.listened?.length ?? 0) > 0)
    const outcome: Outcome = acted ? 'acted' : listened ? 'listened' : returned ? 'returned' : read ? 'read' : mine.length ? 'opened' : 'not-opened'
    return {
      rid: r.rid, label: r.label, group: r.group === true, revoked: !!r.revokedAt, closesAt: r.closesAt ?? null,
      sentAt: r.sentAt ?? null,
      provenance: r.provenance ?? null,
      parent: r.parent ?? null,
      forwardedBy: r.forwardedBy ?? null,
      mintedBy: r.mintedBy ?? null,
      beforeSend: Number.isFinite(sentMs) ? { sessions: early.length, devices: preDevices.size, activeSeconds: early.reduce((n, v) => n + v.activeSeconds, 0), firstAt: early[0]?.firstAt ?? null } : null,
      opened: mine.length > 0,
      firstOpenAt: mine[0]?.firstAt ?? null,
      cameBack: firsts.length > 1 && firsts[firsts.length - 1] - firsts[0] >= CAME_BACK_MS,
      activeSeconds,
      plays: mine.reduce((n, v) => n + Object.values(v.plays).reduce((a, b) => a + b, 0), 0),
      devices: new Set(mine.map((v) => v.device)).size,
      comments: theirs.map((c) => ({ id: c.id ?? null, parent: c.parent ?? null, at: c.at, text: c.text })),
      lastOpenAt: mine[mine.length - 1]?.firstAt ?? null,
      sessions: mine.length,
      opens: mine.map((v) => ({ at: v.firstAt, activeSeconds: v.activeSeconds, device: v.device })),
      clicks,
      listened,
      goal, outcome,
      // `read` succeeds on reading, `listen` on a play to the last word; every other goal only on its action.
      succeeded: goal === 'read' ? read : goal === 'listen' ? listened : acted,
      daysSinceSent: Number.isFinite(sentMs) ? Math.max(0, Math.floor((nowMs - sentMs) / 86_400_000)) : null,
      ...(opts.deck && mine.length ? { deck: readOfDeck(mine, opts.deck.versions, opts.deck.current) } : {}),
    }
  })
}
