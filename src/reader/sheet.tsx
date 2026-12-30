// What everything that opens over a page shares: the ways to close it, and what it takes from the page
// it stands over. Plain DOM with no React, so a page drawn on the server can use it too.

const PHONE = '(max-width: 639px)'
export const isPhone = (): boolean => (window.matchMedia ? window.matchMedia(PHONE).matches : window.innerWidth < 640)

// The theme is set on a wrapper inside the page, so what opens on document.body carries it along.
const VARS = ['ground', 'ink', 'accent', 'strong', 'body', 'muted', 'line', 'line-strong', 'surface', 'surface-strong', 'code', 'on-accent'].map((v) => `--a-${v}`)

/** The page's colours and font as they are at `el`, to set as a style. What is not set is left out. */
export const themeVarsOf = (el: Element): Record<string, string> => {
  const cs = getComputedStyle(el)
  // The body font is not always the page's: the brand sets it on a wrapper.
  return { ...Object.fromEntries(VARS.map((v) => [v, cs.getPropertyValue(v).trim()]).filter(([, x]) => x)), fontFamily: cs.fontFamily }
}

type Why = 'escape' | 'swipe' | 'outside'
type Held = {
  sheet: HTMLElement
  outside?: (target: Node) => boolean
  covered?: () => boolean
  /** The event being handled when the sheet opened, if any. It opened the sheet, so it cannot close it. */
  openedBy: Event | undefined
  close: (why: Why) => void
  release: () => void
}

/** The sheets that are open, the top one last. One pair of listeners asks only the top one, so one
 *  press never closes two. */
const held: Held[] = []
/** The top sheet. One that left the page without letting go is dropped here, or it would keep every
 *  press from the sheet under it. */
const topSheet = (): Held | undefined => {
  for (const h of [...held]) if (!h.sheet.isConnected) h.release()
  return held.at(-1)
}
const onKey = (e: KeyboardEvent) => {
  // A key held down repeats, and one press closes one sheet.
  if (e.key !== 'Escape' || e.repeat) return
  const top = topSheet()
  if (top && top.openedBy !== e && !top.covered?.()) top.close('escape')
}
const onDown = (e: PointerEvent) => {
  const top = topSheet()
  const target = e.target as Node
  if (top && top.openedBy !== e && !top.sheet.contains(target) && top.outside?.(target) !== false) top.close('outside')
}

const CONTROL = 'a, button, input, [role="button"]'
/** How far down a finger goes, in CSS pixels, before lifting it closes the sheet. */
const SWIPE = 60

/** Closing, for anything that opens over a page: Escape, a swipe down on `grip`, a press outside. Puts the
 *  keyboard focus back on `opener` without scrolling. Returns what to undo.
 *
 *  - Call it when the sheet opens, once it is in the page. The sheet opened last is on top, and only
 *    that one answers Escape, a press outside and a swipe.
 *  - It lets go by itself before it calls `onClose`, so `onClose` is called once. A sheet closed another
 *    way (its own X) calls what this returns, and gives the focus back itself.
 *  - After a press outside the focus goes back only when it was in the sheet: it belongs where the
 *    reader pressed. */
export function holdSheet({ sheet, grip, opener, onClose, outside, covered }: {
  sheet: HTMLElement
  grip?: HTMLElement | null
  opener?: HTMLElement | null
  onClose: (why: Why) => void
  /** False for a press that must not close it, like one on the word that opened it. */
  outside?: (target: Node) => boolean
  /** True while something that closes in its own way is over it: a menu, a dialog. Escape is that one's. */
  covered?: () => boolean
}): () => void {
  let from: { x: number; y: number } | null = null
  // Read when the press begins, before that same press closes a sheet that is over this one.
  let onTop = true
  const down = () => {
    onTop = topSheet() === me
  }
  const start = (e: TouchEvent) => {
    // A finger on a button in the grip is a tap. Stopping its small moves can lose the tap on an iPhone.
    const control = (e.target as Element).closest(CONTROL)
    from = e.touches.length === 1 && !control ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
  }
  // The grip alone may stop the scroll, so the page behind stays still and the sheet's words still scroll.
  const move = (e: TouchEvent) => {
    if (from && e.cancelable) e.preventDefault()
  }
  const end = (e: TouchEvent) => {
    if (!from) return
    const fell = e.changedTouches[0].clientY - from.y
    const across = Math.abs(e.changedTouches[0].clientX - from.x)
    from = null
    if (onTop && fell >= SWIPE && fell > across) close('swipe')
  }
  const cancel = () => {
    from = null
  }

  const release = () => {
    const at = held.indexOf(me)
    if (at < 0) return
    held.splice(at, 1)
    if (!held.length) {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
    grip?.removeEventListener('pointerdown', down)
    grip?.removeEventListener('touchstart', start)
    grip?.removeEventListener('touchmove', move)
    grip?.removeEventListener('touchend', end)
    grip?.removeEventListener('touchcancel', cancel)
  }
  const close = (why: Why) => {
    const back = why !== 'outside' || sheet.contains(document.activeElement)
    release()
    onClose(why)
    if (back) opener?.focus({ preventScroll: true })
  }
  const me: Held = { sheet, outside, covered, openedBy: window.event, close, release }

  if (!held.length) {
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
  }
  held.push(me)
  grip?.addEventListener('pointerdown', down)
  grip?.addEventListener('touchstart', start, { passive: true })
  grip?.addEventListener('touchmove', move, { passive: false })
  grip?.addEventListener('touchend', end)
  grip?.addEventListener('touchcancel', cancel)
  return release
}
