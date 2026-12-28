// The one list of a page's places: its slides, and the claims on them. A slide is the cover or one of
// the page's largest headings, with what follows it. A claim is words in brackets with a mark behind
// them, `[words][^name]`, whose footnote is the page it opens; a mark with no brackets is a plain
// footnote and no claim. The drawing, the player, the record of a visit and the owner's numbers all
// read this list, so a place has the same name and number in each of them. Pure and server-safe.
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import type { FootnoteDefinition, FootnoteReference, Heading, Nodes, Root, RootContent, Text } from 'mdast'
import { hiddenCommentsOf, readerMarkdown, WIDGET_FENCES } from './hidden-comments.js'
import { slugify } from './notes-place.js'

export const COVER = 'cover'
export const PLACE_NAME = /^[a-z][a-z0-9-]{0,47}$/
export const PLACE = /^[a-z][a-z0-9-]{0,47}(?:\/[a-z][a-z0-9-]{0,47})?$/
const MAX_NAME_CHARS = 48

/** `n` starts at 1 on each slide; `run` runs straight through the page. `text` is the claim page's words, for search. */
export type Claim = { id: string; n: number; run: number; words: string; title: string; text: string; asks: string[]; notes: string[] }
/** `n` is the slide's number, 1 for the cover. `text` is the words under its heading, for search. */
export type Place = { id: string; n: number; title: string; text: string; notes: string[]; claims: Claim[] }

const NAME = /\s*\{#([a-z][a-z0-9-]{0,47})\}\s*$/

/** A heading's words without the name written after them, `Why us {#why}`. Anything in braces that
 *  could not be a name is words. */
export function headingName(text: string): { text: string; name: string | null } {
  const m = NAME.exec(text)
  return m ? { text: text.slice(0, m.index), name: m[1] } : { text, name: null }
}

/** The name a heading carries. Only plain text at its end can: a name shown as code is words. */
export function nameOf(heading: Heading): string | null {
  const last = heading.children.at(-1)
  return last?.type === 'text' ? headingName(last.value).name : null
}

/** Takes the names off the headings a page draws. */
export function remarkNames() {
  return (tree: Root) => {
    const visit = (n: Nodes) => {
      if (n.type === 'heading') {
        if (!nameOf(n)) return
        const last = n.children.at(-1) as Text
        last.value = headingName(last.value).text
        if (!last.value) n.children.pop()
      } else if ('children' in n) (n.children as Nodes[]).forEach(visit)
    }
    visit(tree)
  }
}

const tidy = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Is the footnote mark at `index` a claim? Then where its words begin: `from` is the sibling that
 *  holds `[`, `at` its place in that text. The words end at the `]` that ends the sibling before the
 *  mark. They may hold emphasis, links and brackets of their own, never another mark. */
export function claimAt(siblings: readonly Nodes[], index: number): { from: number; at: number; words: string } | null {
  const last = siblings[index - 1]
  if (siblings[index]?.type !== 'footnoteReference' || last?.type !== 'text' || !last.value.endsWith(']')) return null
  let open = 0
  for (let from = index - 1; from >= 0; from--) {
    const n = siblings[from]
    if (n.type === 'footnoteReference') return null
    if (n.type !== 'text') continue
    for (let at = n.value.length - 1; at >= 0; at--) {
      if (n.value[at] === ']') open++
      else if (n.value[at] === '[' && --open === 0) {
        const between = siblings.slice(from, index).map(say).join('')
        const words = tidy(between.slice(at + 1, -1))
        return words ? { from, at, words } : null
      }
    }
  }
  return null
}

const BLOCKS = new Set(['root', 'blockquote', 'list', 'listItem', 'table', 'tableRow', 'footnoteDefinition'])
/** Widget fences whose lines are words a reader sees. */
const WORDED = ['links', 'checklist']

/** What one node says to a reader, in plain words. */
function say(n: Nodes): string {
  if (n.type === 'text' || n.type === 'inlineCode') return n.value
  if (n.type === 'break') return ' '
  if (n.type === 'image') return n.alt ?? ''
  if (n.type === 'code') return !WIDGET_FENCES.includes(n.lang ?? '') || WORDED.includes(n.lang!) ? n.value : ''
  if (n.type === 'heading' && nameOf(n)) return headingName(sayAll(n.children)).text
  if (!('children' in n)) return ''
  return BLOCKS.has(n.type) ? sayBlocks(n.children) : sayAll(n.children)
}

/** Blocks one after another. A footnote's page is not part of the text it is written in. */
const sayBlocks = (nodes: readonly Nodes[]) => nodes.filter((n) => n.type !== 'footnoteDefinition').map(say).join(' ')

/** Inline siblings, with the brackets of a claim taken off its words. */
function sayAll(nodes: readonly Nodes[]): string {
  const out = nodes.map(say)
  nodes.forEach((_, i) => {
    const c = claimAt(nodes, i)
    if (!c) return
    out[i - 1] = out[i - 1].slice(0, -1)
    out[c.from] = out[c.from].slice(0, c.at) + out[c.from].slice(c.at + 1)
  })
  return out.join('')
}

/** A footnote mark: its words when it is a claim, and `missing` when nothing is behind it. */
type Mark = { id: string; label: string; words: string | null; missing: boolean }
/** The parser leaves a mark with no page behind it as text. Here it is a mark like the others. */
type MissingMark = FootnoteReference & { missing?: true }

/** Every mark under these nodes, in order, leaving out the pages written among them. */
function marksIn(nodes: readonly Nodes[]): Mark[] {
  return nodes.flatMap((n, i): Mark[] => {
    if (n.type === 'footnoteReference')
      return [{ id: n.identifier, label: n.label ?? n.identifier, words: claimAt(nodes, i)?.words ?? null, missing: !!(n as MissingMark).missing }]
    return 'children' in n && n.type !== 'footnoteDefinition' ? marksIn(n.children) : []
  })
}

/** The footnotes that are a claim's page: a mark in the body with words in brackets opens them. */
export function claimPagesIn(tree: Root): Set<string> {
  return new Set(marksIn(tree.children).filter((m) => m.words && !m.missing).map((m) => m.id))
}

function findMissing(tree: Root, source: string) {
  const visit = (parent: { children: Nodes[] }) => {
    parent.children = parent.children.flatMap((n): Nodes[] => {
      if ('children' in n) visit(n as { children: Nodes[] })
      if (n.type !== 'text' || !n.value.includes('[^')) return [n]
      // One typed with a backslash is words: only the source still tells them apart.
      const typed = source.slice(n.position!.start.offset, n.position!.end.offset)
      const real = new Set([...typed.matchAll(/(?<!\\)\[\^([^\]\s]+)\]/g)].map((m) => m[1]))
      return n.value.split(/\[\^([^\]\s]+)\]/).flatMap((part, i): Nodes[] => {
        if (i % 2 === 0) return part ? [{ type: 'text', value: part }] : []
        if (!real.has(part)) return [{ type: 'text', value: `[^${part}]` }]
        return [{ type: 'footnoteReference', identifier: part.toLowerCase(), label: part, missing: true } as MissingMark]
      })
    })
  }
  visit(tree)
}

/** A name for a heading that has none, made from its words. */
function nameFrom(words: string): string {
  const slug = slugify(words)
  if (PLACE_NAME.test(slug)) return slug
  const plain = slug.normalize('NFKD').replace(/_/g, '-').replace(/[^a-z0-9-]/g, '')
  return plain ? `s-${plain}`.slice(0, MAX_NAME_CHARS) : 'section'
}

function untaken(base: string, taken: ReadonlySet<string>): string {
  let name = base
  for (let k = 1; taken.has(name); k++) name = base.slice(0, MAX_NAME_CHARS - `-${k}`.length) + `-${k}`
  return name
}

type Slide = { place: Place; name: string | null; nodes: RootContent[] }

function read(markdown: string, page: { title: string }): { slides: Slide[]; pages: FootnoteDefinition[] } {
  // The parser drops a byte order mark before it counts.
  const body = readerMarkdown(markdown).replace(/^\uFEFF/, '')
  const tree = unified().use(remarkParse).use(remarkGfm).parse(body) as Root
  findMissing(tree, body)

  const pages: FootnoteDefinition[] = []
  const collect = (n: Nodes) => {
    if (n.type === 'footnoteDefinition') pages.push(n)
    if ('children' in n) (n.children as Nodes[]).forEach(collect)
  }
  collect(tree)

  // One slide for the cover, then one for each heading at the shallowest depth the body itself uses.
  const depth = Math.min(...tree.children.map((n) => (n.type === 'heading' ? n.depth : Infinity)))
  const parts: { heading: Heading | null; nodes: RootContent[] }[] = [{ heading: null, nodes: [] }]
  for (const n of tree.children) {
    if (n.type === 'heading' && n.depth === depth) parts.push({ heading: n, nodes: [n] })
    else parts.at(-1)!.nodes.push(n)
  }

  // A comment belongs to the claim's page it is written in, else to the slide. The parser never saw
  // it, so one at the end of a page is known by its indent.
  const written = markdown.split('\n')
  const lines = body.split('\n')
  const onSlide = parts.map((): string[] => [])
  const onPage = new Map(pages.map((p) => [p, [] as string[]]))
  for (const c of hiddenCommentsOf(markdown)) {
    if (!c.text || /^source\s*:/i.test(c.text)) continue
    const from = (p: FootnoteDefinition) => p.position!.start.line
    const to = (p: FootnoteDefinition) => p.position!.end.line
    const inside = pages.find((p) => from(p) <= c.line && c.line <= to(p))
      ?? (/^(?: {4}|\t)/.test(written[c.line - 1]) ? pages.filter((p) => to(p) < c.line && lines.slice(to(p), c.line).every((l) => !l.trim())).at(-1) : undefined)
    const slide = parts.filter((p) => !p.heading || p.heading.position!.start.line <= c.line).length - 1
    const place = inside ? onPage.get(inside)! : onSlide[slide]
    place.push(c.text)
  }
  const isAsk = /^ask\s*:/i
  const notesOf = (comments: string[]) => comments.filter((t) => !isAsk.test(t))

  // A name the writer chose is an address they may have sent, so names made from words go around it.
  const names = parts.map((p) => p.heading && nameOf(p.heading))
  const chosen = new Set(names.filter((n) => n !== null))
  const taken = new Set([COVER])
  let run = 0
  const slides = parts.map(({ heading, nodes }, i): Slide => {
    const title = heading ? tidy(say(heading)) : page.title
    const name = names[i]
    const id = !heading ? COVER : name ? untaken(name, taken) : untaken(nameFrom(title), new Set([...taken, ...chosen]))
    taken.add(id)
    const claims = new Map<string, Claim>()
    for (const m of marksIn(nodes)) {
      const def = m.words ? pages.find((p) => p.identifier === m.id) : undefined
      if (!def || claims.has(m.id)) continue
      const head = def.children.find((n) => n.type === 'heading')
      const comments = onPage.get(def)!
      claims.set(m.id, {
        id: m.id, n: claims.size + 1, run: ++run, words: m.words!,
        title: (head && tidy(say(head))) || m.words!, text: tidy(sayBlocks(def.children)),
        asks: comments.filter((t) => isAsk.test(t)).flatMap((t) => t.replace(isAsk, '').split(',').map((a) => a.trim()).filter(Boolean)),
        notes: notesOf(comments),
      })
    }
    const text = tidy(sayBlocks(heading ? nodes.slice(1) : nodes))
    return { place: { id, n: i + 1, title, text, notes: notesOf(onSlide[i]), claims: [...claims.values()] }, name, nodes }
  })
  return { slides, pages }
}

/** Every slide of a page in order, the cover first, each with its claims. */
export function placesOf(markdown: string, page: { title: string }): Place[] {
  return read(markdown, page).slides.map((s) => s.place)
}

/** What is wrong with a deck, in words that name the slide; [] when it is right. `offset` is the front matter's line count. */
export function deckProblems(markdown: string, page: { title: string }, offset = 0): string[] {
  const { slides, pages } = read(markdown, page)
  const out: string[] = []
  const called = ({ place }: Slide) => `slide ${place.n}, "${place.title}"`

  const byName = new Map<string, Slide>()
  for (const s of slides) {
    if (!s.name) continue
    const first = byName.get(s.name)
    if (s.name === COVER) out.push(`${called(s)}: the name {#cover} is always the first slide's. Give this one another.`)
    else if (first) out.push(`two slides are named {#${s.name}}: ${called(first)} and ${called(s)}. Give one of them another name.`)
    else byName.set(s.name, s)
  }

  const opened = new Set<string>()
  const walked = new Set<string>()
  for (const s of slides) {
    const said = new Set<string>()
    const check = (nodes: readonly Nodes[], onSlide: boolean) => {
      for (const m of marksIn(nodes)) {
        if (!said.has(m.id)) {
          if (m.missing) out.push(`${called(s)}: the claim [^${m.label}] has no page behind it. Write one that starts with [^${m.label}]: at the end of the file.`)
          else if (m.words && onSlide && !PLACE_NAME.test(m.id)) out.push(`${called(s)}: the claim [^${m.label}] needs a name that can be part of an address: lowercase letters, digits and dashes, starting with a letter, at most ${MAX_NAME_CHARS} characters.`)
          if (m.missing || (m.words && onSlide)) said.add(m.id)
        }
        // A claim is opened from a slide. One written inside another claim's page opens nothing there.
        if (onSlide || !m.words) opened.add(m.id)
        if (walked.has(m.id)) continue
        walked.add(m.id)
        const def = pages.find((p) => p.identifier === m.id)
        if (def) check(def.children, false)
      }
    }
    check(s.nodes, true)
  }
  for (const p of pages) {
    if (opened.has(p.identifier)) continue
    const label = p.label ?? p.identifier
    out.push(`line ${p.position!.start.line + offset}: no slide opens the page [^${label}]. Put [some words][^${label}] on a slide, or take the page out.`)
  }
  return out
}
