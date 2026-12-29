// The questions asked in a deck, as this browser keeps them, and how each is sent once.
//
// A question is written down here before anything is sent. It is then a comment like any other: the page's
// own state route takes it or refuses it, by the page's own rules, and only its yes marks it as sent.
//
// ONCE, though a tap, a tab or an answer can come twice:
//  - the draft is taken away in the same step that keeps the question, so a second tap finds no words;
//  - one tab sends at a time (`navigator.locks`), and reads what is kept again before each one;
//  - a question is marked `tried` before it leaves. When no answer came, the page is asked for this reader's
//    own comments first, and one that is there already is marked as sent and not sent again.
// What is left: a reader who is not signed in, has no link of their own and never wrote on this host is known
// by a cookie that comes with the first answer. If that very answer is lost, the page cannot say
// which comment was theirs, and the question is sent a second time.
import { COMMENTS_SLOT, type CommentValue } from '../artifacts/comments.js'
import { MAX_QUOTE_CHARS } from '../artifacts/anchor.js'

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
}
export type Draft = About & { text: string }
/** Why a question waits. `away`: the page could not be reached. */
export type Stop = 'away' | 'sign-in' | 'closed' | 'name' | 'busy' | 'full' | 'shut' | 'failed'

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
    const { id, at, text, sent, version, by, here, tried, entry } = Object(q) as Record<string, unknown>
    if (!about || typeof id !== 'string' || typeof text !== 'string' || !text.trim()) return []
    return [{
      id, at: typeof at === 'string' ? at : '', ...about, text, sent: sent === true, version: Number.isInteger(version) ? version as number : 1,
      ...(typeof by === 'string' ? { by } : {}), ...(here === true ? { here } : {}), ...(tried === true ? { tried } : {}), ...(typeof entry === 'string' ? { entry } : {}),
    }]
  })
}
export function draftIn(raw: string | null): Draft | null {
  const v = parse(raw)
  const about = aboutIn(v)
  const text = (Object(v) as { text?: unknown }).text
  return about && typeof text === 'string' && text ? { ...about, text } : null
}

/** What the comment is pinned to: the slide's title, or the claim's words. */
const quoteOf = (q: About) => (q.claim ?? q.title).trim().slice(0, MAX_QUOTE_CHARS) || `Slide ${q.slide}`
const commentOf = (q: Question): CommentValue => ({
  anchor: { kind: 'text', quote: quoteOf(q), prefix: '', suffix: '' }, body: q.text, version: q.version, ...(q.by ? { by: q.by } : {}),
})

type Answer = { status: number; body: Record<string, unknown> }
/** The reader's own comment that this question became, if the page has it. `taken` are other questions'. */
function entryIn({ body }: Answer, q: Question, taken: Set<string | undefined>): string | undefined {
  const slots = body.slots as Record<string, { mine?: unknown }> | undefined
  const mine = slots?.[COMMENTS_SLOT]?.mine
  const row = (Array.isArray(mine) ? mine as { id?: unknown; value?: Partial<CommentValue> }[] : []).find(({ id, value }) =>
    typeof id === 'string' && !taken.has(id) && !value?.parent && value?.body === q.text && value.version === q.version
    && value.anchor?.kind === 'text' && value.anchor.quote === quoteOf(q))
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
/** This browser's questions for one page. */
export function questionBook(pageId: string) {
  const KEPT = `artifact_questions:${pageId}`
  const DRAFT = `artifact_question_draft:${pageId}`
  const url = `/api/artifacts/${pageId}/state`
  /** The name for a question that was kept without one. */
  let name = ''
  /** What this browser would not store, held until the page closes. */
  const held = new Map<string, string | null>()
  const listeners = new Set<() => void>()
  const get = (key: string): string | null => {
    if (held.has(key)) return held.get(key)!
    try { return localStorage.getItem(key) } catch { return null }
  }
  const put = (key: string, value: string | null) => {
    try {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
      held.delete(key)
    } catch { held.set(key, value) }
    listeners.forEach((hear) => hear())
  }
  const read = () => questionsIn(get(KEPT))
  const write = (all: Question[]) => put(KEPT, all.length ? JSON.stringify(all) : null)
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
        ...(value ? { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot: COMMENTS_SLOT, op: 'append', value }) } : {}),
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
      const q = all.find((x) => waits(x) && !refused.has(x.id))
      if (!q) return why
      const landed = (a: Answer) => mark(q.id, { sent: true, tried: undefined, entry: entryIn(a, q, new Set(all.map((x) => x.entry))) })
      if (q.tried) {
        const seen = await call()
        if (seen.status !== 200) return stopOf(seen)
        if (entryIn(seen, q, new Set(all.map((x) => x.entry)))) { landed(seen); continue }
      }
      if (!mark(q.id, { tried: true })) continue
      const answer = await call(commentOf({ ...q, by: q.by || name }))
      if (answer.status >= 200 && answer.status < 300) { landed(answer); continue }
      // With no answer, or a broken one, it may be there. A refusal says that it is not.
      if (!answer.status || answer.status >= 500) return stopOf(answer)
      mark(q.id, { tried: undefined })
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
    kept: () => get(KEPT),
    draft: () => get(DRAFT),
    /** False when what is kept goes with the page, because this browser stores nothing. */
    stays: () => !held.has(KEPT),
    listen: (hear: () => void) => {
      const other = (e: StorageEvent) => { if (e.key === KEPT || e.key === DRAFT || e.key === null) hear() }
      listeners.add(hear)
      window.addEventListener('storage', other)
      return () => { listeners.delete(hear); window.removeEventListener('storage', other) }
    },
    write: (draft: Draft) => put(DRAFT, draft.text ? JSON.stringify(draft) : null),
    /** Keeps the draft as a question, and gives its id. Null with no words in it, or too many, or no room. */
    keep: (version: number, { by, here }: { by?: string; here?: boolean } = {}): string | null => {
      const draft = draftIn(get(DRAFT))
      const text = draft?.text.trim()
      if (!draft || !text || text.length > MOST_CHARS) return null
      const all = read()
      const oldest = all.findIndex((q) => q.sent)
      if (all.length >= MOST_KEPT && oldest < 0) return null
      const id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
      const rest = all.length >= MOST_KEPT ? all.filter((_, i) => i !== oldest) : all
      write([...rest, { id, at: new Date().toISOString(), ...draft, text, sent: false, version, ...(by ? { by } : {}), ...(here ? { here } : {}) }])
      put(DRAFT, null)
      return id
    },
    remove: (id: string) => write(read().filter((q) => q.id !== id)),
    send: (by = ''): Promise<Stop | null> => {
      name = by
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
