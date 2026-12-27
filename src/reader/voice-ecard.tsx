'use client'
// The voice eCard, in the reader's browser: an envelope floating over a scene, opened by a hover on
// a desktop or a tap on a phone; the folded card rises out of it, slides so its spine lands mid
// screen while the cover swings open, and zooms to a spread whose inside-right page holds the
// letter, read along word by word to the sender's voice.
//
// PORTED FROM BlessOut's components/BlessingDetailPage.tsx (2026-07-16) with its geometry and
// phase timings (voice-ecard.ts) and its stylesheet (voice-ecard-css.ts), behaviour for behaviour:
// idle → rising (800) → opening (950) → zooming (700) → open → closing (450); the scene recedes and
// returns; the close medallion on the open card's corner; Esc closes; a portrait phone gets the tilt
// hint; the card art is warmed while the envelope idles; geometry re-lays out on every resize and
// rotation, again at 350 ms and 900 ms for iOS. The letter is BlessOut's KaraokeScript look on the
// package's own karaoke rules (readAlong → litWordIndex, begunCount), never a second copy.
//
// ADDED here: reduced motion fades instead of flying; the envelope opens from a keyboard; the
// sender's brand mark as a wax seal; "Reply with your voice", the one way to answer, which opens a
// sheet over the card holding the recorder (voice-reply.tsx), in real screen pixels, with no
// comment layer on the page at all; a play that reaches the last word tells the quiet view (LISTENED) so the send counts as
// listened; the letter shrinks to fit but never below readable, and scrolls past that.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  CLOSE_MS, FADE_MS, WRAP_FRONT, cardBox, closeSpot, letterFromText, letterParagraphs, withLines, nextPhase, reachedLastWord, readAlong,
  spreadGeom, tiltHint, viewportSize, wordState, REF_PAGE, REF_LETTER_FONT, type Box, type VoiceEcardPhase, type VoiceEcardTiming,
  onePage, pocketSpot, nextGiftPhase, verseBreaks, withVerse, GIFT_GLINT_AFTER_MS, GIFT_RESERVE, type GiftPhase, type VoiceEcardGift,
} from '../artifacts/voice-ecard.js'
import { normalizeWord } from '../artifacts/narration.js'
import { GiftFlyer, GiftPocket, type GiftFlight } from './voice-ecard-gift.js'
import { LISTENED } from './page-bridge.js'
import { bringIntoView, shouldFollow, watchReaderScroll } from './follow-voice.js'
import { VoiceReply, VOICE_REPLY_CSS, REPLY_SHEET_CSS, type ReplyKept } from './voice-reply.js'
import { GIFT_CSS, STATIONERY_CSS, FITTED_CSS, FITTED_STATIONERY_CSS, MATTE_CSS, PLAIN_CSS, SHEEN_CSS, FITTED, LIFT_CLIP, VOICE_ECARD_CSS } from './voice-ecard-css.js'

export type VoiceEcardProps = {
  /** The id of the element the comment layer reads (the letter's block lives inside it). */
  rootId: string
  to: string
  from: string
  /** The letter as text, when it has no timings (and the envelope's peek either way). */
  letter: string
  words?: VoiceEcardTiming[]
  /** The envelope's paper and liner, and the letter's paper: CSS image values (url(...) or a gradient). */
  envelope: string
  liner: string
  paper: string
  cover?: string
  /** The cover's foil as a picture on nothing: a light passes over those parts of the front. */
  foilArt?: string
  inner?: string
  background?: string
  cinemagraph?: string
  audio?: string
  /** The recording's stored name, as play tracking names it. */
  media?: string
  /** The foil colour (gold by default, the page's accent on `envelope: brand`) and the navy ink. */
  foil: string
  navy: string
  /** The letter's face and whether it is set in italic (every face but a script is). */
  face: string
  italic: boolean
  /** The face of the helper words over the flap. */
  title: string
  /** The sender's brand mark, drawn as a wax seal on the flap. */
  seal?: ReactNode
  /** An envelope drawn as stationery: the wax seal's picture. The seal takes `seal`, else the sender's initial. */
  wax?: string
  /** An envelope in plain matte paper: the picture of its plain wax seal. */
  matte?: string
  /** `paper: plain`: no gold frame around the page, and its small lines upright. */
  plain?: true
  /** A face the package carries itself, as its @font-face. */
  fontCss?: string
  /** Whether to draw "Made with Supersuit". */
  mark: boolean
  /** False hides every "To:" and "From:" label (`names: off`). Default true. */
  names?: boolean
  /** The line the letter opens with for this reader ("Dear Ana,", from `greeting: reader`), drawn
   *  in the letter's own face as its first line. Untimed, so the read-along is untouched. */
  greeting?: string
  /** Whether the open card offers "Reply with your voice" (the page takes replies from this reader). */
  reply: boolean
  /** Where a reply goes, and what it says to the reader. */
  artifactId: string
  version: number
  ownerName: string
  /** A group link on a `comment_name: required` page: a reply carries a first name. */
  requireName?: boolean
  /** The block id the reply pins to: `b-<kind>-<8 hex>`. */
  blockId: string
  /** The date line under the letter. */
  dateLine?: string
  /** `gift:`: a gift card in a slip pocket on the open card's inside-left page. */
  gift?: VoiceEcardGift
  /** `layout: verse`: the body as written, its line breaks kept as the letter's lines. The words
   *  are matched to the timings in order (as letterMismatch compares them), so the read-along is
   *  unchanged; a body whose words do not match the timings falls back to the plain letter. */
  verse?: string
}

/** A letter's lines: the poem's own when `verse` is set and its words line up with the timings,
 *  else the letter rule (withLines). */
function letterLinesFor(words: VoiceEcardTiming[], letter: string, verse: string | undefined) {
  if (verse !== undefined) {
    if (words.length) {
      const counted = (w: string) => normalizeWord(w) !== ''
      const n = verse.split(/\s+/).filter((w) => w && counted(w)).length
      if (n === words.length) return withVerse(letterParagraphs(words), verseBreaks(verse, counted))
    } else {
      return withVerse(letterFromText(verse), verseBreaks(verse, () => true))
    }
  }
  return withLines(words.length ? letterParagraphs(words) : letterFromText(letter))
}

const isTouch = () => typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 768)
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** The smallest a long letter is shrunk, on the reference page, before it scrolls instead. It
 *  depends only on the letter's length, never on the screen. */
export const MIN_LETTER_ZOOM = 0.45

const initialOf = (from: string) => ([...from.trim()][0] ?? '').toUpperCase()

/** The foil a stationery envelope is edged with: one gold, lit from the upper left. Ids are the scene's own. */
const Foil = ({ id }: { id: string }) => (
  <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="400" y2="300">
    <stop offset="0" stopColor="#f9e9b4" /><stop offset=".22" stopColor="#c8973a" /><stop offset=".42" stopColor="#fdf3cd" />
    <stop offset=".6" stopColor="#b98528" /><stop offset=".8" stopColor="#f4dc94" /><stop offset="1" stopColor="#a87722" />
  </linearGradient>
)
/** The flap's edge, foiled, with a second fine line inside it on the outside of the paper. Drawn on both sides of the
 *  flap, so it turns with it. */
function FlapFoil({ tip, inside }: { tip: number; inside?: boolean }) {
  const c = tip / 5
  const id = inside ? 've-foil-flap-in' : 've-foil-flap'
  return (
    <svg className="ve-flap-foil" viewBox={`0 0 400 ${tip + 50}`} style={{ aspectRatio: `400 / ${tip + 50}` }} aria-hidden>
      <defs><Foil id={id} /></defs>
      <path d={`M0 0C50 ${c} 150 ${tip} 200 ${tip}C250 ${tip} 350 ${c} 400 0`} fill="none" stroke={`url(#${id})`} strokeWidth="6" />
      {inside ? null : <path d={`M31 6C78 ${c + 12} 160 ${tip - 13} 200 ${tip - 13}C240 ${tip - 13} 322 ${c + 12} 369 6`} fill="none" stroke={`url(#${id})`} strokeWidth=".9" opacity=".85" />}
    </svg>
  )
}
/** Where two papers touch (0.92.0): a thin dark line under the pocket's open edge, the same on both sides, and one under
 *  the side fold that lies over the other. The light is above, so the pocket's own shadow falls behind it, out of sight. */
function FoldDepth({ h }: { h: number }) {
  const shape = { viewBox: `0 0 400 ${h}`, style: { aspectRatio: `400 / ${h}` } }
  return (
    <>
      <svg className="ve-mouth-shade" {...shape} aria-hidden>
        <defs><filter id="ve-touch" x="-5%" y="-10%" width="110%" height="120%"><feGaussianBlur stdDeviation="1.7" /></filter></defs>
        <path d={`M0 -1L200 ${h / 2 - 1}L400 -1`} fill="none" stroke="#140306" strokeOpacity=".34" strokeWidth="3.4" filter="url(#ve-touch)" />
      </svg>
      <svg className="ve-seam-shade" {...shape} aria-hidden>
        <path d={`M0 ${h - 1.5}L200 ${h / 2 - 1.5}`} fill="none" stroke="#140306" strokeOpacity=".4" strokeWidth="4" filter="url(#ve-touch)" />
      </svg>
    </>
  )
}
/** The two lower folds' edges, foiled, and the soft shadow the closed flap throws on them. */
/** Plain paper folds: a thin lit edge where a side fold meets the other, and the flap's soft shadow. No foil. */
function FoldShade({ h, tip }: { h: number; tip: number }) {
  const c = tip / 5
  const shape = { viewBox: `0 0 400 ${h}`, style: { aspectRatio: `400 / ${h}` } }
  return (
    <>
      <svg className="ve-fold-foil" {...shape} aria-hidden>
        <defs><filter id="ve-fold-soft" x="-10%" y="-20%" width="120%" height="140%"><feGaussianBlur stdDeviation="5" /></filter></defs>
        <path d={`M0 ${h}L400 0`} stroke="#ffd9cc" strokeOpacity=".2" strokeWidth=".9" />
      </svg>
      <svg className="ve-flap-shade" {...shape} aria-hidden>
        <path d={`M0 0C50 ${c} 150 ${tip + 7} 200 ${tip + 7}C250 ${tip + 7} 350 ${c} 400 0Z`} fill="#2a0302" fillOpacity=".42" filter="url(#ve-fold-soft)" />
      </svg>
    </>
  )
}
function FoldFoil({ h, tip }: { h: number; tip: number }) {
  const c = tip / 5
  const shape = { viewBox: `0 0 400 ${h}`, style: { aspectRatio: `400 / ${h}` } }
  return (
    <>
      <svg className="ve-fold-foil" {...shape} aria-hidden>
        <defs>
          <Foil id="ve-foil-fold" />
          <filter id="ve-fold-soft" x="-10%" y="-20%" width="120%" height="140%"><feGaussianBlur stdDeviation="5" /></filter>
        </defs>
        <path d={`M0 0L200 ${h / 2}`} stroke="url(#ve-foil-fold)" strokeWidth="1.6" />
        <path d={`M0 ${h}L400 0`} stroke="url(#ve-foil-fold)" strokeWidth="1.8" />
        <path d={`M.7 0V${h - 4}Q.7 ${h - 0.7} 4 ${h - 0.7}H396Q399.3 ${h - 0.7} 399.3 ${h - 4}V0`} fill="none" stroke="url(#ve-foil-fold)" strokeWidth="1.4" />
      </svg>
      <svg className="ve-flap-shade" {...shape} aria-hidden>
        <path d={`M0 0C50 ${c} 150 ${tip + 8} 200 ${tip + 8}C250 ${tip + 8} 350 ${c} 400 0Z`} fill="#160105" fillOpacity=".5" filter="url(#ve-fold-soft)" />
      </svg>
    </>
  )
}

function PlayIcon() { return <svg viewBox="0 0 14 14" aria-hidden><path d="M3 1.5v11l9.5-5.5z" fill="currentColor" /></svg> }
function StopIcon() { return <svg viewBox="0 0 14 14" aria-hidden><rect x="2.5" y="2.5" width="9" height="9" rx="1" fill="currentColor" /></svg> }
function MicIcon() { return <svg viewBox="0 0 14 14" aria-hidden><rect x="4.5" y="1" width="5" height="8" rx="2.5" fill="currentColor" /><path d="M2.5 6.5a4.5 4.5 0 0 0 9 0M7 11v2" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" /></svg> }
function CloseIcon() { return <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg> }

/** The longest the envelope waits for its papers before it shows without them. */
const PAPERS_MS = 2500

export function VoiceEcard(p: VoiceEcardProps) {
  const [phase, setPhase] = useState<VoiceEcardPhase>('idle')
  const [from, setFrom] = useState<Box | null>(null)
  const [flown, setFlown] = useState(false)
  const [flap, setFlap] = useState(false)
  const [touch, setTouch] = useState(false)
  const [resizing, setResizing] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [calm, setCalm] = useState(false)
  // Bumped on every resize and rotation so the open geometry re-lays out instead of going stale.
  const [tick, setTick] = useState(0)
  const letterRef = useRef<HTMLDivElement>(null)
  const envRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setTouch(isTouch()); setCalm(reduced()) }, [])

  // Re-lay-out on rotation, toolbar show/hide and resize. iOS Safari fires these BEFORE its
  // viewport metrics update, so measure again once it settles (350 ms and 900 ms).
  useEffect(() => {
    let raf = 0
    let width = window.innerWidth
    let quiet: ReturnType<typeof setTimeout> | undefined
    const settles: ReturnType<typeof setTimeout>[] = []
    const bump = () => setTick((t) => t + 1)
    const onResize = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(bump)
      settles.splice(0).forEach(clearTimeout)
      settles.push(setTimeout(bump, 350), setTimeout(bump, 900))
      setTouch(isTouch())
      // The envelope hides while the window is being dragged, and comes back 150 ms after. A phone's toolbar
      // sliding away changes only the height, and must not blink the envelope out in the middle of its opening.
      if (window.innerWidth === width) return
      width = window.innerWidth
      setResizing(true)
      clearTimeout(quiet)
      quiet = setTimeout(() => setResizing(false), 150)
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    window.visualViewport?.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(raf)
      settles.forEach(clearTimeout)
      clearTimeout(quiet)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
    }
  }, [])

  // Warm the inside page while the envelope idles, so the fold never opens over an unloaded image.
  useEffect(() => {
    if (p.inner) { const img = new window.Image(); img.src = p.inner }
  }, [p.inner])

  // The envelope shows once its papers are drawn, so its inside never fills in after the flap is up. Art that is slow or
  // broken holds it back PAPERS_MS at most.
  useEffect(() => {
    const papers = [p.envelope, p.liner, p.cover && `url(${JSON.stringify(p.cover)})`].map((v) => /url\((["']?)(.+?)\1\)/.exec(v || '')?.[2]).filter((v): v is string => !!v)
    const drawn = papers.map((src) => { const img = new window.Image(); img.src = src; return img.decode?.().catch(() => {}) })
    if (!drawn.some(Boolean)) return
    let live = true
    const show = () => { if (live) setWaiting(false) }
    setWaiting(true)
    const t = setTimeout(show, PAPERS_MS)
    void Promise.all(drawn).then(show)
    return () => { live = false; clearTimeout(t) }
  }, [p.envelope, p.liner, p.cover])

  // The scene is the page: nothing scrolls behind it.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  // While the card is out, the page menu's button steps aside for the close medallion.
  useEffect(() => {
    const el = document.documentElement
    if (phase === 'idle') el.removeAttribute('data-voice-ecard-open')
    else el.setAttribute('data-voice-ecard-open', phase)
    return () => el.removeAttribute('data-voice-ecard-open')
  }, [phase])

  // A tap outside the envelope closes its flap again.
  useEffect(() => {
    const away = (e: Event) => { if (envRef.current && !envRef.current.contains(e.target as Node)) setFlap(false) }
    document.addEventListener('mousedown', away)
    document.addEventListener('touchstart', away, { passive: true })
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('touchstart', away) }
  }, [])

  const open = useCallback(() => {
    if (phase !== 'idle') return
    const r = letterRef.current?.getBoundingClientRect()
    // A card with a cover lies on its side in the envelope: the flight starts from the same card stood
    // upright about the same middle, turned a quarter back.
    const box = !r ? { top: 0, left: 0, width: 1, height: 1 }
      : p.cover ? { top: r.top + (r.height - r.width) / 2, left: r.left + (r.width - r.height) / 2, width: r.height, height: r.width }
        : { top: r.top, left: r.left, width: r.width, height: r.height }
    setFrom(box)
    if (reduced() || !r) {
      // No flight: the open card fades in where it ends (the CSS fades it; BlessOut jumped).
      setFlown(true)
      setPhase('open')
      return
    }
    setFlown(false)
    setPhase('rising')
  }, [phase, p.cover])
  const close = useCallback(() => setPhase((ph) => (ph === 'open' ? 'closing' : ph)), [])

  // A second tap that comes while the flap is still opening waits for the letter to stand clear of the pocket, then takes
  // it out: flown at once, the card came up through closed paper. A flap closed again meanwhile drops the wait.
  const openNow = useRef(open)
  openNow.current = open
  const lifting = useRef(false)
  const takeOut = () => {
    const rise = letterRef.current?.getAnimations?.().find((a) => (a as CSSTransition).transitionProperty === 'transform')
    if (!rise) { open(); return }
    if (lifting.current) return
    lifting.current = true
    setFlap(true)
    rise.finished.then(() => openNow.current(), () => {}).finally(() => { lifting.current = false })
  }

  // The letter, or the flap over it: on a phone the first tap opens the flap and the second takes
  // the card out; with a mouse the hover already opened it.
  // Decided by the press itself, never by guessing the device: a finger's first tap opens the flap,
  // a mouse (whose hover already opened it) or a second tap takes the card out.
  const pointer = useRef<string>('mouse')
  const onPress = (e: React.PointerEvent) => { pointer.current = e.pointerType || 'mouse' }
  const onLetter = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation()
    if (pointer.current === 'touch' && !flap) { setFlap(true); return }
    takeOut()
  }

  // The timers between phases.
  useEffect(() => {
    if (phase === 'rising') {
      // One frame at the letter's box, then fly.
      const raf = requestAnimationFrame(() => requestAnimationFrame(() => setFlown(true)))
      const n = nextPhase('rising')!
      const t = setTimeout(() => setPhase(n.next), n.after)
      return () => { cancelAnimationFrame(raf); clearTimeout(t) }
    }
    if (phase === 'opening' || phase === 'zooming') {
      const n = nextPhase(phase)!
      const t = setTimeout(() => setPhase(n.next), n.after)
      return () => clearTimeout(t)
    }
    if (phase === 'closing') {
      const t = setTimeout(() => { setPhase('idle'); setFrom(null); setFlown(false); setFlap(false) }, calm ? FADE_MS : CLOSE_MS)
      return () => clearTimeout(t)
    }
  }, [phase, calm])

  // The reply sheet: over the open card, outside it, so the letter never moves for it. What was
  // recorded survives the sheet closing (kept); the reply button gets focus back.
  const [sheet, setSheet] = useState(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  const kept = useRef<ReplyKept>({ memo: null, took: 0, sent: false })
  const replyAt = useRef(0)
  const opener = useRef<HTMLElement | null>(null)
  const openSheet = (at: number) => { replyAt.current = at; opener.current = document.activeElement as HTMLElement | null; setSheet(true) }
  const closeSheet = useCallback(() => setSheet(false), [])
  useEffect(() => {
    if (sheet) {
      const el = sheetRef.current
      ;(el?.querySelector<HTMLElement>('[data-reply-record], [data-reply-play], [data-voice-reply-send]') ?? el?.querySelector<HTMLElement>('button'))?.focus()
    } else if (opener.current) {
      const back = document.querySelector<HTMLElement>('[data-voice-reply]') ?? opener.current
      back.focus()
      opener.current = null
    }
  }, [sheet])
  useEffect(() => { if (phase !== 'open') setSheet(false) }, [phase])

  // The gift: in its pocket until a tap lifts it out (voice-ecard-gift.tsx). Its phases run on
  // their own timers; reduced motion goes straight to the face and fades back.
  const [gift, setGift] = useState<GiftPhase>('pocket')
  const [flight, setFlight] = useState<GiftFlight | null>(null)
  const [voiceDone, setVoiceDone] = useState(false)
  const [glint, setGlint] = useState(false)
  const pocketRef = useRef<HTMLButtonElement>(null)
  const openGift = (f: GiftFlight) => { setFlight(f); setGift(calm || reduced() ? 'shown' : 'lifting') }
  const closeGift = useCallback(() => setGift((g) => (g === 'shown' || g === 'turning' || g === 'lifting' ? (calm || reduced() ? 'sinking' : 'returning') : g)), [calm])
  useEffect(() => {
    const n = nextGiftPhase(gift)
    if (!n) return
    const t = setTimeout(() => {
      setGift(n.next)
      if (n.next === 'pocket') { setFlight(null); pocketRef.current?.focus() }
    }, gift === 'sinking' && (calm || reduced()) ? FADE_MS : n.after)
    return () => clearTimeout(t)
  }, [gift, calm])
  useEffect(() => { if (phase !== 'open') { setGift('pocket'); setFlight(null); setGlint(false); setVoiceDone(false) } }, [phase])
  // The peeking card glints once the voice has finished, or soon after a card with no voice opens.
  useEffect(() => {
    if (phase !== 'open' || !p.gift || glint || (p.audio && !voiceDone)) return
    const t = setTimeout(() => setGlint(true), GIFT_GLINT_AFTER_MS)
    return () => clearTimeout(t)
  }, [phase, p.gift, p.audio, voiceDone, glint])

  // Esc puts the gift back when it is out, else closes the reply sheet when it is open, else the card.
  useEffect(() => {
    if (phase !== 'open') return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') (gift !== 'pocket' ? closeGift() : sheet ? closeSheet() : close()) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, close, sheet, closeSheet, gift, closeGift])

  const geom = useMemo(() => (typeof window === 'undefined' ? null : spreadGeom(viewportSize(window), p.gift ? GIFT_RESERVE : 0)), [tick, phase, p.gift]) // eslint-disable-line react-hooks/exhaustive-deps
  const flyer: CSSProperties | undefined = from && geom && phase !== 'idle' ? cardBox(phase, from, flown, geom) : undefined
  const foldOpen = phase === 'opening' || phase === 'zooming' || phase === 'open' || phase === 'closing'
  // The letter's page is laid out at its reference size and scaled as one unit with the card.
  const pageBox: CSSProperties | undefined = phase === 'open' && geom ? { top: geom.pTop, left: geom.spineX, width: REF_PAGE.w, height: REF_PAGE.h, transform: `scale(${geom.scale})` } : undefined
  const closeBox: CSSProperties | undefined = phase === 'open' && geom ? closeSpot(geom) : undefined
  const tilt = phase === 'open' && typeof window !== 'undefined' && tiltHint(phase, viewportSize(window))
  const pocket = phase === 'open' && p.gift && geom ? pocketSpot(geom, onePage(geom)) : null

  const vars = {
    '--ve-env': p.envelope, '--ve-liner': p.liner, '--ve-paper': p.paper, '--ve-foil': p.foil, '--ve-navy': p.navy,
    '--ve-face': p.face, '--ve-face-style': p.italic ? 'italic' : 'normal', '--ve-title': p.title,
  } as CSSProperties
  // What stands out of the envelope is the front of the card, always, and the same front flies out of it (0.92.0): the
  // cover, or with none a plain front with the sender's mark. Never a name and never a word of the letter.
  const bareFront = p.cover ? null : <div className="ve-bare-front"><i className="ve-bare-mark">{p.seal ?? initialOf(p.from)}</i></div>
  const tip = p.cover ? FITTED.flap : 150
  const helper = touch ? 'Tap me' : 'Hover over me'
  // The words on the flap are cream, which a pale paper of the sender's own swallows: there they are ink (0.91.1).
  const [pale, setPale] = useState(false)
  const own = p.wax && /^url\("(.+)"\)$/.exec(p.envelope)?.[1]
  useEffect(() => { let on = true; if (own) void isPale(own).then((v) => { if (on) setPale(v) }); return () => { on = false } }, [own])

  return (
    <div className={`ve-root${p.wax ? ' ve-stationery' : ''}${p.matte ? ' ve-matte' : ''}${p.plain ? ' ve-plain' : ''}${p.cover ? ' ve-fitted' : ''}${pale ? ' ve-pale' : ''}`} data-voice-ecard data-phase={phase} style={vars}>
      <style dangerouslySetInnerHTML={{ __html: VOICE_ECARD_CSS + VOICE_REPLY_CSS + REPLY_SHEET_CSS + (p.gift ? GIFT_CSS : '') + (p.wax ? STATIONERY_CSS : '') + (p.cover ? FITTED_CSS + (p.wax ? FITTED_STATIONERY_CSS : '') : '') + (p.matte ? MATTE_CSS : '') + (p.plain ? PLAIN_CSS : '') + (p.foilArt ? SHEEN_CSS : '') + (p.fontCss ?? '') }} />
      <div className="ve-bg" aria-hidden>
        {p.cinemagraph ? (
          <div className="ve-cinemagraph"><div className="ve-cinemagraph-inner">
            <iframe src={`https://media.flixel.com/cinemagraph/${p.cinemagraph}?hd=true`} allow="autoplay" tabIndex={-1} title="" style={{ pointerEvents: 'none' }} />
          </div></div>
        ) : p.background ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.background} alt="" draggable={false} />
        ) : null}
      </div>
      <div className="ve-night" aria-hidden />

      {phase !== 'idle' && flyer ? (
        <div aria-hidden className={`ve-card3d ${phase === 'rising' ? 've-rising' : phase === 'opening' ? 've-opening' : phase === 'zooming' || phase === 'open' ? 've-zooming' : 've-closing'}`} style={phase === 'rising' && p.cover ? { ...flyer, transform: `rotate(${flown ? 0 : -90}deg)`, clipPath: flown ? LIFT_CLIP.end : LIFT_CLIP.start } : flyer}>
          <div className="ve-base" />
          <div className={`ve-fold${foldOpen ? ' is-open' : ''}`}>
            <div className="ve-front" style={p.cover ? { backgroundImage: `url(${JSON.stringify(p.cover)})`, ...WRAP_FRONT } : undefined}>
              {p.cover ? <Sheen art={p.foilArt} /> : null}
              {bareFront}
            </div>
            <div className="ve-back" style={p.inner ? { backgroundImage: `url(${JSON.stringify(p.inner)})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined} />
          </div>
        </div>
      ) : null}

      {phase !== 'open' ? (
        <div className="ve-stage">
          <div className={`ve-hover${flap ? ' is-open' : ''}${phase === 'rising' || phase === 'opening' || phase === 'zooming' ? ' ve-receding' : ''}${phase === 'closing' ? ' ve-returning' : ''}${resizing ? ' ve-resizing' : ''}`}
            onPointerDownCapture={onPress} onClick={() => { if (pointer.current === 'touch') setFlap((f) => !f) }}>
            <div className="ve-container">
              <div className={`ve-li${flap ? ' is-open' : ''}${waiting ? ' is-waiting' : ''}`} ref={envRef} role="button" tabIndex={0}
                aria-label={`A card for ${p.to} from ${p.from}. Open it.`}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); takeOut() } }}>
                <div className="ve-mail">
                  <div className="ve-env-back"><div className="ve-env-inner" /></div>
                  <div className="ve-pocket">
                    <div ref={letterRef} className="ve-letter" onClick={onLetter} style={{ visibility: phase !== 'idle' ? 'hidden' : undefined }}>
                      {p.cover ? <div className="ve-letter-front" style={{ backgroundImage: `url(${JSON.stringify(p.cover)})` }}><Sheen art={p.foilArt} /></div> : null}
                      {bareFront}
                    </div>
                  </div>
                  <div className="ve-flap">
                    <div className="ve-flap-turn">
                      <div className="ve-flap-side">
                        <div className="ve-top-fold" onClick={onLetter}><span className="ve-hover-text">{helper}</span>{p.wax ? <FlapFoil tip={tip} /> : null}</div>
                        <div className="ve-flap-light" aria-hidden><i /></div>
                      </div>
                      <div className="ve-flap-side is-inside">
                        <div className="ve-flap-in" onClick={onLetter}><div className="ve-top-fold-back" />{p.wax ? <FlapFoil tip={tip} inside /> : null}</div>
                        <div className="ve-flap-light" aria-hidden><i /></div>
                      </div>
                    </div>
                  </div>
                  <div className="ve-right-fold" onClick={onLetter} />
                  <div className="ve-left-fold" onClick={onLetter} />
                  {p.wax || p.matte ? <FoldDepth h={p.cover ? FITTED.h : 200} /> : null}
                  {p.wax ? <FoldFoil h={p.cover ? FITTED.h : 200} tip={tip} /> : p.matte ? <FoldShade h={p.cover ? FITTED.h : 200} tip={tip} /> : null}
                  {p.wax || p.matte ? (
                    <div className="ve-seal ve-wax" aria-hidden>
                      <img className="ve-wax-body" src={p.wax ?? p.matte} alt="" draggable={false} />
                      <span className="ve-wax-press ve-wax-light">{p.seal ?? initialOf(p.from)}</span>
                      <span className="ve-wax-press ve-wax-dark">{p.seal ?? initialOf(p.from)}</span>
                    </div>
                  ) : p.seal ? <div className="ve-seal" aria-hidden>{p.seal}</div> : null}
                </div>
              </div>
            </div>
          </div>
          {p.mark && phase === 'idle' ? <a className="ve-made" href="https://supersuit.co" target="_blank" rel="noopener">Made with Supersuit</a> : null}
        </div>
      ) : null}

      <div id={p.rootId} role={phase === 'open' ? 'dialog' : undefined} aria-modal={phase === 'open' ? true : undefined} aria-label={phase === 'open' ? `A card for ${p.to} from ${p.from}` : undefined}>
        {phase === 'open' && pageBox ? (
          <div className="ve-page-host" style={pageBox} data-voice-ecard-page>
            <Letter {...p} onReply={openSheet} onVoiceEnded={() => setVoiceDone(true)} />
          </div>
        ) : null}
      </div>
      {phase === 'open' && closeBox ? (
        <button type="button" className="ve-close" style={closeBox} onClick={close} aria-label="Close card"><CloseIcon /></button>
      ) : null}
      {pocket && p.gift ? <GiftPocket spot={pocket} glint={glint} hidden={gift !== 'pocket'} onOpen={openGift} buttonRef={pocketRef} /> : null}
      {phase === 'open' && p.gift && flight && gift !== 'pocket' && geom ? (
        <GiftFlyer gift={p.gift} from={p.from} phase={gift} flight={flight} viewport={geom} calm={calm || reduced()} onClose={closeGift} />
      ) : null}
      {tilt ? (
        <div className="ve-tilt" aria-hidden><span className="ve-tilt-phone" />Tilt your phone to see the whole card</div>
      ) : null}
      {phase === 'open' && sheet && p.reply ? (
        <>
          <div className="ve-sheet-dim" data-reply-dim onClick={closeSheet} />
          <div className="ve-sheet" ref={sheetRef} role="dialog" aria-modal="true" aria-label={`Reply to ${p.from}`} data-reply-sheet>
            <div className="ve-sheet-head">
              <p className="ve-sheet-title">{`Reply to ${p.from}`}</p>
              <button type="button" className="ve-sheet-close" aria-label="Close" data-sheet-close onClick={closeSheet}><CloseIcon /></button>
            </div>
            <VoiceReply artifactId={p.artifactId} blockId={p.blockId} ownerName={p.ownerName} version={p.version} requireName={p.requireName}
              at={() => replyAt.current} kept={kept.current} onKeep={(k) => { kept.current = k }} />
          </div>
        </>
      ) : null}
    </div>
  )
}

/** Whether a paper is pale on average, from its red, green and blue: above it, cream words cannot be read. */
export const paleRgb = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.55

/** The same question of a picture's address. A picture the browser will not let us read counts as dark. */
function isPale(url: string): Promise<boolean> {
  return new Promise((done) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onerror = () => done(false)
    img.onload = () => {
      try {
        // Safari picks single points where Chrome blends, and 64 points of a gold leaf fell on the dark side of the line.
        const n = 64
        const c = document.createElement('canvas'); c.width = c.height = n
        const x = c.getContext('2d')!; x.drawImage(img, 0, 0, n, n)
        const d = x.getImageData(0, 0, n, n).data; const sum = [0, 0, 0]
        for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k]
        done(paleRgb(sum[0] / (n * n), sum[1] / (n * n), sum[2] / (n * n)))
      } catch { done(false) }
    }
    img.src = url
  })
}

/** The light on the cover's foil: a bright band cut to the foil's own shape, so only the foil shines. */
function Sheen({ art }: { art?: string }) {
  if (!art) return null
  const mask = `url(${JSON.stringify(art)})`
  return <span className="ve-sheen" aria-hidden style={{ maskImage: mask, WebkitMaskImage: mask }} />
}

/** The inside-right page: who it is to and from, the voice, the letter following it, the reply. */
function Letter(p: VoiceEcardProps & { onReply?: (at: number) => void; onVoiceEnded?: () => void }) {
  const audio = useRef<HTMLAudioElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const litRef = useRef<HTMLSpanElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [now, setNow] = useState(0)
  const heard = useRef(false)
  const words = p.words ?? []
  const paras = useMemo(() => letterLinesFor(words, p.letter, p.verse), [words, p.letter, p.verse])
  const at = readAlong(words, now, playing)

  // The frame clock, not timeupdate (four times a second is too coarse to land on a word).
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = () => {
      const t = audio.current?.currentTime ?? 0
      setNow(t)
      // Heard to the end: the play counts as listened, once for this opening.
      if (!heard.current && (words.length ? reachedLastWord(words, t) : false) && p.media) {
        heard.current = true
        window.dispatchEvent(new CustomEvent(LISTENED, { detail: { media: p.media } }))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, words, p.media])

  // Keep the lit word in the middle of the letter's page without yanking it around (follow-voice.ts),
  // until the reader scrolls the letter themselves: then a "Back to the voice" pill, or Listen
  // again, brings the follow back.
  const [following, setFollowing] = useState(true)
  const followingRef = useRef(true)
  const playingRef = useRef(false)
  playingRef.current = playing
  const follow = (on: boolean) => { followingRef.current = on; setFollowing(on) }
  useEffect(() => watchReaderScroll(() => { if (playingRef.current && followingRef.current) follow(false) }), [])
  useEffect(() => {
    const el = litRef.current
    const host = pageRef.current?.parentElement
    if (!el || !host || host.scrollHeight <= host.clientHeight + 1) return
    const r = el.getBoundingClientRect(), h = host.getBoundingClientRect()
    if (shouldFollow({ following, playing, word: { top: r.top, bottom: r.bottom }, view: { top: h.top, bottom: h.bottom } })) bringIntoView(el)
  }, [at.lit, playing, following])
  // Following again re-runs the effect above, which brings the word back if it is out of view.
  const backToVoice = () => follow(true)

  // The letter fits its page: the largest zoom that fits, found by halving (zoom reflows text, so
  // one ratio overshoots), never below MIN_LETTER_ZOOM; past that the page scrolls. The page is the
  // reference size and the reply lives in a sheet outside it, so this depends on the letter alone:
  // never on the screen, never on the reply.
  useEffect(() => {
    const el = pageRef.current
    const host = el?.parentElement
    if (!el || !host) return
    const style = el.style as CSSStyleDeclaration & { zoom: string }
    const fit = () => {
      const fits = (z: number) => { style.zoom = String(z); return el.scrollHeight * z <= host.clientHeight + 1 }
      if (fits(1)) return
      let lo = MIN_LETTER_ZOOM, hi = 1
      if (!fits(lo)) return
      for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid }
      style.zoom = String(lo)
    }
    fit()
    document.fonts?.ready?.then(fit).catch(() => {})
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    ro?.observe(host)
    return () => ro?.disconnect()
  }, [paras])

  const toggle = () => {
    const a = audio.current
    if (!a) return
    if (playing) { a.pause(); a.currentTime = 0; setPlaying(false); setNow(0); return }
    heard.current = false
    follow(true)
    void a.play()?.catch?.(() => setPlaying(false))
    setPlaying(true)
  }
  const reply = () => {
    // The voice stops first, so the reader's microphone never records the sender's recording.
    if (playing) { audio.current?.pause(); setPlaying(false) }
    p.onReply?.(audio.current?.currentTime ?? 0)
  }

  return (
    <div ref={pageRef} className="ve-page" data-block={p.blockId}>
      <div className="ve-frame" aria-hidden data-nospeak><i /><i /><i /><i /></div>
      {p.names === false ? null : (
        <div className="ve-names" data-nospeak>
          <p><span>To:</span> <b>{p.to}</b></p>
          <p><span>From:</span> <b>{p.from}</b></p>
        </div>
      )}
      {p.audio || p.reply ? (
        <div className="ve-controls" data-nospeak>
          {p.audio ? (
            <button type="button" className="ve-btn ve-listen" onClick={toggle} aria-pressed={playing}>
              {playing ? <><StopIcon /> Stop listening</> : <><PlayIcon /> Listen to the letter</>}
            </button>
          ) : null}
          {p.reply ? <button type="button" className="ve-btn ve-reply" onClick={reply} data-voice-reply><MicIcon /> Reply with your voice</button> : null}
        </div>
      ) : null}
      <blockquote className={`ve-script${playing && words.length ? ' ve-following' : ''}`} data-voice-ecard-letter style={{ fontSize: REF_LETTER_FONT }}>
        {p.greeting ? <p className="ve-para" data-letter-greeting>{p.greeting}</p> : null}
        {paras.map((para, i) => (
          <p key={i} className="ve-para">
            {para.map((line, l) => [l > 0 ? <br key={`br-${l}`} data-letter-break /> : null, ...line.map(({ word, index }) => {
              const s = words.length ? wordState(index, at, playing) : null
              return (
                <span key={index} ref={index === at.lit ? litRef : undefined} className={`ve-word${s ? ` ve-${s}` : ''}`} data-word={index}>
                  {word}{' '}
                </span>
              )
            })])}
          </p>
        ))}
      </blockquote>
      {playing && !following ? (
        <div className="ve-follow-dock" data-nospeak>
          <button type="button" className="ve-btn ve-follow" data-follow-voice onClick={backToVoice}>Back to the voice</button>
        </div>
      ) : null}
      <div className="ve-foot" data-nospeak>
        <span>{p.dateLine ?? ''}</span>
        {p.mark ? <a href="https://supersuit.co" target="_blank" rel="noopener">Made with Supersuit</a> : null}
      </div>
      {p.audio ? (
        <audio ref={audio} src={p.audio} preload="metadata" data-artifact-media={p.media}
          onEnded={() => {
            setPlaying(false)
            p.onVoiceEnded?.()
            // A recording with no timings counts as heard when it ends.
            if (!heard.current && !words.length && p.media) { heard.current = true; window.dispatchEvent(new CustomEvent(LISTENED, { detail: { media: p.media } })) }
          }} />
      ) : null}
    </div>
  )
}
