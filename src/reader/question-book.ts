// The questions asked in a deck, as this browser keeps them, and how each is sent once.
//
// A question is written down here before anything is sent. It is then a comment like any other: the page's
// own state route takes it or refuses it, by the page's own rules, and only its yes marks it as sent.
//
// ONCE, though a tap, a tab or an answer can come twice:
//  - the draft is taken away in the same step that keeps the question, so a second tap finds no words;
//  - one tab sends at a time (`navigator.locks`), and reads what is kept again before each one;
//  - a question is marked `tried` before it leaves. When no answer came, the page is asked for this reader's
//    own comments first, and one that is there already is marked as sent and not sent again. A refusal later
//    speaks for that try only, so the mark of an earlier one stays.
//  - where that mark cannot be written down, the page is asked before anything leaves, or each load of the
//    deck would send it again.
// What is left, and each can send one question twice. In all but the second, the answer to the first was lost:
//  - a reader who is not signed in and has no link of their own is known by a cookie that comes with their
//    first answer. If that answer is lost, or the browser keeps no cookie, the page cannot say what was theirs;
//  - a browser with no `navigator.locks`, and two tabs that send in the same moment;
//  - the page is asked while the first send is still being worked on;
//  - on a page that takes comments from anybody, the reader signs in before the next try, and the page knows
//    them by another name than the one the first was taken under;
//  - the comment was changed or taken off on the page before the next try, so it is not found;
//  - somebody else signs in or out of this browser in another tab between that asking and the send after it.
//
// WHOSE: one browser can have several readers. What is kept, sent or not, and the words that are not sent yet
// hold a name that says nothing (`askerOf` in routes/per-reader.ts), and are shown and sent only where the page
// is opened by that same link or account. What somebody wrote before they signed in is theirs who signs in on
// that visit, in that tab. On a page that takes comments from anybody, all who are not signed in are one reader,
// as they are to the page itself. One with no name on it is nobody's here. The presenter's notes list all.
// Somebody who is not signed in is told that one waits (`others`), and not whose it is or what it says.
import { COMMENTS_SLOT, type CommentValue } from '../artifacts/comments.js'
import { MAX_QUOTE_CHARS } from '../artifacts/anchor.js'
import type { Whose } from '../routes/per-reader.js'
import { tabVisit } from './tab-visit.js'

export const MOST_CHARS = 2000
/** Past this many in one deck, the oldest that was sent makes room. One that was not sent never does. */
export const MOST_KEPT = 50
/** How long a send waits for its answer. */
const ANSWERS_MS = 20_000

/** The place a question is about, with its words as they were then. `claim` is the claim's words. */
export type About = { place: string; slide: number; title: string; claim?: string }
export type Question = About & {
  id: string; at: string; text: string; sent: boolean
  /** The page's version it was asked on. */
  version: number
  by?: string
  /** Kept where the box said that nobody is sent it, so it never leaves. */
  here?: true
  /** It left, and no answer has come. */
  tried?: boolean
  /** The comment it became. */
  entry?: string
  /** Who wrote it, in a name that says nothing. Before a sign-in it ends with `~` and the visit. */
  whose?: string
  /** Its writer is known by a sign-in, and not by a link. */
  signs?: true
}
export type Draft = About & { text: string; whose?: string }
/** What the book knows of its reader. `signsInFirst`: nothing is taken from them until they sign in.
 *  `needsName`: a question has to say who asks it. */
export type Asker = { who: Whose; signsInFirst?: boolean; needsName?: boolean }
/** Why a question waits. `away`: the page could not be reached. */
export type Stop = 'away' | 'sign-in' | 'closed' | 'name' | 'busy' | 'full' | 'shut' | 'failed'

/** Where the questions of a page are kept. */
export const keptAt = (pageId: string) => `artifact_questions:${pageId}`
/** Still to be sent. */
export const waits = (q: Question) => !q.sent && !q.here

const parse = (raw: string | null): unknown => { try { return JSON.parse(raw ?? 'null') } catch { return null } }
/** The place in something stored. Null when it names none. */
function aboutIn(v: unknown): About | null {
  const { place, slide, title, claim } = Object(v) as Record<string, unknown>
  if (typeof place !== 'string' || typeof title !== 'string') return null
  return { place, title, slide: Number.isInteger(slide) ? slide as number : 1, ...(typeof claim === 'string' && claim ? { claim } : {}) }
}
/** Tolerant of anything, since another version of this package may have written it. */
export function questionsIn(raw: string | null): Question[] {
  const all = parse(raw)
  return (Array.isArray(all) ? all : []).flatMap((q: unknown): Question[] => {
    const about = aboutIn(q)
    const { id, at, text, sent, version, by, here, tried, entry, whose, signs } = Object(q) as Record<string, unknown>
    if (!about || typeof id !== 'string' || typeof text !== 'string' || !text.trim()) return []
    return [{
      id, at: typeof at === 'string' ? at : '', ...about, text, sent: sent === true, version: Number.isInteger(version) ? version as number : 1,
      ...(typeof by === 'string' ? { by } : {}), ...(here === true ? { here } : {}), ...(tried === true ? { tried } : {}), ...(typeof entry === 'string' ? { entry } : {}),
      ...(typeof whose === 'string' ? { whose } : {}), ...(signs === true ? { signs } : {}),
    }]
  })
}
/** The words that are not sent yet, one for each reader of this browser. */
function draftsIn(raw: string | null): Draft[] {
  const all = parse(raw)
  return (Array.isArray(all) ? all : []).flatMap((d: unknown): Draft[] => {
    const about = aboutIn(d)
    const { text, whose } = Object(d) as Record<string, unknown>
    return about && typeof text === 'string' && text && typeof whose === 'string' ? [{ ...about, text, whose }] : []
  })
}

/** What the comment is pinned to: the slide's title, or the claim's words. */
const quoteOf = (q: About) => (q.claim ?? q.title).trim().slice(0, MAX_QUOTE_CHARS) || `Slide ${q.slide}`
/** The slide's name says which of two places with the same words it is (`placeAnchor`). */
const slideOf = (q: About) => q.place.split('/')[0]
const commentOf = (q: Question): CommentValue => ({
  anchor: { kind: 'text', quote: quoteOf(q), prefix: '', suffix: '', heading: slideOf(q) }, body: q.text, version: q.version, ...(q.by ? { by: q.by } : {}),
})

type Answer = { status: number; body: Record<string, unknown> }
/** The reader's own comment that this question became, if the page has it. `taken` are other questions'. */
function entryIn({ body }: Answer, q: Question, taken: Set<string | undefined>): string | undefined {
  const slots = body.slots as Record<string, { mine?: unknown }> | undefined
  const mine = slots?.[COMMENTS_SLOT]?.mine
  const row = (Array.isArray(mine) ? mine as { id?: unknown; value?: Partial<CommentValue> }[] : []).find(({ id, value }) =>
    typeof id === 'string' && !taken.has(id) && !value?.parent && value?.body === q.text && value.version === q.version
    && value.anchor?.kind === 'text' && value.anchor.quote === quoteOf(q) && value.anchor.heading === slideOf(q))
  return row?.id as string | undefined
}
function stopOf({ status, body }: Answer): Stop {
  if (!status) return 'away'
  if (status === 401) return 'sign-in'
  if (status === 403) return body.closed === true ? 'closed' : 'shut'
  if (status === 429) return 'busy'
  if (status === 409) return 'full'
  return body.needsName === true ? 'name' : 'failed'
}

export type QuestionBook = ReturnType<typeof questionBook>
/** This reader's questions for one page, in this browser. */
export function questionBook(pageId: string, { who, signsInFirst = false, needsName = false }: Asker) {
  const KEPT = keptAt(pageId)
  const DRAFT = `artifact_question_draft:${pageId}`
  const url = `/api/artifacts/${pageId}/state`
  const visit = tabVisit(`artifact_asking:${pageId}`)
  const before = `~${visit.session}`
  /** The name on what is written now. */
  const me = who.is === 'unsigned' ? `${who.name}${before}` : who.name
  const isMine = ({ whose }: { whose?: string }) => whose !== undefined && (who.is === 'unsigned' && !signsInFirst ? whose.startsWith(`${who.name}~`) : whose === me)
  /** A browser can refuse it all from the start, and a full one refuses what is too long. */
  const stores = (() => { try { localStorage.setItem('artifact_try', '1'); localStorage.removeItem('artifact_try'); return true } catch { return false } })()
  /** What this browser would not store, held until the page closes or there is room: the questions this tab
   *  added, changed or took off (null), and its draft. Other tabs write to the disk meanwhile, so what is held
   *  is put over what is there now, one question at a time. */
  const held = new Map<string, { q: Question | null; added: boolean }>()
  let heldDraft: string | null | undefined
  const listeners = new Set<() => void>()
  const onDisk = (key: string): string | null => { try { return localStorage.getItem(key) } catch { return null } }
  /** False when the disk refused it. */
  const store = (key: string, value: string | null): boolean => {
    try {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
      return true
    } catch { return false }
  }
  const read = (): Question[] => {
    const all = questionsIn(onDisk(KEPT))
    if (!held.size) return all
    const there = new Set(all.map((q) => q.id))
    return [
      // One that another tab sent is sent, and one that it took off is gone.
      ...all.flatMap((q) => { const mine = held.get(q.id); return !mine || q.sent ? [q] : mine.q ? [mine.q] : [] }),
      ...[...held].flatMap(([id, { q, added }]) => (q && added && !there.has(id) ? [q] : [])),
    ]
  }
  const write = (all: Question[]) => {
    const before = new Map(read().map((q) => [q.id, JSON.stringify(q)]))
    if (store(KEPT, all.length ? JSON.stringify(all) : null)) held.clear()
    else {
      for (const q of all) if (before.get(q.id) !== JSON.stringify(q)) held.set(q.id, { q, added: held.get(q.id)?.added ?? !before.has(q.id) })
      const now = new Set(all.map((q) => q.id))
      for (const id of before.keys()) if (!now.has(id)) held.set(id, { q: null, added: false })
    }
    listeners.forEach((hear) => hear())
  }
  const keptNow = () => (held.size ? JSON.stringify(read()) : onDisk(KEPT))
  const drafts = () => (heldDraft === undefined ? onDisk(DRAFT) : heldDraft)
  const putDraft = (value: string | null) => {
    heldDraft = store(DRAFT, value) ? undefined : value
    listeners.forEach((hear) => hear())
  }
  const draftOf = (raw: string | null): Draft | null => draftsIn(raw).find(isMine) ?? null
  /** All drafts, the others' as they are on the disk, with this one in place of the reader's own. */
  const draftsWith = (draft: Draft | null) => {
    const all = [...draftsIn(onDisk(DRAFT)).filter((d) => !isMine(d)), ...(draft?.text ? [{ ...draft, whose: me }] : [])]
    return all.length ? JSON.stringify(all) : null
  }
  /** False when that question is gone, or was sent meanwhile. */
  const mark = (id: string, change: Partial<Question>): boolean => {
    const all = read()
    if (!all.some((q) => q.id === id && !q.sent)) return false
    write(all.map((q) => (q.id === id ? { ...q, ...change } : q)))
    return true
  }

  const call = async (value?: CommentValue): Promise<Answer> => {
    const ending = new AbortController()
    const late = setTimeout(() => ending.abort(), ANSWERS_MS)
    try {
      const r = await fetch(url, {
        credentials: 'same-origin', cache: 'no-store', signal: ending.signal,
        ...(value ? { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot: COMMENTS_SLOT, op: 'append', value, who: who.name }) } : {}),
      })
      return { status: r.status, body: Object(await r.json().catch(() => ({}))) as Record<string, unknown> }
    } catch { return { status: 0, body: {} } } finally { clearTimeout(late) }
  }

  /** Sends all that wait, oldest first, and says why it stopped. */
  const sendAll = async (): Promise<Stop | null> => {
    const refused = new Set<string>()
    let why: Stop | null = null
    for (;;) {
      const all = read()
      const q = all.find((x) => waits(x) && isMine(x) && !refused.has(x.id))
      if (!q) return why
      if (needsName && !q.by) { why = 'name'; refused.add(q.id); continue }
      const landed = (a: Answer) => {
        mark(q.id, { sent: true, tried: undefined, entry: entryIn(a, q, new Set(all.map((x) => x.entry))) })
        // Its words were left on the disk because the question did not fit there.
        if (heldDraft !== undefined) putDraft(draftsWith(draftOf(heldDraft)))
      }
      if (!mark(q.id, { tried: true })) continue
      if (q.tried || held.size) {
        const seen = await call()
        if (seen.status !== 200) return stopOf(seen)
        if (entryIn(seen, q, new Set(all.map((x) => x.entry)))) { landed(seen); continue }
      }
      const answer = await call(commentOf(q))
      if (answer.status >= 200 && answer.status < 300) { landed(answer); continue }
      // With no answer, or a broken one, it may be there. A refusal says that this try is not, and no more.
      if (!answer.status || answer.status >= 500) return stopOf(answer)
      mark(q.id, { tried: q.tried })
      why = stopOf(answer)
      if (answer.status !== 400) return why
      refused.add(q.id)
    }
  }
  const alone = async (): Promise<Stop | null> => {
    if (navigator.locks) try { return await navigator.locks.request(KEPT, sendAll) } catch { /* a sealed frame has none */ }
    return sendAll()
  }
  let going: Promise<Stop | null> | null = null
  let again = false

  return {
    kept: keptNow,
    draft: drafts,
    /** This reader's own, of what `kept` and `draft` gave. */
    mine: (raw: string | null): Question[] => questionsIn(raw).filter(isMine),
    draftOf,
    /** True where a sign-in is what somebody else's question waits for, and this reader is not signed in. It can
     *  be their own, from another visit. Whoever is signed in, or has a link of their own, is not told. */
    others: (raw: string | null): boolean => who.is === 'unsigned' && questionsIn(raw).some((q) => waits(q) && !!q.signs && !isMine(q)),
    /** False when what is kept goes with the page, because this browser stores nothing. */
    stays: () => stores && !held.size,
    /** The reader has signed in: what was written before that on this visit is theirs. */
    signedIn: () => {
      if (who.is !== 'account') return
      const early = ({ whose }: { whose?: string }) => !!whose?.endsWith(before)
      const all = read()
      if (all.some(early)) write(all.map((q) => (early(q) ? { ...q, whose: me } : q)))
      const words = draftsIn(drafts()).filter(early)
      if (!words.length) return
      const old = draftOf(drafts())
      putDraft(JSON.stringify([...draftsIn(drafts()).filter((d) => !early(d) && !isMine(d)),
        { ...words.at(-1)!, text: [...(old ? [old] : []), ...words].map((d) => d.text).join('\n\n'), whose: me }]))
    },
    listen: (hear: () => void) => {
      const other = (e: StorageEvent) => { if (e.key === KEPT || e.key === DRAFT || e.key === null) hear() }
      listeners.add(hear)
      window.addEventListener('storage', other)
      window.addEventListener('pagehide', visit.goesOn)
      return () => { listeners.delete(hear); window.removeEventListener('storage', other); window.removeEventListener('pagehide', visit.goesOn) }
    },
    write: (draft: Draft) => putDraft(draftsWith(draft)),
    /** Keeps the draft as a question, and gives its id. Null with no words in it, or too many, or no room. */
    keep: (version: number, { by, here }: { by?: string; here?: boolean } = {}): string | null => {
      const draft = draftOf(drafts())
      const text = draft?.text.trim()
      if (!draft || !text || text.length > MOST_CHARS) return null
      const all = read()
      const full = all.filter(isMine).length >= MOST_KEPT
      const oldest = full ? all.findIndex((q) => isMine(q) && q.sent) : -1
      if (full && oldest < 0) return null
      const id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
      const rest = all.filter((_, i) => i !== oldest)
      write([...rest, { id, at: new Date().toISOString(), ...draft, text, whose: me, sent: false, version, ...(by ? { by } : {}), ...(here ? { here } : {}), ...(who.is !== 'link' ? { signs: true as const } : {}) }])
      visit.goesOn()
      // Where the question did not fit on the disk, its words stay there, and are gone from the box only.
      if (held.size && heldDraft === undefined) { heldDraft = draftsWith(null); listeners.forEach((hear) => hear()) } else putDraft(draftsWith(null))
      return id
    },
    remove: (id: string) => write(read().filter((q) => q.id !== id)),
    /** Says who asks a question that was kept without a name. */
    sign: (id: string, by: string) => mark(id, { by }),
    send: (): Promise<Stop | null> => {
      if (going) { again = true; return going }
      const run = async () => {
        let why: Stop | null
        do { again = false; why = await alone() } while (again)
        return why
      }
      going = run().finally(() => { going = null })
      return going
    },
  }
}
