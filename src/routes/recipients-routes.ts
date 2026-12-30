// The per-reader routes. SEEN is public (the page calls it); everything else needs the publish key.
import { NextResponse, type NextRequest } from 'next/server'
import { RID_RE, usableSecret, beatKey, isUnfurlAgent, ridLink, ridCookieName, verifyRenderToken, verifyRid } from '../artifacts/recipients.js'
import { GRANT_COOKIE, signInUrl, verifyGrant } from '../artifacts/reader.js'
import { perReaderGate, privateNamesIn } from './per-reader.js'
import { deckNumbersOf, deckVersions } from '../artifacts/deck-summary.js'
import { LEGACY_KEY, readerViews, summarizeViews, type DeckBeat, type ForwardedBy, type Provenance, type RecipientsStore } from '../artifacts/recipients-store.js'
import { COMMENTS_SLOT } from '../artifacts/comments.js'
import { CTA_ID, ctasIn, outcomeThresholds, type OutcomeThresholds } from '../artifacts/goal.js'
import { PLACE } from '../artifacts/deck.js'
import { readerMarkdown } from '../artifacts/hidden-comments.js'
import type { ArtifactStore } from '../artifacts/store.js'
import type { StateStore } from '../artifacts/state-store.js'
import type { ArtifactAssets } from '../artifacts/assets.js'
import { ARTIFACT_ID_RE } from './ids.js'
import { keyOrOwner } from './owner-auth.js'
import type { Reader } from '../artifacts/reader.js'
import type { Caller } from '../artifacts/auth.js'

/** Is the holder of this pass on the list for this host, right now? Throw when the list cannot be
 *  reached: the mint is then refused with a 503, never let through. `status` 401 is a pass the list
 *  itself will not take, so the caller may ask for a new one; anything else is a 403. */
export type CheckMinter = (pass: string) => Promise<{ allowed: true; uid: string } | { allowed: false; reason: string; status?: 401 | 403 }>

type Params = { params: Promise<{ id: string }> }
export type RecipientsRoutesCtx = {
  store: ArtifactStore
  recipients?: RecipientsStore
  recipientSecret?: () => string | undefined
  publishKey: () => string | undefined
  state?: StateStore
  assets?: ArtifactAssets
  pageUrl: (id: string) => string
  authed: (r: Request) => boolean
  /** Who the Bearer is (artifacts/auth.ts callerOf). With it, a mint is checked against this host's
   *  list and recorded under the minter's account id. Absent, `authed` alone decides, as before. */
  caller?: (r: Request) => Caller | null
  /** A host whose list lives elsewhere asks it on every mint by pass (config `checkMinter`). */
  checkMinter?: CheckMinter
  /** Where the sweep reports a page it skipped or could not finish. Defaults to console.warn. */
  log?: (message: string) => void
  /** For FORWARD: who is signed in (the grant cookie's secret), where to send someone to sign in,
   *  and this host's own address, the only origin a forward may be asked from. */
  readerSecret?: () => string | undefined
  /** The owner or one of this host's admins: with `readerSecret` and `siteUrl`, RECIPIENTS and
   *  VIEWS also take them signed in, not only the publish key (the owner panel). Absent, key only. */
  isAdmin?: (reader: Reader | null) => boolean
  signInOrigin?: string
  siteUrl?: string
  /** The outcome thresholds `GET /views` measures by (issue #12), over OUTCOME_THRESHOLDS. A caller
   *  may move `readSeconds` per request with `?readSeconds=<n>`. */
  outcomes?: Partial<OutcomeThresholds>
}
/** How many forward links one reader may make on one page in a day. */
export const FORWARDS_PER_DAY = 20
const TO_MAX = 60
// Session and device ids become part of a stored view's id, so only a short plain shape is let in.
const SESSION = /^[a-z0-9]{1,32}$/
const MEDIA = /^[A-Za-z0-9][A-Za-z0-9._-]{0,140}$/
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/
const SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/
const DECK_KEYS = ['report', 'version', 'places', 'live', 'opened', 'at']
/** The most that one beat of a deck says. The page never sends more (reader/place-clock.ts). */
const MOST_PLACES = 60, MOST_OPENED = 20, MOST_SECONDS = 20
const HOWS = ['tap', 'key', 'search', 'link']
/** What a beat from a deck says of its slides and claims, held to its shape and its size alone. The page is
 *  not read: the owner's numbers leave out a name that no version of it had. Undefined for a beat of any
 *  other page, and null for one that is refused. */
function readDeckBeat(b: Record<string, unknown>): DeckBeat | null | undefined {
  if (!DECK_KEYS.some((k) => b[k] !== undefined)) return undefined
  const isWhole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to
  const isPlace = (v: unknown): v is string => typeof v === 'string' && PLACE.test(v)
  const { report, version, seconds, places = {}, live = {}, opened = [], at } = b
  if (!isWhole(report, 1, Number.MAX_SAFE_INTEGER) || !isWhole(version, 1, 1e6) || !isWhole(seconds, 0, MOST_SECONDS)) return null
  for (const by of [places, live]) {
    if (!by || typeof by !== 'object' || Array.isArray(by)) return null
    const all = Object.entries(by)
    if (all.length > MOST_PLACES || !all.every(([name, n]) => isPlace(name) && isWhole(n, 0, MOST_SECONDS))) return null
  }
  if (!Array.isArray(opened) || opened.length > MOST_OPENED || (at !== undefined && !isPlace(at))) return null
  if (!opened.every((o) => isPlace(o?.place) && o.place.includes('/') && HOWS.includes(o.how))) return null
  return { report, version, places: places as DeckBeat['places'], live: live as DeckBeat['live'], opened: opened.map(({ place, how }) => ({ place, how })), ...(at ? { at: at as string } : {}) }
}
/** A reader's provenance as sent, checked: who minted the link, on whose authority, when (default
 *  now), and the funnel step it serves. -> the clean record, or the reason it is refused. */
export function readProvenance(v: unknown, now: Date = new Date()): { ok: true; value: Provenance } | { ok: false; why: string } {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, why: 'provenance is { actor, authority, at?, link?, funnel?, stage?, subject? }' }
  const p = v as Record<string, unknown>
  const text = (x: unknown, max: number) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : '')
  const actor = text(p.actor, 120), authority = text(p.authority, 300)
  if (!actor || !authority) return { ok: false, why: 'provenance needs who minted the link (actor) and on whose authority (authority)' }
  if (p.at !== undefined && (typeof p.at !== 'string' || !ISO.test(p.at))) return { ok: false, why: 'provenance.at must be an ISO time' }
  let link: string | undefined
  if (p.link !== undefined) {
    try { const u = new URL(String(p.link)); if (u.protocol !== 'https:') throw new Error('not https'); link = u.toString() } catch { return { ok: false, why: 'provenance.link must be an https address' } }
  }
  if (p.funnel !== undefined && (typeof p.funnel !== 'string' || !SLUG.test(p.funnel))) return { ok: false, why: 'provenance.funnel must be a funnel slug' }
  if (p.stage !== undefined && (typeof p.stage !== 'string' || !SLUG.test(p.stage) || p.funnel === undefined)) return { ok: false, why: 'provenance.stage must be a stage id, with its funnel' }
  // The reader by the sender's opaque person id (superlinks step 6), so a funnel can tell whose opens
  // these are without a name ever reaching the host.
  if (p.subject !== undefined && (typeof p.subject !== 'string' || !/^p_[0-9abcdefghjkmnpqrstvwxyz]{8}$/.test(p.subject))) return { ok: false, why: 'provenance.subject must be an opaque person id (p_ and 8 characters), never a name' }
  const at = typeof p.at === 'string' ? new Date(p.at).toISOString() : now.toISOString()
  return { ok: true, value: { actor, authority, at, ...(link ? { link } : {}), ...(p.funnel ? { funnel: p.funnel as string } : {}), ...(p.stage ? { stage: p.stage as string } : {}), ...(p.subject ? { subject: p.subject as string } : {}) } }
}
const none = () => new NextResponse(null, { status: 204, headers: { 'cache-control': 'no-store' } })
const json = (b: unknown, status = 200) => NextResponse.json(b, { status, headers: { 'cache-control': 'no-store' } })

export function createRecipientsRoutes(given: RecipientsRoutesCtx) {
  // A secret under the documented minimum is no secret: every route treats it as unset.
  const ctx: RecipientsRoutesCtx = { ...given, recipientSecret: () => usableSecret(given.recipientSecret?.()) }
  /** POST /api/artifacts/<id>/seen: the page's own signal that a reader looked at it. */
  async function SEEN(req: NextRequest, { params }: Params) {
    const { id } = await params
    // An unfurl agent is dropped before anything is read: no state, no answer worth reading.
    if (isUnfurlAgent(req.headers.get('user-agent'))) return none()
    // An unset or empty secret verifies nothing: fail closed before any signature is compared.
    const secret = ctx.recipientSecret?.()
    if (!secret || !ctx.recipients || !ARTIFACT_ID_RE.test(id)) return json({ error: 'not found' }, 404)
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
    const str = (v: unknown) => (typeof v === 'string' ? v : '')
    if (b?.event === 'media') return freshMedia(req, id, secret, b)
    const rid = str(b?.rid), sig = str(b?.sig), session = str(b?.session), device = str(b?.device)
    if (!RID_RE.test(rid) || !SESSION.test(session) || !SESSION.test(device)) return json({ error: 'bad signal' }, 400)
    if (!verifyRid(secret, id, rid, sig)) return json({ error: 'forbidden' }, 403)
    // The rid must be one this page was sent to, still live: a signature alone proves only that
    // the host minted it once.
    const rec = await ctx.recipients.get(id)
    const r = rec?.recipients[rid]
    // A malformed expireAt parses to NaN: treat it as expired, never as no expiry.
    if (!rec || !r || r.revokedAt || (rec.expireAt && !(Date.parse(rec.expireAt) > Date.now()))) return json({ error: 'gone' }, 410)
    // The owner's own opens record zero.
    if (r.owner) return none()
    const at = new Date().toISOString()
    const event = b?.event
    if (event === 'view') {
      const t = verifyRenderToken(secret, id, rid, str(b?.token))
      if (!t.ok || !(await ctx.recipients.useToken(t.key, t.expiresAt))) return json({ error: 'not a fresh render' }, 409)
      await ctx.recipients.recordView({ artifactId: id, rid, session, device, at, addSeconds: 2 })
      return json({ beat: beatKey(secret, id, rid, session) })
    }
    if (event === 'beat' || event === 'play') {
      if (str(b?.beat) !== beatKey(secret, id, rid, session)) return json({ error: 'forbidden' }, 403)
      const deck = event === 'beat' ? readDeckBeat(b!) : undefined
      if (deck === null) return json({ error: 'bad signal' }, 400)
      const media = event === 'play' && typeof b?.media === 'string' && MEDIA.test(b.media) ? b.media : undefined
      const seconds = event === 'beat' ? Math.max(0, Math.min(20, Number(b?.seconds) || 0)) : 0
      await ctx.recipients.recordView({ artifactId: id, rid, session, device, at, addSeconds: seconds, ...(media ? { play: media } : {}), ...(deck ? { deck } : {}) })
      return json({})
    }
    // A play of a voice eCard's recording that reached its last word (0.74.0): the same beat as a
    // play, and a recording named the way a play names it.
    if (event === 'listened') {
      if (str(b?.beat) !== beatKey(secret, id, rid, session)) return json({ error: 'forbidden' }, 403)
      const media = typeof b?.media === 'string' && MEDIA.test(b.media) ? b.media : null
      if (!media) return json({ error: 'media must name the recording' }, 400)
      await ctx.recipients.recordView({ artifactId: id, rid, session, device, at, addSeconds: 0, listened: media })
      return json({})
    }
    // A CTA the reader pressed (issue #12): the same beat as any other signal after the view, and
    // only an id the page itself carries, so a click is never recorded for a button nobody drew.
    if (event === 'click') {
      if (str(b?.beat) !== beatKey(secret, id, rid, session)) return json({ error: 'forbidden' }, 403)
      const cta = str(b?.cta)
      if (!CTA_ID.test(cta)) return json({ error: 'cta must be a CTA id' }, 400)
      const page = await ctx.store.get(id)
      if (!page || !ctasIn(readerMarkdown(page.markdown ?? '')).includes(cta)) return json({ error: 'this page carries no such CTA' }, 400)
      await ctx.recipients.recordView({ artifactId: id, rid, session, device, at, addSeconds: 0, click: cta })
      return json({})
    }
    return json({ error: 'event must be view, beat, play, listened, click or media' }, 400)
  }
  /** SEEN's `media`: a new address for a private file that this page shows, for a page that has been open
   *  longer than the one it was drawn with works. It is no visit and no play, and records nothing. With
   *  no `rid` it is the owner or an admin signed in, whom the page lets in without a link. */
  async function freshMedia(req: NextRequest, id: string, secret: string, b: Record<string, unknown>) {
    const str = (v: unknown) => (typeof v === 'string' ? v : '')
    const media = str(b.media)
    if (b.rid === undefined) {
      const refused = gate(req, true)
      if (refused) return refused
    } else {
      const rid = str(b.rid), sig = str(b.sig)
      if (!RID_RE.test(rid)) return json({ error: 'bad signal' }, 400)
      if (!verifyRid(secret, id, rid, sig)) return json({ error: 'forbidden' }, 403)
      // The page's own gate, so a link that no longer opens the page gets no film from it either.
      const link = await perReaderGate({ id, param: `${rid}.${sig}`, cookie: undefined, secret, recipients: ctx.recipients })
      if (link.state === 'shut') return json({ error: 'gone' }, 410)
      // The owner's visits are never counted, so they have no beat.
      if (!link.owner && str(b.beat) !== beatKey(secret, id, rid, str(b.session))) return json({ error: 'forbidden' }, 403)
    }
    const page = await ctx.store.get(id)
    if (!page?.privateMedia || !privateNamesIn(readerMarkdown(page.markdown ?? '')).includes(media)) return json({ error: 'this page carries no such file' }, 400)
    if (!ctx.assets?.privateUrl) return json({ error: 'this host keeps no private store' }, 501)
    return json({ url: await ctx.assets.privateUrl(id, media) })
  }
  const unauth = () => json({ error: 'publish key required' }, 401)
  /** The publish key, or (when the host says who its owner is) the owner signed in. */
  const gate = (req: NextRequest, write = false) => ctx.isAdmin && ctx.readerSecret && ctx.siteUrl
    ? keyOrOwner(req, { authed: ctx.authed, readerSecret: ctx.readerSecret, isAdmin: ctx.isAdmin, siteUrl: ctx.siteUrl }, { write, json: true })
    : ctx.authed(req) ? null : unauth()
  async function listing(id: string) {
    const secret = ctx.recipientSecret!()!
    const rec = (await ctx.recipients!.get(id)) ?? { recipients: {}, expireAt: null, keep: false }
    return {
      id, expireAt: rec.expireAt, keep: rec.keep,
      recipients: Object.values(rec.recipients).map((r) => ({ rid: r.rid, label: r.label, addedAt: r.addedAt, group: r.group === true, owner: r.owner === true, revoked: !!r.revokedAt, closesAt: r.closesAt ?? null, sentAt: r.sentAt ?? null, provenance: r.provenance ?? null, parent: r.parent ?? null, forwardedBy: r.forwardedBy ?? null, mintedBy: r.mintedBy ?? null, url: ridLink(ctx.pageUrl(id), id, r.rid, secret) })),
    }
  }
  /** A refused mint is recorded and never minted: which page, whose account, why. A record that cannot
   *  be kept is still logged, and never turns the refusal into anything else. */
  async function refuseMint(id: string, by: string, reason: string, status: 401 | 403 | 503, error: string) {
    const r = { artifactId: ARTIFACT_ID_RE.test(id) ? id : 'unknown', by, reason, at: new Date().toISOString() }
    ;(ctx.log ?? ((m: string) => console.warn(m)))(`mint refused: ${JSON.stringify(r)}`)
    try { await ctx.recipients?.recordRefusal?.(r) } catch { /* logged above */ }
    return json({ error }, status)
  }
  /** GET and POST /api/artifacts/<id>/recipients: who a per-reader page was sent to (publish key). */
  async function RECIPIENTS(req: NextRequest, { params }: Params) {
    const { id } = await params
    const caller = ctx.caller?.(req) ?? null
    // Signed in is not enough: the pass says who they are, this host's list says whether they may.
    if (req.method !== 'GET' && caller?.via === 'pass' && !caller.listed)
      return refuseMint(id, caller.publisher.uid, 'not-on-the-list', 403, "you are not on this hub's list of people who may make reader links; its owner adds you")
    const refused = gate(req, req.method !== 'GET')
    if (refused) return refused
    if (!ctx.recipients || !ctx.recipientSecret?.()) return json({ error: 'this host keeps no per-reader links' }, 501)
    const a = ARTIFACT_ID_RE.test(id) ? await ctx.store.get(id) : null
    if (!a) return json({ error: `no artifact with id ${id}` }, 404)
    if (req.method === 'GET') return json(await listing(id))
    // A tracked page (0.70.0) takes reader links too: they open it as that reader and count opens.
    if (a.links !== 'per-reader' && a.links !== 'tracked') return json({ error: 'this page is not links: per-reader or links: tracked' }, 409)
    const b = (await req.json().catch(() => null)) as { add?: unknown; revoke?: unknown; expires?: unknown; closes?: unknown; sent?: unknown } | null
    if (!b) return json({ error: 'body must be JSON' }, 400)
    const secret = ctx.recipientSecret()!
    let added: { rid: string; label: string; url: string; provenance: Provenance | null }[] = []
    if (Array.isArray(b.add) && b.add.some((x) => !x || typeof x !== 'object' || typeof (x as { label?: unknown }).label !== 'string' || !(x as { label: string }).label.trim()))
      return json({ error: 'each reader to add needs a label' }, 400)
    if (typeof b.expires === 'string' && Number.isNaN(Date.parse(b.expires))) return json({ error: 'expires must be an ISO time or null' }, 400)
    if (typeof b.expires === 'string' && Date.parse(b.expires) <= Date.now()) return json({ error: 'expires must be in the future' }, 400)
    const adds = Array.isArray(b.add) ? (b.add as Record<string, unknown>[]) : []
    if (adds.some((x) => x.closes !== undefined && (typeof x.closes !== 'string' || Number.isNaN(Date.parse(x.closes))))) return json({ error: 'closes must be an ISO time' }, 400)
    const provenances: (Provenance | undefined)[] = []
    for (const x of adds) {
      if (x.provenance === undefined) { provenances.push(undefined); continue }
      const p = readProvenance(x.provenance)
      if (!p.ok) return json({ error: p.why }, 400)
      provenances.push(p.value)
    }
    const win = b.closes as { rids?: unknown; at?: unknown } | null | undefined
    if (win !== undefined) {
      const ridsOk = !!win && (win.rids === '*' || (Array.isArray(win.rids) && win.rids.every((x) => typeof x === 'string' && RID_RE.test(x))))
      const atOk = !!win && (win.at === null || (typeof win.at === 'string' && !Number.isNaN(Date.parse(win.at))))
      if (!ridsOk || !atOk) return json({ error: 'closes is { rids: [rid] or "*", at: an ISO time or null }' }, 400)
      if (!ctx.recipients.setCloses) return json({ error: 'this host cannot set a feedback window' }, 501)
    }
    // `sent`: the sender's word that these links reached their readers, at `at` (default: now, on
    // this host's clock). Views that began earlier are then not the reader's (summarizeViews). A
    // time in the future is refused: it would hide a real reader's open.
    const sent = b.sent as { rids?: unknown; at?: unknown } | undefined
    let sentAt: string | null = null
    if (sent !== undefined) {
      const ridsOk = !!sent && typeof sent === 'object' && (sent.rids === '*' || (Array.isArray(sent.rids) && sent.rids.every((x) => typeof x === 'string' && RID_RE.test(x))))
      const atMs = sent && typeof sent === 'object' && sent.at !== undefined ? (typeof sent.at === 'string' && ISO.test(sent.at) ? Date.parse(sent.at) : NaN) : Date.now()
      if (!ridsOk || !Number.isFinite(atMs)) return json({ error: 'sent is { rids: [rid] or "*", at: an ISO time (default now) }' }, 400)
      if (atMs > Date.now() + 60_000) return json({ error: 'sent.at must not be in the future' }, 400)
      if (!ctx.recipients.setSent) return json({ error: 'this host cannot record a send' }, 501)
      sentAt = new Date(atMs).toISOString()
    }
    if (adds.length) {
      let mintedBy: string | undefined
      if (caller?.via === 'pass') {
        mintedBy = caller.publisher.uid
        if (ctx.checkMinter) {
          let verdict: Awaited<ReturnType<CheckMinter>>
          try { verdict = await ctx.checkMinter(caller.pass) } catch {
            return refuseMint(id, mintedBy, 'list-unreachable', 503, "this hub's list of who may make reader links cannot be reached, so no link was made; try again")
          }
          if (!verdict.allowed) return refuseMint(id, mintedBy, verdict.reason, verdict.status ?? 403, verdict.status === 401 ? 'that pass is not good' : "you are not on this hub's list of people who may make reader links; an admin adds you")
          mintedBy = verdict.uid
        }
      } else if (caller) mintedBy = LEGACY_KEY
      // Neither: the owner or an admin signed in on the hub itself, already held to its list by the gate.
      else mintedBy = verifyGrant(ctx.readerSecret?.(), req.cookies.get(GRANT_COOKIE)?.value)?.uid
      const made = await ctx.recipients.add(id, adds.map((x, i) => ({
        label: x.label as string,
        ...(typeof x.note === 'string' ? { note: x.note } : {}), ...(x.owner === true ? { owner: true } : {}), ...(x.group === true ? { group: true } : {}),
        // Never for the owner, whatever store the host brought: their link has no window.
        ...(typeof x.closes === 'string' && x.owner !== true ? { closesAt: new Date(x.closes).toISOString() } : {}),
        ...(provenances[i] ? { provenance: provenances[i] } : {}), ...(mintedBy ? { mintedBy } : {}),
      })))
      added = made.map((r) => ({ rid: r.rid, label: r.label, url: ridLink(ctx.pageUrl(id), id, r.rid, secret), provenance: r.provenance ?? null }))
    }
    const revoked = b.revoke === '*' || Array.isArray(b.revoke)
      ? await ctx.recipients.revoke(id, b.revoke === '*' ? '*' : (b.revoke as unknown[]).filter((x): x is string => typeof x === 'string' && RID_RE.test(x)))
      : []
    const marked = sentAt ? await ctx.recipients.setSent!(id, (b.sent as { rids: string[] | '*' }).rids, sentAt) : []
    const windowed = win ? await ctx.recipients.setCloses!(id, win.rids as string[] | '*', win.at === null ? null : new Date(win.at as string).toISOString()) : []
    if (b.expires === null || typeof b.expires === 'string') {
      await ctx.recipients.setExpiry(id, b.expires === null ? null : new Date(b.expires as string).toISOString())
    }
    return json({ ...(await listing(id)), added, revoked, windowed, sent: marked })
  }
  /** GET /api/artifacts/<id>/views: one line per reader, with their comments (publish key). On a deck each line
   *  has what that reader read by slide and by claim, and `deck` is its slides and everyone together. */
  async function VIEWS(req: NextRequest, { params }: Params) {
    const { id } = await params
    const refused = gate(req)
    if (refused) return refused
    if (!ctx.recipients) return json({ error: 'this host keeps no per-reader links' }, 501)
    const a = ARTIFACT_ID_RE.test(id) ? await ctx.store.get(id) : null
    if (!a) return json({ error: `no artifact with id ${id}` }, 404)
    // A page nobody has been added to yet has no readers, which is an answer and not a missing page.
    const rec = (await ctx.recipients.get(id)) ?? { recipients: {}, expireAt: null, keep: false }
    const entries = ctx.state ? await ctx.state.entries(id) : []
    const comments = entries.filter((e) => e.slot === COMMENTS_SLOT && e.readerKey.startsWith('r:')).map((e) => ({ readerKey: e.readerKey, id: e.id, parent: typeof (e.value as { parent?: unknown } | null)?.parent === 'string' ? (e.value as { parent: string }).parent : null, at: e.at, text: String((e.value as { body?: unknown } | null)?.body ?? '') }))
    const q = req.nextUrl.searchParams.get('readSeconds')
    const thresholds = outcomeThresholds({ ...ctx.outcomes, ...(q !== null && /^\d{1,6}$/.test(q) ? { readSeconds: Number(q) } : {}) })
    const goal = a.goal ?? 'read'
    const views = await ctx.recipients.views(id)
    const deck = a.format === 'deck' ? await deckVersions(a, readerViews(rec, views), ctx.store.version && ((n) => ctx.store.version!(id, n))) : undefined
    const recipients = summarizeViews(rec, views, comments, { goal, thresholds, deck })
    return json({ id, expireAt: rec.expireAt, keep: rec.keep, goal, thresholds, recipients, ...(deck ? { deck: deckNumbersOf(deck, recipients) } : {}) })
  }
  /** Reader text goes with the page: every comment and answer on it, whoever wrote it. */
  async function clearReaderText(id: string) {
    if (ctx.state) for (const key of new Set((await ctx.state.entries(id)).map((e) => e.readerKey))) await ctx.state.removeReader(id, key)
  }
  /** Everything a page holds about its readers: their comments and answers, then who it was sent
   *  to, each person's note and their views. DELETE calls it before removing the page record, so a
   *  failure leaves the record and the delete can be run again. */
  async function forgetReaders(id: string) {
    await clearReaderText(id)
    await ctx.recipients?.forget(id)
  }
  /** The daily sweep: deletes only pages whose recipients record carries an expireAt that is a
   *  well-formed time in the past and is not kept. An unparseable expireAt is never deleted (the
   *  gate already shuts the page); it is reported in `skipped`. A page that fails midway stays
   *  listed (the expiry record is forgotten last) and is retried by the next sweep. */
  async function sweepExpired(now: Date = new Date()): Promise<{ pages: number; files: number; skipped: string[]; failed: string[] }> {
    const out = { pages: 0, files: 0, skipped: [] as string[], failed: [] as string[] }
    if (!ctx.recipients) return out
    const log = ctx.log ?? ((m: string) => console.warn(m))
    for (const id of await ctx.recipients.expiring(now.toISOString())) {
      try {
        const rec = await ctx.recipients.get(id)
        const at = rec && !rec.keep && typeof rec.expireAt === 'string' && ISO.test(rec.expireAt) ? Date.parse(rec.expireAt) : NaN
        if (!rec || rec.keep || !(at <= now.getTime())) {
          if (rec && !rec.keep) { out.skipped.push(id); log(`sweepExpired: not deleting ${id}, expireAt is not a past ISO time`) }
          continue
        }
        const page = await ctx.store.get(id)
        // The page is gone already: only the leftover record is cleaned up.
        if (!page) { await ctx.recipients.forget(id); continue }
        // A page republished without per-reader links keeps its old record; it is no longer a broadcast page.
        if ((page as { links?: string }).links !== 'per-reader') { out.skipped.push(id); log(`sweepExpired: not deleting ${id}, it is not a per-reader page`); continue }
        if (!ctx.assets?.deletePage) throw new Error('media deletion is not configured, page record kept so no media is orphaned')
        const files = await ctx.assets.deletePage(id)
        // Keep may have landed while the files were being removed: the page record and comments stay.
        const again = await ctx.recipients.get(id)
        if (!again || again.keep) { log(`sweepExpired: ${id} was kept during the sweep`); continue }
        await clearReaderText(id)
        await ctx.store.delete(id)
        await ctx.recipients.forget(id)
        out.pages++
        out.files += files
      } catch (e) {
        out.failed.push(id)
        log(`sweepExpired: ${id} not finished, will retry: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    return out
  }
  /** POST /api/artifacts/<id>/forward (0.56.0): the page itself, for a reader passing it on.
   *  Body `{ to?: first name }`. Mints a forward link that names who made it, from which link, and
   *  when, and answers `{ link }`. Never mints from a page with `forward:` off, from a link that is
   *  not valid, or (on `forward: signed-in`) for a reader who has not signed in. */
  async function FORWARD(req: NextRequest, { params }: Params) {
    const { id } = await params
    const secret = ctx.recipientSecret?.()
    if (!secret || !ctx.recipients || !ARTIFACT_ID_RE.test(id)) return json({ error: 'not found' }, 404)
    const origin = req.headers.get('origin')
    if (ctx.siteUrl && origin !== null && origin !== new URL(ctx.siteUrl).origin) return json({ error: 'wrong origin' }, 403)
    const a = await ctx.store.get(id)
    if (!a || a.links !== 'per-reader' || !a.forward || a.forward === 'off') return json({ error: 'not found' }, 404)
    const g = await perReaderGate({ id, param: undefined, cookie: req.cookies.get(ridCookieName(id))?.value, secret, recipients: ctx.recipients })
    if (g.state === 'shut' || g.owner) return json({ error: 'not found' }, 404)
    let by: ForwardedBy
    if (a.forward === 'signed-in') {
      const reader = verifyGrant(ctx.readerSecret?.(), req.cookies.get(GRANT_COOKIE)?.value)
      if (!reader) return json({ error: 'sign in to share this page', signIn: ctx.signInOrigin ? signInUrl(ctx.signInOrigin, ctx.pageUrl(id)) : null }, 401)
      by = { uid: reader.uid, email: reader.email, name: reader.name }
    } else by = { rid: g.rid, label: g.label }
    const body = (await req.json().catch(() => ({}))) as { to?: unknown }
    if (body.to !== undefined && (typeof body.to !== 'string' || body.to.trim().length > TO_MAX || /[\r\n]/.test(body.to)))
      return json({ error: `to must be a first name, up to ${TO_MAX} characters` }, 400)
    const to = typeof body.to === 'string' ? body.to.trim() : ''
    const rec = await ctx.recipients.get(id)
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString()
    const same = (f: ForwardedBy | undefined) => !!f && ('uid' in by ? 'uid' in f && f.uid === by.uid : 'rid' in f && f.rid === by.rid)
    const made = Object.values(rec?.recipients ?? {}).filter((r) => same(r.forwardedBy) && r.addedAt > dayAgo).length
    if (made >= FORWARDS_PER_DAY) return json({ error: 'too many links today; try again tomorrow' }, 429)
    const who = 'uid' in by ? by.name?.trim() || by.email : by.label
    const provenance: Provenance = { actor: 'uid' in by ? `${who} (signed in as ${by.email})` : `${who}'s link`, authority: `forwarded from ${g.label}'s link`, at: new Date().toISOString() }
    try {
      const [row] = await ctx.recipients.add(id, [{ label: to ? `${to} (from ${who})` : `From ${who}`, group: true, parent: g.rid, forwardedBy: by, provenance }])
      return json({ link: ridLink(ctx.pageUrl(id), id, row.rid, secret) })
    } catch {
      return json({ error: "Couldn't make a link. Try again." }, 502)
    }
  }

  return { SEEN, RECIPIENTS, VIEWS, FORWARD, sweepExpired, forgetReaders }
}
