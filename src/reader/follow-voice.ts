// Following the voice: while a recording plays, the word being spoken stays in view, until the
// reader scrolls on their own. One copy of the rules for every surface that lights words as they
// are spoken (the page's narration, a voice note, the voice eCard's letter).
//
// - Scroll only when the lit word leaves the comfortable band: the middle FOLLOW_BAND of the view
//   (the screen, or the box the words scroll in). Inside it, nothing moves, so the page never twitches.
// - Scroll the box the words actually scroll in: a transcript in its own scrolling box moves that
//   box; words that flow in the page move the page. `scrollIntoView` does both by construction.
// - Smooth, unless the reader asked the system for reduced motion: then it jumps.
// - The reader takes over by SCROLLING: a wheel, a finger dragging the page (touchmove, which is
//   also how iPhone Safari's momentum starts), a scrolling key, or a press on a scrollbar. These are
//   input events a person makes; a scroll we start fires none of them, so our own scrolls are never
//   mistaken for theirs. A bare `scroll` event is deliberately NOT a takeover signal: our smooth
//   scroll, scroll anchoring and a layout shift all fire it with no person involved.
// - A tap on a word is not a takeover (a finger that lands and lifts fires no touchmove), and
//   dragging a seek slider is not either: that is the reader moving the voice, not the page.

/** The share of the view, centred, where the lit word may sit without the page moving. */
export const FOLLOW_BAND = 0.6

export type Span = { top: number; bottom: number }

/** Whether to scroll the lit word into view now. Pure: the surface passes the word's box and the
 *  view's box in the same coordinates (both from getBoundingClientRect). */
export function shouldFollow({ following, playing, word, view, band = FOLLOW_BAND }: {
  /** False once the reader has scrolled on their own. */
  following: boolean
  playing: boolean
  word: Span | null
  view: Span
  band?: number
}): boolean {
  if (!following || !playing || !word) return false
  const h = view.bottom - view.top
  if (!(h > 0)) return false
  const margin = (h * (1 - band)) / 2
  return word.top < view.top + margin || word.bottom > view.bottom - margin
}

/** Whether the reader asked the system for less motion. */
export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** The nearest ancestor the words scroll in, or null when they flow in the page. */
export function scrollerOf(el: Element | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY
    if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && p.scrollHeight > p.clientHeight + 1) return p
  }
  return null
}

/** The view a word is judged against: its scrolling box, or the screen less what covers it. */
export function viewOf(scroller: HTMLElement | null, inset: { top?: number; bottom?: number } = {}): Span {
  if (scroller) {
    const r = scroller.getBoundingClientRect()
    return { top: r.top, bottom: r.bottom }
  }
  const h = window.innerHeight || document.documentElement.clientHeight || 0
  return { top: inset.top ?? 0, bottom: h - (inset.bottom ?? 0) }
}

/** Centre the word in whatever it scrolls in: smooth, or instant under reduced motion. */
export function bringIntoView(el: Element) {
  el.scrollIntoView?.({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

/** Follow the word if it has left the comfortable band; returns whether it scrolled. */
export function followWord(el: Element | null, state: { following: boolean; playing: boolean }, inset?: { top?: number; bottom?: number }): boolean {
  if (!el) return false
  const r = el.getBoundingClientRect()
  const go = shouldFollow({ ...state, word: { top: r.top, bottom: r.bottom }, view: viewOf(scrollerOf(el), inset) })
  if (go) bringIntoView(el)
  return go
}

const SCROLL_KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '])
/** Whether a key press is the reader scrolling the page themselves. Space scrolls only outside a
 *  field that takes text or on a button. */
export function isUserScrollKey(key: string, target: EventTarget | null): boolean {
  if (!SCROLL_KEYS.has(key)) return false
  const el = target as HTMLElement | null
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName ?? ''))) return false
  // Space on a focused button presses it (play, pause); it does not scroll.
  if (key === ' ' && el?.tagName === 'BUTTON') return false
  return true
}

/** Whether a press landed on a scrollbar: the page's (past the document's width or height) or a
 *  scrolling box's (past its content box). */
export function onScrollbar(e: { clientX: number; clientY: number; target: EventTarget | null }): boolean {
  const el = e.target as Element | null
  if (!el || typeof (el as Element).getBoundingClientRect !== 'function') return false
  const root = document.documentElement
  if (el === root || el === document.body) {
    const w = root.clientWidth, h = root.clientHeight
    return (w > 0 && e.clientX >= w) || (h > 0 && e.clientY >= h)
  }
  const box = el as HTMLElement
  if (!(box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1)) return false
  if (!(box.clientWidth > 0)) return false
  const r = box.getBoundingClientRect()
  return e.clientX >= r.left + box.clientLeft + box.clientWidth || e.clientY >= r.top + box.clientTop + box.clientHeight
}

/** A drag on a slider moves the voice, not the page. */
const onSlider = (t: EventTarget | null) => !!(t as Element | null)?.closest?.('input[type=range], [role=slider]')

/** Call `onTakeover` whenever the reader scrolls on their own. Listens on the window, so a scroll
 *  inside any box (a transcript's own scroller) bubbles here too. Returns the unsubscribe. */
export function watchReaderScroll(onTakeover: () => void): () => void {
  const wheel = () => onTakeover()
  const touchmove = (e: TouchEvent) => { if (!onSlider(e.target)) onTakeover() }
  const key = (e: KeyboardEvent) => { if (isUserScrollKey(e.key, e.target)) onTakeover() }
  const press = (e: PointerEvent | MouseEvent) => { if (onScrollbar(e)) onTakeover() }
  window.addEventListener('wheel', wheel, { passive: true })
  window.addEventListener('touchmove', touchmove, { passive: true })
  window.addEventListener('keydown', key)
  window.addEventListener('pointerdown', press, { passive: true })
  return () => {
    window.removeEventListener('wheel', wheel)
    window.removeEventListener('touchmove', touchmove)
    window.removeEventListener('keydown', key)
    window.removeEventListener('pointerdown', press)
  }
}
