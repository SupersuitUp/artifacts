'use client'
// The host's product analytics on a page: PostHog, with session replay, heatmaps, autocapture and
// scroll depth on leave, plus the reading this package knows about and PostHog cannot: which
// section was read and for how long, and the narration played, paused and finished.
//
// The server decides whether this mounts at all and as whom (analytics-plan.ts). posthog-js is
// imported only here, after mount, so a host with no key never downloads it.
//
// EVERY page's replay masks all text and all inputs, whatever its kind (since 0.51.0). A replay is a
// copy of the page held by a third party, and a page shared by key or by link is no less private
// than a gated one: the replay still shows where the reader went, how far and how fast, without the
// words. Autocapture is told not to collect element text for the same reason. There is no opt-out:
// the options come from posthogInitOptions, which a test holds to RECORDING_MASK for every kind.
//
// THE ADDRESS CAN NAME WHAT IS ON THE PAGE. What follows its # is a section's id, or a deck's slide and claim, and
// each is made from the words there. posthog-js adds the whole address to every event. So on every page that is not
// public, and on every deck, nothing after a # leaves, nor any attribute of what was clicked, and a replay's
// attributes hold no name and no label (posthogInitOptions).
//
// posthog-js keeps the last identity it was given on this origin, and a page that names nobody does
// not clear it. So a browser that opened one reader's per-reader link reported every page it opened
// after under that reader's id and label, and a per-reader page's init-time view went out under the
// previous reader before identify switched it. The page now drops an identity it was not given
// before it records anything, and captures its own page view once it has settled who the reader is.
import { cleanAddress, isAddress } from './clean-address.js'
import { useEffect } from 'react'
import type { AnalyticsPlan } from './analytics-plan.js'
import { currentSection } from '../artifacts/toc-spy.js'
import { askPlace, PLACE_EVENT, type PlaceDetail } from './page-bridge.js'

/** Sections read for less than this are passed over, not read. */
export const MIN_SECTION_SECONDS = 2

type Capture = (event: string, props?: Record<string, unknown>) => void

/** Times the section being read, by the contents rail's own rule, and reports each one as the
 *  reader leaves it. Only visible time counts. Returns a stop function that flushes the last one.
 *  `named`: the event may carry the section's heading and its id (issue #6). A heading of a page that
 *  is not public can itself be private, and a section's id is its heading as a slug, so every other
 *  kind sends only `section_index`, the section's place on the page (1 is the first). */
export function trackSections(ids: string[], capture: Capture, doc: Document = document, now: () => number = Date.now, named = false): { check: () => void; stop: () => void } {
  let current: string | undefined
  let since: number | null = null
  const visible = () => doc.visibilityState === 'visible'
  const flush = () => {
    if (!current || since === null) return
    const seconds = Math.round((now() - since) / 1000)
    if (seconds >= MIN_SECTION_SECONDS) {
      const section_index = ids.indexOf(current) + 1
      if (named) capture('section_viewed', { section_id: current, heading: doc.getElementById(current)?.textContent?.trim() ?? '', section_index, seconds })
      else capture('section_viewed', { section_index, seconds })
    }
    since = null
  }
  const check = () => {
    if (!visible()) { flush(); return }
    const next = currentSection(ids, doc)
    if (next !== current) { flush(); current = next }
    if (since === null) since = now()
  }
  return { check, stop: flush }
}

/** The same event for a deck, whose sections are its slides: the deck says where the reader is, and a claim
 *  that is open counts with its slide. No claim is ever named. */
export function trackSlides(capture: Capture, doc: Document = document, now: () => number = Date.now, named = false): { check: () => void; stop: () => void } {
  let on: { id: string; slide: number } | null = null
  let since: number | null = null
  const flush = () => {
    if (!on || since === null) return
    const seconds = Math.round((now() - since) / 1000)
    if (seconds >= MIN_SECTION_SECONDS)
      capture('section_viewed', { ...(named ? { section_id: on.id, heading: doc.getElementById(on.id)?.querySelector('h1, h2, h3, h4, h5, h6')?.textContent?.trim() ?? '' } : {}), section_index: on.slide, seconds })
    since = null
  }
  const check = () => {
    if (doc.visibilityState !== 'visible') return flush()
    if (on && since === null) since = now()
  }
  const arrive = ({ at, slide }: PlaceDetail) => {
    if (slide === on?.slide) return
    flush()
    on = { id: at.split('/')[0], slide }
    check()
  }
  const hear = (e: Event) => arrive((e as CustomEvent<PlaceDetail>).detail)
  doc.addEventListener(PLACE_EVENT, hear)
  const already = askPlace()
  if (already) arrive(already)
  return { check, stop: () => { flush(); doc.removeEventListener(PLACE_EVENT, hear) } }
}

/** The narration's events: play, pause with where it stopped, complete. */
export function narrationEvent(type: string, audio: { currentTime: number; duration: number; ended?: boolean }): [string, Record<string, unknown>] | null {
  const at = { position_seconds: Math.round(audio.currentTime), duration_seconds: Number.isFinite(audio.duration) ? Math.round(audio.duration) : null }
  if (type === 'play') return ['narration_play', at]
  if (type === 'pause' && !audio.ended) return ['narration_pause', at]
  if (type === 'ended') return ['narration_complete', at]
  return null
}

/** How every replay is masked: every text node and every input, on every page kind. The options set
 *  in `posthog.init` override the PostHog project's own masking setting, so this is the whole rule. */
export const RECORDING_MASK = Object.freeze({ maskAllInputs: true, maskTextSelector: '*' } as const)

const withoutHash = (s: string) => s.replace(/((?:https?:\/\/|\/)[^\s"'#]*)#[^\s"']*/gi, '$1')
type Clean = (s: string, alone?: boolean) => string
/** Every address in it, wherever it is, a key included, as `clean` leaves it. A replay is passed over: its parts are
 *  packed by now, and what is in them was cleaned as it was recorded. */
function cut<T>(v: T, clean: Clean, name = ''): T {
  if (typeof v === 'string') return clean(v, isAddress(name)) as T
  if (Array.isArray(v)) return v.map((x) => cut(x, clean, name)) as T
  if (!v || typeof v !== 'object' || (v as { event?: unknown }).event === '$snapshot') return v
  // One of the browser's own, such as a page load's timing, goes out as its toJSON.
  if (Object.getPrototypeOf(v) !== Object.prototype) return typeof (v as { toJSON?: unknown }).toJSON === 'function' && !(v instanceof Date) ? cut((v as unknown as { toJSON(): T }).toJSON(), clean) : v
  const out: Record<string, unknown> = {}
  for (const [k, x] of Object.entries(v)) {
    const key = clean(k), value = cut(x, clean, k)
    // Two addresses can be one without what opened them, as in a heatmap, which has a list for each.
    out[key] = Array.isArray(out[key]) && Array.isArray(value) ? [...out[key], ...value] : value
  }
  return out as T
}
/** The one door that every request of the library goes through. `before_send` sees events alone; the library also
 *  sends the first address it saw when it asks for its flags, and the address with its logs. */
function gate(posthog: unknown, clean: Clean): void {
  const p = posthog as { _send_request?: (o: { data?: unknown }) => void; set_config?: (c: object) => void }
  const send = p._send_request
  if (typeof send === 'function') p._send_request = (o) => send.call(p, { ...o, data: cut(o.data, clean) })
  // Without that door the flags request cannot be cleaned, so there is none.
  else p.set_config?.({ advanced_disable_flags: true })
}

/** The attributes of a page that hold its words or names made from them. */
const NAMING = /^(id|for|name|title|label|alt|placeholder|content|download|aria-.*|data-(deck|slide|claim|of-claim|block|label|heading|note|defined-term|comment|captions|toc|checklist-item|artifact-cta|page-menu-forward)[a-z-]*)$/i
/** The ids that a deck's own style goes by. */
const STYLED = new Set(['stage', 'scrub', 'prev', 'next', 'no'])
function withoutNames(name: string, value: string): string {
  if (/^(xlink:)?href$/i.test(name)) return cleanAddress(value.replace(/#.*$/s, ''), true)
  return NAMING.test(name) && !(name === 'id' && STYLED.has(value)) ? '*'.repeat(value.length) : cleanAddress(value, isAddress(name))
}

/** The options the page hands `posthog.init`. Pure, so a test can hold it to the mask. A page whose kind is not
 *  given is taken as one that is not public. `address` is the one the page was opened at.
 *
 *  WHAT OPENS A PAGE NEVER LEAVES IT, on every kind (clean-address.ts): each event goes through `before_send`, each
 *  request through `gate`, and a replay's addresses and attributes through its own two functions. */
export function posthogInitOptions(plan: Pick<AnalyticsPlan, 'host'> & Partial<Pick<AnalyticsPlan, 'kind' | 'deck'>> & { address?: string }) {
  const hides = plan.kind !== 'public' || plan.deck === true
  const clean: Clean = hides ? (s, alone) => cleanAddress(withoutHash(s), alone) : cleanAddress
  return {
    api_host: plan.host,
    person_profiles: 'identified_only' as const,
    // Captured by the page once it has settled who the reader is (see PageAnalytics).
    capture_pageview: false,
    capture_pageleave: true,
    autocapture: true,
    // Autocapture records a clicked element's text; on these pages that text is the page.
    mask_all_text: true,
    enable_heatmaps: true,
    disable_session_recording: false,
    session_recording: {
      ...RECORDING_MASK,
      maskAttributeFn: hides ? withoutNames : (name: string, value: string) => cleanAddress(value, isAddress(name)),
      // The page's own address in a replay, and each address it asked for. The library stops cleaning what those
      // requests carried once it is given this, so that is off: a body can hold a link as well.
      maskCapturedNetworkRequestFn: <R extends { name?: string }>(r: R): R => ({ ...r, ...(r.name ? { name: clean(r.name, true) } : {}) }),
      recordBody: false,
      recordHeaders: false,
    },
    before_send: <E,>(e: E): E => cut(e, clean),
    loaded: (posthog: unknown) => gate(posthog, clean),
    // What a page writes to the console is in a replay as it is, so not where the address itself opens the page.
    ...(plan.address && cleanAddress(plan.address) !== plan.address ? { enable_recording_console_log: false } : {}),
    ...(hides ? { disable_capture_url_hashes: true, mask_all_element_attributes: true } : {}),
  }
}

export function PageAnalytics({ plan, rootId = 'artifact-narration-root' }: { plan: AnalyticsPlan; rootId?: string }) {
  const { key, host, pageId, kind, tenant, deck } = plan
  const identity = plan.identity ? JSON.stringify(plan.identity) : ''
  useEffect(() => {
    let cancelled = false
    let cleanup = () => {}
    void import('posthog-js').then(({ default: posthog }) => {
      if (cancelled) return
      posthog.init(key, posthogInitOptions({ host, kind, deck, address: window.location.href }))
      const who = identity ? JSON.parse(identity) as NonNullable<AnalyticsPlan['identity']> : null
      // A reader left on this browser by another page is dropped first: reset also clears the
      // registered properties, so it comes before register. An anonymous browser is left alone, so
      // its first visit still joins the reader it becomes.
      const left = posthog.get_property('$user_state') === 'identified' ? posthog.get_distinct_id() : null
      if (left && left !== who?.distinctId) posthog.reset()
      posthog.register({ artifact_id: pageId, page_kind: kind, ...(tenant ? { tenant } : {}) })
      if (who) posthog.identify(who.distinctId, { ...(who.email ? { email: who.email } : {}), ...(who.name ? { name: who.name } : {}) })
      posthog.capture('$pageview')
      const capture: Capture = (e, p) => posthog.capture(e, p)

      const root = document.getElementById(rootId)
      const ids = root ? Array.from(root.querySelectorAll<HTMLElement>('h2[id], h3[id]'), (h) => h.id) : []
      const sections = document.querySelector('[data-deck]') ? trackSlides(capture, document, Date.now, kind === 'public')
        : ids.length ? trackSections(ids, capture, document, Date.now, kind === 'public') : null
      let frame = 0
      const onScroll = () => { if (sections && !frame) frame = requestAnimationFrame(() => { frame = 0; sections.check() }) }
      const onVisibility = () => sections?.check()
      const onHide = () => sections?.stop()
      const onMedia = (e: Event) => {
        const el = e.target as HTMLAudioElement | null
        if (!el?.hasAttribute?.('data-artifact-narration')) return
        const ev = narrationEvent(e.type, el)
        if (ev) capture(...ev)
      }
      sections?.check()
      window.addEventListener('scroll', onScroll, { passive: true })
      document.addEventListener('visibilitychange', onVisibility)
      window.addEventListener('pagehide', onHide)
      for (const t of ['play', 'pause', 'ended']) document.addEventListener(t, onMedia, true)
      cleanup = () => {
        sections?.stop()
        if (frame) cancelAnimationFrame(frame)
        window.removeEventListener('scroll', onScroll)
        document.removeEventListener('visibilitychange', onVisibility)
        window.removeEventListener('pagehide', onHide)
        for (const t of ['play', 'pause', 'ended']) document.removeEventListener(t, onMedia, true)
      }
    }).catch(() => { /* analytics never costs a reader their page */ })
    return () => { cancelled = true; cleanup() }
  }, [key, host, pageId, kind, tenant, deck, identity, rootId])
  return null
}
