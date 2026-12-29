// How long a reader was at each place in a deck: a slide, or a claim that was open. Pure, so the time is
// handed in, in milliseconds. deck-visit.ts tells it what happens on the page.
//
// It stops while the page is hidden, and a minute after the reader last touched anything, unless a film
// plays. A web page of somebody else in a claim says nothing of being touched, so the minute runs from what
// the reader last did around it, and the time with it is kept apart.
export type Opening = { place: string; how: 'tap' | 'key' | 'search' | 'link' }
/** What happened since the last report. `places` holds every place the reader was at, a slide passed in
 *  under a second with 0. `live` is the time with a live web page in that claim, and is not in `places`. */
export type Report = { seconds: number; places: Record<string, number>; live: Record<string, number>; opened: Opening[]; at: string }

const IDLE_MS = 60_000
/** The most that the host takes in one report (routes/recipients-routes.ts). The rest goes in the next. */
const MOST = { seconds: 20, places: 60, opened: 20 }

export function placeClock({ start, now, idleMs = IDLE_MS }: { start: string; now: () => number; idleMs?: number }) {
  let at = start
  let seen = now()
  let touched = seen
  let playing = false, live = false, hidden = false
  /** Milliseconds not reported yet. */
  let total = 0
  const places = new Map<string, number>(), lives = new Map<string, number>()
  /** Been at since the last report. */
  const been = new Set([start])
  let opened: Opening[] = []

  const add = (to: Map<string, number>, ms: number) => to.set(at, (to.get(at) ?? 0) + ms)
  const count = () => {
    const t = now()
    const ms = hidden ? 0 : (playing ? t : Math.min(t, touched + idleMs)) - seen
    seen = t
    if (ms <= 0) return
    total += ms
    add(live ? lives : places, ms)
  }
  const touch = () => {
    count()
    touched = seen
  }
  const move = (to: string) => {
    touch()
    at = to
    been.add(to)
  }
  /** Takes the whole seconds out, and leaves the rest. */
  const whole = (from: Map<string, number>, always?: Set<string>) => {
    const out: [string, number][] = []
    for (const place of new Set([...(always ?? []), ...from.keys()])) {
      if (out.length === MOST.places) break
      const ms = from.get(place) ?? 0
      const s = Math.min(MOST.seconds, Math.floor(ms / 1000))
      if (!s && !always?.has(place)) continue
      out.push([place, s])
      from.set(place, ms - s * 1000)
      always?.delete(place)
    }
    return Object.fromEntries(out)
  }

  return {
    move,
    open(place: string, how: Opening['how']) {
      move(place)
      opened.push({ place, how })
    },
    touch,
    film(isPlaying: boolean) {
      if (isPlaying === playing) return
      touch()
      playing = isPlaying
    },
    page(isLive: boolean) {
      count()
      live = isLive
    },
    hide() {
      count()
      hidden = true
    },
    show() {
      if (!hidden) return
      touch()
      hidden = false
    },
    /** What happened since the last report, in whole seconds, the remainder kept. Null when nothing did. */
    take(): Report | null {
      count()
      const seconds = Math.min(MOST.seconds, Math.floor(total / 1000))
      total -= seconds * 1000
      const report = { seconds, places: whole(places, been), live: whole(lives), opened: opened.splice(0, MOST.opened), at }
      return seconds || report.opened.length || Object.keys(report.places).length || Object.keys(report.live).length ? report : null
    },
  }
}
