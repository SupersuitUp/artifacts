// What the server hands the voice eCard scene for one stored page: the papers as CSS image values,
// the Gilded Stationer's navy and gold or the page's own brand, the face, the letter and its words.
// Server-side (it reads the papers, which only reach the page a voice eCard uses). Pure apart from
// that, so the route and the tests read one answer.
import { blockId } from './anchor.js'
import { narrationTextFromMarkdown } from './narration.js'
import { linerFor, timingsFromJson, type VoiceEcardSpec, type VoiceEcardTiming, WAX_SEALED, MATTE } from './voice-ecard.js'
import { ENVELOPE_PAPER, LETTER_PAPER, IVORY_SEAL, JOST, LINER_PAPER, WAX_SEAL } from './voice-ecard-assets.js'

/** BlessOut's "Gilded Stationer" (docs/design-language.md): navy #09164d, gold foil #e7cb75. */
export const GILDED = { navy: '#09164d', foil: '#e7cb75' } as const

/** The ink on plain paper: near black, with no navy in it. */
export const PLAIN_INK = '#22302b'

export const FACES = {
  serif: '"Cormorant Garamond", "EB Garamond", "Newsreader", Georgia, "Times New Roman", serif',
  script: '"Dancing Script", "Snell Roundhand", "Apple Chancery", "Segoe Script", cursive',
  geometric: '"Ve Jost", "Jost", "Futura", "Century Gothic", system-ui, sans-serif',
} as const

export type VoiceEcardLook = {
  envelope: string; liner: string; paper: string; foil: string; navy: string; face: string; italic: boolean; title: string
  /** The wax seal's own picture, on an envelope drawn as stationery (WAX_SEALED); absent on every other. */
  wax?: string
  /** An envelope in plain matte paper (MATTE): its ivory wax seal's picture. Absent on every other. */
  matte?: string
  /** `paper: plain`; absent on aged paper. */
  plain?: true
  /** The @font-face the letter's face needs, when the package carries the face itself. */
  fontCss?: string
}

/** An address as a CSS image, quoted so nothing in it can end the value. */
const cssUrl = (u: string) => `url(${JSON.stringify(u)})`

/** How a voice eCard looks: its paper envelope and gold, or with `envelope: brand` the page's own
 *  accent as the foil and its colours as the envelope; the face its `font:` names (the pack's
 *  display face for `display`, its body face for `sans`), a serif by default and the pack's display
 *  face by default on a brand envelope. Every face but the script is set in italic, as BlessOut sets
 *  every non-cursive face, except on `paper: plain`, where the letter stands upright. */
export function voiceEcardLook(spec: VoiceEcardSpec, type: { display: string; body: string }): VoiceEcardLook {
  const brand = spec.envelope === 'brand'
  const font = spec.font ?? (brand ? 'display' : 'serif')
  const face = font === 'display' ? type.display : font === 'sans' ? type.body : FACES[font]
  return {
    envelope: spec.envelope_paper ? cssUrl(spec.envelope_paper) : brand
      ? 'linear-gradient(140deg, color-mix(in srgb, var(--a-accent) 42%, var(--a-ground)) 0%, color-mix(in srgb, var(--a-accent) 18%, var(--a-ground)) 55%, var(--a-ground) 100%)'
      : `url("${ENVELOPE_PAPER[spec.envelope]}")`,
    liner: spec.liner ? cssUrl(spec.liner) : `url("${LINER_PAPER[linerFor(spec)]}")`,
    paper: spec.paper === 'plain' ? 'none' : `url("${LETTER_PAPER}")`,
    foil: brand ? 'var(--a-accent)' : GILDED.foil,
    navy: brand ? 'color-mix(in srgb, var(--a-accent) 22%, #141623)' : spec.paper === 'plain' ? PLAIN_INK : GILDED.navy,
    face,
    italic: font !== 'script' && font !== 'geometric' && spec.paper !== 'plain',
    title: font === 'geometric' ? face : type.display,
    ...(spec.envelope_paper || WAX_SEALED.includes(spec.envelope) ? { wax: WAX_SEAL } : {}),
    ...(!spec.envelope_paper && MATTE.includes(spec.envelope) ? { matte: IVORY_SEAL } : {}),
    ...(spec.paper === 'plain' ? { plain: true as const } : {}),
    ...(font === 'geometric' ? { fontCss: `@font-face{font-family:"Ve Jost";font-weight:300 500;font-display:swap;src:url("${JOST}") format("woff2")}` } : {}),
  }
}

/** The letter as plain paragraphs (blank line between), from the body's words. */
export function letterText(markdown: string): string {
  return narrationTextFromMarkdown(markdown).split('\n').join('\n\n')
}

/** A voice eCard's timed words: the ones it carries, else its `timings:` file, else none. A file that
 *  cannot be read leaves the letter static rather than failing the page. */
export async function voiceEcardWords(spec: VoiceEcardSpec, timingsUrl: string | undefined, fetchJson: (url: string) => Promise<unknown>): Promise<VoiceEcardTiming[]> {
  if (spec.words?.length) return spec.words
  if (!timingsUrl) return []
  try { return timingsFromJson(await fetchJson(timingsUrl)) } catch { return [] }
}

/** The stored file's name, as play tracking names it: the last path segment before any query. */
export function recordingName(src: string): string {
  const last = src.split(/[?#]/)[0].split('/').pop() ?? ''
  let name = last
  try { name = decodeURIComponent(last) } catch { /* keep it as written */ }
  // The /seen route takes letters, digits, dots, dashes and underscores.
  return name.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 141) || 'recording'
}

/** The block the letter is, for a reply pinned to it: stable across republishes of the same letter. */
export const letterBlockId = (to: string, from: string) => blockId('card', 0, `${to}\n${from}`)

/** "November 24, 2026", the line under the letter (BlessOut's createdAt line), in UTC so the server
 *  and the reader's browser agree. */
export function dateLine(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
}

/** `layout: verse`: the body as a poem, every line kept. Markdown's marks are dropped (a quote's
 *  `>`, a heading's `#`, emphasis, a hard break's trailing `\` or spaces) and blank lines between
 *  stanzas fold to one, so the words are the words the timings say, in the lines the body has. A verse
 *  has no code, so every hidden comment goes, one on an indented line too. */
export function verseText(markdown: string): string {
  const lines = markdown.replace(/<!--[\s\S]*?(?:-->|$)/g, '').replace(/\r\n?/g, '\n').split('\n').map((l) => l
    .replace(/^\s*(?:>\s?)+/, '').replace(/^\s*#{1,6}\s+/, '')
    .replace(/\\$/, '').replace(/[*_`~]+/g, '').trim())
  const out: string[] = []
  for (const l of lines) if (l || (out.length && out[out.length - 1] !== '')) out.push(l)
  while (out.length && out[out.length - 1] === '') out.pop()
  return out.join('\n')
}
