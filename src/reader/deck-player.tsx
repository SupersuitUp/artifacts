'use client'
// The deck in the browser: the bar, the claims that open, and Contents. The server has drawn every slide
// and every claim's page (deck-view.tsx), and deck-bar.tsx loads this file on a deck only. deck.js, the shared player, turns
// the slides; this file is its navigator, so it decides where each move lands, and it owns the address and what is open.
//
// The address is `#<slide>`, or `#<slide>/<claim>` while a claim is open. A slide never adds a step for
// the back button. An opened claim adds one, so that a phone's back button closes it, and marks it in the
// entry's state, so that it is known after a reload or a step forward.
import { useEffect, useRef, useState } from 'react'
import type { DeckOutline } from '../artifacts/deck.js'
import { openDeckChannel, type DeckChannel } from './deck-channel.js'
import { deckFilms, type SignedLink } from './deck-films.js'
import { DECK_JS } from './deck-js.js'
import { MOST_TYPED, searchDeck } from './deck-search.js'
import { announcePlace, PLACE_ASK, type PlaceDetail } from './page-bridge.js'
import { NO_ZOOM_FONT } from './no-zoom.js'
import { holdSheet } from './sheet.js'

export { DeckQuestions } from './deck-questions.js'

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
 *  another, so everything it listens to ends with `signal`. `theirs` keeps a key from it. The page gets
 *  its own `addEventListener` back at the first `start`, the last thing deck.js does: what opens or
 *  hears of the first slide adds listeners too, and those are not deck.js's. */
function runDeckJs(navigator: (shell: Shell) => Navigator, signal: AbortSignal, theirs: (e: KeyboardEvent) => boolean) {
  const proto = EventTarget.prototype
  const add = proto.addEventListener
  const its = function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
    // Where the reader has zoomed in, a finger that goes sideways moves the picture, not the deck.
    const not = type === 'keydown' && this === document ? (e: Event) => theirs(e as KeyboardEvent)
      : type.startsWith('touch') ? () => (window.visualViewport?.scale ?? 1) > 1.01 : null
    const run = not ? (e: Event) => { if (!not(e)) (fn as EventListener)(e) } : fn
    add.call(this, type, run, { ...(typeof options === 'object' ? options : { capture: !!options }), signal })
  }
  const giveBack = () => { if (proto.addEventListener === its) proto.addEventListener = add }
  const mine = (shell: Shell): Navigator => {
    const made = navigator(shell)
    return { ...made, start: (hash) => { giveBack(); made.start(hash) } }
  }
  proto.addEventListener = its
  try {
    const script = Object.assign(document.createElement('script'), { navigator: mine })
    // A script on the page, as the one that starts the deck is: a host may refuse code made from words.
    script.textContent = `window.DeckNavigator=document.currentScript.navigator;${DECK_JS}\n;delete window.DeckNavigator`
    document.head.append(script)
    script.remove()
  } catch { /* the host refuses this one too, and `startDeck` sees that nothing began */ } finally {
    giveBack()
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
/** What covers the slide and an open claim whole, on any screen. */
const COVERS = 'dialog[open], [aria-modal="true"], #blank'
/** What does so on a phone, where a menu or a panel at the side takes most of the screen. */
const COVERS_A_PHONE = `${COVERS}, [role="menu"], [role="dialog"]:not([data-claim-page]), [role="alertdialog"]`
/** What uses the arrows itself while it has the focus. */
const KEEPS_ARROWS = 'input, textarea, select, video, [contenteditable], [role="slider"]'
/** How far one press of an arrow scrolls. */
const ARROW = 60
const overflows = (el: Element) => el.scrollHeight > el.clientHeight + 1
/** In sight, so not a menu that a host keeps in its page while it is closed. */
const isSeen = (el: Element): boolean => {
  if (getComputedStyle(el).visibility === 'hidden') return false
  for (let e: Element | null = el; e; e = e.parentElement) if (getComputedStyle(e).display === 'none') return false
  return true
}
/** In the state of an entry that an opened claim added: the entry under it is the same deck. */
const OURS = 'deckClaim'
/** How long a closed claim's panel takes to give the slide its width back, and a little more. */
const SETTLES_MS = 700
/** How long a step back may take to arrive. A page in a frame can hold it for itself. */
const BACK_MS = 400
/** A busy browser takes longer. The deck has gone on by then, and for this long a step that comes is that one. */
const LATE_MS = 5000

/** The deck's own steps, without those of the pages in its frames, which `history` counts too. Not every
 *  browser has it. */
type Steps = { currentEntry: { key: string } | null; back: () => { committed: Promise<unknown>; finished: Promise<unknown> } }
const steps = () => (window as { navigation?: Steps }).navigation

/** `entries` and `entry` are how long the history was at its own entry, and that entry's name. `top` is where its slide was, and null once the reader has scrolled the slide beside it. */
type Open = { mark: HTMLElement | null; page: HTMLElement; at: string; pushed: boolean; entries: number; entry: string | null; top: number | null; release: () => void }
export type Deck = {
  slide: () => string
  /** The place on the screen: its slide, or its slide and the open claim. */
  at: () => string
  visit: (slide: string, claim?: string) => void
  /** Something has opened over the deck: the back button closes it, with `onBack`, and moves nothing under it.
   *  Returns what to call when it closes in another way. */
  cover: (onBack: () => void) => () => void
  /** Fits the slide again, when what is on it has changed. */
  refit: () => void
  stop: () => void
}

/** Starts the deck that is on the page. Null when this page's host lets no such script run. `signed` is
 *  who asks for a fresh address, on a page whose films are private. */
export function startDeck(root: HTMLElement, places: DeckOutline[], pageId: string, signed?: SignedLink): Deck | null {
  const room = root.querySelector<HTMLElement>('[data-deck-room]')!
  const stage = room.querySelector<HTMLElement>('#stage')!
  const pages = [...room.querySelectorAll<HTMLElement>('[data-claim-page]')]
  const marks = [...stage.querySelectorAll<HTMLElement>('a.artifact-claim')]
  const [prev, next, scrub] = ['prev', 'next', 'scrub'].map((id) => root.querySelector<HTMLButtonElement>(`#${id}`)!)
  const says = root.querySelector('[data-deck-said]')
  const narrow = window.matchMedia?.(NARROW)
  const ending = new AbortController()
  const { signal } = ending

  let shell!: Shell
  let began = false
  let open: Open | null = null
  /** A step back over the entry a claim added is on its way. The address waits for it. */
  let leaving: ReturnType<typeof setTimeout> | null = null
  /** The step back that the deck did not wait for, with what `under` was then. */
  let overdue: { until: number; under: Open | null } | null = null
  /** The claim that was open under what `cover` holds. The step back over that lands on the claim's own entry. */
  let under: Open | null = null
  /** What closes at the next step back. */
  let onBack: (() => void) | null = null
  /** A page in a frame has loaded a second time, so a step back could be that page's. */
  let framesMoved = false
  /** While every slide is measured, no address is written. */
  let measuring = false
  /** Something else is open, as it was when the last key was pressed: it may close on that same key. */
  let covered = false
  /** The mark of the claim that closed last, while the reader is still on its slide. */
  let lastMark: HTMLElement | null = null
  /** What has the focus while the step back over a claim is on its way, when the slide was left with that claim
   *  open: the bar's button, or the new slide. */
  let turned: HTMLElement | null = null
  /** Where a slide was scrolled to, held while it gets its width back. */
  let settling: { slide: HTMLElement; top: number; until: number } | null = null
  /** A wheel or a finger has been on the slide, so the next scroll is the reader's own. */
  let byReader = false
  /** When it last scrolled with neither on it, as far as was known then. */
  let scrolledAt = -1
  let watch: ResizeObserver | null = null
  /** Hears of all that opens over the deck and closes, whoever put it there. */
  let over: MutationObserver | null = null
  /** The presenter's other window, which hears of every place and can move the deck. */
  let channel: DeckChannel | null = null
  /** What this deck is called there. The same deck may be open in another tab too. */
  const me = Math.random().toString(36).slice(2).padEnd(8, '0')
  const tell = (moved: boolean) => channel?.say({ kind: 'at', deck: me, at: here(), moved })

  const isCovered = () => [...document.querySelectorAll(OVER_THE_DECK)].some(isSeen)
  const slideNow = () => places[shell.at()].id
  const here = () => open?.at ?? slideNow()
  const sectionNow = () => shell.sections[shell.at()]
  /** What was announced last, for whoever comes later and asks. */
  let place: PlaceDetail | null = null
  document.addEventListener(PLACE_ASK, (e) => { Object.assign((e as CustomEvent).detail, place) }, { signal })
  const announce = (at: string, how: How) => {
    place = { at, slide: shell.at() + 1, of: places.length, how }
    announcePlace(place)
    tell(true)
  }

  // ---- the address ----
  // A browser may refuse either: too many in a short time, or a sealed frame. The deck still moves.
  // What a host keeps in the entry's state stays in it.
  const isOurs = () => !!(history.state as Record<string, unknown> | null)?.[OURS]
  const state = (ours: boolean) => {
    if (ours === isOurs()) return history.state
    const { [OURS]: _, ...rest } = Object(history.state) as Record<string, unknown>
    return ours ? { ...rest, [OURS]: true } : rest
  }
  const replace = (at: string, ours = false) => {
    if (location.hash === `#${at}` && ours === isOurs()) return
    try { history.replaceState(state(ours), '', `#${at}`) } catch { /* the address stays as it was */ }
  }
  const push = (at: string): boolean => {
    try { history.pushState(state(true), '', `#${at}`); framesMoved = false; return true } catch { return false }
  }
  const isNowAt = (claim: Open) => {
    claim.entries = history.length
    claim.entry = steps()?.currentEntry?.key ?? null
  }
  const landed = () => {
    if (!leaving) return
    clearTimeout(leaving)
    leaving = null
    settleAddress()
  }
  const settleAddress = () => {
    if (open) {
      if (open !== under) open.pushed = push(open.at)
      isNowAt(open)
    } else replace(slideNow())
    under = null
  }
  const leave = (back: () => void) => {
    // Later, because a page in a frame can hold the event this runs in.
    leaving = setTimeout(() => {
      leaving = setTimeout(() => {
        overdue = { until: performance.now() + LATE_MS, under }
        landed()
      }, BACK_MS)
      back()
    }, 0)
  }
  /** Steps back past every page the reader went to inside a frame. `landed` sees whether it came. */
  const backPastFrames = () => {
    const { committed, finished } = steps()!.back()
    committed.catch(() => {})
    finished.catch(() => {})
  }

  const cover = (close: () => void) => {
    // A step back that is still on its way would take this one with it.
    if (leaving) return () => {}
    try { history.pushState(history.state, '', location.href) } catch { return () => {} }
    onBack = close
    return () => {
      if (onBack !== close) return
      onBack = null
      under = open
      leave(() => history.back())
    }
  }

  /** On the slide that is on, or in the claim that is open. */
  const isHere = (el: Element) => {
    const page = el.closest('[data-claim-page]')
    return page ? open?.page === page : sectionNow().contains(el)
  }
  /** Whether the reader can get at it now, and so stop it if it plays. This is the one place that says so:
   *  what is new over the deck needs `role="dialog"`, and `aria-modal` if it covers a wide screen too. */
  const inReach = (el: Element) => {
    if (!isHere(el)) return false
    // On a phone the open claim covers the slide.
    if (narrow?.matches && open && !el.closest('[data-claim-page]')) return false
    return ![...document.querySelectorAll(narrow?.matches ? COVERS_A_PHONE : COVERS)].some(isSeen)
  }
  const films = deckFilms({ room, pageId, signed, isHere, inReach, signal })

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
    films.settle()
    settling = { slide: sectionNow(), top: was.top ?? sectionNow().scrollTop, until: performance.now() + SETTLES_MS }
    byReader = false
    if (!kept && !leaving) {
      if (was.pushed && !framesMoved && history.length === was.entries) leave(() => history.back())
      else if (was.pushed && was.entry && steps()?.currentEntry?.key === was.entry) leave(backPastFrames)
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
  /** `arrives`: the page was opened at this address. */
  const show = (slide: string, claim: string, mark: HTMLElement | null, how: How, arrives = false) => {
    const page = pages.find((p) => p.dataset.claimPage === claim)
    if (!page) return
    const at = `${slide}/${claim}`
    const before = open
    if (before) {
      before.release()
      dress(before, false)
    }
    let pushed = before?.pushed ?? false
    // A step back on its way writes this address when it lands. An address that opened this is there.
    if (!leaving) {
      if (before) replace(at, pushed)
      else if (how !== 'link') pushed = push(at)
      else if (isOurs()) pushed = true
      else if (arrives) {
        // The slide goes under the claim, so that the back button closes this one as any other.
        replace(slide)
        pushed = push(at)
        if (!pushed) replace(at)
      }
    }
    const head = page.querySelector<HTMLElement>('[data-claim-head]')!
    const body = page.querySelector<HTMLElement>('[data-claim-body]')
    const n = mark?.dataset.n ?? places.find((p) => p.id === slide)?.claims.find((c) => c.id === claim)?.n
    if (n) head.dataset.n = String(n)
    const me: Open = { mark, page, at, pushed, entries: before?.entries ?? history.length, entry: before?.entry ?? steps()?.currentEntry?.key ?? null, top: before ? before.top : sectionNow().scrollTop, release: () => {} }
    open = me
    settling = null
    byReader = false
    dress(me, true)
    films.settle()
    if (before?.page !== page) films.arrive(page)
    for (const m of marks) if (m.dataset.claim === claim) m.setAttribute('data-seen', '')
    // A second mark of the claim that is open changes its number, and nothing else.
    const same = before?.at === at
    if (body && !same) {
      body.scrollTop = 0
      // A page longer than the screen can be scrolled from the keyboard.
      if (overflows(body)) body.tabIndex = 0
      else body.removeAttribute('tabindex')
    }
    page.querySelector<HTMLElement>('[data-claim-close]')!.focus({ preventScroll: true })
    // A press on the slide is never "outside": on a wide screen the two are read side by side.
    me.release = holdSheet({ sheet: page, grip: head, opener: mark, onClose: () => finish(), outside: () => false, covered: () => covered })
    if (!same) announce(at, how)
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
    const on = document.activeElement
    const focusIsLost = open?.page.contains(on)
    finish()
    settling = null
    lastMark = null
    stage.toggleAttribute('data-back', k < shell.at())
    shell.paint(k)
    began = true
    films.settle()
    films.arrive(sectionNow())
    // A button that is switched off while it has the focus keeps the keys from the page.
    for (const [button, off] of [[prev, k === 0], [next, k === places.length - 1]] as const) {
      if (off && document.activeElement === button) button.blur()
      button.disabled = off
    }
    scrub.setAttribute('aria-valuetext', places[k].title)
    if (says && how !== 'link') says.textContent = `${k + 1} / ${places.length}, ${places[k].title}`
    if (focusIsLost) sectionNow().focus({ preventScroll: true })
    turned = !leaving ? null : focusIsLost ? sectionNow() : on instanceof HTMLElement && on === document.activeElement ? on : null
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

  /** Moves as the other window says, each time as the deck's own control for that does. */
  const obey = (to: string) => {
    const [slide, claim] = to.split('/')
    const place = places.find((p) => p.id === slide)
    const way = to === 'next' ? 1 : to === 'back' ? -1 : 0
    if (!way && (!place || (claim !== undefined && !place.claims.some((c) => c.id === claim)))) return
    // Contents would cover the move. A definition closes as it does when the bar is pressed.
    root.querySelector<HTMLDialogElement>('dialog[open]')?.close()
    // (On the deck itself: a browser may keep an event from a button that is switched off.)
    root.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    if (way) return go(shell.at() + way, 'move')
    if (claim && open?.at === to) shut()
    else visit(slide, claim, claim ? 'tap' : 'move')
  }

  /** Goes where an address says. */
  const follow = (hash: string) => {
    const arrives = !began
    if (COMMENT.test(hash)) return location.replace(pageViewUrl(location.href, hash.slice(1)))
    const [name, claim] = hash.slice(1).split('/')
    let k = /^\d+$/.test(name) ? Number(name) - 1 : places.findIndex((p) => p.id === name)
    if (!places[k]) {
      // Another place in the deck, like a smaller heading or a claim's mark.
      const el = hash.length > 1 ? document.getElementById(hash.slice(1)) : null
      k = shell.sections.findIndex((s) => s.contains(el))
      if (k < 0) {
        if (!arrives && hash.length > 1) return
        k = 0
      }
    }
    const opens = places[k].id === name && places[k].claims.some((c) => c.id === claim)
    if (open && open.at !== `${name}/${claim}` && !(opens && k === shell.at())) shut(true)
    go(k, 'link')
    if (opens && open?.at !== `${name}/${claim}`) show(name, claim, markOf(name, claim), 'link', arrives)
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
  /** Whether a key is for something other than turning the deck. The arrows scroll what is too long for
   *  the screen first: the open claim that has the focus, else the slide. */
  const theirs = (e: KeyboardEvent): boolean => {
    if (covered) return true
    const on = e.target instanceof Element ? e.target : null
    if (!on) return false
    if ((e.key === 'Enter' || e.key === ' ') && on.closest('summary, [role="button"], [data-defined-term]')) return true
    if (on.closest('audio')) return !e.key.startsWith('Page')
    if (e.metaKey || e.ctrlKey || e.altKey || on.closest(KEEPS_ARROWS) || document.getElementById('blank')) return false
    const way = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    const body = open?.page.contains(on) ? open.page.querySelector('[data-claim-body]') : null
    if (body && overflows(body)) {
      const end = e.key === 'Home' || e.key === 'End'
      if (body.contains(on)) return !!way || end || e.key === ' '
      if (!way && !end) return false
      if (way) body.scrollTop += way * ARROW
      else body.scrollTop = e.key === 'Home' ? 0 : body.scrollHeight
    } else {
      const slide = sectionNow()
      // On a phone the open page covers the slide.
      if (!way || (open && narrow?.matches) || !overflows(slide)) return false
      if (way > 0 ? slide.scrollTop >= slide.scrollHeight - slide.clientHeight - 1 : slide.scrollTop < 1) return false
      slide.scrollTop += way * ARROW
      settling = null
      if (open) open.top = null
    }
    e.preventDefault()
    return true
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
  /** The reader has scrolled the slide, so it stays where they put it. */
  const theirPlace = () => {
    settling = null
    if (open) open.top = null
  }
  // A busy browser can say that the slide scrolled before it says that the wheel turned, which came first.
  const touched = (e: Event) => {
    byReader = true
    if (e.timeStamp <= scrolledAt) theirPlace()
  }
  stage.addEventListener('wheel', touched, { signal, passive: true })
  stage.addEventListener('touchmove', touched, { signal, passive: true })
  // A press on the slide itself can be on its scroll bar.
  stage.addEventListener('pointerdown', (e) => { if (e.target === sectionNow()) touched(e) }, { signal })
  stage.addEventListener('scroll', (e) => {
    if (e.target !== sectionNow()) return
    if (byReader) theirPlace()
    else scrolledAt = e.timeStamp
  }, { signal, capture: true })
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
    const close = onBack
    onBack = null
    if (close) {
      if (open) isNowAt(open)
      close()
    }
    const late = !leaving && !close && overdue && performance.now() < overdue.until ? overdue : null
    const isOwnStep = !!leaving || !!late
    if (leaving) landed()
    else if (late) {
      overdue = null
      under = late.under
      settleAddress()
    } else follow(location.hash)
    // After a step back a browser gives the focus to the slide that the address names. A slide that the reader
    // has left is not on the screen, and then nothing has the focus.
    setTimeout(() => {
      const on = document.activeElement
      if (open) return
      if (lastMark) { if (on === sectionNow()) lastMark.focus({ preventScroll: true }) }
      else if (isOwnStep && (!on || on === document.body || on.matches('section.s'))) turned?.focus({ preventScroll: true })
    }, 0)
  }, { signal })
  narrow?.addEventListener('change', () => { if (open) dress(open, true); films.settle() }, { signal })

  const bye = () => channel?.say({ kind: 'bye', deck: me })
  window.addEventListener('pagehide', bye, { signal })

  const stop = () => {
    ending.abort()
    bye()
    channel?.close()
    channel = null
    watch?.disconnect()
    over?.disconnect()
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
  }
  const html = document.documentElement
  if (!html.hasAttribute('data-deck-on')) html.setAttribute('data-deck-on', places[0].id)
  runDeckJs(navigator, signal, theirs)
  if (!began) {
    stop()
    return null
  }

  // An open claim takes width from the slide beside it, so the slide is fitted again.
  watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
    shell.refit()
    if (settling && performance.now() < settling.until) settling.slide.scrollTop = settling.top
  })
  watch?.observe(stage)
  over = new MutationObserver(() => films.settle())
  over.observe(document.body, { subtree: true, childList: true, attributeFilter: ['open', 'hidden', 'style', 'class', 'role', 'aria-modal'] })
  void document.fonts?.ready.then(() => { if (!signal.aborted) shell.refit() })

  channel = openDeckChannel(pageId, (m) => {
    if (m.kind === 'go' && m.deck === me) obey(m.to)
    else if (m.kind !== 'hello') return
    // Said after a move that led nowhere too, so that the other window knows the deck is there.
    tell(false)
  })
  tell(false)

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
    at: here,
    visit: (slide, claim) => visit(slide, claim, 'search'),
    cover,
    refit: () => shell.refit(),
    stop,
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
      <input type="search" style={{ ...NO_ZOOM_FONT, fontSize: 17 }} maxLength={MOST_TYPED} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a slide or a claim" aria-label="Find a slide or a claim" />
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

/** Contents: every slide and claim, a search, and the way to the deck as one page. A direct child of
 *  `[data-deck]`. `listed` is the slide the reader is on, and null while it is closed. */
export function DeckContents({ places, listed, onClose, onPick }: { places: DeckOutline[]; listed: string | null; onClose: () => void; onPick: (slide: string, claim?: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current!
    if (listed === null || d.open) return
    d.showModal()
    // On a long deck, the list opens where the reader is.
    d.querySelector('[aria-current]')?.scrollIntoView?.({ block: 'nearest' })
  }, [listed])
  const close = () => dialog.current?.close()
  return (
    <dialog ref={dialog} aria-label="Contents" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      {listed === null ? null : (
        <div>
          <header>
            <h2>Contents</h2>
            <button type="button" aria-label="Close" onClick={close}>✕</button>
          </header>
          <Contents places={places} here={listed} onPick={(slide, claim) => { close(); onPick(slide, claim) }} />
          <a href={pageViewUrl(window.location.href, listed)}>Show as one page</a>
        </div>
      )}
    </dialog>
  )
}
