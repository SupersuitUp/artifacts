// Who has the keys while a page of somebody else is on the screen in a frame.
//
// Such a page can take the focus as it loads, or whenever it likes, and then Escape and the arrows go to
// it: a presenter who never touched it cannot turn the slide. So the focus goes back to where it was,
// unless the reader went into the frame, by a press or by Tab.
//
// A press in a frame of another site is not told to the page around it. What the browser does tell is that
// the reader has done something in this window or in a frame of it in the last five seconds
// (`navigator.userActivation`), and it tells that before it moves the focus. So a press is known by that,
// once the reader's last press or key out here is older than that. Before then nobody can have pressed there
// whose mouse never went into the frame. One whose mouse did, or who has a finger and no mouse, is left alone
// until the five seconds are over. If they press an arrow meanwhile, it falls in the frame, the browser counts
// it as a press there, and the keys stay in the frame until they click the deck or the X.
//
// A screen reader goes into the frame with neither. So only a page that tries as it loads is answered, and one
// that tries again soon after it was answered.

/** How long the browser remembers a press: five seconds, and a little for its messages. */
const REMEMBERED_MS = 5200
/** A page that tries without end is answered this often, and no more. */
const APART_MS = 100
/** Nobody has seen the page and pressed in it so soon. */
const TOO_SOON_MS = 1000
/** From the Tab key to the focus it moves, on a slow computer. */
const TAB_MS = 1000
/** A page takes the focus of itself within this time of its load, or soon after it was last given back. */
const LOADED_MS = 10_000
const AGAIN_MS = 2000
/** One that has not loaded by now counts as loaded. */
const LOADING_MS = 30_000

const memory = () => (navigator as { userActivation?: { isActive: boolean } }).userActivation

/** What the reader did last on this side of the frames. */
const last = { at: -Infinity, touch: false, tab: -Infinity, focus: null as Element | null, left: -Infinity }

/** Begins to remember what the reader does out here. It must run before the frame is there. */
export function watchReader(): () => void {
  const ending = new AbortController()
  const on = { signal: ending.signal, capture: true, passive: true }
  last.focus = document.activeElement
  last.left = Infinity
  document.addEventListener('pointerdown', (e) => { last.at = performance.now(); last.touch = e.pointerType !== 'mouse' }, on)
  document.addEventListener('keydown', (e) => { last.at = performance.now(); if (e.key === 'Tab') last.tab = last.at }, on)
  document.addEventListener('focusin', (e) => { if (!(e.target instanceof HTMLIFrameElement)) { last.focus = e.target as Element; last.left = Infinity; last.tab = -Infinity } }, on)
  document.addEventListener('focusout', () => { last.left = performance.now() }, on)
  return () => ending.abort()
}

/** Gives the focus back when the page in `frame` takes it by itself. */
export function keepFocus(frame: HTMLIFrameElement): () => void {
  const begun = performance.now()
  let suspectUntil = begun + LOADING_MS
  let timer: ReturnType<typeof setTimeout> | undefined
  /** The mouse went into the frame, and has not been seen out here since. Not `:hover`, which Safari does
   *  not set for a frame. */
  let inside = false
  const ending = new AbortController()
  const on = { signal: ending.signal, capture: true, passive: true }
  frame.addEventListener('pointerover', () => { inside = true }, on)
  document.addEventListener('pointermove', (e) => { inside = e.target === frame }, on)
  frame.addEventListener('load', () => { suspectUntil = performance.now() + LOADED_MS }, on)
  let gaveBack = -Infinity
  /** `pressed`: the reader had done something, here or in the frame, when the focus went. */
  const decide = (from: Element | null, pressed: boolean) => {
    // Gone again, or in another window that the reader opened from the page.
    if (document.activeElement !== frame || !document.hasFocus() || document.fullscreenElement === frame) return
    const now = performance.now()
    if (pressed) {
      if (now - last.at > REMEMBERED_MS) return
      if (now - begun > TOO_SOON_MS && (last.touch || inside)) {
        if (memory()) timer = setTimeout(() => decide(from, memory()!.isActive), last.at + REMEMBERED_MS + 1 - now)
        return
      }
    }
    gaveBack = now
    // A key that fell in the page meanwhile was meant for the deck, and the browser now remembers it.
    if (!pressed && memory()?.isActive) last.at = now
    if (from?.isConnected) (from as HTMLElement).focus({ preventScroll: true })
    if (document.activeElement === frame) {
      frame.blur()
      window.focus()
    }
  }
  const onBlur = () => {
    const now = performance.now()
    clearTimeout(timer)
    if (now - last.tab < TAB_MS || (now > suspectUntil && now - gaveBack > AGAIN_MS)) return
    // Asked now: a presenter's next key may fall in the page before this is decided, and it is no press.
    timer = setTimeout(decide, Math.max(0, gaveBack + APART_MS - now), now - last.left < 50 ? last.focus : null, memory()?.isActive !== false)
  }
  window.addEventListener('blur', onBlur, { signal: ending.signal })
  return () => {
    clearTimeout(timer)
    ending.abort()
  }
}
