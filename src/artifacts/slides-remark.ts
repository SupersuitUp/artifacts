// Groups a deck's blocks into its slides, `section.s > .in`, on one `#stage`, with the pages behind its
// claims after it. How a slide is drawn (its shape) comes from what is on it: the writer never chooses.
// The slides and their addresses are the one list's (deck.ts). It runs last, so it groups the claims,
// voice notes and definitions the other steps have made.
import type { Blockquote, Emphasis, Heading, List, Nodes, Paragraph, PhrasingContent, Root, RootContent, Table, Text } from 'mdast'
import { CHAT_LANG, parseChatFence } from './chat-block.js'
import { CLAIM_PAGES, drawn } from './claims-remark.js'
import { slidesIn, type Place } from './deck.js'
import { AUDIO_SRC } from './voice-note.js'

export type SlideShape = 'cover' | 'words' | 'split' | 'quote' | 'paper' | 'table' | 'list' | 'chat'

const DASH = /^\s*(?:[\u2014\u2013\u2015]|--?)\s*/
const CALLOUT = /^\s*\[!(?:note|warning)\]/i
const blank = (n: Nodes) => n.type === 'text' && !n.value.trim()

function plain(n: Nodes): string {
  return 'value' in n ? n.value : 'children' in n ? (n.children as Nodes[]).map(plain).join('') : ''
}

/** The one thing a paragraph holds, spaces aside, or null. */
function sole(n: Nodes | undefined): PhrasingContent | null {
  if (n?.type !== 'paragraph') return null
  const kids = n.children.filter((c) => !blank(c))
  return kids.length === 1 ? kids[0] : null
}
const soleItalics = (n: Nodes | undefined): Emphasis | null => {
  const only = sole(n)
  return only?.type === 'emphasis' ? only : null
}
/** A picture or a film on its own. A recording is heard, not seen. */
const isMedia = (n: Nodes): boolean => {
  const only = sole(n)
  return only?.type === 'image' && !AUDIO_SRC.test(only.url)
}
const isQuotation = (n: Nodes): n is Blockquote => n.type === 'blockquote' && !CALLOUT.test(plain(n))
const isChat = (n: Nodes): boolean => n.type === 'code' && n.lang === CHAT_LANG && parseChatFence(n.value, 0).ok
/** Notes and link addresses are written among the blocks and draw nothing where they stand. */
const isDrawn = (n: Nodes): boolean => n.type !== 'footnoteDefinition' && n.type !== 'definition'

/** What a line says after the dash it starts with, or null when it starts with none. */
function afterDash(line: PhrasingContent[]): PhrasingContent[] | null {
  const [first, ...rest] = line
  if (first?.type !== 'text' || !DASH.test(first.value)) return null
  const said: PhrasingContent[] = [{ type: 'text', value: first.value.replace(DASH, '') } as Text, ...rest]
  return said.map(plain).join('').trim() ? said : null
}

/** A paragraph's last line, and what is before it. */
function lastLine(p: Paragraph): { before: PhrasingContent[]; line: PhrasingContent[] } {
  for (let i = p.children.length - 1; i >= 0; i--) {
    const c = p.children[i]
    if (c.type === 'break') return { before: p.children.slice(0, i), line: p.children.slice(i + 1) }
    const at = c.type === 'text' ? c.value.lastIndexOf('\n') : -1
    if (at < 0) continue
    const text = (c as Text).value
    return {
      before: [...p.children.slice(0, i), { type: 'text', value: text.slice(0, at) }],
      line: [{ type: 'text', value: text.slice(at + 1) }, ...p.children.slice(i + 1)],
    }
  }
  return { before: [], line: p.children }
}

type Quoted = { at: number; quote: Blockquote; who: PhrasingContent[]; used: number }
/** The first quotation from `from` on, when its last line is a name after a dash, inside it or right under it. */
function quotedIn(nodes: readonly RootContent[], from = 0): Quoted | null {
  const at = nodes.findIndex((n, i) => i >= from && isQuotation(n))
  const quote = nodes[at] as Blockquote | undefined
  const last = quote?.children.at(-1)
  if (!quote) return null
  if (last?.type === 'paragraph') {
    const { before, line } = lastLine(last)
    const who = afterDash(line)
    const kept = [...quote.children.slice(0, -1), ...(before.length ? [{ ...last, children: before }] : [])]
    if (who && kept.length) return { at, quote: { ...quote, children: kept }, who, used: 1 }
  }
  const [under, next] = [nodes[at + 1], nodes[at + 2]]
  const who = under?.type === 'paragraph' && (!next || isQuotation(next)) ? afterDash(under.children) : null
  return who ? { at, quote, who, used: 2 } : null
}

/** How a slide is drawn. `nodes` are its blocks, its heading first; the first slide has none. */
export function shapeOf(nodes: RootContent[]): SlideShape {
  if (nodes[0]?.type !== 'heading') return 'cover'
  const rest = nodes.slice(1).filter(isDrawn)
  const has = (is: (n: RootContent) => boolean) => rest.some(is)
  if (has(isChat)) return 'chat'
  if (has((n) => n.type === 'table')) return 'table'
  if (rest.filter(isMedia).length === 1) return 'split'
  if (has(isQuotation)) return quotedIn(rest) ? 'quote' : 'paper'
  return has((n) => n.type === 'list') ? 'list' : 'words'
}

/** The node drawn with these properties, and as `hName` when it is given. */
const as = <T extends Nodes>(n: T, hProperties: Record<string, unknown>, hName?: string): T =>
  ({ ...n, data: { ...n.data, ...(hName ? { hName } : {}), hProperties } }) as T
const box = (className: string, children: Nodes[]) => drawn('artifactSlideBox', 'div', { className: [className] }, children)

/** The first line of a letter, when it is in italics, is the top of its paper. */
function paper(quote: Blockquote): Blockquote {
  const top = soleItalics(quote.children[0])
  const [first, ...rest] = quote.children
  return as({ ...quote, children: top ? [as({ ...(first as Paragraph), children: top.children }, { dataPaperTop: '' }), ...rest] : quote.children }, { className: ['paper'] })
}

/** Plain words, which never take the focus. Anything else in a heading cell may: a claim, a link, a
 *  defined word, a film's controls, a picture that opens. So a kind added later counts until it is here. */
const STILL = new Set(['tableRow', 'tableCell', 'text', 'emphasis', 'strong', 'delete', 'inlineCode', 'break', 'html'])
const focusable = (n: Nodes): boolean => !STILL.has(n.type) || ('children' in n && (n.children as Nodes[]).some(focusable))
/** What a heading cell shows: a defined word's note is hidden in it. */
const shown = (n: Nodes): string => (n.type as string) === 'definedTermNote' ? '' : 'children' in n ? (n.children as Nodes[]).map(shown).join('') : plain(n)

/** On a phone a row is drawn under itself, so each cell says which column it is. A heading that can
 *  take the focus must be in sight, so there the row of headings stays too. */
function labelled(table: Table): Table {
  const [head, ...rows] = table.children
  const names = head.children.map((c) => shown(c).trim())
  return as({ ...table, children: [head, ...rows.map((r) => ({ ...r, children: r.children.map((c, i) => as(c, { dataLabel: names[i] ?? '' })) }))] }, focusable(head) ? { dataOwn: '', dataHeadings: '' } : { dataOwn: '' })
}

/** Marks what the writer wrote as plain words, at any depth, for the deck's own type. A widget or a
 *  callout is left alone: it has a look of its own. Only a table is the deck's wherever it stands. */
function own<T extends Nodes>(n: T): T {
  if (n.type === 'blockquote' && !isQuotation(n)) return tablesIn(n)
  if (n.type === 'table') return labelled(n) as T
  const kept = ['blockquote', 'list', 'listItem'].includes(n.type) ? { ...n, children: (n as unknown as List).children.map(own) } as unknown as T : n
  if (n.type === 'list') return as(kept, n.children.some((li) => typeof li.checked === 'boolean') ? { dataOwn: '', dataTasks: '' } : { dataOwn: '' })
  return n.type === 'paragraph' || n.type === 'heading' ? as(kept, { dataOwn: '' }) : kept
}

function tablesIn<T extends Nodes>(n: T): T {
  if (n.type === 'table') return labelled(n) as T
  return 'children' in n ? { ...n, children: (n.children as Nodes[]).map(tablesIn) } as T : n
}

function inside(shape: SlideShape, nodes: RootContent[]): RootContent[] {
  if (shape === 'cover') return [drawn('artifactDeckTitle', 'div', { dataDeckTitle: '' }, []), ...nodes.map(own)]
  const [heading, ...after] = nodes as [Heading, ...RootContent[]]
  const italics = soleItalics(after[0])
  const kicker = italics ? [as({ ...(after[0] as Paragraph), children: italics.children }, { dataKicker: '' })] : []
  const rest = italics ? after.slice(1) : after
  const title = as(heading, { dataSlideTitle: '' }, 'h2')

  if (shape === 'quote') {
    const blocks = rest.filter(isDrawn)
    const body: RootContent[] = []
    for (let i = 0; i < blocks.length; i++) {
      const n = blocks[i]
      const q = isQuotation(n) ? quotedIn(blocks, i) : null
      if (!isQuotation(n)) body.push(own(n))
      else body.push(as(own(q?.quote ?? n), { dataQuote: '' }))
      if (q) body.push(as({ type: 'paragraph', children: q.who } as Paragraph, { className: ['who'] }))
      if (q) i += q.used - 1
    }
    return [...kicker, as(heading, { dataKicker: '' }, 'h2'), ...body, ...rest.filter((n) => !isDrawn(n))]
  }
  const body = rest.map((n) => (shape === 'paper' && isQuotation(n) ? paper(own(n)) : own(n)))
  if (shape !== 'split') return [...kicker, title, ...body]
  return [box('words', [...kicker, title, ...body.filter((n) => !isMedia(n))]), box('media', body.filter(isMedia))]
}

/** The headings in a claim's page, under the h2 of its slide however large the writer began. */
function lowered(body: Nodes[]): Nodes[] {
  const depths: number[] = []
  const read = (n: Nodes) => { if (n.type === 'heading') depths.push(n.depth); if ('children' in n) (n.children as Nodes[]).forEach(read) }
  body.forEach(read)
  const by = Math.max(0, 3 - Math.min(...depths))
  const lower = (n: Nodes): Nodes => {
    const kept = 'children' in n ? ({ ...n, children: (n.children as Nodes[]).map(lower) } as Nodes) : n
    return kept.type === 'heading' ? { ...kept, depth: Math.min(6, kept.depth + by) as Heading['depth'] } : kept
  }
  return depths.length && by ? body.map(lower) : body
}

/** An open claim's words stay in sight while its page scrolls under them. */
function apart(page: Nodes): Nodes {
  const kids = (page as { children: Nodes[] }).children
  const at = kids.findIndex((n) => (n.type as string) === 'artifactClaimWords')
  const { dataN, dataRun } = (page.data as { hProperties: Record<string, unknown> }).hProperties
  return { ...page, children: [
    ...kids.slice(0, at),
    drawn('artifactClaimHead', 'div', { dataClaimHead: '', dataN, dataRun }, [kids[at]]),
    drawn('artifactClaimBody', 'div', { dataClaimBody: '' }, lowered(kids.slice(at + 1)).map(own)),
  ] } as Nodes
}

export function remarkSlides({ places }: { places: Place[] }) {
  return (tree: Root) => {
    const pages = tree.children.filter((n) => (n.type as string) === CLAIM_PAGES)
    const slides = slidesIn({ ...tree, children: tree.children.filter((n) => !pages.includes(n)) })
    const sections = slides.map(({ nodes }, i) => {
      const shape = shapeOf(nodes)
      const { id } = places[i]
      return drawn('artifactSlide', 'section', { className: ['s'], id, dataSlide: id, dataShape: shape, tabIndex: -1 }, [box('in', inside(shape, nodes))])
    })
    tree.children = [
      drawn('artifactStage', 'div', { id: 'stage' }, sections),
      ...pages.map((p) => ({ ...p, children: (p as unknown as { children: Nodes[] }).children.map(apart) }) as unknown as RootContent),
    ]
  }
}
