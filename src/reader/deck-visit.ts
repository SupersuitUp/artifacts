// Tells the clock of a visit (place-clock.ts) what a reader does in a deck. quiet-view.tsx loads this file on
// a deck that was opened by a reader's own link, and nothing else does. It says nothing to the reader.
import { askPlace, PLACE_EVENT, type PlaceDetail } from './page-bridge.js'
import { placeClock, type Report } from './place-clock.js'

const TOUCHES = ['pointerdown', 'keydown', 'wheel', 'touchstart']
const FILM = ['play', 'pause', 'ended']
const LIVE = 'data-live'
/** The clock is asked this often, by itself: before the first beat too, and while a beat waits for the network. */
const ASKS_MS = 5000
/** The most that one wait counts for. A busy browser can be late, and a longer wait is a computer that slept. */
const ASKED_WITHIN_MS = 20_000

export type DeckReport = Pick<Report, 'seconds'> & Partial<Omit<Report, 'seconds'>>

export function watchDeck() {
  const ending = new AbortController()
  const on = { signal: ending.signal, capture: true, passive: true }
  // The time that the computer was awake.
  let last = performance.now(), awake = 0
  const now = () => {
    const t = performance.now()
    awake += Math.min(t - last, ASKED_WITHIN_MS)
    last = t
    return awake
  }
  // Until the deck starts, the page shows the slide that its address names (deck-view.tsx).
  const clock = placeClock({ start: document.documentElement.getAttribute('data-deck-on') || 'cover', now })
  /** The deck has said where it is. One that never starts is shown whole, and then nobody knows. */
  let known = false

  const seesLive = () => clock.page(!!document.querySelector(`[data-claim-page][data-open][${LIVE}]`))
  const arrive = ({ at, how }: PlaceDetail) => {
    known = true
    if (at.includes('/') && how !== 'move' && how !== 'close') clock.open(at, how)
    else clock.move(at)
    seesLive()
  }
  // The deck may have started first. Then its first word was said before anybody listened here.
  document.addEventListener(PLACE_EVENT, (e) => arrive((e as CustomEvent<PlaceDetail>).detail), on)
  const ask = setInterval(now, ASKS_MS)
  const already = askPlace()
  if (already) arrive(already)

  for (const kind of TOUCHES) window.addEventListener(kind, clock.touch, on)
  // The loops that play by themselves are pictures. One taken off the page says nothing, so this asks again.
  const films = () => clock.film([...document.querySelectorAll<HTMLMediaElement>('video, audio')].some((m) => !m.paused && !m.ended && !m.hasAttribute('data-artifact-video')))
  for (const kind of FILM) document.addEventListener(kind, films, on)
  films()
  const look = () => (document.visibilityState === 'visible' ? clock.show() : clock.hide())
  document.addEventListener('visibilitychange', look, on)
  look()
  // The page in the frame comes a moment after its claim, and can be changed for its picture.
  const frames = new MutationObserver(seesLive)
  frames.observe(document.body, { subtree: true, attributeFilter: [LIVE] })

  return {
    take(): DeckReport | null {
      films()
      const report = clock.take()
      return report && !known ? { seconds: report.seconds } : report
    },
    stop() {
      ending.abort()
      clearInterval(ask)
      frames.disconnect()
    },
  }
}
