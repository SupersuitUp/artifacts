'use client'
// Comments on any part of a page, Figma style. Select text and a "Comment" chip appears; hold and
// drag on something that is not text (an image, a diagram, a video, an empty block) and a box
// draws. Everywhere else the browser's own selection runs untouched, gaps between paragraphs
// included, so copying and highlighting work as on any page. Either opens the card (comment-card.tsx), which says before anything is typed whether
// the owner will ever read it.
//
// Two kinds, kept apart all the way down:
//   SHARED   the `comments` slot on the state API; filled pins in the page's accent.
//   PERSONAL the reader's own notes: /personal when signed in, else this device only
//            (device-notes.ts); hollow pins marked "only you". Never on the state API.
//
// Pins sit in the margin beside a quote, or on the box drawn. A comment whose quote or block is gone
// from this version is listed under "Comments on earlier versions" after the article, with its
// quote, the way the notes widget sets aside notes on a renamed heading. Replies are one level
// deep and only on shared comments. Everything drawn here is data-nospeak and data-comment-ui, so
// the read-aloud never reads it and the text index never counts it.
//
// A link to `#comment-<entryId>` (what the publisher's notification carries) lands on the comment:
// on load and on every hashchange the pin is scrolled into view and its thread opened; a reply's
// id opens its parent's thread; a comment on an earlier version is scrolled to and highlighted.
//
// Every shared comment and reply carries a reaction row (comment-reactions.tsx): the emoji already
// given with their counts, and for a reader who may comment, React for the six quick picks or any
// emoji. A personal note has none.
//
// A RESOLVED thread (0.33.0: the owner, an admin or the publisher marked it done) draws a muted
// check pin with no box, so the page reads clean, and opens collapsed to one line, "Resolved: <note>",
// with the comment and its replies a tap away. The Comments count is open threads only. The owner
// and admins get Resolve and Reopen in every shared thread.
//
// Rendered empty on the server and on the first client render so the markup always hydrates; the
// overlay is portalled onto document.body so its coordinates are page coordinates.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { NOTE_AT, PINS_SET, SEEK_TO, announcePins, signInBack } from './page-bridge.js'
import { MAX_QUOTE_CHARS, momentLabel, textAnchorFrom, type Anchor } from '../artifacts/anchor.js'
import { COMMENTS_SLOT, MAX_COMMENT_NAME_CHARS, MAX_RESOLVE_NOTE_CHARS, resolutionOf, type CommentResolution, type CommentValue, type CommentsMode } from '../artifacts/comments.js'
import type { PersonalNote } from '../artifacts/personal-store.js'
import { CommentCard, recallName, rememberName, type SavedMemo } from './comment-card.js'
import { AudioPlay, hostVoice, newMemoId, type VoiceHost } from './voice-recorder.js'
import { deviceAudio as defaultDeviceAudio, isDeviceAudio, type DeviceAudio } from './device-audio.js'
import { audioExtFor } from '../artifacts/audio.js'
import { themeVarsAround } from './theme-vars.js'
import { NO_ZOOM_FONT } from './no-zoom.js'
import { frameWords } from '../artifacts/frame-words.js'
import { addDeviceNote, deviceNotes, removeDeviceNote, replaceDeviceNote } from './device-notes.js'
import { boxOf, headingAt, indexText, offsetAt, placeAnchor, regionFrom } from './comment-place.js'
import { CommentReactions } from './comment-reactions.js'
import { isSingleEmoji, type ReactionCount } from '../artifacts/reactions.js'

type Item = { id: string; kind: 'shared' | 'personal'; where: 'server' | 'device'; value: CommentValue; name: string; mine: boolean; at: string; audioUrl?: string; reactions?: ReactionCount[] }
type Draft = { anchor: Anchor; x: number; y: number; quote?: string }
type RawRow = { id?: unknown; name?: unknown; value?: unknown; at?: unknown; mine?: unknown; audioUrl?: unknown; reactions?: unknown }
/** The counts a row carries, read tolerantly: anything that is not one emoji with a count is dropped. */
const countsOf = (raw: unknown): ReactionCount[] => (Array.isArray(raw) ? raw : [])
  .filter((r): r is ReactionCount => !!r && typeof r === 'object' && isSingleEmoji((r as ReactionCount).emoji) && Number.isInteger((r as ReactionCount).count) && (r as ReactionCount).count > 0)
  .map((r) => ({ emoji: r.emoji, count: r.count, mine: r.mine === true }))

const isValue = (v: unknown): v is CommentValue =>
  !!v && typeof v === 'object' && typeof (v as CommentValue).body === 'string' && !!(v as CommentValue).anchor && typeof (v as CommentValue).anchor === 'object'
const LONG_PRESS_MS = 400
const HASH = /^#comment-([A-Za-z0-9_-]{1,128})$/

/** The entry id a `#comment-<id>` hash names, or null. */
const commentHashId = (hash: string): string | null => HASH.exec(hash)?.[1] ?? null
/** What the reader is told when a recording did not upload but nothing was lost. */
export const STRANDED_KEPT = 'Your comment is saved. The recording did not upload, so it is kept on this device as a note only you see.'
export const STRANDED_ALONE = 'The recording did not upload, so it is kept on this device as a note only you see.'
export const STRANDED_LOST = 'Your comment is saved. The recording did not upload, and this browser would not keep it.'
/** The line a resolved thread collapses to. */
export const resolvedLine = (r: CommentResolution) => (r.note ? `Resolved: ${r.note}` : 'Resolved')
/** The "At 0:14" line for a time anchor: its label, and a way to move the recording there. */
const momentOf = (a: Anchor) => a.kind === 'time'
  ? { label: momentLabel(a.at), onSeek: () => window.dispatchEvent(new CustomEvent(SEEK_TO, { detail: { block: a.block, at: a.at } })) }
  : undefined
const resolvedOf = (item: Item) => (item.kind === 'shared' ? resolutionOf(item.value) : null)
const DRAG_PX = 8
/** Where a drag never starts a box: controls, and anything that is somebody's words. */
const NOT_FOR_BOXES = 'a, button, input, textarea, select, audio, video[controls], summary, label, [data-comment-ui], [data-note-toggle], [data-heading-notes], [data-artifact-notes], .artifact-defined-term, .artifact-word'

/** What a box may start on: things a native selection cannot highlight. */
const BOX_TARGETS = 'img, svg, canvas, picture, video, iframe, hr, [data-boxable]'

/**
 * Whether a press here starts a comment box rather than the browser's own selection. Only on
 * content with no text to select: a press in the gap between paragraphs, in a line's empty end,
 * or anywhere in a text block is the start of a normal highlight, and a box there stole it
 * (the operator, 2026-10-15: "it should also just allow people to do normal copying functionality").
 */
export function startsBox(el: Element): boolean {
  if (el.closest(NOT_FOR_BOXES) || el.closest('figcaption')) return false
  if (el.closest(BOX_TARGETS)) return true
  const block = el.closest<HTMLElement>('[data-block]')
  return !!block && !block.textContent?.trim()
}

function sharedFrom(body: unknown): Item[] {
  const slot = (body as { slots?: Record<string, { shared?: RawRow[]; mine?: RawRow[] }> })?.slots?.[COMMENTS_SLOT]
  if (!slot) return []
  const rows = new Map<string, RawRow>()
  for (const r of Array.isArray(slot.mine) ? slot.mine : []) rows.set(String(r.id), { ...r, mine: true })
  for (const r of Array.isArray(slot.shared) ? slot.shared : []) rows.set(String(r.id), r)
  const out: Item[] = []
  for (const r of rows.values()) {
    if (!isValue(r.value)) continue
    out.push({
      id: String(r.id), kind: 'shared', where: 'server', value: r.value, name: r.mine === true ? 'You' : typeof r.name === 'string' ? r.name : 'a reader', mine: r.mine === true, at: String(r.at ?? ''),
      ...(typeof r.audioUrl === 'string' ? { audioUrl: r.audioUrl } : {}),
      reactions: countsOf(r.reactions),
    })
  }
  return out.sort((a, b) => a.at.localeCompare(b.at))
}
const personalFrom = (notes: (PersonalNote & { audioUrl?: unknown })[], where: Item['where']): Item[] =>
  notes.filter((n) => isValue(n.value)).map((n) => ({
    id: n.id, kind: 'personal', where, value: n.value as CommentValue, name: 'You', mine: true, at: n.at,
    ...(typeof n.audioUrl === 'string' ? { audioUrl: n.audioUrl } : {}),
  }))

/** A finger rather than a mouse: the comment button then goes where the OS menu is not. */
export function onTouch(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
}

export function CommentLayer({
  artifactId, rootId, ownerName, comments, canShare, signedIn, isOwner, version, accent, ground, signIn, voice, audioStore, closesAt = null, requireName = false, knownName = null, lang,
}: {
  artifactId: string
  /** The element holding the page's prose, the same root the read-aloud lights. */
  rootId: string
  ownerName: string
  comments: CommentsMode
  /** This reader may leave shared comments here (comments: is on, and they are signed in where it asks). */
  canShare: boolean
  signedIn: boolean
  isOwner: boolean
  /** The version being read, stored on every comment left on it. */
  version: number
  accent: string
  ground: string
  signIn?: string | null
  /** The page's voice routes; defaults to this page's own. Tests pass a stub. */
  voice?: VoiceHost
  /** Where an anonymous reader's recordings live; defaults to this browser's IndexedDB. */
  audioStore?: DeviceAudio
  /** When this reader's feedback window closes (an ISO time), or null. Past it, a note is personal. */
  closesAt?: string | null
  /** A shared comment needs a first name (`comment_name: required`, on an open link). */
  requireName?: boolean
  /** Who the reader is, on a named link of a `comment_name: required` page: the card does not ask. */
  knownName?: string | null
  /** The page's `lang:`: the comment button's words follow it. */
  lang?: string
}) {
  const words = frameWords(lang)
  const host = useMemo(() => voice ?? hostVoice(artifactId), [voice, artifactId])
  const audioDb = useMemo(() => audioStore ?? defaultDeviceAudio, [audioStore])
  const stateUrl = `/api/artifacts/${artifactId}/state`
  const resolveUrl = `/api/artifacts/${artifactId}/resolve`
  const personalUrl = `/api/artifacts/${artifactId}/personal`
  const [mounted, setMounted] = useState(false)
  const [shared, setShared] = useState<Item[]>([])
  // Whether the shared comments have arrived, so a link to one this reader cannot see can say so.
  const [loaded, setLoaded] = useState(false)
  const [missing, setMissing] = useState(false)
  /** A line the reader is told once something saved differently than they asked (a recording kept on the device). */
  const [notice, setNotice] = useState<string | null>(null)
  const [serverNotes, setServerNotes] = useState<Item[]>([])
  const [device, setDevice] = useState<Item[]>([])
  const [onServer, setOnServer] = useState(signedIn)
  const [showPins, setShowPins] = useState(true)
  const [panel, setPanel] = useState(false)
  const [chip, setChip] = useState<Draft | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [thread, setThread] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [tick, setTick] = useState(0)
  const [theme, setTheme] = useState<Record<string, string>>({})
  /** The comment the address names, until it has been found and shown. */
  const [target, setTarget] = useState<string | null>(null)
  const [highlight, setHighlight] = useState<string | null>(null)
  /** A selector to scroll into view once the render that draws it has committed. */
  const [scrollTo, setScrollTo] = useState<string | null>(null)
  /** A resolved thread the address named, opened expanded rather than collapsed. */
  const [expanded, setExpanded] = useState<string | null>(null)
  // The window is checked on mount and again the moment it passes, so a page left open stops
  // offering to share without a reload. A time that cannot be read is closed.
  const [closed, setClosed] = useState(false)
  useEffect(() => {
    if (!closesAt) { setClosed(false); return }
    const ms = Date.parse(closesAt) - Date.now()
    if (!(ms > 0)) { setClosed(true); return }
    setClosed(false)
    // setTimeout cannot wait longer than about 24 days: past that, wake early and look at the clock again.
    let t: ReturnType<typeof setTimeout>
    const arm = () => {
      const left = Date.parse(closesAt) - Date.now()
      if (!(left > 0)) { setClosed(true); return }
      t = setTimeout(arm, Math.min(left, 2_147_000_000))
    }
    t = setTimeout(arm, Math.min(ms, 2_147_000_000))
    return () => clearTimeout(t)
  }, [closesAt])
  const share = canShare && !closed
  /** Scroll to where a publisher reply is pinned (the passage that changed) and select it. */
  const jump = (i: Item) => {
    const root = document.getElementById(rootId)
    if (!root) return
    const at = placeAnchor(root, indexText(root), i.value.anchor)
    if (!at) return
    window.scrollTo({ top: Math.max(0, boxOf(at).top - 120), behavior: 'smooth' })
    if (at.kind === 'text') { const sel = document.getSelection(); sel?.removeAllRanges(); sel?.addRange(at.range) }
  }

  const call = useCallback(async (url: string, init?: RequestInit) => {
    try {
      const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init })
      return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> }
    } catch {
      return { status: 0, body: { error: 'that did not reach the page; try again' } as Record<string, unknown> }
    }
  }, [])
  const refreshDevice = useCallback(() => setDevice(personalFrom(deviceNotes(artifactId), 'device')), [artifactId])

  // The theme the overlay carries, re-read when a `system` page flips between light and dark.
  useEffect(() => {
    const read = () => setTheme(themeVarsAround(document.getElementById(rootId)))
    read()
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null
    mq?.addEventListener?.('change', read)
    return () => mq?.removeEventListener?.('change', read)
  }, [rootId])

  useEffect(() => {
    setMounted(true)
    refreshDevice()
    let live = true
    if (comments !== 'off') {
      void call(stateUrl).then((r) => { if (!live) return; if (r.status === 200) setShared(sharedFrom(r.body)); setLoaded(true) })
    } else setLoaded(true)
    if (signedIn) {
      void (async () => {
        const r = await call(personalUrl)
        if (!live) return
        if (r.status !== 200) { setOnServer(false); return }
        let notes = (r.body.notes as PersonalNote[]) ?? []
        // Notes kept on this device before signing in move to the account, then leave the device.
        // A recording kept on the device goes up to the account first, then the note names it there.
        for (const n of deviceNotes(artifactId)) {
          const value = { ...n.value }
          const key = isDeviceAudio(value.audio) ? value.audio : null
          if (key) {
            const blob = await audioDb.get(key)
            const path = blob ? await host.upload({ blob, mime: blob.type }, 'personal') : null
            if (blob && !path) break
            if (path) value.audio = path
            else {
              // The recording is gone from this device: keep the words, or nothing is left to keep.
              delete value.audio
              delete value.transcript
              if (!value.body.trim()) { removeDeviceNote(artifactId, n.id); continue }
            }
          }
          const m = await call(personalUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value }) })
          if (m.status !== 200) break
          notes = (m.body.notes as PersonalNote[]) ?? notes
          removeDeviceNote(artifactId, n.id)
          if (key) await audioDb.remove(key)
        }
        if (!live) return
        setServerNotes(personalFrom(notes, 'server'))
        refreshDevice()
      })()
    }
    const relayout = () => setTick((t) => t + 1)
    window.addEventListener('resize', relayout)
    const root = document.getElementById(rootId)
    const ro = typeof ResizeObserver !== 'undefined' && root ? new ResizeObserver(relayout) : null
    if (ro && root) ro.observe(root)
    return () => { live = false; window.removeEventListener('resize', relayout); ro?.disconnect() }
  }, [artifactId, comments, signedIn, stateUrl, personalUrl, rootId, call, refreshDevice, host, audioDb])

  // Escape closes the top card: the comment being written, else the open thread, else the panel.
  // Writing a comment is a draft nobody has saved, so Escape is its Cancel.
  useEffect(() => {
    if (!draft && !thread && !panel) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      if (draft) setDraft(null)
      else if (thread) { setThread(null); setExpanded(null) }
      else setPanel(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [draft, thread, panel])

  // Text selection inside the page shows the Comment chip.
  useEffect(() => {
    const root = document.getElementById(rootId)
    if (!root) return
    const check = () => {
      const sel = document.getSelection()
      if (!sel || sel.isCollapsed || !sel.rangeCount) return setChip(null)
      const r = sel.getRangeAt(0)
      const common = r.commonAncestorContainer
      if (!root.contains(common) || (common instanceof Element ? common : common.parentElement)?.closest('[data-comment-ui]')) return setChip(null)
      const idx = indexText(root)
      let s = offsetAt(idx, r.startContainer, r.startOffset)
      let e = offsetAt(idx, r.endContainer, r.endOffset)
      if (s === null || e === null) return setChip(null)
      while (s < e && /\s/.test(idx.text[s])) s++
      while (e > s && /\s/.test(idx.text[e - 1])) e--
      if (e <= s) return setChip(null)
      e = Math.min(e, s + MAX_QUOTE_CHARS)
      const anchor = textAnchorFrom(idx.text, s, e, headingAt(root, idx, s))
      const rect = typeof r.getBoundingClientRect === 'function' ? r.getBoundingClientRect() : null
      setChip({ anchor, quote: anchor.quote, x: (rect?.right ?? 0) + window.scrollX, y: (rect?.bottom ?? 0) + window.scrollY + 6 })
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    // Phones adjust a selection with handles and fire no mouseup; settle on selectionchange instead.
    const settle = () => { clearTimeout(timer); timer = setTimeout(check, 350) }
    root.addEventListener('mouseup', check)
    root.addEventListener('keyup', check)
    document.addEventListener('selectionchange', settle)
    return () => { clearTimeout(timer); root.removeEventListener('mouseup', check); root.removeEventListener('keyup', check); document.removeEventListener('selectionchange', settle) }
  }, [rootId])

  // Hold and drag on content with no text (startsBox) draws a box. A mouse starts after 8px of travel;
  // a finger after a 400 ms long-press, so an ordinary swipe still scrolls.
  const dragRef = useRef<{ x: number; y: number; armed: boolean; drawing: boolean; timer?: ReturnType<typeof setTimeout> } | null>(null)
  useEffect(() => {
    const root = document.getElementById(rootId)
    if (!root) return
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !(e.target instanceof Element) || !startsBox(e.target)) return
      const d: NonNullable<typeof dragRef.current> = { x: e.clientX, y: e.clientY, armed: e.pointerType !== 'touch', drawing: false }
      if (e.pointerType === 'touch') d.timer = setTimeout(() => { d.armed = true; navigator.vibrate?.(10) }, LONG_PRESS_MS)
      else e.preventDefault()
      dragRef.current = d
    }
    const move = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const far = Math.hypot(e.clientX - d.x, e.clientY - d.y) > DRAG_PX
      if (!d.armed) { if (far) { clearTimeout(d.timer); dragRef.current = null } return }
      if (!d.drawing && !far) return
      d.drawing = true
      setDrag({ x1: d.x, y1: d.y, x2: e.clientX, y2: e.clientY })
    }
    const up = (e: PointerEvent) => {
      const d = dragRef.current
      dragRef.current = null
      if (!d) return
      clearTimeout(d.timer)
      setDrag(null)
      if (!d.drawing) return
      const box = { left: Math.min(d.x, e.clientX), right: Math.max(d.x, e.clientX), top: Math.min(d.y, e.clientY), bottom: Math.max(d.y, e.clientY) }
      // The box belongs to the block it covers most, so a drag across a gap still lands somewhere.
      let best: { el: HTMLElement; area: number } | null = null
      for (const el of root.querySelectorAll<HTMLElement>('[data-block]')) {
        const b = el.getBoundingClientRect()
        const area = Math.max(0, Math.min(box.right, b.right) - Math.max(box.left, b.left)) * Math.max(0, Math.min(box.bottom, b.bottom) - Math.max(box.top, b.top))
        if (area > 0 && (!best || area > best.area)) best = { el, area }
      }
      if (!best) return
      const anchor = regionFrom(best.el.getBoundingClientRect(), { x: d.x, y: d.y }, { x: e.clientX, y: e.clientY }, best.el.dataset.block!)
      if (anchor) { setChip(null); setDraft({ anchor, x: box.right + window.scrollX, y: box.bottom + window.scrollY + 6 }) }
    }
    // While a finger is drawing, the page must not scroll under it.
    const touchmove = (e: TouchEvent) => { if (dragRef.current?.armed) e.preventDefault() }
    const noImageDrag = (e: DragEvent) => { if (dragRef.current) e.preventDefault() }
    root.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    root.addEventListener('touchmove', touchmove, { passive: false })
    root.addEventListener('dragstart', noImageDrag)
    return () => {
      root.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      root.removeEventListener('touchmove', touchmove)
      root.removeEventListener('dragstart', noImageDrag)
    }
  }, [rootId])

  // The address names a comment: on load, and every time the hash changes while the page is open.
  useEffect(() => {
    const read = () => { const id = commentHashId(window.location.hash); if (id) setTarget(id) }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])

  const items = useMemo(() => [...shared, ...serverNotes, ...device], [shared, serverNotes, device])
  const tops = useMemo(() => items.filter((i) => !i.value.parent || !items.some((p) => p.id === i.value.parent)), [items])

  // Where each top-level comment sits on this version, or that it is on an earlier one.
  const layout = useMemo(() => {
    const placed: { item: Item; left: number; top: number; box?: { left: number; top: number; width: number; height: number } }[] = []
    const earlier: Item[] = []
    if (!mounted) return { placed, earlier }
    const root = document.getElementById(rootId)
    if (!root) return { placed, earlier: tops }
    const idx = indexText(root)
    const col = (root.querySelector('article') ?? root).getBoundingClientRect()
    const margin = Math.min(col.right + window.scrollX + 8, window.scrollX + (window.innerWidth || col.right + 40) - 32)
    for (const item of tops) {
      const at = item.value.parent ? null : placeAnchor(root, idx, item.value.anchor)
      if (!at) { earlier.push(item); continue }
      const b = boxOf(at)
      if (at.kind === 'text') placed.push({ item, left: margin, top: b.top })
      else placed.push({ item, left: b.left + b.width - 12, top: b.top - 12, box: b })
    }
    // Pins on the same line stack instead of hiding one another.
    placed.sort((a, b) => a.top - b.top || a.left - b.left)
    for (let i = 1; i < placed.length; i++) {
      const p = placed[i - 1]
      if (Math.abs(placed[i].left - p.left) < 20 && placed[i].top - p.top < 26) placed[i].top = p.top + 26
    }
    return { placed, earlier }
    // `tick` re-measures after a resize.
  }, [mounted, rootId, tops, tick]) // eslint-disable-line react-hooks/exhaustive-deps

  // The page menu's Show / Hide comments drives the same switch as the panel's toggle, and hears
  // back whichever one moved it, so the two never disagree.
  useEffect(() => {
    const onSet = (e: Event) => setShowPins((e as CustomEvent<boolean>).detail === true)
    window.addEventListener(PINS_SET, onSet)
    return () => window.removeEventListener(PINS_SET, onSet)
  }, [])
  useEffect(() => { announcePins(showPins) }, [showPins])

  // A recording's "Note at 0:14" button: the page's recordings show it only while this mark is set.
  useEffect(() => {
    if (!share) return
    document.documentElement.setAttribute('data-comments-on', '')
    return () => document.documentElement.removeAttribute('data-comments-on')
  }, [share])
  useEffect(() => {
    const onNote = (e: Event) => {
      const d = (e as CustomEvent<{ block: string; at: number }>).detail
      const el = document.getElementById(rootId)?.querySelector<HTMLElement>(`[data-block="${d?.block}"]`)
      const box = el?.getBoundingClientRect()
      if (d && box) setDraft({ anchor: { kind: 'time', block: d.block, at: d.at }, x: box.right + window.scrollX, y: box.top + window.scrollY + 48 })
    }
    window.addEventListener(NOTE_AT, onNote)
    return () => window.removeEventListener(NOTE_AT, onNote)
  }, [rootId])

  // Show the comment the address names once it has loaded: a reply is shown in its parent's thread.
  // Held until the comments arrive; an id that is not among them (deleted, or not this reader's to
  // see) says so in a line, rather than leaving the reader wondering why nothing happened.
  useEffect(() => {
    if (!target || !mounted) return
    const item = items.find((i) => i.id === target)
    if (!item) {
      if (loaded) { setMissing(true); setTarget(null) }
      return
    }
    setMissing(false)
    const parent = item.value.parent ? items.find((i) => i.id === item.value.parent) : undefined
    const id = (parent ?? item).id
    setTarget(null)
    if (layout.placed.some((p) => p.item.id === id)) {
      setShowPins(true)
      setHighlight(null)
      setThread(id)
      setExpanded(id)
      setScrollTo(`[data-comment-pin][data-comment-id="${id}"]`)
    } else if (layout.earlier.some((i) => i.id === id)) {
      setThread(null)
      setHighlight(id)
      setScrollTo(`[data-comment-earlier-id="${id}"]`)
    }
  }, [target, mounted, items, layout, loaded])

  // Effects run after the DOM is committed, so the pin or list item drawn for the target is there.
  useEffect(() => {
    if (!scrollTo) return
    document.querySelector(scrollTo)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    setScrollTo(null)
  }, [scrollTo])

  /** The recording's path for where it is being saved: reused when the card already uploaded it
   *  there, uploaded now when the reader switched between Share and Just for me after recording. */
  const memoPath = async (m: SavedMemo, scope: 'comment' | 'personal') =>
    m.uploaded?.scope === scope ? m.uploaded.path : host.upload(m.memo, scope)
  const LOST = 'The recording did not upload, and this browser would not keep it. Discard it and save the text.'
  /** A recording the page would not take, kept as a device note on the same passage instead. A
   *  signed-in reader's device notes go up to their account on the next load (the sign-in move
   *  above), so this is also the retry; a reader who is not signed in keeps it here, playable. */
  const keepOnDevice = async (memo: SavedMemo, anchor: Anchor): Promise<boolean> => {
    const key = `device/${newMemoId()}.${audioExtFor(memo.memo.mime) ?? 'webm'}`
    if (!(await audioDb.put(key, memo.memo.blob))) return false
    addDeviceNote(artifactId, { anchor, body: '', version, audio: key })
    refreshDevice()
    return true
  }

  const saveNew = async (body: string, share: boolean, d: Draft, memo?: SavedMemo, by?: string): Promise<string | null> => {
    const value: CommentValue = { anchor: d.anchor, body, version, ...(memo?.transcript ? { transcript: memo.transcript } : {}), ...(share && by ? { by } : {}) }
    const toDevice = !share && !(signedIn && onServer)
    // A recording that did not upload never holds the words back (the operator, 2026-11-09, iPhone: the
    // bucket refused the PUT and the typed comment could not be saved at all). The words save on
    // their own and the recording is kept on this device, saying so.
    let stranded: SavedMemo | null = null
    if (memo && !toDevice) {
      const path = await memoPath(memo, share ? 'comment' : 'personal')
      if (path) value.audio = path
      else {
        stranded = memo
        delete value.transcript
      }
    }
    if (stranded && !body.trim()) {
      // Nothing but the recording: it becomes a note only this reader sees, on this device.
      if (!(await keepOnDevice(stranded, d.anchor))) return LOST
      setNotice(STRANDED_ALONE)
      document.getSelection()?.removeAllRanges()
      setDraft(null)
      return null
    }
    if (memo && toDevice) {
      // Not signed in: the recording stays in this browser with the note, and never leaves it.
      const key = `device/${newMemoId()}.${audioExtFor(memo.memo.mime) ?? 'webm'}`
      if (!(await audioDb.put(key, memo.memo.blob))) return 'This browser would not keep the recording. Discard it and save the text.'
      value.audio = key
    }
    if (share) {
      const r = await call(stateUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot: COMMENTS_SLOT, op: 'append', value }) })
      if (r.status !== 200) return typeof r.body.error === 'string' ? r.body.error : 'that did not save; try again'
      setShared(sharedFrom(r.body))
    } else if (signedIn && onServer) {
      const r = await call(personalUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value }) })
      if (r.status === 200) setServerNotes(personalFrom((r.body.notes as PersonalNote[]) ?? [], 'server'))
      else if (r.body.device === true) { setOnServer(false); addDeviceNote(artifactId, value); refreshDevice() }
      else return typeof r.body.error === 'string' ? r.body.error : 'that did not save; try again'
    } else {
      addDeviceNote(artifactId, value)
      refreshDevice()
    }
    if (stranded) setNotice((await keepOnDevice(stranded, d.anchor)) ? STRANDED_KEPT : STRANDED_LOST)
    document.getSelection()?.removeAllRanges()
    setDraft(null)
    return null
  }

  const remove = async (item: Item) => {
    if (item.where === 'device') {
      removeDeviceNote(artifactId, item.id)
      if (isDeviceAudio(item.value.audio)) await audioDb.remove(item.value.audio)
      refreshDevice()
    }
    else if (item.kind === 'personal') {
      const r = await call(`${personalUrl}?entry=${encodeURIComponent(item.id)}`, { method: 'DELETE' })
      if (r.status === 200) setServerNotes(personalFrom((r.body.notes as PersonalNote[]) ?? [], 'server'))
    } else {
      const r = await call(stateUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot: COMMENTS_SLOT, op: 'remove', entry: item.id }) })
      if (r.status === 200) setShared(sharedFrom(r.body))
    }
    if (thread === item.id) setThread(null)
  }

  /** A private note, offered to the owner once the page takes comments (supersuit-artifacts#18): the
   *  words post as a shared comment on the same passage, and the note goes only once that is saved.
   *  A note's recording is the reader's own (device or account), so it stays with nobody else. */
  const shareNote = async (item: Item): Promise<string | null> => {
    if (item.kind !== 'personal' || !share || !item.value.body.trim()) return null
    const { resolved: _r, audio: _a, transcript: _t, ...rest } = item.value
    const by = requireName && !knownName && !signedIn ? recallName().trim() : ''
    if (requireName && !knownName && !signedIn && !by) return 'Add your first name in a new comment first, then share this note.'
    const value: CommentValue = { ...rest, version, ...(by ? { by } : {}) }
    const r = await call(stateUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot: COMMENTS_SLOT, op: 'append', value }) })
    if (r.status !== 200) return typeof r.body.error === 'string' ? r.body.error : 'that did not share; try again'
    setShared(sharedFrom(r.body))
    await remove(item)
    return null
  }

  const edit = async (item: Item, body: string): Promise<string | null> => {
    // `resolved` is the owner's to set, and the server keeps it through an edit; sending it back is refused.
    const { resolved: _resolved, ...rest } = item.value
    const value = { ...rest, body }
    if (item.where === 'device') { replaceDeviceNote(artifactId, item.id, value); refreshDevice(); return null }
    const r = item.kind === 'personal'
      ? await call(personalUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ entry: item.id, value }) })
      : await call(stateUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot: COMMENTS_SLOT, op: 'replace', entry: item.id, value }) })
    if (r.status !== 200) return typeof r.body.error === 'string' ? r.body.error : 'that did not save; try again'
    if (item.kind === 'personal') setServerNotes(personalFrom((r.body.notes as PersonalNote[]) ?? [], 'server'))
    else setShared(sharedFrom(r.body))
    return null
  }

  const reply = async (parent: Item, body: string, by?: string): Promise<string | null> => {
    const value: CommentValue = { anchor: parent.value.anchor, body, version, parent: parent.id, ...(requireName && !knownName && by ? { by } : {}) }
    if (requireName && !knownName && by) rememberName(by)
    const r = await call(stateUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot: COMMENTS_SLOT, op: 'append', value }) })
    if (r.status !== 200) return typeof r.body.error === 'string' ? r.body.error : 'that did not save; try again'
    setShared(sharedFrom(r.body))
    return null
  }

  const react = async (item: Item, emoji: string, on: boolean): Promise<string | null> => {
    const r = await call(stateUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot: COMMENTS_SLOT, op: 'react', entry: item.id, value: { emoji, on } }) })
    if (r.status !== 200) return typeof r.body.error === 'string' ? r.body.error : 'That reaction did not save. Try again.'
    setShared(sharedFrom(r.body))
    return null
  }

  const resolveThread = async (item: Item, resolved: boolean, note?: string): Promise<string | null> => {
    const r = await call(resolveUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ entry: item.id, resolved, ...(note ? { note } : {}) }) })
    if (r.status !== 200) return typeof r.body.error === 'string' ? r.body.error : 'that did not save; try again'
    const s = await call(stateUrl)
    if (s.status === 200) setShared(sharedFrom(s.body))
    return null
  }

  const open = layout.placed.find((p) => p.item.id === thread)
  const openItem = open?.item ?? layout.earlier.find((i) => i.id === thread)
  const count = tops.filter((i) => !resolvedOf(i)).length
  const inPageOrder = [...layout.placed.map((p) => p.item).filter((i) => tops.includes(i)), ...layout.earlier.filter((i) => tops.includes(i))]
  const panelList = [...inPageOrder.filter((i) => !resolvedOf(i)), ...inPageOrder.filter((i) => resolvedOf(i))]
  const overlay: ReactNode = mounted ? (
    <div data-comment-ui data-nospeak className="font-sans" style={theme as CSSProperties}>
      {missing ? (
        <div data-comment-missing role="status"
          className="fixed inset-x-3 top-3 z-50 mx-auto max-w-sm rounded-xl border border-[color:var(--a-line-strong)] bg-[color:var(--a-surface)] p-4 font-sans text-sm leading-snug text-[color:var(--a-strong)] shadow-xl">
          <div className="flex items-start gap-3">
            <p className="m-0 flex-1">That comment can't be shown to you. Comments on this page are visible to its owner and admins.</p>
            <button type="button" aria-label="Close" onClick={() => setMissing(false)} className="-mr-1 -mt-1 px-1 text-lg leading-none opacity-60">×</button>
          </div>
          {!signedIn && signIn ? (
            <a data-comment-missing-sign-in href={signInBack(signIn)} className="mt-3 inline-block rounded-full px-4 py-1.5 font-medium no-underline"
              style={{ background: accent, color: 'var(--a-on-accent, #111)' }}>Sign in</a>
          ) : null}
        </div>
      ) : null}
      {notice ? (
        <div data-comment-notice role="status"
          className="fixed inset-x-3 top-3 z-50 mx-auto max-w-sm rounded-xl border border-[color:var(--a-line-strong)] bg-[color:var(--a-surface)] p-4 font-sans text-sm leading-snug text-[color:var(--a-strong)] shadow-xl">
          <div className="flex items-start gap-3">
            <p className="m-0 flex-1">{notice}</p>
            <button type="button" aria-label="Close" onClick={() => setNotice(null)} className="-mr-1 -mt-1 px-1 text-lg leading-none opacity-60">×</button>
          </div>
        </div>
      ) : null}
      {showPins ? layout.placed.map(({ item, left, top, box }) => (
        <div key={item.id}>
          {box && !resolvedOf(item) ? (
            <div data-comment-box={item.id} aria-hidden className="pointer-events-none absolute z-30 rounded-md border-2"
              style={{ left: box.left, top: box.top, width: box.width, height: box.height, borderColor: accent, borderStyle: item.kind === 'personal' ? 'dashed' : 'solid', opacity: thread === item.id ? 1 : 0.55 }} />
          ) : null}
          <Pin item={item} left={left} top={top} accent={accent} ground={ground} onOpen={() => setThread(thread === item.id ? null : item.id)} />
        </div>
      )) : null}
      {chip && !draft ? (
        // On a phone the button sits at the TOP of the screen, never beside the selection: that is
        // where iOS draws its own Copy / Look Up menu, and the two fought for the same tap (the operator,
        // 2026-09-29: "I keep trying to fight with the Apple pop-up"). A mouse keeps it by the text.
        <button type="button" data-comment-chip data-comment-chip-at={onTouch() ? 'top' : 'selection'}
          className={onTouch() ? 'fixed left-1/2 z-50 -translate-x-1/2 rounded-full px-5 py-2 text-sm font-medium shadow-lg' : 'absolute z-50 -translate-x-full rounded-full px-3 py-1 text-xs font-medium shadow-lg'}
          style={onTouch() ? { top: 'calc(env(safe-area-inset-top, 0px) + 12px)', background: accent, color: 'var(--a-on-accent, #111)' } : { left: chip.x, top: chip.y, background: accent, color: 'var(--a-on-accent, #111)' }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { setDraft(chip); setChip(null) }}>
          Comment
        </button>
      ) : null}
      {draft ? (
        <Floating x={draft.x} y={draft.y}>
          <CommentCard ownerName={ownerName} mode={comments} canShare={share} closed={closed} requireName={requireName} knownName={knownName} signedIn={signedIn && onServer} quote={draft.quote} accent={accent} signIn={signIn}
            voice={host} moment={momentOf(draft.anchor)} onSave={(body, share, memo, by) => saveNew(body, share, draft, memo, by)} onCancel={() => setDraft(null)} />
        </Floating>
      ) : null}
      {openItem && open ? (
        <Floating x={open.left + 28} y={open.top}>
          <Thread key={openItem.id} item={openItem} replies={items.filter((i) => i.value.parent === openItem.id)} canReply={openItem.kind === 'shared' && share} onShareNote={share && openItem.kind === 'personal' && openItem.value.body.trim() ? shareNote : undefined} awaiting={closesAt != null} askName={requireName && !knownName} onJump={jump}
            canResolve={openItem.kind === 'shared' && isOwner} startExpanded={expanded === openItem.id}
            accent={accent} audioDb={audioDb} onClose={() => { setThread(null); setExpanded(null) }} onRemove={remove} onEdit={edit} onReply={reply} onResolve={resolveThread} onReact={share ? react : undefined} />
        </Floating>
      ) : null}
      {drag ? (
        <div aria-hidden className="pointer-events-none fixed z-40 rounded-md border-2 border-dashed"
          style={{ left: Math.min(drag.x1, drag.x2), top: Math.min(drag.y1, drag.y2), width: Math.abs(drag.x2 - drag.x1), height: Math.abs(drag.y2 - drag.y1), borderColor: accent, background: `color-mix(in srgb, ${accent} 12%, transparent)` }} />
      ) : null}
      <div className="fixed right-4 z-40 flex flex-col items-end gap-2" style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 5.5rem)' }}>
        {panel ? (
          <div data-comment-panel className="flex max-h-[min(70vh,32rem)] w-80 max-w-[calc(100vw-2rem)] flex-col rounded-xl border border-[color:var(--a-line-strong)] bg-[color:var(--a-surface)] p-3 text-xs text-[color:var(--a-strong)] shadow-xl">
            {/* Every comment, in page order, open ones first. The button says how many there are, so
                pressing it shows them; a tap scrolls to the comment and opens its thread (the operator,
                2026-10-15: "I have to like scroll somewhere in the page to find the comment"). */}
            {panelList.length ? (
              <ul data-comment-list className="-mx-1 mb-2 min-h-0 flex-1 list-none overflow-y-auto p-0">
                {panelList.map((item) => (
                  <li key={item.id} className="m-0">
                    <button type="button" data-comment-list-item={item.id} onClick={() => { setPanel(false); setTarget(item.id) }}
                      className="w-full rounded-lg px-2 py-2 text-left hover:bg-[color:var(--a-line)]"
                      style={resolvedOf(item) ? { opacity: 0.6 } : undefined}>
                      <span className="block truncate text-[12px] italic opacity-70">
                        {resolvedOf(item) ? '✓ ' : ''}{item.value.anchor.kind === 'text' ? `“${item.value.anchor.quote}”` : item.value.anchor.kind === 'time' ? `At ${momentLabel(item.value.anchor.at)}` : 'A box on the page'}
                      </span>
                      <span className="line-clamp-2 block text-[14px] leading-snug">{item.value.body}</span>
                      <span className="block text-[11px] opacity-60">{item.kind === 'personal' ? 'only you' : item.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="opacity-80">Select any text, or hold and drag a box over an image, to leave a comment.</p>
            {isOwner ? <p data-comment-owner className="mt-1 opacity-80">This is your page: you see every comment, with the name of who left it.</p> : null}
            <button type="button" data-comment-pins-toggle className="mt-2 underline" onClick={() => setShowPins((v) => !v)}>
              {showPins ? 'Hide comments' : 'Show comments'}
            </button>
          </div>
        ) : null}
        <button type="button" data-comment-button aria-expanded={panel} onClick={() => setPanel((v) => !v)}
          className="rounded-full border px-3 py-1.5 text-xs font-medium shadow-lg backdrop-blur"
          style={{ borderColor: accent, color: accent, background: `color-mix(in srgb, ${ground} 85%, transparent)` }}>
          {count ? words.comments(count) : words.comment}
        </button>
      </div>
    </div>
  ) : null

  return (
    <>
      {/* What the server decided, drawn identically on both sides so the markup hydrates. */}
      <span hidden data-comment-layer={comments} data-comment-can-share={share ? 'yes' : 'no'} />
      {mounted && layout.earlier.length ? (
        <section data-comments-earlier data-comment-ui data-nospeak className="mx-auto max-w-2xl px-6 pb-16 text-sm">
          <p className="text-[11px] uppercase tracking-[0.2em]" style={{ color: accent }}>Comments on earlier versions</p>
          <ul className="m-0 mt-2 grid list-none gap-3 p-0">
            {layout.earlier.map((item) => (
              <li key={item.id} data-comment-earlier-id={item.id} {...(highlight === item.id ? { 'data-comment-highlight': '' } : {})}
                className="m-0 border-l-2 py-1 pl-3"
                style={{ borderColor: accent, borderStyle: item.kind === 'personal' ? 'dashed' : 'solid', ...(highlight === item.id ? { background: `color-mix(in srgb, ${accent} 14%, transparent)` } : {}) }}>
                {resolvedOf(item) ? <span data-comment-resolved-line className="block text-[13px] font-medium" style={{ color: accent }}>✓ {resolvedLine(resolvedOf(item)!)}</span> : null}
                {item.value.anchor.kind === 'text' ? <span className="block text-[13px] italic opacity-70">“{item.value.anchor.quote}”</span> : <span className="block text-[13px] italic opacity-70">{item.value.anchor.kind === 'time' ? `A note at ${momentLabel(item.value.anchor.at)} on a recording that has changed` : 'A box on part of the page that has changed'}</span>}
                <span className="block whitespace-pre-wrap text-[15px] text-[color:var(--a-strong)]">{item.value.body}</span>
                <span className="block text-xs opacity-60">
                  {item.kind === 'personal' ? 'only you' : item.name}{` · version ${item.value.version}`}
                  {item.mine ? <button type="button" onClick={() => void remove(item)} className="ml-2 underline">delete</button> : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {overlay ? createPortal(overlay, document.body) : null}
    </>
  )
}

function Pin({ item, left, top, accent, ground, onOpen }: { item: Item; left: number; top: number; accent: string; ground: string; onOpen: () => void }) {
  const personal = item.kind === 'personal'
  const resolved = resolvedOf(item)
  return (
    <button type="button" data-comment-pin={item.kind} data-comment-id={item.id} onClick={onOpen}
      {...(resolved ? { 'data-comment-resolved': '' } : {})}
      aria-label={personal ? 'Your personal note (only you)' : resolved ? `${resolvedLine(resolved)}. Comment by ${item.name}` : `Comment by ${item.name}`}
      className="absolute z-30 flex h-6 min-w-6 items-center justify-center gap-1 rounded-full border-2 px-1.5 text-[10px] font-semibold shadow"
      style={{ left, top, borderColor: accent, background: personal || resolved ? ground : accent, color: personal || resolved ? accent : 'var(--a-on-accent, #111)', ...(resolved ? { opacity: 0.45 } : {}) }}>
      {personal ? <span>only you</span> : resolved ? <span aria-hidden>✓</span> : <span aria-hidden>●</span>}
    </button>
  )
}

function Floating({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  // Kept inside the screen on a phone, where the margin a pin sits in may be the screen's edge.
  const width = typeof window === 'undefined' ? 360 : Math.min(360, window.innerWidth - 16)
  const left = typeof window === 'undefined' ? x : Math.max(window.scrollX + 8, Math.min(x, window.scrollX + window.innerWidth - width - 8))
  return <div className="absolute z-50" style={{ left, top: y }}>{children}</div>
}

function Thread({ item, replies, canReply, onShareNote, awaiting = false, askName = false, onJump, canResolve = false, startExpanded = false, accent, audioDb, onClose, onRemove, onEdit, onReply, onResolve, onReact }: {
  item: Item; replies: Item[]; canReply: boolean; awaiting?: boolean; askName?: boolean; onJump?: (i: Item) => void; canResolve?: boolean; startExpanded?: boolean; accent: string; audioDb: DeviceAudio
  /** Set when this reader may react (the same people who may comment). */
  onReact?: (i: Item, emoji: string, on: boolean) => Promise<string | null>
  onClose: () => void; onRemove: (i: Item) => Promise<void>; onEdit: (i: Item, body: string) => Promise<string | null>; onReply: (i: Item, body: string, by?: string) => Promise<string | null>
  onResolve?: (i: Item, resolved: boolean, note?: string) => Promise<string | null>
  /** Set when this private note can become a shared comment: the page takes comments now. */
  onShareNote?: (i: Item) => Promise<string | null>
}) {
  const [replying, setReplying] = useState(false)
  const [resolving, setResolving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showResolved, setShowResolved] = useState(startExpanded)
  const resolved = resolvedOf(item)
  const moment = momentOf(item.value.anchor)
  const shell = 'w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-[color:var(--a-line-strong)] bg-[color:var(--a-surface)] p-3 text-sm text-[color:var(--a-strong)] shadow-xl'
  const reopen = canResolve && onResolve ? (
    <button type="button" data-comment-reopen className="ml-3 text-xs underline" onClick={async () => setError(await onResolve(item, false))}>Reopen</button>
  ) : null
  if (resolved && !showResolved) {
    return (
      <div data-comment-thread data-comment-thread-resolved data-comment-ui data-nospeak className={shell}>
        <div className="flex items-start justify-between gap-2">
          <p data-comment-resolved-line className="m-0 flex-1 text-[14px]"><span aria-hidden style={{ color: accent }}>✓ </span>{resolvedLine(resolved)}</p>
          <button type="button" onClick={onClose} aria-label="Close" className="opacity-70 hover:opacity-100">×</button>
        </div>
        <p className="m-0 mt-1 text-xs opacity-60">
          {resolved.by ? `by ${resolved.by}` : null}
          <button type="button" data-comment-expand className={resolved.by ? 'ml-3 underline' : 'underline'} onClick={() => setShowResolved(true)}>
            Show comment{replies.length ? ` and ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}` : ''}
          </button>
          {reopen}
        </p>
        {error ? <p role="alert" className="text-xs text-amber-500">{error}</p> : null}
      </div>
    )
  }
  return (
    <div data-comment-thread data-comment-ui data-nospeak className={shell}>
      <div className="mb-2 flex items-center justify-between text-[11px] uppercase tracking-[0.15em]" style={{ color: accent }}>
        <span>{item.kind === 'personal' ? 'Only you' : resolved ? 'Resolved comment' : 'Comment'}</span>
        <button type="button" onClick={onClose} aria-label="Close" className="opacity-70 hover:opacity-100">×</button>
      </div>
      {resolved ? <p data-comment-resolved-line className="m-0 mb-2 text-[13px]" style={{ color: accent }}>✓ {resolvedLine(resolved)}{resolved.by ? <span className="opacity-70">{` · ${resolved.by}`}</span> : null}</p> : null}
      {item.value.anchor.kind === 'text' ? <p className="mb-2 line-clamp-2 border-l-2 pl-2 text-[13px] italic opacity-70" style={{ borderColor: accent }}>{item.value.anchor.quote}</p> : null}
      {moment ? <button type="button" data-comment-moment onClick={moment.onSeek} className="mb-2 block text-xs font-semibold underline">{`At ${moment.label}`}</button> : null}
      <Entry item={item} accent={accent} audioDb={audioDb} onRemove={onRemove} onEdit={onEdit} onReact={onReact} />
      {replies.length ? <ul className="m-0 mt-2 grid list-none gap-2 border-l pl-3 p-0">{replies.map((r) => {
        // A publisher reply pinned somewhere other than its thread points at the passage that changed.
        const moved = r.value.publisher === true && r.value.anchor.kind === 'text' && (item.value.anchor.kind !== 'text' || r.value.anchor.quote !== item.value.anchor.quote)
        return <li key={r.id} className="m-0"><Entry item={r} accent={accent} audioDb={audioDb} onRemove={onRemove} onEdit={onEdit} onReact={onReact} onJump={moved ? onJump : undefined} /></li>
      })}</ul> : null}
      {awaiting && item.mine && item.kind === 'shared' && !resolved && !replies.some((r) => r.value.publisher === true)
        ? <p data-comment-waiting className="m-0 mt-2 text-xs opacity-70">Waiting for a reply.</p> : null}
      {onShareNote ? (
        <button type="button" data-comment-share-note onClick={async () => setError(await onShareNote(item))} className="mt-2 text-xs underline">Share as a comment</button>
      ) : null}
      {canReply ? (
        replying
          ? <InlineForm label="Reply" accent={accent} askName={askName} onCancel={() => setReplying(false)} onSubmit={async (b, by) => { const e = await onReply(item, b, by); if (!e) setReplying(false); return e }} />
          : <button type="button" data-comment-reply onClick={() => setReplying(true)} className="mt-2 text-xs underline">Reply</button>
      ) : null}
      {canResolve && onResolve && !replying ? (
        resolved ? <p className="m-0 mt-2">{reopen}</p>
          : resolving
            ? <InlineForm label="Resolve" accent={accent} optional placeholder="What changed (optional)" maxLength={MAX_RESOLVE_NOTE_CHARS}
                onCancel={() => setResolving(false)} onSubmit={async (note) => { const e = await onResolve(item, true, note || undefined); if (!e) setResolving(false); return e }} />
            : <button type="button" data-comment-resolve onClick={() => setResolving(true)} className={canReply ? 'ml-3 mt-2 text-xs underline' : 'mt-2 text-xs underline'}>Resolve</button>
      ) : null}
      {error ? <p role="alert" className="text-xs text-amber-500">{error}</p> : null}
    </div>
  )
}

/** Where a comment's recording plays from: its signed URL, or this browser's copy of a device note's. */
function useAudioSrc(item: Item, audioDb: DeviceAudio): string | null {
  const [local, setLocal] = useState<string | null>(null)
  const key = item.where === 'device' && isDeviceAudio(item.value.audio) ? item.value.audio : null
  useEffect(() => {
    if (!key || typeof URL.createObjectURL !== 'function') return
    let url: string | null = null
    let live = true
    void audioDb.get(key).then((b) => { if (live && b) { url = URL.createObjectURL(b); setLocal(url) } })
    return () => { live = false; if (url) URL.revokeObjectURL(url) }
  }, [key, audioDb])
  return item.audioUrl ?? local
}

function Entry({ item, accent, audioDb, onRemove, onEdit, onJump, onReact }: {
  item: Item; onJump?: (i: Item) => void; accent: string; audioDb: DeviceAudio; onRemove: (i: Item) => Promise<void>; onEdit: (i: Item, body: string) => Promise<string | null>
  onReact?: (i: Item, emoji: string, on: boolean) => Promise<string | null>
}) {
  const [editing, setEditing] = useState(false)
  const src = useAudioSrc(item, audioDb)
  if (editing) return <InlineForm label="Save" initial={item.value.body} onCancel={() => setEditing(false)} onSubmit={async (b) => { const e = await onEdit(item, b); if (!e) setEditing(false); return e }} />
  return (
    <div>
      {src ? <AudioPlay src={src} accent={accent} /> : null}
      {item.value.body ? <p className="m-0 whitespace-pre-wrap text-[15px]">{item.value.body}</p> : null}
      <p className="m-0 text-xs opacity-60">
        {item.kind === 'personal' ? (item.where === 'device' ? 'only you, on this device' : 'only you') : item.name}
        {item.mine ? (
          <>
            <button type="button" data-comment-edit onClick={() => setEditing(true)} className="ml-2 underline">edit</button>
            <button type="button" data-comment-delete onClick={() => void onRemove(item)} className="ml-2 underline">delete</button>
          </>
        ) : null}
      </p>
      {onJump ? <button type="button" data-comment-jump onClick={() => onJump(item)} className="mt-1 text-xs underline">Show what changed</button> : null}
      {item.kind === 'shared' && item.where === 'server'
        ? <CommentReactions reactions={item.reactions ?? []} accent={accent} onToggle={onReact ? (emoji, on) => onReact(item, emoji, on) : undefined} />
        : null}
    </div>
  )
}

function InlineForm({ label, initial = '', accent = 'currentColor', optional = false, askName = false, placeholder, maxLength, onSubmit, onCancel }: {
  label: string; initial?: string; accent?: string
  /** The text may be left empty (a resolve note), so the button is never disabled. */
  optional?: boolean; placeholder?: string; maxLength?: number
  /** A first name is needed with the words (`comment_name: required`): prefilled from the one remembered. */
  askName?: boolean
  onSubmit: (body: string, by?: string) => Promise<string | null>; onCancel: () => void
}) {
  const [text, setText] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState(askName ? recallName : '')
  return (
    <form className="mt-2" onSubmit={async (e) => {
      e.preventDefault()
      if (!optional && !text.trim()) return
      if (askName && !name.trim()) { setError('Add your first name first.'); return }
      setError(await onSubmit(text.trim(), askName ? name.trim() : undefined))
    }}>
      <textarea value={text} autoFocus rows={2} onChange={(e) => setText(optional ? e.target.value.replace(/[\r\n]+/g, ' ') : e.target.value)} aria-label={optional && placeholder ? placeholder : label}
        placeholder={placeholder} maxLength={maxLength}
        className="w-full rounded-lg border border-[color:var(--a-line)] bg-transparent p-2" style={NO_ZOOM_FONT} />
      {askName ? (
        <label data-comment-name className="mt-1 block text-xs">
          <span className="block opacity-80">Your first name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_COMMENT_NAME_CHARS} autoComplete="name" placeholder="Your name" style={NO_ZOOM_FONT}
            className="mt-1 w-full rounded-lg border border-[color:var(--a-line)] bg-transparent px-2 py-1" />
        </label>
      ) : null}
      {error ? <p role="alert" className="text-xs text-amber-500">{error}</p> : null}
      <div className="mt-1 flex gap-3 text-xs">
        <button type="submit" disabled={!optional && !text.trim()} className="rounded-full px-3 py-0.5 font-medium disabled:opacity-40" style={{ background: accent, color: 'var(--a-on-accent, #111)' }}>{label}</button>
        <button type="button" onClick={onCancel} className="opacity-70">Cancel</button>
      </div>
    </form>
  )
}
