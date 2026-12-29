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
import { draftIn, MOST_CHARS, MOST_KEPT, questionBook, questionsIn, waits, type About, type Question, type Stop } from './question-book.js'

/** What the page says of its comments, and of this reader. */
export type DeckAsk = {
  ownerName: string
  /** The version of the page that is on the screen. */
  version: number
  comments: CommentsMode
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

const isClosed = ({ closesAt }: DeckAsk) => !!closesAt && !(Date.parse(closesAt) > Date.now())
/** Who gets it, before a word is written. */
function whoGetsIt(ask: DeckAsk): string {
  if (ask.comments === 'off') return 'This deck sends no questions. Yours is kept on this device, and you can copy it from the last slide.'
  if (isClosed(ask)) return 'Feedback on this draft is closed. Your question is kept on this device, and you can copy it from the last slide.'
  const goes = !ask.canSend ? `It goes to ${ask.ownerName} once you are signed in. Until then it is kept on this device.`
    : ask.own ? "It goes in this page's comments, with the slide it is about."
    : `It goes to ${ask.ownerName}, with the slide it is about.`
  return ask.everyoneSees ? `${goes} Everyone who can open this deck can read it.` : goes
}
/** Why a question is still here. */
function whyKept(why: Stop, stays: boolean): string {
  const kept = stays ? 'Kept on this device.' : 'Kept until you close this page.'
  if (why === 'away') return `${kept} It will be sent when you are back online.`
  if (why === 'sign-in') return `${kept} Sign in to send it.`
  if (why === 'closed') return `${kept} Feedback on this draft is closed, so it was not sent.`
  if (why === 'name') return `${kept} It needs your first name to be sent.`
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

/** `onDrawn`: the list changed the size of the last slide. A direct child of `[data-deck]`. */
export function DeckQuestions({ pageId, places, ask, onDrawn }: { pageId: string; places: DeckOutline[]; ask: DeckAsk; onDrawn: () => void }) {
  const book = useMemo(() => questionBook(pageId), [pageId])
  const kept = useSyncExternalStore(book.listen, book.kept)
  const questions = useMemo(() => questionsIn(kept), [kept])
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState<Stop | null>(null)
  const takes = ask.comments !== 'off'

  const send = useCallback(async () => {
    if (!takes || !questionsIn(book.kept()).some(waits)) return
    setBusy(true)
    setWhy(await book.send(ask.known ? '' : recallName().trim()))
    setBusy(false)
  }, [book, takes, ask.known])
  // What waited is sent when the deck opens, and when the reader or the network comes back.
  useEffect(() => {
    void send()
    const seen = () => { if (document.visibilityState === 'visible') void send() }
    window.addEventListener('online', send)
    document.addEventListener('visibilitychange', seen)
    return () => { window.removeEventListener('online', send); document.removeEventListener('visibilitychange', seen) }
  }, [send])

  const shared = { ask, book, places, questions, busy, why, send }
  return <><Box pageId={pageId} {...shared} /><Asked {...shared} onDrawn={onDrawn} /></>
}
type Shared = { ask: DeckAsk; book: ReturnType<typeof questionBook>; places: DeckOutline[]; questions: Question[]; busy: boolean; why: Stop | null; send: () => Promise<void> }

/** The way to send what waits: a sign-in, or another try. */
const Again = ({ ask, why, send }: Pick<Shared, 'ask' | 'why' | 'send'>) =>
  why === 'sign-in' ? (ask.signIn ? <a href={signInBack(ask.signIn)}>Sign in</a> : null)
  : why && why !== 'closed' && why !== 'full' ? <button type="button" onClick={() => void send()}>Try again</button> : null

/** Scrolls the words of the box, and nothing else, until the field in use can be seen. */
function reveal(el: Element | null) {
  const words = el?.closest('[data-ask-words]')
  if (!words) return
  const field = el!.getBoundingClientRect(), all = words.getBoundingClientRect()
  // Its lower edge with its ring first, but never so far that its first line leaves.
  words.scrollTop += Math.min(field.top - all.top, Math.max(0, field.bottom + 8 - all.bottom))
}

function Box({ pageId, ask, book, places, questions, busy, why, send }: Shared & { pageId: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const pressed = useRef<EventTarget | null>(null)
  const [open, setOpen] = useState(false)
  /** Where the reader is. The draft can be about another place, where they began it. */
  const [here, setHere] = useState<About>(() => aboutOf(places, places[0].id))
  const rawDraft = useSyncExternalStore(book.listen, book.draft)
  const draft = useMemo(() => draftIn(rawDraft), [rawDraft])
  const [name, setName] = useState(recallName)
  const [last, setLast] = useState<string | null>(null)
  const [wrong, setWrong] = useState<string | null>(null)

  const text = draft?.text ?? ''
  const about = draft ?? here
  const closed = isClosed(ask)
  const askName = ask.comments !== 'off' && !closed && ask.canSend && !ask.known
  const over = text.trim().length - MOST_CHARS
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
      // At once, in the reader's own tap: a phone opens its keyboard for nothing later.
      field.current!.focus({ preventScroll: true })
      field.current!.setSelectionRange(field.current!.value.length, field.current!.value.length)
    }
    document.addEventListener(ASK_EVENT, onAsk)
    return () => document.removeEventListener(ASK_EVENT, onAsk)
  }, [pageId, places])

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
    const words = draftIn(book.draft())?.text.trim() ?? ''
    if (!words || words.length > MOST_CHARS) return
    const by = askName ? name.trim() : ''
    if (askName && ask.requireName && !by) return setWrong('Add your first name first.')
    const id = book.keep(ask.version, { by, here: ask.comments === 'off' || closed })
    if (!id) return setWrong(`This device keeps ${MOST_KEPT} questions. Remove one on the last slide first.`)
    setLast(id)
    field.current?.focus({ preventScroll: true })
    void send()
  }
  const close = () => dialog.current?.close()

  const says = wrong ?? (over > 0 ? `This is ${over} characters too long. The most is ${MOST_CHARS}.`
    : !mine ? '' : mine.sent ? (ask.own ? "It is in this page's comments." : `Sent to ${ask.ownerName}.`)
    : busy && waits(mine) ? 'Sending' : why && waits(mine) ? whyKept(why, book.stays())
    : book.stays() ? 'Kept on this device. The last slide lists it.' : 'Kept until you close this page. The last slide lists it.')
  const place = (a: About) => slideOf(places, a)
  return (
    <dialog ref={dialog} data-deck-question="" aria-label="Ask a question" {...(open ? { role: 'dialog', 'aria-modal': true } : {})}
      onClose={() => setOpen(false)} onPointerDown={(e) => { pressed.current = e.target }}
      onClick={(e) => { if (e.target === e.currentTarget && pressed.current === e.target) close() }}>
      <form onSubmit={submit}>
        <header>
          <h2>Ask a question</h2>
          <button type="button" aria-label="Close" onClick={close}>✕</button>
        </header>
        <div data-ask-words="" onFocus={(e) => reveal(e.target)}>
          <p data-ask-who="">{whoGetsIt(ask)}</p>
          <p data-ask-about="">{about.claim ? <><b>{`“${about.claim}”`}</b>{` ${place(about)}`}</> : <b>{place(about)}</b>}</p>
          {draft && draft.place !== here.place ? <button type="button" data-ask-move="" onClick={() => { book.write({ ...here, text }); field.current?.focus() }}>{`Ask about ${here.claim ? `“${here.claim}”` : `slide ${here.slide}`} instead`}</button> : null}
          <textarea ref={field} rows={4} value={text} style={{ ...NO_ZOOM_FONT, fontSize: 17 }} placeholder="What do you want to know?" aria-label={`Your question about ${about.claim ?? place(about)}`}
            onChange={(e) => write(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e) }} />
          {askName ? <input value={name} style={{ ...NO_ZOOM_FONT, fontSize: 17 }} maxLength={MAX_COMMENT_NAME_CHARS} autoComplete="name" aria-label="Your name"
            placeholder={ask.requireName ? 'Your first name' : 'Your name, if you want to say it'} onChange={(e) => { setName(e.target.value); rememberName(e.target.value); setWrong(null) }} /> : null}
        </div>
        <div data-ask-send="">
          <p role="status">{says}{mine && waits(mine) && !busy ? <> <Again ask={ask} why={why} send={send} /></> : null}</p>
          <button type="submit" disabled={!text.trim() || over > 0}>{ask.comments === 'off' || closed ? 'Keep it' : 'Send it'}</button>
        </div>
      </form>
    </dialog>
  )
}

/** The list on the last slide, oldest first. Nothing is there until something was asked. */
function Asked({ ask, book, places, questions, busy, why, send, onDrawn }: Shared & { onDrawn: () => void }) {
  const [on, setOn] = useState<HTMLElement | null>(null)
  const [told, setTold] = useState<'copied' | 'refused' | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const shown = useRef<HTMLTextAreaElement>(null)
  const any = questions.length > 0
  const lastSlide = places.at(-1)!.id

  // The server drew the slide, and a page with no script has no questions.
  useEffect(() => {
    const slide = any ? document.getElementById(lastSlide)?.querySelector('.in') : null
    if (!slide) return
    const box = document.createElement('div')
    box.setAttribute('data-deck-asked', '')
    slide.append(box)
    setOn(box)
    return () => { box.remove(); setOn(null) }
  }, [any, lastSlide])
  useEffect(onDrawn, [on, questions, told, busy, why])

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

  if (!on || !any) return null
  return createPortal(
    <>
      <h3>Questions so far</h3>
      <ol>
        {questions.map((q) => (
          <li key={q.id}>
            <div>
              <p>{q.text}</p>
              <small>{q.claim ? `“${q.claim}” ` : ''}{slideOf(places, q)}{q.sent ? '. Sent' : q.here ? '. Kept on this device' : '. Not sent yet'}</small>
            </div>
            <button type="button" aria-label={removing === q.id ? undefined : `Remove: ${q.text.slice(0, 60)}`} onBlur={() => setRemoving(null)}
              onClick={() => { if (removing === q.id) book.remove(q.id); else setRemoving(q.id) }}>{removing === q.id ? 'Remove from this device?' : '✕'}</button>
          </li>
        ))}
      </ol>
      {questions.some(waits) && ask.comments !== 'off' && !busy && why ? <p>{whyKept(why, book.stays())} <Again ask={ask} why={why} send={send} /></p> : null}
      {questions.length >= MOST_KEPT && questions.some((q) => q.sent) ? <p>{`This device keeps ${MOST_KEPT} questions. A new one takes the place of the oldest that was sent.`}</p> : null}
      <button type="button" data-asked-copy="" onClick={() => void copied(all).then((ok) => setTold(ok ? 'copied' : 'refused'))}>Copy</button>
      <span role="status">{told === 'copied' ? 'Copied' : told === 'refused' ? 'Your browser did not let this page copy. Select the words here and copy them.' : ''}</span>
      {told === 'refused' ? <textarea ref={shown} readOnly rows={5} value={all} style={{ ...NO_ZOOM_FONT, fontSize: 17 }} aria-label="Your questions" /> : null}
    </>, on)
}
