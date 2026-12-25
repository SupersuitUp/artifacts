// `template: voice-ecard` (0.74.0), the voice eCard: a greeting card that arrives in an envelope. The reader sees the
// envelope float over a scene, opens it (hover on a desktop, a tap on a phone), the folded card
// rises out of it, swings open, and zooms to a spread whose inside-right page holds the letter,
// read along word by word to the sender's own voice.
//
// PORTED, NOT REDRAWN. The choreography, its timings, the geometry and the iOS viewport lessons
// are BlessOut's (components/BlessingDetailPage.tsx, lib/cardGeometry.ts, 2026-07-16), copied
// here number for number so the two cannot be told apart; what this package adds is listed in
// README "Cards". Pure and browser-safe: the parser, the reader's browser and the tests all read
// the same rules from this one file.
import { normalizeWord } from './narration.js'
import { begunCount, litWordIndex } from '../reader/karaoke.js'
import { letterLineBreaksIn } from './letter-breaks.js'

/** What a card is for. Picks the envelope and its liner when the file names neither. */
export const VOICE_ECARD_OCCASIONS = ['thanksgiving', 'christmas', 'newyear', 'birthday', 'other'] as const
export type VoiceEcardOccasion = (typeof VOICE_ECARD_OCCASIONS)[number]

/** BlessOut's envelope papers, by colour, then the package's own: `chinese-red` (0.80.0), a deep
 *  cinnabar hongbao paper with tone-on-tone cloud scrolls and a fine gold lattice liner, and `royal-red` (0.85.0),
 *  drawn as luxury stationery: embossed crimson cotton, gold foil, a damask liner and a wax seal. `matte-red`
 *  (0.87.0) is its quiet opposite: matte red cotton paper, no foil, no pattern, a small ivory wax seal. */
export const ENVELOPE_COLORS = ['red', 'green', 'gold', 'purple', 'black', 'blue', 'navy', 'pink', 'slate', 'chinese-red', 'royal-red', 'matte-red'] as const
export type EnvelopeColor = (typeof ENVELOPE_COLORS)[number]
/** `brand`: the envelope is drawn in the page's own brand colours instead of a paper. */
export type EnvelopeChoice = EnvelopeColor | 'brand'

/** The letter's face: the pack's display face (the default), a serif, a script, a sans (the pack's body
 *  face), or `geometric` (0.87.0): Jost, a light geometric sans the package carries itself. */
export const VOICE_ECARD_FONTS = ['display', 'serif', 'script', 'sans', 'geometric'] as const
export type VoiceEcardFont = (typeof VOICE_ECARD_FONTS)[number]

/** One spoken word, as BlessOut's mixer writes it (scripts/mix-voiceover.mjs): the word, when it
 *  starts and ends in the MIXED file, in seconds, and `br: 1` when a paragraph ends after it. */
export type VoiceEcardTiming = { w: string; s: number; e: number; br?: number }

/** Everything a card is beyond a page's own title, summary, `to:` and `cover:`. */
export type VoiceEcardSpec = {
  from: string
  occasion: VoiceEcardOccasion
  envelope: EnvelopeChoice
  /** The inside-left page's art. */
  inner?: string
  /** `seal:` (0.85.0): the image pressed into the wax seal on the flap, in place of the pack's mark. */
  seal?: string
  /** `envelope_paper:` (0.91.0): the sender's own envelope paper, a tiling image, in place of a named paper. The
   *  envelope is drawn as stationery: foil on its folds and a wax seal. */
  envelope_paper?: string
  /** `liner:` (0.91.0): the sender's own liner for the inside of the flap and the back. */
  liner?: string
  /** `foil:` (0.91.0): the cover's foil as a picture on nothing, the same shape as the cover. A light
   *  passes over those parts of the front and nothing else. */
  foil?: string
  /** The scene the envelope floats over. */
  background?: string
  /** A Flixel cinemagraph id, played behind the envelope instead of the still scene. */
  cinemagraph?: string
  font?: VoiceEcardFont
  /** `paper: plain` (0.86.0): the letter on clean, unaged paper, upright, in a dark neutral ink. */
  paper?: 'plain'
  /** The mixed voice-over-music file. */
  audio?: string
  /** The words, timed, when the file carries them inline. A `timings:` URL is fetched at render. */
  words?: VoiceEcardTiming[]
  /** The small "Made with Supersuit" line under the closed envelope. Default on. */
  mark: boolean
  /** `names: off`: no "To:" and "From:" labels anywhere on the card (the letter already says who).
   *  Present only when off; `to:` still names the reader for links and the summary. */
  names?: false
  /** `greeting: reader` (0.77.0): opened through one named reader's link, the letter's first line is
   *  "Dear <their first name>," taken from that link's label, so one shared card greets each reader.
   *  Present only when on. Nothing for the owner's link, a group link, a forward, or no link. */
  greeting?: 'reader'
  /** `gift:`: a gift card tucked in a slip pocket on the inside-left page. Present only
   *  when the file has one. Never a code, a PIN or a card number: those go by the vendor's email. */
  gift?: VoiceEcardGift
  /** `layout: verse`: the letter keeps every line break of the body, so a poem's lines
   *  stay lines. Present only when on. */
  layout?: 'verse'
  /** `card_date:` (0.90.0): the day printed under the letter, YYYY-MM-DD, in place of the day the page
   *  was made. Present only when the file names one. */
  card_date?: string
}

/** A gift on a card: what it is, and how to use it. Only the keys the file wrote are present. */
export type VoiceEcardGift = {
  title: string
  amount?: string
  note?: string
  link?: string
  link_label?: string
  /** How the link is drawn. `apple-wallet`: Apple's "Add to Apple Wallet" badge, opened in the
   *  same tab (Safari hands a pass to Wallet only on a top-level navigation); link_label is ignored. */
  link_style?: GiftLinkStyle
  how?: string
}

/** The styles a gift's link takes besides the default pill. */
export const GIFT_LINK_STYLES = ['apple-wallet'] as const
export type GiftLinkStyle = (typeof GIFT_LINK_STYLES)[number]

/** The colour a card's envelope takes when the file does not name one: BlessOut's holiday
 *  defaults (gold for Thanksgiving, red for Christmas), and the Gilded Stationer's navy otherwise. */
export const DEFAULT_ENVELOPE: Record<VoiceEcardOccasion, EnvelopeColor> = {
  thanksgiving: 'gold', christmas: 'red', newyear: 'navy', birthday: 'pink', other: 'navy',
}
/** The liner inside the envelope's flap and back, by occasion. */
export const LINER_FOR: Record<VoiceEcardOccasion, string> = {
  thanksgiving: 'light-leaves', christmas: 'ornaments', newyear: 'stars', birthday: 'festive', other: 'white',
}

/** An envelope that carries its own liner, whatever the occasion: a hongbao is lined in its own
 *  ornament, never in pumpkins or ornaments. Every other paper takes the occasion's liner. */
export const LINER_FOR_ENVELOPE: Partial<Record<EnvelopeColor, string>> = { 'chinese-red': 'lattice', 'royal-red': 'damask', 'matte-red': 'white' }

/** The envelopes drawn as stationery (0.85.0): foil along every fold, one continuous sheet of paper, a
 *  real wax seal on the flap, and a larger envelope on a phone. */
export const WAX_SEALED: readonly EnvelopeChoice[] = ['royal-red']
/** The envelopes in plain matte paper (0.87.0): soft light on the folds, and a plain ivory wax seal. */
export const MATTE: readonly EnvelopeChoice[] = ['matte-red']

/** The liner a card draws: the envelope's own when it has one, else the occasion's. */
export function linerFor(spec: { envelope: EnvelopeChoice; occasion: VoiceEcardOccasion }): string {
  if (spec.envelope === 'brand') return 'white'
  return LINER_FOR_ENVELOPE[spec.envelope] ?? LINER_FOR[spec.occasion]
}

/** The front matter keys only a card takes. */
export const VOICE_ECARD_KEYS = ['from', 'occasion', 'envelope', 'inner', 'background', 'cinemagraph', 'font', 'audio', 'names', 'greeting', 'gift', 'layout', 'seal', 'paper', 'card_date', 'envelope_paper', 'liner', 'foil'] as const

/** Lines a card cannot carry, refused in words rather than dropped. */
export const NOT_ON_A_VOICE_ECARD = ['voice', 'narration', 'narrationHash', 'file'] as const

export const MAX_FROM_CHARS = 60
export const MAX_VOICE_ECARD_WORDS = 4000
/** A Flixel cinemagraph id. */
export const CINEMAGRAPH_ID = /^[a-z0-9]{8,40}$/
export const FLIXEL_BASE = 'https://media.flixel.com/cinemagraph/'

/** An address a card's art or audio may come from: https, or a path on this host. Never a local
 *  file (the publisher uploads those first) and never a script URL. */
export function isVoiceEcardUrl(v: unknown): v is string {
  if (typeof v !== 'string' || !v || v.length > 2000 || /\s/.test(v)) return false
  if (v.startsWith('/') && !v.startsWith('//')) return true
  try { return new URL(v).protocol === 'https:' } catch { return false }
}

/** The lines a `gift:` block takes, each one line, with its longest. */
export const GIFT_LINES = { title: 60, amount: 24, note: 120, link_label: 30, how: 140 } as const
/** A key that names a card's secret: refused with its own reason, before "takes no". */
const GIFT_SECRET_KEY = /code|pin|number|cvv|cvc|serial|barcode/i
/** Eight or more digits in a row (spaces and dashes between allowed): a card number or a code. */
const GIFT_SECRET_VALUE = /\d(?:[\s-]?\d){7,}/
const GIFT_SECRET = 'a gift card\'s code, PIN or number never go on a page: send them through the vendor\'s own email'

/** A `gift:` block, checked: a title, and optionally an amount, a note, an https link with its
 *  label, and a line on how to use it. Unknown keys and any card secret are refused in words. */
export function parseVoiceEcardGift(v: unknown): { ok: true; gift: VoiceEcardGift } | { ok: false; error: string } {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: 'gift must be a block: title:, and optionally amount:, note:, link:, link_label:, link_style: and how:' }
  const d = v as Record<string, unknown>
  for (const k of Object.keys(d)) if (GIFT_SECRET_KEY.test(k)) return { ok: false, error: `gift takes no ${k}: ${GIFT_SECRET}` }
  for (const k of Object.keys(d)) if (k !== 'link' && k !== 'link_style' && !(k in GIFT_LINES)) return { ok: false, error: `gift takes no ${k}: it takes title:, amount:, note:, link:, link_label:, link_style: and how:` }
  const gift: Partial<VoiceEcardGift> = {}
  for (const [k, max] of Object.entries(GIFT_LINES) as [keyof typeof GIFT_LINES, number][]) {
    const raw = d[k]
    if (raw === undefined || raw === null) continue
    const line = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : typeof raw === 'string' ? raw.trim() : null
    if (line === null || !line || line.length > max || /[\r\n]/.test(line)) {
      return { ok: false, error: k === 'title' ? `gift needs title: one line saying what it is, 1 to ${max} characters` : `gift ${k} must be one line, at most ${max} characters` }
    }
    if (GIFT_SECRET_VALUE.test(line)) return { ok: false, error: `gift ${k} holds a long number: ${GIFT_SECRET}` }
    gift[k] = line
  }
  if (!gift.title) return { ok: false, error: `gift needs title: one line saying what it is, 1 to ${GIFT_LINES.title} characters` }
  if (d.link !== undefined && d.link !== null) {
    if (typeof d.link !== 'string' || !d.link.startsWith('https://') || !isVoiceEcardUrl(d.link)) return { ok: false, error: 'gift link must be an https address' }
    gift.link = d.link
  }
  if (d.link_style !== undefined && d.link_style !== null) {
    if (!(GIFT_LINK_STYLES as readonly unknown[]).includes(d.link_style)) return { ok: false, error: `gift link_style must be ${GIFT_LINK_STYLES.join(' or ')}, or left out for the plain link` }
    gift.link_style = d.link_style as GiftLinkStyle
  }
  // In the order the file reads, title first, so a stored gift compares equal however it was written.
  const order: (keyof VoiceEcardGift)[] = ['title', 'amount', 'note', 'link', 'link_label', 'link_style', 'how']
  const out = {} as VoiceEcardGift
  for (const k of order) if (gift[k] !== undefined) (out as Record<string, string>)[k] = gift[k]!
  return { ok: true, gift: out }
}

/** Inline timings, checked: a non-empty array of `{w, s, e, br?}` in order. */
export function parseVoiceEcardTimings(v: unknown): { ok: true; words: VoiceEcardTiming[] } | { ok: false; error: string } {
  if (!Array.isArray(v) || !v.length) return { ok: false, error: 'timings must be a non-empty list of {w, s, e} words, or the address of one' }
  if (v.length > MAX_VOICE_ECARD_WORDS) return { ok: false, error: `timings holds at most ${MAX_VOICE_ECARD_WORDS} words` }
  const words: VoiceEcardTiming[] = []
  let last = -Infinity
  for (let i = 0; i < v.length; i++) {
    const t = v[i] as Record<string, unknown> | null
    const ok = t && typeof t === 'object' && typeof t.w === 'string' && t.w.trim() && typeof t.s === 'number' && typeof t.e === 'number'
      && Number.isFinite(t.s) && Number.isFinite(t.e) && t.s >= 0 && t.e >= t.s
    if (!ok) return { ok: false, error: `timings word ${i + 1} needs {w: <word>, s: <start seconds>, e: <end seconds>} with e at or after s` }
    if ((t.s as number) < last) return { ok: false, error: `timings word ${i + 1} starts before the word ahead of it` }
    last = t.s as number
    if (t.br !== undefined && t.br !== 0 && t.br !== 1) return { ok: false, error: `timings word ${i + 1}: br is 1 (a paragraph ends here) or absent` }
    words.push({ w: (t.w as string).trim(), s: t.s as number, e: t.e as number, ...(t.br === 1 ? { br: 1 } : {}) })
  }
  return { ok: true, words }
}

/** Where a body and its timings first disagree, by word (normalized), or null when they say the
 *  same words. The card draws its letter from the timings, so a body that says something else
 *  would unfurl and print one letter while the card shows another. */
export function letterMismatch(body: string, words: VoiceEcardTiming[]): string | null {
  const said = words.map((t) => normalizeWord(t.w)).filter(Boolean)
  const written = body.split(/\s+/).map(normalizeWord).filter(Boolean)
  const n = Math.max(said.length, written.length)
  for (let i = 0; i < n; i++) {
    if (said[i] !== written[i]) return `the letter and its timings disagree at word ${i + 1}: the body says "${written[i] ?? '(nothing)'}", the timings say "${said[i] ?? '(nothing)'}"`
  }
  return null
}

/** A `card_date:` line as a real day, YYYY-MM-DD, or null. YAML reads an unquoted day as a Date and
 *  rolls an impossible one over (2026-02-30 becomes March 2), so a Date is checked as it was written
 *  in `header`, the front matter's own text. */
export function parseCardDate(v: unknown, header = ''): string | null {
  const written = v instanceof Date
    ? (/^card_date[ \t]*:([^#\r\n]*)/m.exec(header)?.[1] ?? (Number.isNaN(v.getTime()) ? '' : v.toISOString()))
    : v
  if (typeof written !== 'string') return null
  const day = written.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const at = new Date(`${day}T00:00:00Z`)
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day ? day : null
}

/** The card's lines from the front matter, checked. `d` is the whole front matter, `header` its text. */
export function parseVoiceEcard(d: Record<string, unknown>, body: string, header = ''): { ok: true; voiceEcard: VoiceEcardSpec; timingsUrl?: string } | { ok: false; error: string } {
  for (const k of NOT_ON_A_VOICE_ECARD) if (d[k] !== undefined && d[k] !== null) return { ok: false, error: `a voice eCard's voice is its audio: line, so it takes no ${k}` }
  if (typeof d.to !== 'string' || !d.to.trim()) return { ok: false, error: 'a voice eCard needs to: (who it is for)' }
  const from = typeof d.from === 'string' ? d.from.trim() : ''
  if (!from || from.length > MAX_FROM_CHARS || /[\r\n]/.test(from)) return { ok: false, error: `a voice eCard needs from: one line naming who sent it, 1 to ${MAX_FROM_CHARS} characters` }
  const occasion = d.occasion ?? 'other'
  if (!VOICE_ECARD_OCCASIONS.includes(occasion as VoiceEcardOccasion)) return { ok: false, error: `occasion must be one of: ${VOICE_ECARD_OCCASIONS.join(', ')}` }
  const envelope = d.envelope ?? DEFAULT_ENVELOPE[occasion as VoiceEcardOccasion]
  if (envelope !== 'brand' && !ENVELOPE_COLORS.includes(envelope as EnvelopeColor)) return { ok: false, error: `envelope must be brand or one of: ${ENVELOPE_COLORS.join(', ')}` }
  const spec: VoiceEcardSpec = { from, occasion: occasion as VoiceEcardOccasion, envelope: envelope as EnvelopeChoice, mark: true }
  for (const k of ['cover', 'inner', 'background', 'audio', 'seal', 'envelope_paper', 'liner', 'foil'] as const) {
    const v = d[k]
    if (v === undefined || v === null) continue
    if (!isVoiceEcardUrl(v)) return { ok: false, error: `${k} must be an https address or a path on this host (the publisher uploads a local file first)` }
    if (k !== 'cover') spec[k] = v
  }
  if (spec.foil && !d.cover) return { ok: false, error: 'foil is the shining part of a cover: add cover:' }
  if (d.cinemagraph !== undefined && d.cinemagraph !== null) {
    if (typeof d.cinemagraph !== 'string' || !CINEMAGRAPH_ID.test(d.cinemagraph)) return { ok: false, error: 'cinemagraph must be a Flixel cinemagraph id (lowercase letters and digits)' }
    spec.cinemagraph = d.cinemagraph
  }
  if (d.paper !== undefined && d.paper !== null && d.paper !== 'aged') {
    if (d.paper !== 'plain') return { ok: false, error: 'paper must be one of: aged, plain' }
    spec.paper = 'plain'
  }
  if (d.font !== undefined && d.font !== null) {
    if (!VOICE_ECARD_FONTS.includes(d.font as VoiceEcardFont)) return { ok: false, error: `font must be one of: ${VOICE_ECARD_FONTS.join(', ')}` }
    spec.font = d.font as VoiceEcardFont
  }
  if (d.mark !== undefined && d.mark !== null) {
    if (d.mark !== true && d.mark !== false && d.mark !== 'none') return { ok: false, error: 'mark must be true or false on a voice eCard' }
    spec.mark = d.mark === true
  }
  if (d.names !== undefined && d.names !== null) {
    // YAML 1.1 readers turn a bare off/on into false/true, so both spellings mean the same.
    const v = typeof d.names === 'string' ? d.names.trim().toLowerCase() : d.names
    if (v === 'off' || v === false) spec.names = false
    else if (v !== 'on' && v !== true) return { ok: false, error: 'names must be on or off on a voice eCard' }
  }
  if (d.greeting !== undefined && d.greeting !== null) {
    const v = typeof d.greeting === 'string' ? d.greeting.trim().toLowerCase() : d.greeting
    if (v === 'reader') spec.greeting = 'reader'
    else if (v !== 'off' && v !== false) return { ok: false, error: 'greeting must be reader or off on a voice eCard' }
  }
  if (d.gift !== undefined && d.gift !== null) {
    const g = parseVoiceEcardGift(d.gift)
    if (!g.ok) return { ok: false, error: g.error }
    spec.gift = g.gift
  }
  if (d.layout !== undefined && d.layout !== null) {
    const v = typeof d.layout === 'string' ? d.layout.trim().toLowerCase() : d.layout
    if (v !== 'verse') return { ok: false, error: 'layout must be verse on a voice eCard (or left out, for a letter in paragraphs)' }
    spec.layout = 'verse'
  }
  if (d.card_date !== undefined && d.card_date !== null) {
    const day = parseCardDate(d.card_date, header)
    if (!day) return { ok: false, error: 'card_date must be a real day written YYYY-MM-DD on a voice eCard (or left out, for the day the page was made)' }
    spec.card_date = day
  }
  let timingsUrl: string | undefined
  if (d.timings !== undefined && d.timings !== null) {
    if (typeof d.timings === 'string') {
      if (!isVoiceEcardUrl(d.timings)) return { ok: false, error: 'timings must be a list of {w, s, e} words, or an https address or a path on this host holding one' }
      timingsUrl = d.timings
    } else {
      const t = parseVoiceEcardTimings(d.timings)
      if (!t.ok) return { ok: false, error: t.error }
      if (body.trim()) {
        const why = letterMismatch(body, t.words)
        if (why) return { ok: false, error: why }
      }
      spec.words = t.words
    }
    if (!spec.audio) return { ok: false, error: 'timings follow a recording: add audio:' }
  }
  return { ok: true, voiceEcard: spec, ...(timingsUrl ? { timingsUrl } : {}) }
}

/** A first name a greeting may print: letters, then letters, marks, apostrophes, dots or hyphens,
 *  at most 40 characters. Anything else (markup, an address, a number) prints no greeting at all. */
export const GREETING_NAME = /^\p{L}[\p{L}\p{M}'\u2019.-]{0,39}$/u

/** The line a `greeting: reader` card opens with for this link: "Dear <first word of its label>,",
 *  or null for the owner's link, a group link, a forward, no link, or a label whose first word is
 *  not a name. Only that one word of the label ever reaches the page. */
export function readerGreeting(spec: Pick<VoiceEcardSpec, 'greeting'>, link: { label: string; owner: boolean; group: boolean; forwarded?: boolean } | undefined | null): string | null {
  if (spec.greeting !== 'reader' || !link || link.owner || link.group || link.forwarded) return null
  const first = (link.label ?? '').trim().split(/\s+/)[0]?.replace(/[,;:]+$/, '') ?? ''
  return GREETING_NAME.test(first) ? `Dear ${first},` : null
}

/** A timings file as fetched: BlessOut's bare array, or `{ words: [...] }` as narration writes it. */
export function timingsFromJson(json: unknown): VoiceEcardTiming[] {
  const list = Array.isArray(json) ? json : json && typeof json === 'object' ? (json as { words?: unknown }).words : null
  const r = parseVoiceEcardTimings(list)
  return r.ok ? r.words : []
}

/** The letter's paragraphs, rebuilt from the timings the way the stored letter was built: a
 *  paragraph ends after every word marked `br`. The text is the timings', so the two cannot drift. */
export function letterParagraphs(words: VoiceEcardTiming[]): { word: string; index: number }[][] {
  const out: { word: string; index: number }[][] = [[]]
  words.forEach((t, index) => {
    out[out.length - 1].push({ word: t.w, index })
    if (t.br) out.push([])
  })
  if (!out[out.length - 1].length) out.pop()
  return out
}

/** The letter's paragraphs as lines: the greeting and the sign-off on lines of their own, by the
 *  letter rule in letter-breaks.ts (letterLineBreaksIn). Every word keeps its index, so the
 *  read-along's timing is untouched; only where a line ends changes. */
export function letterLines(words: VoiceEcardTiming[]): { word: string; index: number }[][][] {
  return withLines(letterParagraphs(words))
}

/** Any letter's paragraphs (from timings or from the body) as lines, by the same rule. */
export function withLines(paras: { word: string; index: number }[][]): { word: string; index: number }[][][] {
  return paras.map((p, i) => {
    const cuts = letterLineBreaksIn(p.map((x) => x.word), i === 0, i === paras.length - 1)
    const lines: { word: string; index: number }[][] = [[]]
    p.forEach((x, k) => { lines[lines.length - 1].push(x); if (cuts.includes(k) && k < p.length - 1) lines.push([]) })
    return lines
  })
}

/** `layout: verse`: the word indexes after which each line of the text ends (stanza ends too), counting
 *  only the words `counts` keeps, so the indexes are the timings' when `counts` is letterMismatch's
 *  rule (a word that normalizes to nothing, a dash, is not a timed word). */
export function verseBreaks(text: string, counts: (word: string) => boolean): number[] {
  const out: number[] = []
  let n = 0
  for (const line of text.split(/\r?\n/)) {
    const before = n
    for (const w of line.split(/\s+/)) if (w && counts(w)) n++
    if (n > before) out.push(n - 1)
  }
  return out
}

/** A letter's paragraphs as lines that end where a poem's lines end (`breaks`, from verseBreaks),
 *  and nowhere else: the stanzas stay the paragraphs, and every word keeps its index. */
export function withVerse(paras: { word: string; index: number }[][], breaks: number[]): { word: string; index: number }[][][] {
  const at = new Set(breaks)
  return paras.map((p) => {
    const lines: { word: string; index: number }[][] = [[]]
    p.forEach((x, k) => { lines[lines.length - 1].push(x); if (at.has(x.index) && k < p.length - 1) lines.push([]) })
    return lines
  })
}

/** The letter as text with its lines, for the envelope's peek. */
export const letterPreview = (words: VoiceEcardTiming[]) => letterLines(words).map((p) => p.map((l) => l.map((x) => x.word).join(' ')).join('\n')).join('\n')

/** A letter with no timings, from the body: one paragraph per blank-line block, words split on
 *  whitespace, so the same component draws it. */
export function letterFromText(text: string): { word: string; index: number }[][] {
  let index = 0
  return text.split(/\n\s*\n/).map((p) => p.split(/\s+/).filter(Boolean).map((word) => ({ word, index: index++ }))).filter((p) => p.length)
}

// ---- The choreography. BlessOut's phases and timings, unchanged.

export type VoiceEcardPhase = 'idle' | 'rising' | 'opening' | 'zooming' | 'open' | 'closing'
export const RISE_MS = 800
export const OPEN_MS = 950
export const ZOOM_MS = 700
export const CLOSE_MS = 450
/** The reduced-motion path: one cross-fade each way, no flight (an addition: BlessOut jumps). */
export const FADE_MS = 320

/** The phase that follows `p` on its timer, with how long `p` lasts; null when `p` waits for the
 *  reader (idle, open). */
export function nextPhase(p: VoiceEcardPhase): { next: VoiceEcardPhase; after: number } | null {
  switch (p) {
    case 'rising': return { next: 'opening', after: RISE_MS }
    case 'opening': return { next: 'zooming', after: OPEN_MS }
    case 'zooming': return { next: 'open', after: ZOOM_MS }
    case 'closing': return { next: 'idle', after: CLOSE_MS }
    default: return null
  }
}

/** The whole opening, start to the letter in hand: 2450 ms. */
export const OPENING_MS = RISE_MS + OPEN_MS + ZOOM_MS

// ---- Geometry: lib/cardGeometry.ts, unchanged.

export type ViewportSize = { vw: number; vh: number }
export type SpreadGeometry = {
  /** The folded card's size while it rises and opens (3:4). */
  fw: number; fh: number
  /** Top of the risen folded card. */
  riseTop: number
  /** The open page (inside-right) and where it sits: REF_PAGE times `scale`. */
  pw: number; ph: number
  /** The spine: the pages mirror around it. */
  spineX: number
  pTop: number
  /** The one factor the whole open card is drawn at, from its reference size. */
  scale: number
  /** The air kept between the open card and the screen's edge. */
  margin: number
  vw: number; vh: number
}

/** THE OPEN CARD HAS ONE SHAPE (the operator, 2026-11-24, an iPhone held sideways: "the card should shrink
 *  proportionally to what a card would, like card proportions. So the text could be very small,
 *  which is okay"). Each page is laid out at this reference size, 3:4, and the whole card, art,
 *  letter, type, buttons and frame, is scaled as one unit to fit the screen. The letter never
 *  reflows to the screen's shape. */
export const REF_PAGE = { w: 480, h: 640 } as const
/** The letter's type size on the reference page. */
export const REF_LETTER_FONT = 24
/** The letter's type size on screen. */
export const letterFontPx = (g: Pick<SpreadGeometry, 'scale'>) => REF_LETTER_FONT * g.scale

type ViewportWindow = {
  innerWidth: number; innerHeight: number
  document: { documentElement: { clientWidth: number; clientHeight: number } }
  visualViewport?: { width: number; height: number; scale: number } | null
}

/** What is actually visible. iOS Safari updates documentElement.client* late after a rotation,
 *  and 100vh includes what hides behind the collapsible toolbars, so visualViewport is the ground
 *  truth; take the smaller of the two. Ignore visualViewport while pinch-zoomed. */
export function viewportSize(w: ViewportWindow): ViewportSize {
  const layoutW = w.document.documentElement.clientWidth || w.innerWidth
  const layoutH = w.document.documentElement.clientHeight || w.innerHeight
  const vv = w.visualViewport
  if (vv && Math.abs(vv.scale - 1) < 0.02) return { vw: Math.min(layoutW, Math.round(vv.width)), vh: Math.min(layoutH, Math.round(vv.height)) }
  return { vw: layoutW, vh: layoutH }
}

/** Whether a viewport shows one page at a time: narrow AND portrait. Tilting a phone to landscape
 *  shows the whole spread. */
export const onePage = ({ vw, vh }: ViewportSize) => vw < 768 && vh > vw

/** The card's geometry: the folded card rises, slides so its spine lands mid-screen while the
 *  cover swings open, then the spread zooms to its size. The open card is REF_PAGE (one page on a
 *  portrait phone, two either side of the spine otherwise) at the largest scale that fits the
 *  visible screen with a small margin, so nothing is ever cut off. The flight (fw, fh, riseTop)
 *  keeps BlessOut's sizes, at 3:4, held inside the screen.
 *
 *  `reserve` (px, a portrait phone only) keeps a band free under the page: a card with a gift keeps
 *  GIFT_RESERVE for its pocket and the tilt pill below it. The page stays centred when the band
 *  fits without moving it, and rises (and shrinks, past that) when it does not. 0 changes nothing. */
export function spreadGeom(v: ViewportSize, reserve = 0): SpreadGeometry {
  const { vw, vh } = v
  const m = onePage(v)
  const r = m ? Math.max(0, reserve) : 0
  // A portrait phone's page fills the width, so the close medallion has no corner to perch on
  // without covering the "From:" name; it gets its own band above the page instead.
  const top = m ? CLOSE_BAND : 0
  const margin = Math.max(8, Math.min(24, Math.min(vw, vh) * 0.03))
  const across = m ? REF_PAGE.w : 2 * REF_PAGE.w
  const scale = Math.max(0.05, Math.min((vw - 2 * margin) / across, (vh - 2 * margin - r - top) / REF_PAGE.h))
  const pw = REF_PAGE.w * scale
  const ph = REF_PAGE.h * scale
  const spineX = m ? (vw - pw) / 2 : vw / 2
  const centred = r ? Math.min((vh - ph) / 2, vh - r - margin - ph) : (vh - ph) / 2
  const pTop = Math.max(margin + top, centred)
  const fh = Math.min(m ? Math.min(vw * 0.44, 240) / 0.75 : Math.min(vh * 0.5, 460), vh - 2 * margin)
  const fw = fh * 0.75
  const riseTop = Math.min(Math.max(20, vh * 0.12), vh - margin - fh)
  return { fw, fh, riseTop, pw, ph, spineX, pTop, scale, margin, vw, vh }
}

/** The whole open card on screen: the page on a portrait phone, else both pages round the spine. */
export function openCardBox(g: SpreadGeometry, one: boolean): Box {
  return one ? { top: g.pTop, left: g.spineX, width: g.pw, height: g.ph } : { top: g.pTop, left: g.spineX - g.pw, width: 2 * g.pw, height: g.ph }
}

export type Box = { top: number; left: number; width: number; height: number }

/** Where the card (its inside-right page; the fold mirrors to its left) is in each phase. `from`
 *  is the letter's box in the envelope, where the flight starts; `flown` is false for the one frame
 *  the card sits there before it moves. */
export function cardBox(phase: VoiceEcardPhase, from: Box, flown: boolean, g: SpreadGeometry): Box {
  if (phase === 'rising' && !flown) return from
  if (phase === 'rising') return { top: g.riseTop, left: (g.vw - g.fw) / 2, width: g.fw, height: g.fh }
  if (phase === 'opening') return { top: g.riseTop, left: g.vw / 2, width: g.fw, height: g.fh }
  return { top: g.pTop, left: g.spineX, width: g.pw, height: g.ph }
}

/** The close medallion's size, and the band a portrait phone keeps free above the page for it. */
export const CLOSE_SIZE = 42
export const CLOSE_BAND = CLOSE_SIZE + 6

/** The close control: perched on the open card's top-right corner on a spread, and in its own band
 *  above the page on a portrait phone, where the corner holds the "From:" name. Kept on screen. */
export function closeSpot(g: SpreadGeometry): { top: number; left: number } {
  const left = Math.min(g.vw - 52, g.spineX + g.pw - 24)
  if (onePage(g)) return { top: g.pTop - CLOSE_BAND, left }
  return { top: Math.max(10, g.pTop - 18), left }
}

/** Whether the open card says "Tilt your phone to see the whole card". */
export const tiltHint = (phase: VoiceEcardPhase, v: ViewportSize) => phase === 'open' && onePage(v)

// ---- The gift: a slip pocket on the inside-left page, and the card lifted out of it.

/** The pocket is laid out at this reference size (the peeking card above its mouth included) and
 *  scaled with the card, like the letter's page. */
export const REF_POCKET = { w: 300, h: 170 } as const
/** The gift card's shape, a gift card's own (wider than tall). */
export const GIFT_ASPECT = 1.45

/** The band the tilt pill ("Tilt your phone to see the whole card") takes at the bottom of a portrait
 *  phone: 18 px under it, about 39 px of pill, and air above it (voice-ecard-css.ts, .ve-tilt). */
export const TILT_RESERVE = 66
/** Air between the page, the pocket and the pill. */
const POCKET_GAP = 8
/** What a card with a gift keeps free under the page on a portrait phone (spreadGeom's `reserve`):
 *  the pill's band, and a pocket at 0.42 of its reference size with air above and below. */
export const GIFT_RESERVE = Math.ceil(TILT_RESERVE + REF_POCKET.h * 0.42 + 2 * POCKET_GAP)

/** Where the pocket sits: on the inside-left page of a spread, low and centred; on a portrait phone,
 *  which shows only the letter's page, in the band between that page and the tilt pill (laid out
 *  with spreadGeom(v, GIFT_RESERVE), so the band is there). `scale` is applied to REF_POCKET. */
export function pocketSpot(g: SpreadGeometry, one: boolean): { top: number; left: number; scale: number } {
  if (!one) {
    const s = g.scale
    return { top: g.pTop + g.ph - (REF_POCKET.h + 34) * s, left: g.spineX - g.pw + (g.pw - REF_POCKET.w * s) / 2, scale: s }
  }
  const top = g.pTop + g.ph + POCKET_GAP
  const room = g.vh - TILT_RESERVE - POCKET_GAP - top
  const s = Math.max(0.2, Math.min(g.scale * 0.8, room / REF_POCKET.h, (g.vw - 2 * g.margin) / REF_POCKET.w))
  return { top, left: (g.vw - REF_POCKET.w * s) / 2, scale: s }
}

/** The gift's face, lifted out and turned over: centred, as large as reads well, with air round it. */
export function giftFaceBox(v: ViewportSize): Box {
  const air = Math.max(16, Math.min(32, Math.min(v.vw, v.vh) * 0.05))
  const width = Math.min(440, v.vw - 2 * air, (v.vh - 2 * air) * GIFT_ASPECT)
  const height = width / GIFT_ASPECT
  return { top: (v.vh - height) / 2, left: (v.vw - width) / 2, width, height }
}

export type GiftPhase = 'pocket' | 'lifting' | 'turning' | 'shown' | 'returning' | 'sinking'
/** Out of the pocket, then over and into the middle; back the same way, faster. */
export const GIFT_LIFT_MS = 520
export const GIFT_TURN_MS = 760
export const GIFT_RETURN_MS = 560
export const GIFT_SINK_MS = 380
/** How long after the voice ends (or the card opens, with no voice) the peeking card first glints. */
export const GIFT_GLINT_AFTER_MS = 2000

/** The gift phase that follows `p` on its timer; null when it waits for the reader. */
export function nextGiftPhase(p: GiftPhase): { next: GiftPhase; after: number } | null {
  switch (p) {
    case 'lifting': return { next: 'turning', after: GIFT_LIFT_MS }
    case 'turning': return { next: 'shown', after: GIFT_TURN_MS }
    case 'returning': return { next: 'sinking', after: GIFT_RETURN_MS }
    case 'sinking': return { next: 'pocket', after: GIFT_SINK_MS }
    default: return null
  }
}

/** The wrap cover rule: a cover is a landscape image whose RIGHT half is the front cover (its left
 *  half is the back). Drawn on the 3:4 front at twice its width, pinned right. */
export const WRAP_FRONT = { backgroundSize: '200% 100%', backgroundPosition: '100% 50%' } as const

/** The part of a wrap cover the front shows, in the image's own pixels: its right half. */
export function wrapFrontCrop(width: number, height: number): { x: number; y: number; width: number; height: number } {
  return { x: width / 2, y: 0, width: width / 2, height }
}

/** The word states of the read-along: said (full ink), saying (lit), coming (faded). */
export type WordState = 'said' | 'saying' | 'coming'

/** Where the read-along is at `now`, by the package's karaoke rules (`litWordIndex`, `begunCount`):
 *  the lit word (or -1 in a pause), and how many words have begun. Nothing is dimmed until the
 *  recording has started. */
export function readAlong(words: VoiceEcardTiming[], now: number, started: boolean): { lit: number; begun: number } {
  return started ? { lit: litWordIndex(words, now, true), begun: begunCount(words, now) } : { lit: -1, begun: 0 }
}

/** One word's state: the lit word, the words already begun (full ink, so a pause never fades
 *  what was said), and the rest still to come. Null when nothing plays: no word is dimmed. */
export function wordState(i: number, at: { lit: number; begun: number }, started: boolean): WordState | null {
  if (!started) return null
  return i === at.lit ? 'saying' : i < at.begun ? 'said' : 'coming'
}

/** Whether the recording has reached its last word: the play counts as listened to the end. */
export function reachedLastWord(words: VoiceEcardTiming[], now: number): boolean {
  return words.length > 0 && now >= words[words.length - 1].s
}
