// What plays in a deck. A film or a recording plays only where the reader can stop it: it stops when its
// claim closes, its slide is left, or a claim covers its slide. A claim that is opened again goes on
// where it was; a slide waits for the reader, so that nothing speaks up while somebody turns past it.
//
// A private page's media have addresses that work for an hour, and a deck can be open for longer. So an
// older one is asked for again before the film goes on. The loops that play by themselves are silent, and
// video-autoplay.tsx starts and stops them; here they only get a fresh address.
import { askVisit } from './page-bridge.js'

/** The reader's own link, on a page whose media are private. */
export type SignedLink = { rid: string; sig: string }

/** An address works for 60 minutes (PRIVATE_READ_TTL_MS). */
const FRESH_MS = 45 * 60_000
/** One that fails sooner than this after it came is not asked for again. */
const TOO_SOON_MS = 60_000
/** MediaError: the file stopped coming, or never came. */
const LOST = [2, 4]
const isLoop = (m: Element) => m.hasAttribute('data-artifact-video')

export function deckFilms({ room, pageId, link, shows, signal }: {
  room: HTMLElement
  pageId: string
  link?: SignedLink
  /** Whether this is on the screen now, where the reader could stop it. */
  shows: (el: Element) => boolean
  signal: AbortSignal
}) {
  const begun = Date.now()
  /** When a fresh address came, for each film that has one. */
  const came = new WeakMap<HTMLMediaElement, number>()
  const asking = new WeakMap<HTMLMediaElement, Promise<void>>()
  /** Started, and not stopped since by anybody. A film that fails says that it is paused in Chrome, and
   *  in Safari that it is not. */
  const wanted = new WeakSet<HTMLMediaElement>()
  /** Playing when its claim closed. */
  const stopped = new WeakSet<HTMLMediaElement>()

  const start = (m: HTMLMediaElement) => { if (m.paused && !signal.aborted && shows(m)) void m.play().catch(() => {}) }

  const addressOf = async (media: string): Promise<string | null> => {
    try {
      const r = await fetch(`/api/artifacts/${pageId}/seen`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event: 'media', ...link, media, ...askVisit() }), signal })
      const { url } = r.status === 200 ? await r.json() as { url?: unknown } : {}
      return typeof url === 'string' && url ? url : null
    } catch { return null }
  }
  const renew = (m: HTMLMediaElement): Promise<void> => {
    const name = m.dataset.artifactMedia
    const under = asking.get(m)
    if (under || !link || !name) return under ?? Promise.resolve()
    const run = addressOf(name).then((url) => {
      asking.delete(m)
      // Never under a film that is playing: the reader may have started it in the meantime.
      if (!url || signal.aborted || (!m.paused && !m.error)) return
      const old = m.getAttribute('src') ?? ''
      const at = m.currentTime > 0.01 ? `#t=${m.currentTime}` : old.includes('#') ? old.slice(old.indexOf('#')) : ''
      m.src = url + at
      came.set(m, Date.now())
      // It failed while it played. A new address stops it, and says so to nobody.
      if (wanted.has(m)) start(m)
    })
    asking.set(m, run)
    return run
  }

  // However it was started: a key for media on the keyboard, or a start that was still on its way.
  room.addEventListener('play', (e) => {
    const m = e.target as HTMLMediaElement
    wanted.add(m)
    if (!isLoop(m) && !shows(m)) m.pause()
  }, { signal, capture: true })
  room.addEventListener('pause', (e) => {
    const m = e.target as HTMLMediaElement
    if (!m.error) wanted.delete(m)
  }, { signal, capture: true })
  // It ran out in the middle, or while the deck stood on its slide.
  room.addEventListener('error', (e) => {
    const m = e.target
    if (!(m instanceof HTMLMediaElement) || !LOST.includes(m.error?.code ?? 0) || !shows(m)) return
    if (Date.now() - (came.get(m) ?? -Infinity) > TOO_SOON_MS) void renew(m)
  }, { signal, capture: true })

  return {
    /** Stops all that is no longer on the screen. */
    settle: () => {
      for (const m of room.querySelectorAll<HTMLMediaElement>('video, audio')) {
        if (m.paused || isLoop(m) || shows(m)) continue
        m.pause()
        if (m.closest('[data-claim-page]')) stopped.add(m)
      }
    },
    /** A slide or a claim's page has come on the screen. */
    arrive: (el: Element) => {
      for (const m of el.querySelectorAll<HTMLMediaElement>('video, audio')) {
        const goesOn = stopped.delete(m)
        const isOld = !!m.error || Date.now() - (came.get(m) ?? begun) > FRESH_MS
        if (isOld && link) void renew(m).then(() => { if (goesOn) start(m) })
        else if (goesOn) start(m)
      }
    },
  }
}
