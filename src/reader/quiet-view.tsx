'use client'
// The page's own word that a person looked at it. Silent: it renders nothing and never tells the
// reader (the publisher chose that). It waits until the page is actually on screen for two
// seconds, which a link preview fetcher never does because it never runs the page.
import { useEffect } from 'react'
import type { DeckReport } from './deck-visit.js'
import { LISTENED, playsAgain, VISIT_ASK, type Visit } from './page-bridge.js'

const VIEW_AFTER_MS = 2000
const BEAT_MS = 15_000
const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789'
const rand = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => ALPHA[b % 36]).join('')

function deviceId(): string {
  try {
    let d = localStorage.getItem('artifact_device')
    if (!d || !/^[a-z0-9]{16}$/.test(d)) { d = rand(16); localStorage.setItem('artifact_device', d) }
    return d
  } catch { return rand(16) }
}

/** A deck is loaded again when it is shown as one page, and that is the same visit. One that was away for
 *  longer than this is a new visit, as on every page. */
const SAME_VISIT_MS = 30 * 60_000
/** The visit that this tab has going on this deck, or a new one, and a way to say that it still goes on. */
function deckVisit(id: string): { session: string; goesOn: () => void } {
  const key = `artifact_visit:${id}`
  let session = rand(16)
  try {
    const [kept, at] = (sessionStorage.getItem(key) ?? '').split('.')
    if (/^[a-z0-9]{16}$/.test(kept) && Math.abs(Date.now() - Number(at)) < SAME_VISIT_MS) session = kept
  } catch { /* the browser keeps nothing, so it is a new one */ }
  const goesOn = () => { try { sessionStorage.setItem(key, `${session}.${Date.now()}`) } catch { /* as above */ } }
  goesOn()
  return { session, goesOn }
}

/** `deck` is there on a deck: its version, and `whole` where it is shown as one page. Each beat then says
 *  how long the reader was on each slide and claim (deck-visit.ts), and `whole` sends what every page sends. */
export function QuietView({ id, rid, sig, token, endpoint, deck }: { id: string; rid: string; sig: string; token: string; endpoint?: string; deck?: { version: number; whole?: true } }) {
  const version = deck?.version, whole = deck?.whole
  useEffect(() => {
    const url = endpoint ?? `/api/artifacts/${id}/seen`
    const visit = version === undefined ? null : deckVisit(id)
    const session = visit?.session ?? rand(16)
    const device = deviceId()
    const base = { rid, sig, session, device }
    let beat: string | null = null
    let viewSent = false
    let wait: ReturnType<typeof setTimeout> | null = null
    let tick: ReturnType<typeof setInterval> | null = null
    let since = 0
    // CTAs pressed before the view earned its beat: sent once it lands (issue #12).
    let pending: string[] = []
    // Recordings heard to the end before the view earned its beat, sent once it lands (0.74.0).
    let heard: string[] = []
    const sendClicks = () => {
      if (!beat) return
      for (const cta of pending) void post({ event: 'click', beat, cta })
      for (const media of heard) void post({ event: 'listened', beat, media })
      pending = []
      heard = []
    }
    /** What a reader does in a deck, once that is loaded. */
    let watch: { take: () => DeckReport | null; stop: () => void } | null = null
    let watched = 0
    /** The seconds that the view has counted, which the first beat must not count again. */
    let counted = 0
    const post = async (body: Record<string, unknown>) => {
      visit?.goesOn()
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...base, ...body }), keepalive: true })
        return r.ok ? ((await r.json().catch(() => ({}))) as { beat?: string }) : null
      } catch { return null }
    }
    const visible = () => document.visibilityState === 'visible' && !(document as Document & { prerendering?: boolean }).prerendering
    const send = (body: Record<string, unknown>, useBeacon: boolean) => {
      if (useBeacon && typeof navigator.sendBeacon === 'function') {
        visit?.goesOn()
        navigator.sendBeacon(url, new Blob([JSON.stringify({ ...base, event: 'beat', beat, ...body })], { type: 'application/json' }))
      } else void post({ event: 'beat', beat, ...body })
    }
    const flush = (useBeacon: boolean) => {
      if (!beat) return
      if (watch) {
        for (let r = watch.take(); r; r = watch.take()) {
          const twice = Math.min(counted, r.seconds)
          counted -= twice
          // The number only tells this report from another, so that one which arrives twice counts once.
          send({ ...r, seconds: r.seconds - twice, version, report: crypto.getRandomValues(new Uint32Array(1))[0] + 1 }, useBeacon)
        }
        return
      }
      if (!since) return
      const seconds = Math.round((Date.now() - since) / 1000)
      since = 0
      if (seconds > 0) send({ seconds }, useBeacon)
    }
    const startBeats = () => {
      since = Date.now()
      tick = setInterval(() => { flush(false); since = Date.now() }, BEAT_MS)
    }
    const arm = () => {
      if (!visible()) return
      if (beat) { if (!tick) startBeats(); return }
      // One render token, one view: once it is sent, a later show never sends another.
      if (viewSent || wait) return
      wait = setTimeout(async () => {
        wait = null
        if (!visible()) return
        viewSent = true
        if (watch) counted = Math.min(VIEW_AFTER_MS, Date.now() - watched) / 1000 | 0
        const r = await post({ event: 'view', token })
        if (r?.beat && visible()) { beat = r.beat; startBeats() } else if (r?.beat) { beat = r.beat; flush(true) }
        sendClicks()
      }, VIEW_AFTER_MS)
    }
    const disarm = () => {
      if (wait) { clearTimeout(wait); wait = null }
      if (tick) { clearInterval(tick); tick = null; flush(true) }
    }
    const onVisibility = () => (visible() ? arm() : disarm())
    const onPlay = (e: Event) => {
      const el = e.target as HTMLElement | null
      const media = el?.getAttribute?.('data-artifact-media')
      if (media && !playsAgain.delete(el!) && beat) void post({ event: 'play', beat, media })
    }
    // A press of anything marked data-artifact-cta (a link titled `cta:<id>`) is the reader taking
    // that CTA. keepalive carries it through the new tab a link opens.
    const onClick = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.('[data-artifact-cta]')
      const cta = el?.getAttribute('data-artifact-cta')
      if (!cta) return
      pending.push(cta)
      sendClicks()
    }
    const onListened = (e: Event) => {
      const media = (e as CustomEvent<{ media?: string }>).detail?.media
      if (typeof media !== 'string' || !media) return
      heard.push(media)
      sendClicks()
    }
    const onVisit = (e: Event) => { if (beat) Object.assign((e as CustomEvent<Visit>).detail, { session, beat }) }
    document.addEventListener(VISIT_ASK, onVisit)
    window.addEventListener(LISTENED, onListened)
    document.addEventListener('click', onClick, true)
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('prerenderingchange', onVisibility)
    document.addEventListener('play', onPlay, true)
    window.addEventListener('pagehide', disarm)
    arm()
    let gone = false
    if (visit && !whole) {
      // Without it, this counts as any page does.
      import('./deck-visit.js').then(({ watchDeck }) => {
        if (gone) return
        flush(false)
        watched = Date.now()
        watch = watchDeck()
      }, () => {})
    }
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('prerenderingchange', onVisibility)
      document.removeEventListener('play', onPlay, true)
      document.removeEventListener('click', onClick, true)
      document.removeEventListener(VISIT_ASK, onVisit)
      window.removeEventListener(LISTENED, onListened)
      window.removeEventListener('pagehide', disarm)
      disarm()
      watch?.stop()
    }
  }, [id, rid, sig, token, endpoint, version, whole])
  return null
}
