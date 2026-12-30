'use client'
// "Ask a question": the box over a deck, and the list of what was asked, on the last slide. Loaded with the
// player (deck-player.tsx), so on a deck only. question-book.ts keeps the questions and sends them.
//
// The box says who gets the question, as the page's comment setting has it, and promises no answer.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { MAX_COMMENT_NAME_CHARS, type CommentsMode } from '../artifacts/comments.js'
import type { DeckOutline } from '../artifacts/deck.js'
import { recallName, rememberName } from './comment-name.js'
import { NO_ZOOM_FONT } from './no-zoom.js'
import { ASK_EVENT, signInBack } from './page-bridge.js'
import type { Whose } from '../routes/per-reader.js'
import { MOST_CHARS, MOST_KEPT, questionBook, waits, type About, type Question, type Stop } from './question-book.js'

/** What the page says of its comments, and of this reader. */
export type DeckAsk = {
  ownerName: string
  /** The version of the page that is on the screen. */
  version: number
  comments: CommentsMode
  /** Under whom this reader's questions go. */
  who: Whose
  /** This reader may leave a comment now. With `comments` on and this off, they must sign in. */
  canSend: boolean
  /** Signed in, or on a link of their own: nobody asks them for a name. */
  known: boolean
  /** A first name must come with it (`comment_name: required`, on an open link). */
  requireName: boolean
  /** The reader is the owner or an admin. */
  own: boolean
  /** Comments are shown to every reader. */
  everyoneSees: boolean
  signIn: string | null
  closesAt: string | null
}

/** The place `at`, with its words. */
function aboutOf(places: DeckOutline[], at: string): About {
  const [slide, claim] = at.split('/')
  const place = places.find((p) => p.id === slide) ?? places[0]
  const words = place.claims.find((c) => c.id === claim)?.words
  return { place: words ? at : place.id, slide: place.n, title: place.title, ...(words ? { claim: words } : {}) }
}
/** Its slide as the deck is now, and with the title it had once that slide is gone. */
function slideOf(places: DeckOutline[], q: About): string {
  const now = places.find((p) => p.id === q.place.split('/')[0])
  return now ? `Slide ${now.n}, ${now.title}` : q.title
}

const isClosed = ({ closesAt }: Pick<DeckAsk, 'closesAt'>) => !!closesAt && !(Date.parse(closesAt) > Date.now())
const keptWhere = (stays: boolean) => (stays ? 'kept on this device' : 'kept until you close this page')
const EVERYONE = ' Everyone who can open this deck can read it.'
/** Who gets it, before a word is written. `stays`: this browser keeps it when the page is closed. */
function whoGetsIt(ask: DeckAsk, stays: boolean): string {
  if (ask.comments === 'off') return `This deck sends no questions. Yours is ${keptWhere(stays)}, and you can copy it from the last slide.`
  if (isClosed(ask)) return `Feedback on this draft is closed. Your question is ${keptWhere(stays)}, and you can copy it from the last slide.`
  const goes = !ask.canSend ? `It goes to ${ask.ownerName} if you sign in now, from this tab. Until then it is ${keptWhere(stays)}.`
    : ask.own ? "It goes in this page's comments, with the slide it is about."
    : `It goes to ${ask.ownerName}, with the slide it is about.`
  return ask.everyoneSees ? goes + EVERYONE : goes
}
/** The same beside the button, for a phone whose keyboard leaves no room for it over the field. */
function whoInShort(ask: DeckAsk, stays: boolean): string {
  if (ask.comments === 'off' || isClosed(ask)) return stays ? 'Kept on this device only.' : 'Kept until you close this page.'
  const goes = ask.canSend ? (ask.own ? "Goes in this page's comments." : `Goes to ${ask.ownerName}.`) : `Goes to ${ask.ownerName} if you sign in now, from this tab.`
  return ask.everyoneSees ? goes + EVERYONE : goes
}
/** For who is not signed in, of one that waits for somebody's sign-in: theirs from another visit, or not theirs.
 *  It does not say which. */
const OTHERS = 'A question written here was not sent, because its writer is not signed in. If it is yours, sign in or ask it again.'
/** Why a question is still here. `unsigned`: it goes with a sign-in on this visit only (question-book.ts). */
function whyKept(why: Stop, stays: boolean, unsigned: boolean): string {
  const kept = stays ? 'Kept on this device.' : 'Kept until you close this page.'
  if (why === 'away') return `${kept} It will be sent when you are back online.`
  if (why === 'sign-in') return `${kept} ${unsigned ? 'Sign in now, from this tab, to send it.' : 'Sign in to send it.'}`
  if (why === 'closed') return `${kept} Feedback on this draft is closed, so it was not sent.`
  if (why === 'name') return `${kept} It needs your first name to be sent. The last slide asks for it.`
  if (why === 'busy') return `${kept} Too many were sent from here just now. Try again in a minute.`
  if (why === 'full') return `${kept} This page takes no more questions.`
  if (why === 'shut') return `${kept} Load this page again to send it.`
  return `${kept} It was not sent. Try again later.`
}

/** Writes to the clipboard. False where the browser refuses, or never answers. */
const copied = async (text: string): Promise<boolean> => {
  try {
    return await Promise.race([navigator.clipboard.writeText(text).then(() => true), new Promise<false>((r) => setTimeout(() => r(false), 1200))])
  } catch { return false }
}

/** `onDrawn`: the list changed the size of the last slide. `onOpen`: the box opened, and the back button is to
 *  close it; it gives what to call when it closes in another way. A direct child of `[data-deck]`. */
export function DeckQuestions({ pageId, places, ask, onDrawn, onOpen }: { pageId: string; places: DeckOutline[]; ask: DeckAsk; onDrawn: () => void; onOpen: OnOpen }) {
  const { name, is } = ask.who
  const signsInFirst = ask.comments !== 'off' && !ask.canSend
  const needsName = ask.requireName && !ask.known
  const book = useMemo(() => questionBook(pageId, { who: { name, is }, signsInFirst, needsName }), [pageId, name, is, signsInFirst, needsName])
  const kept = useSyncExternalStore(book.listen, book.kept)
  const questions = useMemo(() => book.mine(kept), [book, kept])
  const others = useMemo(() => ask.comments !== 'off' && !isClosed(ask) && book.others(kept), [ask, book, kept])
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState<Stop | null>(null)

  const { comments, canSend, closesAt } = ask
  const send = useCallback(async () => {
    if (comments === 'off' || !book.mine(book.kept()).some(waits)) return
    // The page may not know either of them, so what the box says is held here.
    if (isClosed({ closesAt })) return setWhy('closed')
    if (!canSend) return setWhy('sign-in')
    setBusy(true)
    setWhy(await book.send())
    setBusy(false)
  }, [book, comments, canSend, closesAt])
  // What waited is sent when the deck opens, and when the reader or the network comes back.
  useEffect(() => {
    book.signedIn()
    void send()
    const seen = () => { if (document.visibilityState === 'visible') void send() }
    window.addEventListener('online', send)
    document.addEventListener('visibilitychange', seen)
    return () => { window.removeEventListener('online', send); document.removeEventListener('visibilitychange', seen) }
  }, [book, send])

  const shared = { ask, book, places, questions, others, busy, why, send }
  return <><Box pageId={pageId} {...shared} onOpen={onOpen} /><Asked {...shared} onDrawn={onDrawn} /></>
}
type OnOpen = (onBack: () => void) => (() => void) | undefined
type Shared = { ask: DeckAsk; book: ReturnType<typeof questionBook>; places: DeckOutline[]; questions: Question[]; others: boolean; busy: boolean; why: Stop | null; send: () => Promise<void> }

/** The way to send what waits: a sign-in, or another try. */
const Again = ({ ask, why, send }: Pick<Shared, 'ask' | 'why' | 'send'>) =>
  why === 'sign-in' ? (ask.signIn ? <a href={signInBack(ask.signIn)}>Sign in</a> : null)
  : why && why !== 'closed' && why !== 'full' && why !== 'name' ? <button type="button" onClick={() => void send()}>Try again</button> : null

/** Scrolls the words of the box, and nothing else, until the field in use can be seen. */
function reveal(el: Element | null) {
  const words = el?.closest('[data-ask-words]')
  if (!words) return
  const field = el!.getBoundingClientRect(), all = words.getBoundingClientRect()
  // Its lower edge with its ring first, but never so far that its first line leaves.
  words.scrollTop += Math.min(field.top - all.top, Math.max(0, field.bottom + 8 - all.bottom))
}

function Box({ pageId, ask, book, places, questions, others, busy, why, send, onOpen }: Shared & { pageId: string; onOpen: OnOpen }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const pressed = useRef<EventTarget | null>(null)
  const closed = useRef<(() => void) | undefined>(undefined)
  const [open, setOpen] = useState(false)
  /** Where the reader is. The draft can be about another place, where they began it. */
  const [here, setHere] = useState<About>(() => aboutOf(places, places[0].id))
  const rawDraft = useSyncExternalStore(book.listen, book.draft)
  const draft = useMemo(() => book.draftOf(rawDraft), [book, rawDraft])
  const [name, setName] = useState(recallName)
  const [last, setLast] = useState<string | null>(null)
  const [wrong, setWrong] = useState<string | null>(null)

  const { is } = ask.who
  const text = draft?.text ?? ''
  const about = draft ?? here
  const over = isClosed(ask)
  const askName = ask.comments !== 'off' && !over && ask.canSend && !ask.known
  const tooMany = text.trim().length - MOST_CHARS
  const mine = questions.find((q) => q.id === last)

  useEffect(() => {
    const onAsk = (e: Event) => {
      const { page, at } = (e as CustomEvent<{ page: string; at: string }>).detail
      const d = dialog.current!
      if (page !== pageId || d.open) return
      setHere(aboutOf(places, at))
      setLast(null)
      setWrong(null)
      setOpen(true)
      d.showModal()
      closed.current = onOpen(() => d.close())
      // At once, in the reader's own tap: a phone opens its keyboard for nothing later.
      field.current!.focus({ preventScroll: true })
      field.current!.setSelectionRange(field.current!.value.length, field.current!.value.length)
    }
    document.addEventListener(ASK_EVENT, onAsk)
    return () => document.removeEventListener(ASK_EVENT, onAsk)
  }, [pageId, places, onOpen])

  // A phone's keyboard covers the page and does not make it smaller, so the box follows what is left in sight.
  useEffect(() => {
    const seen = window.visualViewport
    const d = dialog.current!
    if (!open || !seen) return
    const fit = () => {
      // Zoomed in by the reader, it stays where it is.
      if (seen.scale > 1.01) return
      d.style.setProperty('--ask-top', `${seen.offsetTop}px`)
      d.style.setProperty('--ask-room', `${seen.height}px`)
      d.toggleAttribute('data-tight', seen.height < 440)
      reveal(document.activeElement)
    }
    fit()
    seen.addEventListener('resize', fit)
    seen.addEventListener('scroll', fit)
    return () => {
      seen.removeEventListener('resize', fit)
      seen.removeEventListener('scroll', fit)
      // Safari may have moved the page to show the field, and the deck has no way to scroll it back.
      if (window.scrollY) window.scrollTo(0, 0)
    }
  }, [open])

  const write = (words: string) => {
    setWrong(null)
    if (words) setLast(null)
    book.write({ ...about, text: words })
  }
  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    // From the book, not from this drawing of it: the second tap of two finds nothing.
    const words = book.draftOf(book.draft())?.text.trim() ?? ''
    if (!words || words.length > MOST_CHARS) return
    const by = askName ? name.trim() : ''
    if (askName && ask.requireName && !by) return setWrong('Add your first name first.')
    const id = book.keep(ask.version, { by, here: ask.comments === 'off' || over })
    if (!id) return setWrong(`This device keeps ${MOST_KEPT} questions. Remove one on the last slide first.`)
    if (by) rememberName(by)
    setLast(id)
    field.current?.focus({ preventScroll: true })
    void send()
  }
  const close = () => dialog.current?.close()

  const says = wrong ?? (tooMany > 0 ? `This is ${tooMany} characters too long. The most is ${MOST_CHARS}.`
    : !mine ? '' : mine.sent ? (ask.own ? "It is in this page's comments." : `Sent to ${ask.ownerName}.`)
    : busy && waits(mine) ? 'Sending' : why && waits(mine) ? whyKept(why, book.stays(), is === 'unsigned')
    : book.stays() ? 'Kept on this device. The last slide lists it.' : 'Kept until you close this page. The last slide lists it.')
  const place = (a: About) => slideOf(places, a)
  return (
    <dialog ref={dialog} data-deck-question="" aria-label="Ask a question" {...(open ? { role: 'dialog', 'aria-modal': true } : {})}
      onClose={() => { setOpen(false); closed.current?.() }} onPointerDown={(e) => { pressed.current = e.target }}
      onClick={(e) => { if (e.target === e.currentTarget && pressed.current === e.target) close() }}>
      <form onSubmit={submit}>
        <header>
          <h2>Ask a question</h2>
          <button type="button" aria-label="Close" onClick={close}>✕</button>
        </header>
        <div data-ask-words="" onFocus={(e) => reveal(e.target)}>
          <p data-ask-who="">{whoGetsIt(ask, book.stays())}</p>
          <p data-ask-about="">{about.claim ? <><b>{`“${about.claim}”`}</b>{` ${place(about)}`}</> : <b>{place(about)}</b>}</p>
          {draft && draft.place !== here.place ? <button type="button" data-ask-move="" onClick={() => { book.write({ ...here, text }); field.current?.focus() }}>{`Ask about ${here.claim ? `“${here.claim}”` : `slide ${here.slide}`} instead`}</button> : null}
          <textarea ref={field} rows={4} value={text} style={{ ...NO_ZOOM_FONT, fontSize: 17 }} placeholder="What do you want to know?" aria-label={`Your question about ${about.claim ?? place(about)}`}
            onChange={(e) => write(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e) }} />
          {askName ? <input value={name} style={{ ...NO_ZOOM_FONT, fontSize: 17 }} maxLength={MAX_COMMENT_NAME_CHARS} autoComplete="name" aria-label="Your name"
            placeholder={ask.requireName ? 'Your first name' : 'Your name, if you want to say it'} onChange={(e) => { setName(e.target.value); setWrong(null) }} /> : null}
          {others ? <p data-ask-other="">{OTHERS}</p> : null}
        </div>
        <div data-ask-send="">
          <p data-ask-short="">{whoInShort(ask, book.stays())}</p>
          <p role="status">{says}{mine && waits(mine) && !busy ? <> <Again ask={ask} why={why} send={send} /></> : null}</p>
          <button type="submit" disabled={!text.trim() || tooMany > 0}>{ask.comments === 'off' || over ? 'Keep it' : 'Send it'}</button>
        </div>
      </form>
    </dialog>
  )
}

/** Asks for the name that a question needs, on that question. */
function WhoAsks({ onName }: { onName: (by: string) => void }) {
  const [name, setName] = useState('')
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) onName(name.trim()) }}>
      <input value={name} style={{ ...NO_ZOOM_FONT, fontSize: 17 }} maxLength={MAX_COMMENT_NAME_CHARS} autoComplete="name" aria-label="Your first name" placeholder="Your first name" onChange={(e) => setName(e.target.value)} />
      <button type="submit" disabled={!name.trim()}>Send it</button>
    </form>
  )
}

/** The list on the last slide, oldest first. Nothing is there until something was asked. */
function Asked({ ask, book, places, questions, others, busy, why, send, onDrawn }: Shared & { onDrawn: () => void }) {
  const [on, setOn] = useState<HTMLElement | null>(null)
  const [told, setTold] = useState<'copied' | 'refused' | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const shown = useRef<HTMLTextAreaElement>(null)
  /** The row that was taken off, so that the focus goes on from there. */
  const gone = useRef<number | null>(null)
  const any = questions.length > 0
  const says = any || others
  const lastSlide = places.at(-1)!.id

  // The server drew the slide, and a page with no script has no questions.
  useEffect(() => {
    const slide = says ? document.getElementById(lastSlide)?.querySelector('.in') : null
    if (!slide) return
    const box = document.createElement('div')
    box.setAttribute('data-deck-asked', '')
    slide.append(box)
    setOn(box)
    return () => { box.remove(); setOn(null) }
  }, [says, lastSlide])
  useEffect(onDrawn, [on, questions, others, told, busy, why])

  useEffect(() => {
    const at = gone.current
    gone.current = null
    if (at === null) return
    const next = on?.querySelectorAll<HTMLElement>('[data-asked-remove]')[at] ?? on?.querySelector<HTMLElement>('[data-asked-copy]')
    ;(any && next ? next : document.querySelector<HTMLElement>('[data-deck-ask]'))?.focus({ preventScroll: true })
  }, [questions])

  const all = questions.map((q) => [slideOf(places, q), ...(q.claim ? [`“${q.claim}”`] : []), q.text].join('\n')).join('\n\n')
  useEffect(() => { setTold(null) }, [all])
  useEffect(() => {
    const field = told === 'refused' ? shown.current : null
    if (!field) return
    field.focus({ preventScroll: true })
    field.select()
    // A confidential page stops large copies of its own words. These are the reader's.
    const theirs = (e: Event) => e.stopPropagation()
    field.addEventListener('copy', theirs)
    return () => field.removeEventListener('copy', theirs)
  }, [told, on])

  const stays = book.stays()
  const takes = ask.comments !== 'off' && ask.canSend && !isClosed(ask)
  if (!on || !says) return null
  const other = others ? <p>{OTHERS} <Again ask={ask} why="sign-in" send={send} /></p> : null
  if (!any) return createPortal(other, on)
  return createPortal(
    <>
      <h3>Questions so far</h3>
      <ol>
        {questions.map((q, i) => (
          <li key={q.id}>
            <div>
              <p>{q.text}</p>
              <small>{q.claim ? `“${q.claim}” ` : ''}{slideOf(places, q)}{q.sent ? '. Sent' : q.here ? `. ${stays ? 'Kept on this device' : 'Kept until you close this page'}` : '. Not sent yet'}</small>
              {waits(q) && !q.by && !ask.known && takes && (ask.requireName || why === 'name') ? <WhoAsks onName={(by) => { rememberName(by); book.sign(q.id, by); void send() }} /> : null}
            </div>
            <button type="button" data-asked-remove="" aria-label={removing === q.id ? undefined : `Remove: ${q.text.slice(0, 60)}`} onBlur={() => setRemoving(null)}
              onClick={() => { if (removing === q.id) { gone.current = i; book.remove(q.id) } else setRemoving(q.id) }}>{removing === q.id ? 'Remove from this device?' : '✕'}</button>
          </li>
        ))}
      </ol>
      {questions.some(waits) && ask.comments !== 'off' && !busy && why ? <p>{whyKept(why, book.stays(), ask.who.is === 'unsigned')} <Again ask={ask} why={why} send={send} /></p> : null}
      {other}
      {questions.length >= MOST_KEPT && questions.some((q) => q.sent) ? <p>{`This device keeps ${MOST_KEPT} questions. A new one takes the place of the oldest that was sent.`}</p> : null}
      <button type="button" data-asked-copy="" onClick={() => void copied(all).then((ok) => setTold(ok ? 'copied' : 'refused'))}>Copy</button>
      <span role="status">{told === 'copied' ? 'Copied' : told === 'refused' ? 'Your browser did not let this page copy. Select the words here and copy them.' : ''}</span>
      {told === 'refused' ? <textarea ref={shown} readOnly rows={5} value={all} style={{ ...NO_ZOOM_FONT, fontSize: 17 }} aria-label="Your questions" /> : null}
    </>, on)
}
