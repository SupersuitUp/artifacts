'use client'
// The deck in the browser: the bar, the claims that open, and Contents. The server has drawn every slide
// and every claim's page (deck-view.tsx). The shared player, deck.js, turns the slides; this file is its
// navigator, so it decides where each move lands, and it owns the address and what is open.
//
// The address is `#<slide>`, or `#<slide>/<claim>` while a claim is open. A slide never adds a step for
// the back button. An opened claim adds one, so that a phone's back button closes it.
import { useEffect, useRef, useState } from 'react'
import type { DeckOutline } from '../artifacts/deck.js'
import { DECK_JS } from './deck-js.js'
import { searchDeck } from './deck-search.js'
import { announcePlace, ASK_EVENT, type PlaceDetail } from './page-bridge.js'
import { holdSheet } from './sheet.js'

type How = PlaceDetail['how']
export type DeckFit = { id: string; scale: number; overflows: boolean }
declare global {
  interface Window {
    /** How each slide fits this screen, for the publisher's check. `overflows`: it must be scrolled. */
    __deckFit?: () => DeckFit[]
  }
}

/** What deck.js hands its navigator. */
type Shell = { sections: HTMLElement[]; paint: (k: number) => void; at: () => number; refit: () => void }
type Navigator = {
  start: (hash: string) => void
  step: (d: number) => void
  number: (n: number) => void
  numberAlone: (n: number) => void
  edge: (d: number) => void
  seek: (k: number, landed: boolean) => void
  key: (e: KeyboardEvent) => boolean
  hash: (k: number) => string
  label: (k: number) => string
  order: () => number[]
  place: (k: number) => number
  floor: number
  numberLasts: number
}

/** Runs deck.js. It never takes back a listener, and a host's app can leave the page without loading
 *  another, so everything it listens to ends with `signal`. `theirs` keeps a key from it. */
function runDeckJs(navigator: (shell: Shell) => Navigator, signal: AbortSignal, theirs: (e: KeyboardEvent) => boolean) {
  const proto = EventTarget.prototype
  const add = proto.addEventListener
  proto.addEventListener = function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
    const run = type === 'keydown' && this === document ? (e: Event) => { if (!theirs(e as KeyboardEvent)) (fn as EventListener)(e) } : fn
    add.call(this, type, run, { ...(typeof options === 'object' ? options : { capture: !!options }), signal })
  }
  const script = Object.assign(document.createElement('script'), { navigator })
  // A script on the page, as the one that starts the deck is: a host may refuse code made from words.
  script.textContent = `window.DeckNavigator=document.currentScript.navigator;${DECK_JS}\n;delete window.DeckNavigator`
  try {
    document.head.append(script)
    script.remove()
  } finally {
    proto.addEventListener = add
  }
}

/** The same deck as one page, at `hash`. What else is in the address stays, a reader's own link too. */
export function pageViewUrl(href: string, hash: string): string {
  const u = new URL(href)
  u.searchParams.set('view', 'page')
  u.hash = hash
  return u.toString()
}
/** A link to a comment. Comments are on the page, not on the slides. */
const COMMENT = /^#comment-[A-Za-z0-9_-]{1,128}$/

const NARROW = '(max-width: 820px)'
/** What can be open over the deck and takes the keys itself. A claim's page is the deck's own. */
const OVER_THE_DECK = 'dialog[open], [role="menu"], [role="dialog"]:not([data-claim-page]), [role="alertdialog"], [data-defined-term][aria-expanded="true"]'
/** The page keys, a clicker's, move the deck wherever the focus is. */
const SCROLLS = new Set(['ArrowUp', 'ArrowDown', 'Home', 'End', ' '])
/** How long a closed claim's panel takes to give the slide its width back, and a little more. */
const SETTLES_MS = 700
/** How long a step back may take to arrive. A page in a frame can hold it for itself. */
const BACK_MS = 400

type Open = { mark: HTMLElement | null; page: HTMLElement; at: string; pushed: boolean; entries: number; top: number; release: () => void }
type Deck = {
  slide: () => string
  /** The place on the screen: its slide, or its slide and the open claim. */
  at: () => string
  visit: (slide: string, claim?: string) => void
  stop: () => void
}

function startDeck(root: HTMLElement, places: DeckOutline[]): Deck {
  const room = root.querySelector<HTMLElement>('[data-deck-room]')!
  const stage = room.querySelector<HTMLElement>('#stage')!
  const pages = [...room.querySelectorAll<HTMLElement>('[data-claim-page]')]
  const marks = [...stage.querySelectorAll<HTMLElement>('a.artifact-claim')]
  const [prev, next, scrub] = ['prev', 'next', 'scrub'].map((id) => root.querySelector<HTMLButtonElement>(`#${id}`)!)
  const narrow = window.matchMedia?.(NARROW)
  const ending = new AbortController()
  const { signal } = ending

  let shell!: Shell
  let began = false
  let open: Open | null = null
  /** A step back over the entry a claim added is on its way. The address waits for it. */
  let leaving: ReturnType<typeof setTimeout> | null = null
  /** A page in a frame has loaded a second time, so a step back could be that page's. */
  let framesMoved = false
  /** While every slide is measured, no address is written. */
  let measuring = false
  /** Something else is open, as it was when the last key was pressed: it may close on that same key. */
  let covered = false
  /** The mark of the claim that closed last, while the reader is still on its slide. */
  let lastMark: HTMLElement | null = null
  /** Where a slide was scrolled to, held while it gets its width back. */
  let settling: { slide: HTMLElement; top: number; until: number } | null = null

  const isCovered = () => !!document.querySelector(OVER_THE_DECK)
  const slideNow = () => places[shell.at()].id
  const sectionNow = () => shell.sections[shell.at()]
  const announce = (at: string, how: How) => announcePlace({ at, slide: shell.at() + 1, of: places.length, how })

  // ---- the address ----
  // A browser may refuse either: too many in a short time, or a sealed frame. The deck still moves.
  const replace = (at: string) => {
    if (location.hash === `#${at}`) return
    try { history.replaceState(history.state, '', `#${at}`) } catch { /* the address stays as it was */ }
  }
  const push = (at: string): boolean => {
    try { history.pushState(history.state, '', `#${at}`); framesMoved = false; return true } catch { return false }
  }
  const landed = () => {
    if (!leaving) return
    clearTimeout(leaving)
    leaving = null
    if (open) {
      open.pushed = push(open.at)
      open.entries = history.length
    } else replace(slideNow())
  }
  const leave = () => {
    // Later, because a page in a frame can hold the event this runs in.
    leaving = setTimeout(() => {
      leaving = setTimeout(landed, BACK_MS)
      history.back()
    }, 0)
  }

  // ---- what plays ----
  const hush = (el: Element) => {
    for (const m of el.querySelectorAll<HTMLMediaElement>('video, audio')) if (!m.paused && !m.muted) m.pause()
  }

  // ---- a claim ----
  const dress = ({ mark, page }: Open, on: boolean) => {
    for (const el of [mark, page]) el?.toggleAttribute('data-open', on)
    room.toggleAttribute('data-deep', on)
    // On a phone the open page covers the slide, so nothing behind it can take the focus.
    stage.toggleAttribute('inert', on && !!narrow?.matches)
  }
  /** Takes the open claim away. `kept`: the address is already where it should be. */
  const finish = (kept = false) => {
    if (!open) return
    const was = open
    open = null
    lastMark = was.mark
    was.release()
    dress(was, false)
    hush(was.page)
    settling = { slide: sectionNow(), top: was.top, until: performance.now() + SETTLES_MS }
    if (!kept && !leaving) {
      if (was.pushed && !framesMoved && history.length === was.entries) leave()
      else replace(slideNow())
    }
    announce(slideNow(), 'close')
  }
  /** The reader closes it, and goes on from the mark. */
  const shut = (kept?: boolean) => {
    const mark = open?.mark
    finish(kept)
    mark?.focus({ preventScroll: true })
  }
  const show = (slide: string, claim: string, mark: HTMLElement | null, how: How) => {
    const page = pages.find((p) => p.dataset.claimPage === claim)
    if (!page) return
    const at = `${slide}/${claim}`
    const before = open
    if (before) {
      before.release()
      dress(before, false)
      if (before.page !== page) hush(before.page)
    }
    let pushed = before?.pushed ?? false
    // A step back on its way writes this address when it lands. An address that opened this is there.
    if (!leaving) {
      if (before || how === 'link') replace(at)
      else pushed = push(at)
    }
    const head = page.querySelector<HTMLElement>('[data-claim-head]')!
    const body = page.querySelector<HTMLElement>('[data-claim-body]')
    const n = mark?.dataset.n ?? places.find((p) => p.id === slide)?.claims.find((c) => c.id === claim)?.n
    if (n) head.dataset.n = String(n)
    const me: Open = { mark, page, at, pushed, entries: before?.entries ?? history.length, top: sectionNow().scrollTop, release: () => {} }
    open = me
    settling = null
    dress(me, true)
    for (const m of marks) if (m.dataset.claim === claim) m.setAttribute('data-seen', '')
    if (body) {
      body.scrollTop = 0
      // A page longer than the screen can be scrolled from the keyboard.
      if (body.scrollHeight > body.clientHeight) body.tabIndex = 0
      else body.removeAttribute('tabindex')
    }
    page.querySelector<HTMLElement>('[data-claim-close]')!.focus({ preventScroll: true })
    // A press on the slide is never "outside": on a wide screen the two are read side by side.
    me.release = holdSheet({ sheet: page, grip: head, opener: mark, onClose: () => finish(), outside: () => false, covered: () => covered })
    announce(at, how)
  }
  const toggle = (mark: HTMLElement, how: How) => {
    if (open?.mark === mark) return shut()
    const [slide, claim] = mark.getAttribute('href')!.slice(1).split('/')
    show(slide, claim, mark, how)
  }

  // ---- a slide ----
  const go = (to: number, how: How) => {
    const k = Math.max(0, Math.min(places.length - 1, to))
    if (began && k === shell.at()) return
    const from = sectionNow()
    const focusIsLost = open?.page.contains(document.activeElement)
    finish()
    settling = null
    lastMark = null
    stage.toggleAttribute('data-back', k < shell.at())
    if (began) hush(from)
    shell.paint(k)
    began = true
    // A button that is switched off while it has the focus keeps the keys from the page.
    for (const [button, off] of [[prev, k === 0], [next, k === places.length - 1]] as const) {
      if (off && document.activeElement === button) button.blur()
      button.disabled = off
    }
    scrub.setAttribute('aria-valuetext', places[k].title)
    if (focusIsLost) sectionNow().focus({ preventScroll: true })
    announce(places[k].id, how)
  }
  const visit = (slide: string, claim: string | undefined, how: How) => {
    go(places.findIndex((p) => p.id === slide), how)
    if (!claim) {
      finish()
      sectionNow().focus({ preventScroll: true })
    } else if (open?.at !== `${slide}/${claim}`) show(slide, claim, markOf(slide, claim), how)
  }
  const markOf = (slide: string, claim: string) =>
    marks.find((m) => m.dataset.claim === claim && m.dataset.slideOf === slide && m.closest('section.s')?.id === slide) ?? null

  /** Goes where an address says. */
  const follow = (hash: string) => {
    if (COMMENT.test(hash)) return location.replace(pageViewUrl(location.href, hash.slice(1)))
    const [name, claim] = hash.slice(1).split('/')
    let k = /^\d+$/.test(name) ? Number(name) - 1 : places.findIndex((p) => p.id === name)
    if (!places[k]) {
      // Another place in the deck, like a smaller heading or a claim's mark.
      const el = hash.length > 1 ? document.getElementById(hash.slice(1)) : null
      k = shell.sections.findIndex((s) => s.contains(el))
      if (k < 0 && el && began) return
      if (k < 0) k = 0
    }
    const opens = places[k].id === name && places[k].claims.some((c) => c.id === claim)
    if (open && open.at !== `${name}/${claim}` && !(opens && k === shell.at())) shut(true)
    go(k, 'link')
    if (opens && open?.at !== `${name}/${claim}`) show(name, claim, markOf(name, claim), 'link')
  }

  const navigator = (given: Shell): Navigator => {
    shell = given
    return {
      start: follow,
      step: (d) => go(shell.at() + d, 'move'),
      number: (n) => go(n - 1, 'move'),
      numberAlone: (n) => {
        // deck.js waits for a moment first, and the reader may have left the deck by then.
        const mark = signal.aborted || isCovered() ? null : marks.find((m) => m.dataset.n === String(n) && sectionNow().contains(m))
        if (mark) toggle(mark, 'key')
      },
      edge: (d) => go(d < 0 ? 0 : places.length - 1, 'move'),
      // While the bar is dragged deck.js leaves the address alone, so it is written where the drag ends.
      seek: (k, isEnd) => { go(k, 'move'); if (isEnd && !open && !leaving) replace(slideNow()) },
      key: () => false,
      hash: (k) => (measuring ? location.hash : `#${places[k].id}`),
      label: (k) => `${k + 1} / ${places.length}`,
      order: () => places.map((_, k) => k),
      place: (k) => k,
      floor: 0.8,
      numberLasts: 350,
    }
  }
  /** Keys that belong to something other than the deck. */
  const theirs = (e: KeyboardEvent): boolean => {
    if (covered) return true
    const on = e.target instanceof Element ? e.target : null
    if (!on) return false
    if ((e.key === 'Enter' || e.key === ' ') && on.closest('summary, [role="button"], [data-defined-term]')) return true
    if (on.closest('audio')) return !e.key.startsWith('Page')
    return SCROLLS.has(e.key) && !!on.closest('[data-claim-body]')
  }

  // ---- what the server cannot draw: a page with no script has nothing to close ----
  const added = pages.flatMap((page) => {
    page.setAttribute('role', 'dialog')
    page.setAttribute('aria-label', page.querySelector('[data-claim-words]')?.textContent ?? '')
    const button = (attribute: string, words: string, into: Element) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.setAttribute(attribute, '')
      b.textContent = words
      into.append(b)
      return b
    }
    const x = button('data-claim-close', '✕', page.querySelector('[data-claim-head]')!)
    x.setAttribute('aria-label', 'Close')
    return [x, button('data-claim-done', 'Back to the slide', page)]
  })
  for (const m of marks) m.setAttribute('aria-haspopup', 'dialog')

  room.addEventListener('click', (e) => {
    const on = e.target as Element
    const mark = on.closest<HTMLElement>('a.artifact-claim')
    if (mark) {
      // Held with a key, it opens in a new tab as any link does.
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      e.preventDefault()
      toggle(mark, 'tap')
    } else if (open && (on.closest('[data-claim-close], [data-claim-done]') || on.matches('[data-claim-pages]'))) shut()
  }, { signal })
  const loads = new WeakMap<EventTarget, number>()
  room.addEventListener('load', (e) => {
    if (!(e.target instanceof HTMLIFrameElement)) return
    const n = (loads.get(e.target) ?? 0) + 1
    loads.set(e.target, n)
    if (n > 1) framesMoved = true
  }, { signal, capture: true })
  window.addEventListener('keydown', () => {
    covered = isCovered()
    root.removeAttribute('data-by-hand')
  }, { signal, capture: true })
  // Opening and closing move the focus, and Safari then draws its ring even after a tap.
  const byHand = () => root.setAttribute('data-by-hand', '')
  byHand()
  window.addEventListener('pointerdown', byHand, { signal, capture: true })
  window.addEventListener('popstate', () => {
    if (leaving) landed()
    else follow(location.hash)
    // After a step back a browser gives the focus to the slide that the address names.
    setTimeout(() => { if (!open && document.activeElement === sectionNow()) lastMark?.focus({ preventScroll: true }) }, 0)
  }, { signal })
  narrow?.addEventListener('change', () => { if (open) dress(open, true) }, { signal })

  // A host's app can arrive here with no page load, and then the server's own script never ran.
  const html = document.documentElement
  if (!html.hasAttribute('data-deck-on')) html.setAttribute('data-deck-on', places[0].id)
  runDeckJs(navigator, signal, theirs)

  // An open claim takes width from the slide beside it, so the slide is fitted again.
  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
    shell.refit()
    if (settling && performance.now() < settling.until) settling.slide.scrollTop = settling.top
  })
  watch?.observe(stage)
  void document.fonts?.ready.then(() => { if (!signal.aborted) shell.refit() })

  window.__deckFit = () => {
    const k = shell.at()
    const top = sectionNow().scrollTop
    measuring = true
    try {
      return shell.sections.map((s, i) => {
        shell.paint(i)
        const scale = Number(/scale\(([\d.]+)\)/.exec(s.querySelector<HTMLElement>('.in')!.style.transform)?.[1] ?? 1)
        return { id: s.id, scale, overflows: s.scrollHeight > s.clientHeight + 1 || s.scrollWidth > s.clientWidth + 1 }
      })
    } finally {
      shell.paint(k)
      sectionNow().scrollTop = top
      measuring = false
    }
  }

  return {
    slide: slideNow,
    at: () => open?.at ?? slideNow(),
    visit: (slide, claim) => visit(slide, claim, 'search'),
    stop: () => {
      ending.abort()
      watch?.disconnect()
      if (leaving) clearTimeout(leaving)
      if (open) {
        open.release()
        dress(open, false)
      }
      added.forEach((b) => b.remove())
      document.getElementById('blank')?.remove()
      document.body.classList.remove('idle')
      delete window.__deckFit
      root.removeAttribute('data-by-hand')
      html.removeAttribute('data-deck-on')
    },
  }
}

function Contents({ places, here, onPick }: { places: DeckOutline[]; here: string; onPick: (slide: string, claim?: string) => void }) {
  const [query, setQuery] = useState('')
  const hits = searchDeck(places, query)
  const all = hits.every((h) => !h.score)
  // The best slide first, each with those of its claims that were found.
  const slides = [...new Set(hits.map((h) => h.slide))].map((id) => places.find((p) => p.id === id)!)
  return (
    <>
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a slide or a claim" aria-label="Find a slide or a claim" />
      <div data-deck-list="">
        {slides.map((p) => (
          <div key={p.id}>
            <button type="button" aria-current={p.id === here ? 'true' : undefined} onClick={() => onPick(p.id)}><b>{p.n}</b><span>{p.title}</span></button>
            {p.claims.filter((c) => all || hits.some((h) => h.slide === p.id && h.claim === c.id)).map((c) => (
              <button type="button" key={c.id} data-of-claim="" onClick={() => onPick(p.id, c.id)}><b>{c.n}</b><span>{c.words}</span></button>
            ))}
          </div>
        ))}
        {slides.length ? null : <p role="status">Nothing in this deck says that.</p>}
      </div>
    </>
  )
}

/** The deck's one bar, a direct child of `[data-deck]`, and all that it moves. */
export function DeckPlayer({ pageId, places, ask }: { pageId: string; places: DeckOutline[]; ask: boolean }) {
  const bar = useRef<HTMLElement>(null)
  const contents = useRef<HTMLDialogElement>(null)
  const deck = useRef<Deck | null>(null)
  /** The slide that was on the screen when Contents opened, and null while it is closed. */
  const [listed, setListed] = useState<string | null>(null)

  useEffect(() => {
    const started = startDeck(bar.current!.closest<HTMLElement>('[data-deck]')!, places)
    deck.current = started
    return () => {
      deck.current = null
      started.stop()
    }
  }, [places])
  useEffect(() => {
    const d = contents.current!
    if (listed === null || d.open) return
    d.showModal()
    // On a long deck, the list opens where the reader is.
    d.querySelector('[aria-current]')?.scrollIntoView?.({ block: 'nearest' })
  }, [listed])

  // deck.js writes the count and moves the bar's parts, so React draws them once and never again.
  return (
    <>
      <footer ref={bar}>
        <button type="button" id="prev" aria-label="Back">←</button>
        <button type="button" id="next" aria-label="Next">→</button>
        <span id="no" aria-live="polite">{`1 / ${places.length}`}</span>
        <div id="scrub" role="slider" tabIndex={0} aria-label="Slide" aria-valuemin={1} aria-valuemax={places.length} aria-valuenow={1}>
          <span className="fill" /><b className="thumb" /><span className="pill" />
        </div>
        <button type="button" data-deck-contents="" aria-haspopup="dialog" onClick={() => setListed(deck.current?.slide() ?? null)}>Contents</button>
        {ask ? (
          <button type="button" data-deck-ask="" aria-haspopup="dialog" onClick={() => document.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: { page: pageId, at: deck.current?.at() } }))}>Ask<span> a question</span></button>
        ) : null}
      </footer>
      <dialog ref={contents} aria-label="Contents" onClose={() => setListed(null)} onClick={(e) => { if (e.target === e.currentTarget) contents.current?.close() }}>
        {listed === null ? null : (
          <div>
            <header>
              <h2>Contents</h2>
              <button type="button" aria-label="Close" onClick={() => contents.current?.close()}>✕</button>
            </header>
            <Contents places={places} here={listed} onPick={(slide, claim) => { contents.current?.close(); deck.current?.visit(slide, claim) }} />
            <a href={pageViewUrl(window.location.href, listed)}>Show as one page</a>
          </div>
        )}
      </dialog>
    </>
  )
}
