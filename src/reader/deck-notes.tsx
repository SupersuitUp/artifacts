'use client'
// The presenter's notes, in a window of their own: what to say on the slide that is on the screen, its
// claims, what comes next, a clock, and the questions asked in this browser. It and the deck move
// together over the page's channel (deck-channel.ts). With no deck open it works on its own.
//
// Only the owner and an admin are ever sent this page, signed in (routes/artifacts.tsx). Nothing here is
// announced: a screen reader's voice would be heard in the room.
import { useEffect, useRef, useState } from 'react'
import type { Place } from '../artifacts/deck.js'
import { openDeckChannel, type DeckChannel } from './deck-channel.js'

/** How long a move waits for the deck's answer before this window makes it alone. */
const ANSWERS_MS = 1500
/** A deck that was there is only gone after this long: on a busy computer it can be slow. */
const GONE_MS = 4000
/** How often the deck is asked whether it is still there. */
const ASK_MS = 3000
const KEYS: Record<string, 'next' | 'back'> = { ArrowRight: 'next', PageDown: 'next', ArrowLeft: 'back', PageUp: 'back' }

const CSS = `
[data-deck-notes]{--soft:color-mix(in srgb,var(--a-ink) 72%,var(--a-ground));box-sizing:border-box;min-height:100vh;min-height:100dvh;width:100%;max-width:900px;margin:0 auto;padding:clamp(20px,4vw,44px) clamp(20px,5vw,48px) 0;display:flex;flex-direction:column;color:var(--a-ink);font-size:18px;line-height:1.45;overflow-wrap:anywhere}
[data-deck-notes] *{box-sizing:border-box}
[data-deck-notes] :is(h1,h2,p,ul){margin:0;padding:0;list-style:none}
[data-deck-notes] button{min-width:44px;min-height:44px;border:0;font:inherit;color:inherit;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
[data-deck-notes] :focus-visible{outline:3px solid var(--a-accent);outline-offset:2px}
[data-notes-top]{display:flex;align-items:center;gap:12px;min-height:44px;font-size:20px;font-variant-numeric:tabular-nums}
[data-notes-top] b{flex:1}
[data-notes-top] button{margin-right:-12px;padding:0 12px;background:none;font-size:15px;color:var(--soft);text-decoration:underline;text-underline-offset:3px}
[data-notes-clock]{color:var(--a-accent)}
[data-notes-alone]{margin-top:10px;font-size:15px;color:var(--soft)}
[data-deck-notes] h2{margin-top:22px;font:inherit;font-size:13px;font-weight:600;color:var(--a-accent)}
[data-deck-notes] h1{margin-top:4px;font:inherit;font-weight:600;font-size:clamp(19px,2.2vw,24px);line-height:1.25;color:var(--soft)}
[data-notes-say]{margin-top:18px;font-size:clamp(23px,3.2vw,36px);line-height:1.35;white-space:pre-line}
[data-notes-say] p+p{margin-top:.6em}
[data-notes-say] [data-none]{font-size:18px;color:var(--soft)}
[data-notes-claims]{display:flex;flex-wrap:wrap;gap:8px}
[data-deck-notes] [data-notes-claims]{margin-top:8px}
[data-notes-claims] li{max-width:100%}
[data-notes-claims] li:has(p){flex:1 0 100%}
[data-notes-claims] button{display:inline-flex;align-items:center;gap:8px;max-width:100%;padding:7px 16px 7px 10px;border-radius:22px;background:var(--a-surface-strong);font-size:15px;line-height:1.3;text-align:left}
[data-notes-claims] i{flex:none;display:grid;place-items:center;min-width:24px;height:24px;padding:0 5px;border-radius:12px;background:var(--a-accent);color:var(--a-on-accent);font-size:13px;font-style:normal;font-weight:700;line-height:1}
[data-notes-claims] button[aria-pressed="true"]{box-shadow:inset 0 0 0 2px var(--a-accent)}
[data-notes-claims] li p{margin:4px 0 6px 10px;white-space:pre-line}
[data-deck-notes] [data-notes-next]{margin-top:4px;color:var(--soft)}
[data-notes-questions] li{margin-top:8px}
[data-notes-questions] small{display:block;font-size:14px;color:var(--soft)}
[data-notes-go]{position:sticky;bottom:0;display:flex;gap:10px;margin-top:26px;padding:10px 0 max(20px,env(safe-area-inset-bottom));background:var(--a-ground)}
[data-deck-notes] [data-notes-go] button{flex:1;max-width:200px;min-height:56px;border-radius:14px;background:var(--a-surface-strong);font-size:22px}
[data-notes-go] button[aria-disabled]{opacity:.35;cursor:default}
`

/** Where a move leads from `at`, as the deck itself would go. */
function placeAfter(places: Place[], at: string, to: string): string {
  if (to !== 'next' && to !== 'back') return to === at ? at.split('/')[0] : to
  const k = places.findIndex((p) => p.id === at.split('/')[0])
  return places[k + (to === 'next' ? 1 : -1)]?.id ?? at
}

type Question = { text: string; from: string }
/** What was asked in this browser, as the deck keeps it. Anything else in its place is no question. */
function questionsIn(key: string): Question[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(kept)) return []
    return kept.flatMap((q: unknown) => {
      const { text, slide, title, claim } = Object(q) as Record<string, unknown>
      if (typeof text !== 'string' || !text.trim()) return []
      return [{ text, from: [Number.isInteger(slide) ? `Slide ${slide}` : '', typeof title === 'string' ? title : '', typeof claim === 'string' && claim ? `“${claim}”` : ''].filter(Boolean).join(', ') }]
    })
  } catch { return [] }
}
function useQuestions(pageId: string): Question[] {
  const [all, setAll] = useState<Question[]>([])
  useEffect(() => {
    const key = `artifact_questions:${pageId}`
    const read = () => setAll(questionsIn(key))
    const changed = (e: StorageEvent) => { if (e.key === key || e.key === null) read() }
    read()
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [pageId])
  return all
}

/** Counted from when it began, so it is right however seldom a hidden window lets it draw. */
function Clock({ began, onAgain }: { began: number | null; onAgain: () => void }) {
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (began === null) return
    const tick = () => setNow(Date.now())
    tick()
    const every = setInterval(tick, 500)
    return () => clearInterval(every)
  }, [began])
  const s = began === null ? 0 : Math.max(0, Math.floor((now - began) / 1000))
  return (
    <>
      <span data-notes-clock="">{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</span>
      {began === null ? null : <button type="button" onClick={onAgain}>Start again</button>}
    </>
  )
}

/** The place this window shows, whether a deck is there, when the first move was, and the way to move. */
function useDeck(pageId: string, places: Place[]) {
  const [at, setAt] = useState(places[0].id)
  /** Null until the first question is answered, or is not. */
  const [joined, setJoined] = useState<boolean | null>(null)
  const [began, setBegan] = useState<number | null>(null)
  const move = useRef<(to: string) => void>(() => {})

  useEffect(() => {
    let here = places[0].id
    let there: boolean | null = null
    /** The one deck this window holds to, and moves. Empty until one answers. Kept while that one is
     *  silent: on a busy computer it may only be slow. */
    let held = ''
    let channel: DeckChannel | null = null
    /** Moves the deck has not answered yet. */
    let asked: string[] = []
    let waiting: ReturnType<typeof setTimeout> | null = null
    let until = Infinity

    const show = (to: string, isMove: boolean) => {
      if (isMove) setBegan((since) => since ?? Date.now())
      here = to
      setAt(to)
    }
    const is = (deckIsThere: boolean) => {
      if (waiting) clearTimeout(waiting)
      waiting = null
      until = Infinity
      there = deckIsThere
      setJoined(deckIsThere)
    }
    const moveAlone = (to: string) => {
      const next = placeAfter(places, here, to)
      if (next !== here) show(next, true)
    }
    const goAlone = () => {
      is(false)
      asked.splice(0).forEach(moveAlone)
    }
    /** Waits for an answer to all that was said, no longer than the shortest of these waits. */
    const wait = (ms: number) => {
      if (Date.now() + ms >= until) return
      if (waiting) clearTimeout(waiting)
      until = Date.now() + ms
      waiting = setTimeout(goAlone, ms)
    }
    const ask = () => {
      wait(there ? GONE_MS : ANSWERS_MS)
      channel?.say({ kind: 'hello' })
    }
    move.current = (to) => {
      if (there === false) moveAlone(to)
      else {
        asked.push(to)
        wait(ANSWERS_MS)
      }
      // Also to one that is silent, and its answer settles the place.
      if (held) channel?.say({ kind: 'go', deck: held, to })
    }
    let every: ReturnType<typeof setInterval> | undefined
    const keepAsking = () => {
      clearInterval(every)
      every = setInterval(ask, ASK_MS)
    }

    channel = openDeckChannel(pageId, (m) => {
      if (m.kind === 'bye' && m.deck === held) {
        // It may only be loading again, so it has a moment to come back before another tab is asked.
        held = ''
        there = null
        wait(GONE_MS)
        keepAsking()
      }
      // Another tab of this deck is only listened to when a person moves it, or when no deck is held.
      if (m.kind !== 'at' || (there && m.deck !== held && !m.moved)) return
      const [slide, claim] = m.at.split('/')
      const place = places.find((p) => p.id === slide)
      if (!place) return
      // Pressed while no deck was held, so none has heard of it.
      const unheard = held ? [] : asked
      asked = []
      held = m.deck
      is(true)
      show(place.claims.some((c) => c.id === claim) ? m.at : slide, m.moved)
      unheard.forEach(move.current)
    })
    if (!channel) {
      is(false)
      return
    }
    ask()
    keepAsking()
    return () => {
      clearInterval(every)
      if (waiting) clearTimeout(waiting)
      channel.close()
    }
  }, [pageId, places])

  return { at, alone: joined === false, began, startAgain: () => setBegan(Date.now()), go: (to: string) => move.current(to) }
}

export function DeckNotes({ pageId, places }: { pageId: string; places: Place[] }) {
  const { at, alone, began, startAgain, go } = useDeck(pageId, places)
  const questions = useQuestions(pageId)
  const [slide, claim] = at.split('/')
  const k = places.findIndex((p) => p.id === slide)
  const place = places[k]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const to = KEYS[e.key]
      if (!to || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      e.preventDefault()
      go(to)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => { document.documentElement.scrollTop = 0 }, [slide])

  // Never `disabled`: a button switched off under the focus keeps the keys from the page.
  const arrow = (to: 'next' | 'back', name: string, sign: string, off: boolean) => (
    <button type="button" aria-label={name} aria-disabled={off || undefined} onClick={() => { if (!off) go(to) }}>{sign}</button>
  )
  return (
    <main data-deck-notes="">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div data-notes-top="">
        <b data-notes-count="">{`${k + 1} / ${places.length}`}</b>
        <Clock began={began} onAgain={startAgain} />
      </div>
      {alone ? <p data-notes-alone="">No deck is open in this browser.</p> : null}
      <h2>On the screen</h2>
      <h1>{place.title}</h1>
      <div data-notes-say="">
        {place.notes.length ? place.notes.map((note, i) => <p key={i}>{note}</p>) : <p data-none="">No note on this slide.</p>}
      </div>
      {place.claims.length ? (
        <>
          <h2>Claims they can open</h2>
          <ul data-notes-claims="">
            {place.claims.map((c) => (
              <li key={`${place.id}/${c.id}`}>
                <button type="button" aria-pressed={c.id === claim} onClick={() => go(`${place.id}/${c.id}`)}><i>{c.n}</i><span>{c.words}</span></button>
                {c.notes.map((note, i) => <p key={i}>{note}</p>)}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <h2>Next</h2>
      <p data-notes-next="">{places[k + 1]?.title ?? 'The end of the deck'}</p>
      {questions.length ? (
        <>
          <h2>Questions asked in this browser</h2>
          <ul data-notes-questions="">
            {questions.map((q, i) => <li key={i}>{q.text}{q.from ? <small>{q.from}</small> : null}</li>)}
          </ul>
        </>
      ) : null}
      <div data-notes-go="">
        {arrow('back', 'Back', '←', k === 0)}
        {arrow('next', 'Next', '→', k === places.length - 1)}
      </div>
    </main>
  )
}
