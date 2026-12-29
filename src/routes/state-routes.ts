// The state routes: what readers put into a page, and what the publisher gets back.
//
//   GET  /api/artifacts/<id>/state      the reader's own answers + what the page lets them see
//   POST /api/artifacts/<id>/state      { slot, op: set|append|remove|replace|react, value?, entry? }
//                                       (react: comments only, value { emoji, on }; `who`: whom the page
//                                       was opened as, and anybody else is refused)
//   GET  /api/artifacts/<id>/responses  publish key; every answer with who (?format=csv)
//   DELETE /api/artifacts/<id>/responses?reader=<key>  publish key; one reader's answers
//   GET  /api/comments?since=<ISO>      publish key; every shared comment on any page after a time
//                                       (&open=1: leave out threads that are resolved;
//                                       &artifact=<id>: only that page's comments)
//   POST /api/artifacts/<id>/resolve    publish key, or the owner or an admin signed in; resolve or
//                                       reopen one comment thread { entry, resolved?, note?, by? }
//
// Who is writing: the grant a gated page already uses, or on a page with `writers: anyone`, an
// anonymous id in an HttpOnly cookie. When both are present the anonymous answers move to the
// signed-in reader, once, and the cookie is cleared.
//
// A `links: per-reader` page is written through the link: one link is one reader (`r:<rid>`). The
// exception is a GROUP link on a page with `comment_name: required` (0.40.0), where each browser is
// its own reader: the same anonymous cookie, and a key this server derives from the link and it.
import { createHmac, randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { isPublisherAuthed, type OwnPass } from '../artifacts/auth.js'
import { ARTIFACT_ID_RE } from './ids.js'
import { keyOrOwner } from './owner-auth.js'
import { GRANT_COOKIE, decide, firstName, signInUrl, verifyGrant, type Reader } from '../artifacts/reader.js'
import { isUnlocked, unlockCookieName } from '../artifacts/unlock.js'
import { browserIdFor, ridCookieName, ridOfReaderKey, usableSecret } from '../artifacts/recipients.js'
import type { RecipientsStore } from '../artifacts/recipients-store.js'
import { perReaderGate, signInToAct, whoWrites } from './per-reader.js'
import { ANON_WRITES_PER_MINUTE, MAX_ENTRIES_PER_SLOT, checkValue, effectiveWriters, slotVisibility } from '../artifacts/state.js'
import { COMMENTS_SLOT, FEEDBACK_CLOSED, MAX_COMMENT_CHARS, MAX_COMMENT_NAME_CHARS, NAME_NEEDED, cleanResolveNote, resolutionOf, validateComment, type CommentResolution, type CommentValue } from '../artifacts/comments.js'
import { ASKS_SLOT, checkAskAnswer, type AskData } from '../artifacts/asks.js'
import { MAX_QUOTE_CHARS } from '../artifacts/anchor.js'
import { isCommentAudioPath } from '../artifacts/audio.js'
import { readerKeyFor, type StateEntry, type StateStore, type Writer } from '../artifacts/state-store.js'
import { REACTION_FULL, REACTION_NO_COMMENT, checkReaction, marksOf, reactionCounts, withoutReactions } from '../artifacts/reactions.js'
import { COMMENTS_FEED_INDEX, missingIndexOf } from '../artifacts/firestore-indexes.js'
import { NOTES_SLOT, checkNoteValue, checklistAnswerIds, hasNotesWidget } from '../artifacts/widgets.js'
import { readerMarkdown } from '../artifacts/hidden-comments.js'
import { CHECKLIST_SLOT, checkChecklistValue } from '../artifacts/checklist.js'
import { responsesCsv, responsesOf, stateView } from '../artifacts/state-view.js'
import type { ArtifactRecord, ArtifactStore } from '../artifacts/store.js'
import type { ReadersStore } from '../artifacts/readers-store.js'
import type { ResolveEvent } from '../artifacts/resolve-digest.js'

export const ANON_COOKIE = 'artifact_anon'
const ANON_ID = /^[A-Za-z0-9]{24}$/
const ENTRY_ID = /^[A-Za-z0-9_-]{1,128}$/
const MAX_BODY = 16 * 1024
/** The most comments one feed answer carries. A caller that gets this many moves its cursor to the
 *  last row's `at` and asks again. */
export const FEED_MAX = 200
// An ISO 8601 time with a zone: 2026-09-28T12:00Z, 2026-09-28T12:00:00.123+02:00. A date alone, or
// a time with no zone, is refused rather than read in the server's own zone.
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/
/** `since` as the stored `at` form (UTC, milliseconds), or null. A `+` offset left unencoded in a
 *  query string arrives as a space, so that one spelling is read back as the `+` it was. */
export function feedSince(raw: string | null): string | null {
  const v = (raw ?? '').trim().replace(/ (\d{2}:?\d{2})$/, '+$1')
  if (!ISO_TIME.test(v)) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** The id an anonymous writer's rate counter is stored under. An HMAC over the site and the IP,
 *  keyed by the reader secret when the host has one (so the stored value cannot be reversed by
 *  hashing the IPv4 space), else by the site URL. The site is in the message either way, so two
 *  hosts sharing a secret still count one visitor under unrelated ids. */
export function rateKey(ip: string, siteUrl: string, secret?: string): string {
  return createHmac('sha256', secret || siteUrl).update(`${siteUrl}|${ip}`).digest('hex').slice(0, 16)
}

export type StateRoutesContext = {
  store: ArtifactStore
  state?: StateStore
  readers?: ReadersStore
  readerSecret: () => string | undefined
  /** Who each per-reader page was sent to, and the secret their links are signed with. Without
   *  both, a `links: per-reader` page takes no answers. */
  recipients?: RecipientsStore
  recipientSecret?: () => string | undefined
  publishKey: () => string | undefined
  /** Publisher passes, as in ArtifactRoutesConfig. Both absent means passes are refused. */
  publisherSecret?: () => string | undefined
  publisherHost?: string
  ownPass?: OwnPass
  pageUrl: (id: string) => string
  signInOrigin?: string
  siteUrl: string
  /** The address the rate limit counts by. Default reads the first hop of `x-forwarded-for`,
   *  which is correct on Vercel (it overwrites XFF with the real client IP) and wrong behind any
   *  other proxy that appends rather than replaces; a host behind one of those passes its own. */
  clientIp?: (req: NextRequest) => string
  /** The page owner's sign-in email. Signed in as them, a page's comments show every entry with
   *  full names, whatever `comments_visible:` says. */
  ownerEmail?: string
  /** The page's admins' sign-in emails. Like the owner they read every comment with names, so a
   *  link to any comment opens for them. */
  admins?: readonly string[]
  /** A signed URL to play a comment's recording. Called only for `comments/` paths, and only for
   *  comments the asker is already being shown. Without it a recording has no play control. */
  audioUrl?: (id: string, path: string) => Promise<string>
  /** Told after a thread is resolved or reopened (0.34.0), with the whole thread and who did it.
   *  `createResolveDigests(...).onResolve` turns it into resolution emails. Awaited, and anything
   *  it throws is logged and swallowed: a broken mailer never costs the owner their resolve. */
  onResolve?: (event: ResolveEvent) => void | Promise<void>
  /** ArtifactRoutesConfig.decks, for `can` in HEALTH. */
  decks?: boolean
}
type Params = { params: Promise<{ id: string }> }
/** Whoever came through a per-reader link. `perBrowser`: a group link on a page with
 *  `comment_name: required`, where each browser is its own reader. */
type Recipient = { rid: string; label: string; group: boolean; forwarded: boolean; closesAt: string | null; perBrowser: boolean; signInToAct: boolean; secret: string }

export function createStateRoutes(ctx: StateRoutesContext) {
  const anonCookie = (v: string, maxAge: number) => `${ANON_COOKIE}=${v}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
  const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'cache-control': 'no-store' } })
  const newAnonId = () => { let s = ''; while (s.length < 24) s += randomBytes(24).toString('base64').replace(/[^A-Za-z0-9]/g, ''); return s.slice(0, 24) }
  const defaultClientIp = (req: NextRequest) => (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()
  const ipHash = (req: NextRequest) => rateKey((ctx.clientIp ?? defaultClientIp)(req), ctx.siteUrl, ctx.readerSecret())
  const siteOrigin = new URL(ctx.siteUrl).origin

  /** Resolve the page and who is asking, or the refusal. Shared by GET and POST. */
  async function open(req: NextRequest, id: string) {
    if (!ctx.state) return { error: json({ error: 'this host keeps no answers' }, 501) }
    const a = ARTIFACT_ID_RE.test(id) ? await ctx.store.get(id) : null
    if (!a) return { error: json({ error: `no artifact with id ${id}` }, 404) }
    if (!a.state) return { error: json({ error: 'this page takes no answers' }, 404) }
    if (a.password && !isUnlocked({ id, password: a.password, cookie: req.cookies.get(unlockCookieName(id))?.value }))
      return { error: json({ error: 'this page is locked' }, 403) }
    const reader = verifyGrant(ctx.readerSecret(), req.cookies.get(GRANT_COOKIE)?.value)
    const signIn = ctx.signInOrigin ? signInUrl(ctx.signInOrigin, ctx.pageUrl(id)) : null
    if (a.access) {
      if (!ctx.readers) return { error: json({ error: 'this page is closed' }, 403) }
      if (!reader) return { error: json({ error: 'sign in to answer', signIn }, 401) }
      if (!decide(a.access, reader, await ctx.readers.allowList(id), isOwner(reader)).open) return { error: json({ error: 'this page is not open to you' }, 403) }
      // The page shows its body only after the agreement, so its answers wait for it too.
      if (!(await ctx.readers.acknowledged(id, reader.email))) return { error: json({ error: 'accept the agreement first' }, 403) }
    }
    // A per-reader page is answered through the link it was sent with: the rid cookie names the
    // reader, and what they write is theirs under that key. A revoked or expired rid is shut.
    let recipient: Recipient | null = null
    // The owner and the page's admins open it without a link: their comment layer is signed-in, never a reader's.
    if (a.links === 'per-reader' && !isOwner(reader)) {
      const secret = usableSecret(ctx.recipientSecret?.())
      const g = await perReaderGate({ id, param: undefined, cookie: req.cookies.get(ridCookieName(id))?.value, secret, recipients: ctx.recipients })
      if (g.state === 'shut') return { error: json({ error: 'this page is locked' }, 403) }
      // The gate opened, so the secret is usable: it is what the browser id below is derived with.
      recipient = { rid: g.rid, label: g.label, group: g.group, forwarded: g.forwarded, closesAt: g.closesAt, perBrowser: g.group && a.commentName === 'required',
        signInToAct: signInToAct(a, g),
        secret: secret! }
    }
    const rawAnon = req.cookies.get(ANON_COOKIE)?.value
    const anonId = rawAnon && ANON_ID.test(rawAnon) ? rawAnon : null
    return { a, reader, anonId, signIn, recipient }
  }

  /** The key a reader who came through a link writes and reads under. One link is one reader,
   *  except a group link on a page with `comment_name: required`, where each browser is its own:
   *  the link's verified rid and an id derived from the anonymous cookie this server set. Null for
   *  such a browser before its first write, when it has no cookie and nothing is its own. The
   *  client never names the key and cannot work out another browser's. */
  const recipientKey = (id: string, r: Recipient, anonId: string | null, reader: Reader | null = null): string | null =>
    r.signInToAct ? (reader ? readerKeyFor.groupBrowser(r.rid, browserIdFor(r.secret, id, r.rid, `u.${reader.uid}`)) : null)
      : !r.perBrowser ? readerKeyFor.recipient(r.rid) : anonId ? readerKeyFor.groupBrowser(r.rid, browserIdFor(r.secret, id, r.rid, anonId)) : null

  const ownerEmail = ctx.ownerEmail?.trim().toLowerCase()
  const admins = new Set((ctx.admins ?? []).map((e) => e.trim().toLowerCase()))
  // The owner and the page's admins read every comment, with names.
  const isOwner = (r: Reader | null) => !!r && ((!!ownerEmail && r.email.trim().toLowerCase() === ownerEmail) || admins.has(r.email.trim().toLowerCase()))
  const declared = (v: unknown) => { const by = (v as { by?: unknown } | null)?.by; return typeof by === 'string' && by.trim() ? by.trim() : null }
  /** A window that has passed, or that cannot be read as a time, is closed: never open forever. */
  const windowClosed = (r: { closesAt: string | null } | null) => !!r?.closesAt && !(Date.parse(r.closesAt) > Date.now())
  /** Comments are on for this page: the slot exists because `comments:` put it there. */
  const commentsOn = (a: ArtifactRecord) => !!a.comments && a.comments !== 'off' && Object.hasOwn(a.state!.slots, COMMENTS_SLOT)

  const writerFor = (r: Reader): Writer => ({ key: readerKeyFor.signedIn(r.uid), uid: r.uid, email: r.email, name: r.name, anonymous: false })

  /** Beside each comment row with a recording, a signed URL to play it. Only ever a `comments/`
   *  path: a personal recording can never be named by a comment, and is never signed here. */
  async function withAudioUrls<T extends { value: unknown }>(id: string, rows: T[]): Promise<T[]> {
    if (!ctx.audioUrl) return rows
    for (const r of rows) {
      const audio = (r.value as { audio?: unknown } | null)?.audio
      if (isCommentAudioPath(audio)) (r as T & { audioUrl?: string }).audioUrl = await ctx.audioUrl(id, audio)
    }
    return rows
  }

  async function viewBody(a: ArtifactRecord, reader: Reader | null, readerKey: string | null, canWriteAs = false) {
    const allow = reader && ctx.readers && a.access ? await ctx.readers.allowList(a.id) : []
    const entries = await ctx.state!.entries(a.id)
    const slots = stateView(a.state!, entries, readerKey)
    // A reader who came through their own link sees only their own answers: whatever the page's
    // settings say, nothing of another reader's is shared with them.
    if (canWriteAs) for (const v of Object.values(slots)) { v.visibility = 'private'; delete v.shared; delete v.tally }
    const owner = !canWriteAs && isOwner(reader)
    // The owner reads every comment with its writer's full name, whatever the page shows readers.
    if (owner && commentsOn(a)) {
      slots[COMMENTS_SLOT].shared = entries.filter((e) => e.slot === COMMENTS_SLOT)
        .sort((x, y) => x.at.localeCompare(y.at) || x.id.localeCompare(y.id))
        .map((e) => ({ id: e.id, name: e.writer.name?.trim() || declared(e.value) || 'a reader', value: e.value, at: e.at, mine: e.readerKey === readerKey }))
    }
    // The one thing of someone else's a per-reader reader is shown: the publisher's reply to a
    // comment that reader wrote. Never a reply to another reader's thread.
    if (canWriteAs && commentsOn(a) && slots[COMMENTS_SLOT]) {
      const own = new Set(entries.filter((e) => e.slot === COMMENTS_SLOT && e.readerKey === readerKey).map((e) => e.id))
      const replies = entries
        .filter((e) => e.slot === COMMENTS_SLOT && (e.value as CommentValue).publisher === true && own.has((e.value as CommentValue).parent ?? ''))
        .sort((x, y) => x.at.localeCompare(y.at) || x.id.localeCompare(y.id))
        .map((e) => ({ id: e.id, name: e.writer.name?.trim() || 'the publisher', value: e.value, at: e.at, mine: false }))
      if (replies.length) slots[COMMENTS_SLOT].shared = replies
    }
    if (commentsOn(a) && slots[COMMENTS_SLOT]) {
      const v = slots[COMMENTS_SLOT]
      await withAudioUrls(a.id, Array.isArray(v.mine) ? (v.mine as { value: unknown }[]) : [])
      await withAudioUrls(a.id, v.shared ?? [])
      // Every row is shown its reactions as counts and the reader's own marks, and its value loses
      // the stored marks: they carry reader keys, and an anonymous one can be replayed as a cookie.
      for (const row of [...(Array.isArray(v.mine) ? (v.mine as { value: unknown }[]) : []), ...(v.shared ?? [])]) {
        (row as { reactions?: unknown }).reactions = reactionCounts(marksOf(row.value), readerKey)
        row.value = withoutReactions(row.value)
      }
    }
    return {
      reader: reader ? { firstName: firstName(reader, allow) } : null,
      canWrite: !!reader || canWriteAs || effectiveWriters(a.state!, a.access) === 'anyone',
      ...(owner ? { owner: true } : {}),
      slots,
    }
  }

  /** The comments a writer can see, by id: every one on a readers-visible page, else their own,
   *  and every one for the owner. A reply may name only a comment its writer was shown. */
  async function visibleComments(a: ArtifactRecord, writerKey: string, reader: Reader | null, perReader = false) {
    const all = !perReader && (slotVisibility(a.state!, COMMENTS_SLOT) === 'shared' || isOwner(reader))
    const byId = new Map<string, CommentValue>()
    for (const e of await ctx.state!.entries(a.id))
      if (e.slot === COMMENTS_SLOT && (all || e.readerKey === writerKey)) byId.set(e.id, e.value as CommentValue)
    return byId
  }

  /** The comments a reader may react to: the ones they are shown. Every one on a readers-visible
   *  page or to the owner; else their own, and through their own link also the publisher's reply to
   *  a comment of theirs (the one thing of someone else's that reader is shown). */
  async function reactableComments(a: ArtifactRecord, writerKey: string, reader: Reader | null, perReader: boolean) {
    const all = !perReader && (slotVisibility(a.state!, COMMENTS_SLOT) === 'shared' || isOwner(reader))
    const comments = (await ctx.state!.entries(a.id)).filter((e) => e.slot === COMMENTS_SLOT)
    const own = new Set(comments.filter((e) => e.readerKey === writerKey).map((e) => e.id))
    return new Set(comments.filter((e) => all || own.has(e.id)
      || (perReader && (e.value as CommentValue).publisher === true && own.has((e.value as CommentValue).parent ?? ''))).map((e) => e.id))
  }

  // A GET that writes, on purpose: when a signed-in reader still carries an anonymous cookie, the
  // answers move here, because this is the first request that sees both. It is safe as a GET:
  // moveReader is idempotent (a second run finds nothing under the cleared key), and the grant
  // cookie is SameSite=Lax, so a cross-site page can trigger it only by top-level navigation,
  // which moves the reader's own answers onto the reader's own account and nothing else.
  async function STATE_GET(req: NextRequest, { params }: Params) {
    const { id } = await params
    const o = await open(req, id)
    if ('error' in o) return o.error
    const { a, reader, anonId, signIn, recipient } = o
    let clearAnon = false
    if (reader && anonId && !recipient) {
      await ctx.state!.moveReader(readerKeyFor.anonymous(anonId), writerFor(reader))
      clearAnon = true
    }
    const key = recipient ? recipientKey(id, recipient, anonId, reader) : reader ? readerKeyFor.signedIn(reader.uid) : anonId ? readerKeyFor.anonymous(anonId) : null
    const feedback = recipient?.closesAt ? { feedback: { closesAt: recipient.closesAt, closed: windowClosed(recipient) } } : {}
    const res = json({ ...(await viewBody(a, reader, key, !!recipient)), ...feedback, ...(reader || recipient ? {} : { signIn }) })
    if (clearAnon) res.headers.append('set-cookie', anonCookie('', 0))
    return res
  }

  async function STATE_POST(req: NextRequest, { params }: Params) {
    const { id } = await params
    // A cross-site form or fetch carries the reader's cookies (anonymous or Lax grant on a
    // top-level POST); a browser always names its Origin on a POST, so a foreign one is refused.
    const origin = req.headers.get('origin')
    if (origin !== null && origin !== siteOrigin) return json({ error: 'wrong origin' }, 403)
    // Refuse on the declared length before reading a byte: a client naming an oversize body
    // does not get the server to buffer it first.
    const declaredLength = Number(req.headers.get('content-length') ?? '')
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY) return json({ error: 'request over 16 KB' }, 413)
    const raw = await req.text()
    // Measured in bytes, not JS string length: a string of multi-byte characters can sit under
    // the code-unit count and over the byte cap the limit is actually about.
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY) return json({ error: 'request over 16 KB' }, 413)
    let b: { slot?: unknown; op?: unknown; value?: unknown; entry?: unknown; who?: unknown }
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json({ error: 'body must be JSON' }, 400)
      b = parsed as typeof b
    } catch {
      return json({ error: 'body must be JSON' }, 400)
    }
    const o = await open(req, id)
    if ('error' in o) return o.error
    const { a, reader, signIn, recipient } = o
    let { anonId } = o
    const slot = typeof b.slot === 'string' ? b.slot : ''
    // Object.hasOwn, never a bracket read: `slots['__proto__']` or `slots['constructor']`
    // resolves through the prototype chain to a real (truthy) object that names no slot.
    const def = Object.hasOwn(a.state!.slots, slot) ? a.state!.slots[slot] : undefined
    if (!def) return json({ error: `no slot named ${slot} on this page` }, 400)
    const op = b.op
    if (op !== 'set' && op !== 'append' && op !== 'remove' && op !== 'replace' && op !== 'react') return json({ error: 'op must be set, append, remove, replace or react' }, 400)
    if (op === 'set' && def.shape !== 'one') return json({ error: `slot ${slot} takes append` }, 400)
    if ((op === 'append' || op === 'replace') && def.shape !== 'many') return json({ error: `slot ${slot} takes set` }, 400)
    const entryId = typeof b.entry === 'string' ? b.entry : undefined
    if (op === 'replace' && !entryId) return json({ error: 'replace names the entry it edits' }, 400)
    if (op === 'replace' && !ctx.state!.replace) return json({ error: 'this host cannot edit an answer' }, 501)
    const isComments = slot === COMMENTS_SLOT && commentsOn(a)
    // A reaction is checked before anything is counted or a cookie minted, so a refused one spends nothing.
    let reaction: { emoji: string; on: boolean } | null = null
    if (op === 'react') {
      if (!isComments) return json({ error: 'Only a comment takes reactions.' }, 400)
      if (!entryId || !ENTRY_ID.test(entryId)) return json({ error: REACTION_NO_COMMENT }, 404)
      const r = checkReaction(b.value)
      if (!r.ok) return json({ error: r.error }, 400)
      if (!ctx.state!.setReaction) return json({ error: 'This page cannot take reactions yet.' }, 501)
      reaction = { emoji: r.emoji, on: r.on }
    }
    const isAsks = slot === ASKS_SLOT && !!(a as { asks?: unknown[] }).asks?.length
    // A reader whose feedback window has closed can still read and still delete their own; a new
    // comment or an edit is refused in words, so what they typed is not lost silently.
    if ((isComments || isAsks) && recipient && op !== 'remove' && windowClosed(recipient)) return json({ error: FEEDBACK_CLOSED, closed: true }, 403)
    const as = whoWrites(a, slot, { reader, admin: isOwner(reader), link: recipient })
    // A page that is still open in one tab, while somebody else came into this browser in another.
    // Where a sign-in is what is missing, that is the answer: theirs may have ended, and it brings them back.
    if (typeof b.who === 'string' && !as.may) return json({ error: 'sign in to answer', signIn }, 401)
    if (typeof b.who === 'string' && b.who !== as.name) return json({ error: 'this page was opened by somebody else; load it again' }, 403)
    let setCookie: string | null = null
    let writer: Writer
    if (recipient?.signInToAct) {
      // Signed in, the note is the reader's own under the link: still counted for the link, and
      // carrying the name they signed in with rather than one anybody could type.
      const key = recipientKey(id, recipient, anonId, reader)
      if (!key || !reader) {
        if (op === 'remove') return isComments && entryId ? json({ error: 'no comment of yours with that id' }, 404) : json(await viewBody(a, reader, null, true))
        return json({ error: 'sign in to comment', signIn }, 401)
      }
      writer = { ...writerFor(reader), key }
    } else if (recipient) {
      let key = recipientKey(id, recipient, anonId)
      if (!key) {
        // A browser on a group link that has written nothing: there is nothing of its own to delete
        // or edit, and a first note is when it is handed its id.
        if (op === 'remove') return isComments && entryId ? json({ error: 'no comment of yours with that id' }, 404) : json(await viewBody(a, reader, null, true))
        if (op === 'replace') return json({ error: 'no answer of yours with that id' }, 404)
        anonId = newAnonId()
        setCookie = anonCookie(anonId, 31536000)
        key = recipientKey(id, recipient, anonId)!
      }
      writer = { key, name: recipient.label, anonymous: true }
    } else if (reader) writer = writerFor(reader)
    else {
      if (!as.may) return json({ error: 'sign in to answer', signIn }, 401)
      // A remove adds nothing, so it is never counted and never mints a cookie: with no cookie
      // there is nothing of theirs to remove, and the answer is simply the page as it stands.
      // Comments say so instead: deleting a comment that is not yours is a refusal, not a no-op.
      if (op === 'remove') {
        if (!anonId) return isComments && entryId ? json({ error: 'no comment of yours with that id' }, 404) : json(await viewBody(a, null, null))
        const key = readerKeyFor.anonymous(anonId)
        const n = await ctx.state!.remove({ artifactId: id, slot, readerKey: key, entryId })
        if (isComments && entryId && !n) return json({ error: 'no comment of yours with that id' }, 404)
        return json(await viewBody(a, null, key))
      }
      // An edit with no cookie has nothing of theirs to edit.
      if (op === 'replace' && !anonId) return json({ error: 'no answer of yours with that id' }, 404)
      const n = await ctx.state!.countAnonWrite(id, ipHash(req), Math.floor(Date.now() / 60000))
      if (n > ANON_WRITES_PER_MINUTE) return json({ error: 'too many answers from here; try again in a minute' }, 429)
      if (!anonId) { anonId = newAnonId(); setCookie = anonCookie(anonId, 31536000) }
      writer = { key: readerKeyFor.anonymous(anonId), name: null, anonymous: true }
    }
    if (reaction) {
      // The same people who may comment, on a comment they are shown: one mark per emoji, theirs.
      if (!(await reactableComments(a, writer.key, reader, !!recipient)).has(entryId!)) return json({ error: REACTION_NO_COMMENT }, 404)
      const r = await ctx.state!.setReaction!({ artifactId: id, slot, entryId: entryId!, by: writer.key, ...reaction })
      if (!r) return json({ error: REACTION_NO_COMMENT }, 404)
      if ('full' in r) return json({ error: REACTION_FULL }, 409)
    } else if (op === 'remove') {
      const n = await ctx.state!.remove({ artifactId: id, slot, readerKey: writer.key, entryId })
      if (isComments && entryId && !n) return json({ error: 'no comment of yours with that id' }, 404)
    } else {
      // Checked against the body as it was drawn, so the page and this check see the same widgets.
      const sendIds = slot === CHECKLIST_SLOT ? checklistAnswerIds(readerMarkdown(a.markdown)) : null
      const bad = checkValue(b.value)
        ?? (slot === NOTES_SLOT && hasNotesWidget(readerMarkdown(a.markdown)) ? checkNoteValue(b.value) : null)
        ?? (sendIds ? checkChecklistValue(b.value, sendIds) : null)
        ?? (isAsks ? checkAskAnswer(b.value, (a as { asks: AskData[] }).asks) : null)
      if (bad) return json({ error: bad }, 400)
      if (isAsks && recipient?.group && a.commentName === 'required' && !(b.value as { name?: string }).name) return json({ error: NAME_NEEDED }, 400)
      let value: unknown = b.value
      // A typed name stands only on a group link, where the reader must type one; a named link or a signed-in reader is known by the label or account, so a name they send is dropped (as a comment's is).
      if (isAsks && !recipient?.group) { const { name: _drop, ...rest } = b.value as Record<string, unknown>; value = rest }
      if (isComments) {
        const seen = await visibleComments(a, writer.key, reader, !!recipient)
        const c = validateComment(b.value, (cid) => seen.get(cid) ?? null)
        if (!c.ok) return json({ error: c.error }, 400)
        // `comment_name: required`: an open link is shared by several people, so each comment carries
        // the name its writer typed; a named link already says who, so a typed name is dropped rather
        // than trusted over the label. A page without the line is untouched.
        if (a.commentName === 'required' && recipient) {
          if (recipient.group && !c.value.by) return json({ error: NAME_NEEDED, needsName: true }, 400)
          if (!recipient.group) delete c.value.by
        }
        // A shared comment's recording is one uploaded as a comment, never a path elsewhere under the
        // page: naming a personal recording here would get it signed for the publisher.
        if (c.value.audio !== undefined && !isCommentAudioPath(c.value.audio)) return json({ error: 'a comment\'s audio is the path its upload returned' }, 400)
        // An edit keeps the comment where it is in its thread: a reply stays a reply to the same one.
        if (op === 'replace' && seen.has(entryId!) && (seen.get(entryId!)!.parent ?? null) !== (c.value.parent ?? null))
          return json({ error: 'an edit cannot move a comment into or out of a thread' }, 400)
        value = c.value
        // Resolving is the owner's, never the writer's: an edit keeps the thread as it was.
        const prev = op === 'replace' ? resolutionOf(seen.get(entryId!)) : null
        if (prev) value = { ...c.value, resolved: prev }
        // Reactions are other readers' marks, never the writer's to change: an edit keeps them.
        const marks = op === 'replace' ? marksOf(seen.get(entryId!)) : []
        if (marks.length) value = { ...(value as CommentValue), reactions: marks }
      }
      if (op === 'replace') {
        const r = await ctx.state!.replace!({ artifactId: id, slot, readerKey: writer.key, entryId: entryId!, value })
        if (!r) return json({ error: 'no answer of yours with that id' }, 404)
        const res = json(await viewBody(a, reader, writer.key, !!recipient))
        if (setCookie) res.headers.append('set-cookie', setCookie)
        return res
      }
      // The page-wide cap per slot. Counted before the write and not atomically with it, so a
      // burst can overshoot by the writes in flight; it bounds the slot, it is not a quota.
      if ((await ctx.state!.countSlot(id, slot)) >= MAX_ENTRIES_PER_SLOT) {
        const replacing = op === 'set' && (ctx.state!.hasOne
          ? await ctx.state!.hasOne(id, slot, writer.key)
          : (await ctx.state!.entries(id)).some((e) => e.slot === slot && e.readerKey === writer.key))
        if (!replacing) return json({ error: 'this page is not taking more answers here' }, 409)
      }
      // A group link under `comment_name: required` makes each browser its own reader, so one link
      // could start any number of them. The FIRST STORED write of a reader key the page has not seen
      // is counted against the link, whether it came with a cookie or not (any 24 characters pass as
      // one), and only here, after validation, so a refused request spends nothing. A key that
      // already has an entry is never counted again.
      if (recipient?.perBrowser && !(await ctx.state!.entries(id)).some((e) => e.readerKey === writer.key)) {
        const n = await ctx.state!.countAnonWrite(id, `gl.${recipient.rid}`, Math.floor(Date.now() / 60000))
        if (n > ANON_WRITES_PER_MINUTE) return json({ error: 'too many new readers through this link; try again in a minute' }, 429)
      }
      const r = op === 'set'
        ? await ctx.state!.set({ artifactId: id, slot, writer, value })
        : await ctx.state!.append({ artifactId: id, slot, writer, value })
      if ('full' in r) return json({ error: 'you have left the most answers this page takes here' }, 409)
    }
    const res = json(await viewBody(a, reader, writer.key, !!recipient))
    if (setCookie) res.headers.append('set-cookie', setCookie)
    return res
  }

  async function RESPONSES(req: NextRequest, { params }: Params) {
    // The publish key, or the owner or an admin signed in (the owner panel); removing a reader's
    // answers with the grant must come from this host's own pages.
    const refused = keyOrOwner(req, { authed: (r) => isPublisherAuthed(r, ctx), readerSecret: ctx.readerSecret, isAdmin: isOwner, siteUrl: ctx.siteUrl }, { write: req.method !== 'GET' })
    if (refused) return refused
    if (!ctx.state) return json({ error: 'this host keeps no answers' }, 501)
    const { id } = await params
    const a = ARTIFACT_ID_RE.test(id) ? await ctx.store.get(id) : null
    if (!a) return json({ error: `no artifact with id ${id}` }, 404)
    if (req.method === 'DELETE') {
      const key = req.nextUrl.searchParams.get('reader') ?? ''
      if (!/^[ua]:[A-Za-z0-9_-]{1,128}$/.test(key)) return json({ error: 'reader must be a reader key like u:<uid> or a:<id>' }, 400)
      return json({ removed: await ctx.state.removeReader(id, key) })
    }
    const rows = responsesOf(await ctx.state.entries(id))
    if (req.nextUrl.searchParams.get('format') === 'csv')
      return new NextResponse(responsesCsv(rows), { headers: { 'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store' } })
    // The publisher hears a shared comment's recording from here; the rows are signed in place.
    await withAudioUrls(id, rows.filter((r) => r.slot === COMMENTS_SLOT))
    return json({ id, title: a.title, responses: rows })
  }

  /** GET /api/comments?since=<ISO>: every SHARED comment on any of this host's pages written after
   *  `since` (exclusive), oldest first, at most FEED_MAX, each with a link that opens it on the
   *  page. It reads the `comments` slot of the state core only; personal notes live in a store no
   *  publisher route reads, so they cannot appear here. The publisher's own notifier polls it.
   *
   *  Each row carries `resolved`: its THREAD's resolution (a reply carries its parent's), or null.
   *  `&open=1` leaves out every row of a resolved thread, except a reply written after the thread
   *  was resolved, which is news about it. A reply the publisher wrote (`publisher: true`) is the
   *  exception: it answers a thread and never reopens one. `cursor` is the `at` of the last comment READ, filtered
   *  or not, and `more` says a full page was read; a caller paging with `open=1` follows `cursor`,
   *  since the last row it was given can sit well before it. */
  async function COMMENTS_FEED(req: NextRequest) {
    if (!isPublisherAuthed(req, ctx)) return json({ error: 'Unauthorized' }, 401)
    const since = feedSince(req.nextUrl.searchParams.get('since'))
    if (!since) return json({ error: 'since must be an ISO 8601 time with a zone, like 2026-09-28T12:00:00Z' }, 400)
    const openParam = req.nextUrl.searchParams.get('open')
    if (openParam !== null && !['1', 'true', '0', 'false'].includes(openParam)) return json({ error: 'open is 1 or 0' }, 400)
    const openOnly = openParam === '1' || openParam === 'true'
    if (!ctx.state) return json({ error: 'this host keeps no answers' }, 501)
    // One page's feed (0.43.0): read that page's entries alone, so a caller paging a single page
    // never reads, or is handed, another page's comments.
    const only = req.nextUrl.searchParams.get('artifact')
    if (only !== null && !ARTIFACT_ID_RE.test(only)) return json({ error: 'artifact must be a page id, like abcd2345' }, 400)
    if (only === null && !ctx.state.slotSince) return json({ error: 'this host cannot list comments by time' }, 501)
    const now = new Date().toISOString()
    let entries: StateEntry[]
    try {
      entries = only !== null
        ? (await ctx.state.entries(only)).filter((e) => e.slot === COMMENTS_SLOT && e.at > since).sort((x, y) => x.at.localeCompare(y.at) || x.id.localeCompare(y.id)).slice(0, FEED_MAX)
        : await ctx.state.slotSince!(COMMENTS_SLOT, since, FEED_MAX)
    } catch (err) {
      // Firestore refuses the cross-page query until its composite index exists. Say which index,
      // rather than a bare 500 the publisher's notifier cannot act on (October 2026).
      const missing = missingIndexOf(err)
      if (!missing) throw err
      return json({ error: 'missing_firestore_index', index: COMMENTS_FEED_INDEX, create: missing.create }, 503)
    }
    const pages = new Map<string, Promise<ArtifactRecord | null>>()
    const pageOf = (id: string) => { if (!pages.has(id)) pages.set(id, ctx.store.get(id)); return pages.get(id)! }
    // A reply's thread is resolved on its parent, which may sit outside this window: read the page's
    // comments once, and only for a page that has a reply in it.
    const threads = new Map<string, Promise<Map<string, StateEntry>>>()
    const commentsOf = (id: string) => {
      if (!threads.has(id)) threads.set(id, ctx.state!.entries(id).then((all) => new Map(all.filter((e) => e.slot === COMMENTS_SLOT).map((e) => [e.id, e]))))
      return threads.get(id)!
    }
    const comments = []
    for (const e of entries) {
      const a = await pageOf(e.artifactId)
      // A page deleted since the comment was left has nowhere for the link to land.
      if (!a) continue
      const v = e.value as CommentValue
      const resolved = resolutionOf(v.parent ? (await commentsOf(e.artifactId)).get(v.parent)?.value : v)
      // A publisher's reply is the answer to a thread, never news about it: it does not reopen one.
      if (openOnly && resolved && !(v.parent && v.publisher !== true && e.at > resolved.at)) continue
      const audio = isCommentAudioPath(v.audio) && ctx.audioUrl ? await ctx.audioUrl(e.artifactId, v.audio) : null
      comments.push({
        artifactId: e.artifactId, title: a.title, entryId: e.id, parent: v.parent ?? null,
        name: e.writer.anonymous ? null : e.writer.name?.trim() || 'a signed-in reader',
        // Which per-reader link it came through (0.40.0): the rid and the label the publisher gave it.
        reader: ridOfReaderKey(e.readerKey) ? { rid: ridOfReaderKey(e.readerKey)!, label: e.writer.name ?? null } : null,
        by: declared(v), publisher: v.publisher === true,
        quote: v.anchor?.kind === 'text' ? v.anchor.quote : null, region: v.anchor?.kind === 'region',
        moment: v.anchor?.kind === 'time' ? v.anchor.at : null,
        body: v.body, transcript: v.transcript ?? null, audioUrl: audio, at: e.at, resolved,
        link: `${ctx.pageUrl(e.artifactId)}#comment-${e.id}`,
      })
    }
    return json({ now, comments, cursor: entries.length ? entries[entries.length - 1].at : null, more: entries.length >= FEED_MAX })
  }

  /** POST /api/artifacts/<id>/resolve: mark one comment thread done, or open it again (0.33.0).
   *  Body { entry, resolved?: true|false (default true), note?: one line, at most 280, by?: one line }.
   *  `entry` may name a reply: the thread it belongs to is what is resolved, and the answer's
   *  `entry` names that thread's top comment.
   *
   *  Who: the publish key or a publisher pass (an agent on the operator's machine resolves with the
   *  credential it publishes with, and may say who it is with `by`), or a reader signed in as the
   *  page's owner or one of this hub's admins (named by their first name; `by` is ignored), from
   *  this host's own pages as JSON. Everyone else is refused before the page is looked up. */
  async function RESOLVE(req: NextRequest, { params }: Params) {
    const publisher = isPublisherAuthed(req, ctx)
    let by = 'the publisher'
    let actorEmail: string | undefined
    if (!publisher) {
      const reader = verifyGrant(ctx.readerSecret(), req.cookies.get(GRANT_COOKIE)?.value)
      if (!reader) return json({ error: 'sign in as the page\'s owner, or send the publish key' }, 401)
      if (!isOwner(reader)) return json({ error: 'only the page\'s owner, this hub\'s admins and the publisher resolve comments' }, 403)
      const origin = req.headers.get('origin')
      const site = req.headers.get('sec-fetch-site')
      if ((origin !== null && origin !== siteOrigin) || (site !== null && site !== 'same-origin')) return json({ error: 'wrong origin' }, 403)
      if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) return json({ error: 'send JSON' }, 415)
      by = reader.name?.trim().split(/\s+/)[0] || 'the owner'
      actorEmail = reader.email
    }
    const raw = await req.text()
    if (Buffer.byteLength(raw, 'utf8') > 4096) return json({ error: 'request over 4 KB' }, 413)
    let b: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json({ error: 'body must be a JSON object' }, 400)
      b = parsed as Record<string, unknown>
    } catch {
      return json({ error: 'body must be JSON' }, 400)
    }
    const unknownKeys = Object.keys(b).filter((k) => !['entry', 'resolved', 'note', 'by'].includes(k))
    if (unknownKeys.length) return json({ error: `unknown field: ${unknownKeys.join(', ')}; the body is { entry, resolved?, note?, by? }` }, 400)
    if (typeof b.entry !== 'string' || !ENTRY_ID.test(b.entry)) return json({ error: 'entry is the id of the comment to resolve' }, 400)
    if (b.resolved !== undefined && typeof b.resolved !== 'boolean') return json({ error: 'resolved is true or false' }, 400)
    const resolve = b.resolved !== false
    const note = cleanResolveNote(b.note)
    if (!note.ok) return json({ error: note.error }, 400)
    if (!resolve && note.note) return json({ error: 'reopening a thread takes no note' }, 400)
    if (publisher && b.by !== undefined) {
      if (typeof b.by !== 'string' || /[\r\n]/.test(b.by) || !b.by.trim() || b.by.trim().length > MAX_COMMENT_NAME_CHARS)
        return json({ error: `by is one line of at most ${MAX_COMMENT_NAME_CHARS} characters` }, 400)
      by = b.by.trim()
    }
    if (!ctx.state) return json({ error: 'this host keeps no answers' }, 501)
    if (!ctx.state.setResolved) return json({ error: 'this host cannot resolve comments' }, 501)
    const { id } = await params
    const a = ARTIFACT_ID_RE.test(id) ? await ctx.store.get(id) : null
    if (!a) return json({ error: `no artifact with id ${id}` }, 404)
    const all = new Map((await ctx.state.entries(id)).filter((e) => e.slot === COMMENTS_SLOT).map((e) => [e.id, e]))
    const asked = all.get(b.entry)
    if (!asked) return json({ error: 'no comment with that id on this page' }, 404)
    const parent = (asked.value as CommentValue).parent
    const root = parent ? all.get(parent) : asked
    if (!root) return json({ error: 'the comment this reply answers is gone' }, 404)
    const resolution: CommentResolution | null = resolve ? { at: new Date().toISOString(), by, ...(note.note ? { note: note.note } : {}) } : null
    const r = await ctx.state.setResolved({ artifactId: id, slot: COMMENTS_SLOT, entryId: root.id, resolved: resolution })
    if (!r) return json({ error: 'no comment with that id on this page' }, 404)
    if (ctx.onResolve) {
      const thread = [r, ...[...all.values()].filter((e) => (e.value as CommentValue).parent === root.id)
        .sort((x, y) => x.at.localeCompare(y.at) || x.id.localeCompare(y.id))]
      try {
        await ctx.onResolve({
          artifactId: id, title: a.title, url: ctx.pageUrl(id), thread: { id: root.id, entries: thread }, resolution,
          actor: { publisher, ...(actorEmail ? { email: actorEmail } : {}) }, at: resolution?.at ?? new Date().toISOString(),
        })
      } catch (err) {
        console.error('onResolve failed', err)
      }
    }
    return json({ id, entry: root.id, resolved: resolution })
  }

  /** POST /api/artifacts/<id>/reply: the publisher's one reply in a comment thread (0.40.0).
   *  Body { entry, body, by?, quote? }. Publish key or publisher pass only. `entry` may name a reply:
   *  the thread it belongs to is answered. A thread already answered is left as it is and the first
   *  reply is named back (`existing: true`). That is one reply per thread when calls do not overlap:
   *  the check is a read and then an append, not one atomic step, so an overlapping
   *  retry can post a second. */
  async function REPLY(req: NextRequest, { params }: Params) {
    if (!isPublisherAuthed(req, ctx)) return json({ error: 'Unauthorized' }, 401)
    const raw = await req.text()
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY) return json({ error: 'request over 16 KB' }, 413)
    let b: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json({ error: 'body must be a JSON object' }, 400)
      b = parsed as Record<string, unknown>
    } catch {
      return json({ error: 'body must be JSON' }, 400)
    }
    const unknownKeys = Object.keys(b).filter((k) => !['entry', 'body', 'by', 'quote'].includes(k))
    if (unknownKeys.length) return json({ error: `unknown field: ${unknownKeys.join(', ')}; the body is { entry, body, by?, quote? }` }, 400)
    if (typeof b.entry !== 'string' || !ENTRY_ID.test(b.entry)) return json({ error: 'entry is the id of the comment to reply to' }, 400)
    const body = typeof b.body === 'string' ? b.body.trim() : ''
    if (!body || body.length > MAX_COMMENT_CHARS) return json({ error: `body is 1 to ${MAX_COMMENT_CHARS} characters of text` }, 400)
    let by = 'the publisher'
    if (b.by !== undefined) {
      if (typeof b.by !== 'string' || /[\r\n]/.test(b.by) || !b.by.trim() || b.by.trim().length > MAX_COMMENT_NAME_CHARS)
        return json({ error: `by is one line of at most ${MAX_COMMENT_NAME_CHARS} characters` }, 400)
      by = b.by.trim()
    }
    if (b.quote !== undefined && (typeof b.quote !== 'string' || !b.quote.trim() || b.quote.length > MAX_QUOTE_CHARS))
      return json({ error: `quote is 1 to ${MAX_QUOTE_CHARS} characters of the page's text` }, 400)
    if (!ctx.state) return json({ error: 'this host keeps no answers' }, 501)
    const { id } = await params
    const a = ARTIFACT_ID_RE.test(id) ? await ctx.store.get(id) : null
    if (!a) return json({ error: `no artifact with id ${id}` }, 404)
    const all = new Map((await ctx.state.entries(id)).filter((e) => e.slot === COMMENTS_SLOT).map((e) => [e.id, e]))
    const asked = all.get(b.entry)
    if (!asked) return json({ error: 'no comment with that id on this page' }, 404)
    const parent = (asked.value as CommentValue).parent
    const root = parent ? all.get(parent) : asked
    if (!root) return json({ error: 'the comment this reply answers is gone' }, 404)
    const key = readerKeyFor.publisher(root.id)
    const had = [...all.values()].find((e) => e.readerKey === key)
    if (had) return json({ id, entry: had.id, parent: root.id, existing: true })
    const anchor = typeof b.quote === 'string' ? { kind: 'text' as const, quote: b.quote, prefix: '', suffix: '' } : (root.value as CommentValue).anchor
    const value: CommentValue = { anchor, body, version: (a as { version?: number }).version ?? 1, parent: root.id, by, publisher: true }
    const r = await ctx.state.append({ artifactId: id, slot: COMMENTS_SLOT, writer: { key, name: by, anonymous: false }, value })
    if ('full' in r) return json({ error: 'this thread takes no more replies' }, 409)
    return json({ id, entry: r.id, parent: root.id, existing: false })
  }

  /** GET /api/health: whether the queries this host's routes run will be served, today the
   *  comments feed's composite index. 200 with `ok: true`, or 503 naming what is missing. No key:
   *  it reveals nothing a public package does not already say, and a deploy check can call it. The
   *  probe asks for one comment after now, so it reads at most one document. `can` names what this
   *  host has turned on, so a publisher can ask before it sends: `decks`. */
  async function HEALTH(_req: NextRequest) {
    const checks: Record<string, unknown>[] = []
    if (ctx.state?.slotSince) {
      try {
        await ctx.state.slotSince(COMMENTS_SLOT, new Date().toISOString(), 1)
        checks.push({ name: 'comments-feed-index', ok: true })
      } catch (err) {
        const missing = missingIndexOf(err)
        checks.push(missing
          ? { name: 'comments-feed-index', ok: false, error: 'missing_firestore_index', index: COMMENTS_FEED_INDEX, create: missing.create }
          : { name: 'comments-feed-index', ok: false, error: 'query_failed' })
      }
    }
    const ok = checks.every((c) => c.ok === true)
    return json({ ok, checks, can: ctx.decks === true ? ['decks'] : [] }, ok ? 200 : 503)
  }

  return { STATE_GET, STATE_POST, RESPONSES, COMMENTS_FEED, RESOLVE, REPLY, HEALTH }
}
