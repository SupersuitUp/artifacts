// What plays in a deck. A film or a recording plays only where the reader can stop it: it stops when its
// claim closes, its slide is left, or something covers it. It goes on by itself when the claim is opened
// again, or when what covered it is gone. A slide that was left waits for the reader, so that nothing
// speaks up while somebody turns past it.
//
// A private page's media have addresses that work for an hour, and a deck can be open for longer. So an
// older one is asked for again before the film goes on. The loops that play by themselves are silent, and
// video-autoplay.tsx starts and stops them; here they only get a fresh address.
//
// A picture that comes late has the same fault: the saved copy of a web page (web-page.tsx) loads only when
// it is on the screen. One that is loaded stays. So has the picture on a film that nobody has started: no
// browser says whether that one came, so on an old page it gets a fresh address too.
import { askVisit, playsAgain } from './page-bridge.js'

/** Who asks for a fresh address, on a page whose media are private: a reader by their own link, or, with
 *  none, the owner or an admin who is signed in. */
export type SignedLink = { rid?: string; sig?: string }

/** An address works for 60 minutes (PRIVATE_READ_TTL_MS). */
const FRESH_MS = 45 * 60_000
/** One that fails sooner than this after it came is not asked for again. */
const TOO_SOON_MS = 60_000
/** MediaError: the file stopped coming, or never came. */
const LOST = [2, 4]
const isLoop = (m: Element) => m.hasAttribute('data-artifact-video')

export function deckFilms({ room, pageId, signed, isHere, inReach, signal }: {
  room: HTMLElement
  pageId: string
  /** Absent on a page whose media are open to all, or that cannot ask. */
  signed?: SignedLink
  /** On the slide that is on, or in the claim that is open, whatever covers it. */
  isHere: (el: Element) => boolean
  /** The same, and nothing covers it, so the reader could stop it. */
  inReach: (el: Element) => boolean
  signal: AbortSignal
}) {
  const begun = Date.now()
  /** When a fresh address came, for each film that has one. */
  const came = new WeakMap<HTMLMediaElement, number>()
  const asking = new WeakMap<HTMLMediaElement, Promise<void>>()
  /** Started, and not stopped since by anybody. A film that fails says that it is paused in Chrome, and
   *  in Safari that it is not. */
  const wanted = new WeakSet<HTMLMediaElement>()
  /** Playing when its claim closed or something covered it, so it goes on by itself. */
  const stopped = new WeakSet<HTMLMediaElement>()

  /** The full-screen view of media-viewer.tsx plays a film of its own, over everything. */
  const isBig = (m: Element) => !!m.closest('[data-artifact-viewer]')
  const start = (m: HTMLMediaElement) => {
    if (!m.paused || signal.aborted || !inReach(m)) return
    playsAgain.add(m)
    m.play().catch((e: { name?: string }) => {
      playsAgain.delete(m)
      // Stopped again at once, it still goes on later. One that the browser refuses waits for the reader.
      if (e?.name !== 'AbortError') stopped.delete(m)
    })
  }

  const addressOf = async (media: string): Promise<string | null> => {
    try {
      const r = await fetch(`/api/artifacts/${pageId}/seen`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event: 'media', ...signed, media, ...askVisit() }), signal })
      const { url } = r.status === 200 ? await r.json() as { url?: unknown } : {}
      return typeof url === 'string' && url ? url : null
    } catch { return null }
  }
  /** The addresses that came for pictures, and when each was last asked for. By name, because React makes
   *  a picture anew with the address that the page was drawn with. */
  const drawn = new Map<string, { url: string; at: number }>()
  const askedFor = new Map<string, number>()
  type Picture = HTMLImageElement | HTMLVideoElement
  const PICTURES = 'img, video[poster]'
  const attributeOf = (el: Picture) => (el instanceof HTMLVideoElement ? 'poster' : 'src')
  /** It has nothing more to load. A film that was started shows its own picture. */
  const isLoaded = (el: Picture) => (el instanceof HTMLVideoElement ? !el.paused || el.currentTime > 0.01 : el.complete && el.naturalWidth > 0)
  const nameOf = (el: Picture) => {
    // A signed address is a whole one.
    const src = el.getAttribute(attributeOf(el))
    const at = src && URL.canParse(src) ? new URL(src) : null
    return at && /^https?:$/.test(at.protocol) ? at.pathname.split('/').pop()! : ''
  }
  const redraw = (el: Picture, failed = false) => {
    const name = signed && nameOf(el)
    if (!name || (!failed && isLoaded(el))) return
    const now = Date.now()
    const has = drawn.get(name)
    if (has && now - has.at < FRESH_MS) {
      if (el.getAttribute(attributeOf(el)) !== has.url) { el.setAttribute(attributeOf(el), has.url); return }
      if (!failed) return
    } else if (!failed && now - begun < FRESH_MS) return
    if (now - (askedFor.get(name) ?? -Infinity) < TOO_SOON_MS) return
    askedFor.set(name, now)
    void addressOf(name).then((url) => {
      if (!url || signal.aborted) return
      drawn.set(name, { url, at: Date.now() })
      for (const other of room.querySelectorAll<Picture>(PICTURES)) if (nameOf(other) === name && !isLoaded(other)) other.setAttribute(attributeOf(other), url)
    })
  }

  const renew = (m: HTMLMediaElement): Promise<void> => {
    const name = m.dataset.artifactMedia
    const under = asking.get(m)
    if (under || !signed || !name) return under ?? Promise.resolve()
    const run = addressOf(name).then((url) => {
      asking.delete(m)
      // Never under a film that is playing: the reader may have started it in the meantime.
      if (!url || signal.aborted || (!m.paused && !m.error)) return
      const old = m.getAttribute('src') ?? ''
      const at = m.currentTime > 0.01 ? `#t=${m.currentTime}` : old.includes('#') ? old.slice(old.indexOf('#')) : ''
      const speed = m.playbackRate
      // The full-screen view starts by itself, and that is no press either.
      if (m.autoplay) playsAgain.add(m)
      m.src = url + at
      m.playbackRate = speed
      came.set(m, Date.now())
      // It failed while it played. A new address stops it, and says so to nobody.
      if (wanted.has(m)) start(m)
    })
    asking.set(m, run)
    return run
  }

  const isOld = (m: HTMLMediaElement) => !!signed && (!!m.error || Date.now() - (came.get(m) ?? begun) > FRESH_MS)
  /** One that was stopped goes on, with a fresh address first when its own is old. */
  const goOn = (m: HTMLMediaElement) => {
    if (asking.has(m) || isOld(m)) void renew(m).then(() => { if (stopped.has(m)) start(m) })
    else start(m)
  }

  // However it was started: a key for media on the keyboard, or a start that was still on its way.
  room.addEventListener('play', (e) => {
    const m = e.target as HTMLMediaElement
    wanted.add(m)
    if (isLoop(m)) return
    if (inReach(m)) stopped.delete(m)
    else m.pause()
  }, { signal, capture: true })
  room.addEventListener('pause', (e) => {
    const m = e.target as HTMLMediaElement
    if (!m.error) wanted.delete(m)
  }, { signal, capture: true })
  // It ran out in the middle, or while the deck stood on its slide.
  document.addEventListener('error', (e) => {
    const m = e.target
    if (m instanceof HTMLImageElement && room.contains(m) && isHere(m)) redraw(m, true)
    if (!(m instanceof HTMLMediaElement) || !LOST.includes(m.error?.code ?? 0) || !(isBig(m) || (room.contains(m) && inReach(m)))) return
    if (Date.now() - (came.get(m) ?? -Infinity) > TOO_SOON_MS) void renew(m)
  }, { signal, capture: true })

  return {
    /** Something opened, closed or moved: stops all that is out of reach, and lets go on what came back. */
    settle: () => {
      if (signed) for (const picture of room.querySelectorAll<Picture>(PICTURES)) if (isHere(picture)) redraw(picture)
      for (const m of room.querySelectorAll<HTMLMediaElement>('video, audio')) {
        if (isLoop(m) || (m.paused && !stopped.has(m))) continue
        if (inReach(m)) {
          if (m.paused) goOn(m)
          continue
        }
        if (!m.paused) {
          m.pause()
          stopped.add(m)
        }
        if (!isHere(m) && !m.closest('[data-claim-page]')) stopped.delete(m)
      }
    },
    /** A slide or a claim's page has come on the screen: what is old there gets a fresh address. */
    arrive: (el: Element) => {
      for (const m of el.querySelectorAll<HTMLMediaElement>('video, audio')) if (isOld(m)) void renew(m)
      for (const picture of el.querySelectorAll<Picture>(PICTURES)) redraw(picture)
    },
  }
}
