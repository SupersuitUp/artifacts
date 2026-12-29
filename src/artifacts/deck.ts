// The one list of a page's places: its slides, and the claims on them. A slide is the cover or one of
// the page's largest headings, with what follows it. A claim is words in brackets with a mark behind
// them, `[words][^name]`, whose footnote is the page it opens; a mark with no brackets, or one that is
// no name, like `[^1]`, is a plain footnote and no claim. The drawing, the player, the record of a
// visit and the owner's numbers all read this list, so a place has the same name and number in each of
// them. Pure and server-safe.
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import type { FootnoteDefinition, FootnoteReference, Heading, Nodes, Root, RootContent, Text } from 'mdast'
import { splitComments, WIDGET_FENCES } from './hidden-comments.js'
import { parseChecklistFence } from './checklist.js'
import { CHAT_LANG, parseChatFence } from './chat-block.js'
import { PAGE_LANG, parsePageFence } from './page-block.js'

export const COVER = 'cover'
export const PLACE_NAME = /^[a-z][a-z0-9-]{0,47}$/
export const PLACE = /^[a-z][a-z0-9-]{0,47}(?:\/[a-z][a-z0-9-]{0,47})?$/
const MAX_NAME_CHARS = 48
/** The ids a deck's page already uses. The player finds its controls by them, so no slide and no claim
 *  may be called one: deck.js reads the first eight, and the analytics the last. */
export const RESERVED_NAMES: readonly string[] = ['bar', 'blank', 'dots', 'next', 'no', 'prev', 'scrub', 'stage', 'artifact-narration-root']

/** `n` starts at 1 on each slide; `run` runs straight through the page. `text` is the claim page's words, for search. */
export type Claim = { id: string; n: number; run: number; words: string; title: string; text: string; asks: string[]; notes: string[] }
/** `n` is the slide's number, 1 for the cover. `text` is the words under its heading, for search. */
export type Place = { id: string; n: number; title: string; text: string; notes: string[]; claims: Claim[] }

/** A place as the browser gets it: without what only the presenter reads. Each field is named, so that a
 *  new one stays on the server until someone adds it here. */
export type DeckOutline = Pick<Place, 'id' | 'n' | 'title' | 'text'> & { claims: Pick<Claim, 'id' | 'n' | 'run' | 'words' | 'title' | 'text' | 'asks'>[] }
/** The list of places to hand to the browser. */
export const outlineOf = (places: Place[]): DeckOutline[] => places.map(({ id, n, title, text, claims }) => ({
  id, n, title, text,
  claims: claims.map((c) => ({ id: c.id, n: c.n, run: c.run, words: c.words, title: c.title, text: c.text, asks: c.asks })),
}))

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
const parse = (markdown: string) => unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root

/** The brackets in each text that were typed to be words, `\\[` or `&#91;`, by their place in it. */
export type Typed = WeakMap<Text, number[]>

/** Finds the brackets of a tree that were typed to be words. The parser drops the backslash, so
 *  `claimAt` can only tell them apart by this record. `parsed` is what the tree was parsed from. */
export function noteTyped(tree: Root, parsed: string): Typed {
  const record: Typed = new WeakMap()
  // The parser drops a byte order mark before it counts.
  const source = parsed.replace(/^\uFEFF/, '')
  const textsIn = (n: Nodes): Text[] => (n.type === 'text' ? [n] : 'children' in n ? (n.children as Nodes[]).flatMap(textsIn) : [])
  const note = (texts: Text[], from: number, to: number) => {
    const marks = [...source.slice(from, to).matchAll(/\\[!-/:-@[-`{-~]|[[\]]|&(?:#91|#93|#x5b|#x5d|lbrack|rbrack|lsqb|rsqb);/gi)].map((m) => m[0]).filter((m) => !/^\\[^[\]]/.test(m))
    const brackets = texts.flatMap((t) => [...t.value.matchAll(/[[\]]/g)].map((m) => ({ t, at: m.index })))
    if (marks.length !== brackets.length) return
    for (const t of texts) {
      const typed = brackets.filter((b, i) => b.t === t && marks[i].length > 1).map((b) => b.at)
      if (typed.length) record.set(t, typed)
    }
  }
  const visit = (parent: Nodes) => {
    if (!('children' in parent)) return
    const kids = parent.children as Nodes[]
    for (let i = 0; i < kids.length; i++) {
      const at = kids[i].position
      if (at) {
        if (kids[i].type === 'text') note([kids[i] as Text], at.start.offset!, at.end.offset!)
        else visit(kids[i])
        continue
      }
      // An address found in the words cuts their text into pieces that carry no position. Together
      // they are what stands between their neighbours.
      let end = i
      while (end < kids.length && !kids[end].position) end++
      const from = kids[i - 1]?.position?.end.offset ?? parent.position?.start.offset
      const to = kids[end]?.position?.start.offset ?? parent.position?.end.offset
      if (from !== undefined && to !== undefined) note(kids.slice(i, end).flatMap(textsIn), from, to)
      i = end - 1
    }
  }
  visit(tree)
  return record
}

const holdsAMark = (n: Nodes): boolean => n.type === 'footnoteReference' || ('children' in n && (n.children as Nodes[]).some(holdsAMark))

/** The brackets right before the footnote mark at `index`, and whether another mark is inside them. */
function bracketsBefore(siblings: readonly Nodes[], index: number, record: Typed): { from: number; at: number; holdsMark: boolean } | null {
  const last = siblings[index - 1]
  if (siblings[index]?.type !== 'footnoteReference' || last?.type !== 'text') return null
  if (!last.value.endsWith(']') || record.get(last)?.includes(last.value.length - 1)) return null
  let open = 0
  let holdsMark = false
  for (let from = index - 1; from >= 0; from--) {
    const n = siblings[from]
    if (holdsAMark(n)) holdsMark = true
    if (n.type !== 'text') continue
    const typed = record.get(n) ?? []
    for (let at = n.value.length - 1; at >= 0; at--) {
      if (typed.includes(at)) continue
      if (n.value[at] === ']') open++
      else if (n.value[at] === '[' && --open === 0) return { from, at, holdsMark }
    }
  }
  return null
}

type Words = { from: number; at: number; words: string }
/** The words in brackets before the mark at `index`, whatever the mark is called. */
function wordsBefore(siblings: readonly Nodes[], index: number, typed: Typed): Words | null {
  const b = bracketsBefore(siblings, index, typed)
  if (!b || b.holdsMark) return null
  const words = tidy(siblings.slice(b.from, index).map((n) => say(n, typed)).join('').slice(b.at + 1, -1))
  return words ? { from: b.from, at: b.at, words } : null
}

/** Is the footnote mark at `index` a claim? Its mark must be a name an address can hold: `[words][^1]`
 *  is a plain footnote after words in brackets. Then where its words begin: `from` is the sibling that
 *  holds `[`, `at` its place in that text. The words end at the `]` that ends the sibling before the
 *  mark. They may hold emphasis, links and brackets of their own, never another mark. `typed` is what
 *  `noteTyped` found in the tree: brackets typed with a backslash stay words. */
export function claimAt(siblings: readonly Nodes[], index: number, typed: Typed): Words | null {
  const mark = siblings[index]
  return mark?.type === 'footnoteReference' && PLACE_NAME.test(mark.identifier) ? wordsBefore(siblings, index, typed) : null
}

const BLOCKS = new Set(['root', 'blockquote', 'list', 'listItem', 'table', 'tableRow', 'footnoteDefinition'])

/** The words a fence shows. A widget's addresses and settings are not words. */
function sayFence(lang: string, value: string): string {
  if (lang === 'links') return value.split('\n').map((row) => row.split('|').slice(1).join('|').trim()).join(' ')
  if (lang === 'checklist') {
    const list = parseChecklistFence(value, 1)
    const words = (markdown: string) => {
      const tree = parse(markdown)
      return say(tree, noteTyped(tree, markdown))
    }
    return list.ok ? list.block.items.map((i) => `${words(i.text)} ${words(i.description)}`).join(' ') : ''
  }
  if (lang === CHAT_LANG) {
    const chat = parseChatFence(value, 1)
    if (chat.ok) return chat.lines.map((l) => l.text).join(' ')
  }
  if (lang === PAGE_LANG) {
    const page = parsePageFence(value, 1)
    return page.ok ? page.block.caption : value
  }
  return WIDGET_FENCES.includes(lang) ? '' : value
}

/** What one node says to a reader, in plain words. */
function say(n: Nodes, typed: Typed): string {
  if (n.type === 'text' || n.type === 'inlineCode') return n.value
  if (n.type === 'break') return ' '
  if (n.type === 'image') return n.alt ?? ''
  if (n.type === 'code') return sayFence(n.lang ?? '', n.value)
  if (n.type === 'heading' && nameOf(n)) return headingName(sayAll(n.children, typed)).text
  if (!('children' in n)) return ''
  return BLOCKS.has(n.type) ? sayBlocks(n.children, typed) : sayAll(n.children, typed)
}

/** Blocks one after another. A footnote's page is not part of the text it is written in. */
const sayBlocks = (nodes: readonly Nodes[], typed: Typed) => nodes.filter((n) => n.type !== 'footnoteDefinition').map((n) => say(n, typed)).join(' ')

/** What inline siblings say, `said` one by one, with the brackets of each claim taken off its words. */
export function withoutBrackets(nodes: readonly Nodes[], said: readonly string[], typed: Typed): string {
  const out = [...said]
  nodes.forEach((_, i) => {
    const c = claimAt(nodes, i, typed)
    if (!c) return
    out[i - 1] = out[i - 1].slice(0, -1)
    out[c.from] = out[c.from].slice(0, c.at) + out[c.from].slice(c.at + 1)
  })
  return out.join('')
}
const sayAll = (nodes: readonly Nodes[], typed: Typed) => withoutBrackets(nodes, nodes.map((n) => say(n, typed)), typed)

/** A footnote mark: its words when it is a claim, `missing` when nothing is behind it, `noName`
 *  when it would be a claim but for what it is called, `inLink` when it stands in a link's words, and
 *  `holdsMark` when the brackets before it hold another mark. */
type Mark = { id: string; label: string; line: number; words: string | null; missing: boolean; noName: boolean; inLink: boolean; holdsMark: boolean }
/** The parser leaves a mark with no page behind it as text. Here it is a mark like the others. */
type MissingMark = FootnoteReference & { missing?: true }

/** Every mark under these nodes, in order, leaving out the pages written among them. */
function marksIn(nodes: readonly Nodes[], typed: Typed, inLink = false): Mark[] {
  return nodes.flatMap((n, i): Mark[] => {
    if (n.type === 'footnoteReference')
      return [{
        id: n.identifier, label: n.label ?? n.identifier, line: n.position?.start.line ?? 0, words: claimAt(nodes, i, typed)?.words ?? null,
        missing: !!(n as MissingMark).missing, inLink, noName: !PLACE_NAME.test(n.identifier) && !!wordsBefore(nodes, i, typed), holdsMark: !!bracketsBefore(nodes, i, typed)?.holdsMark,
      }]
    return 'children' in n && n.type !== 'footnoteDefinition' ? marksIn(n.children, typed, inLink || n.type === 'link' || n.type === 'linkReference') : []
  })
}

/** The footnotes that are a claim's page: a mark in the body with words in brackets opens them. */
export function claimPagesIn(tree: Root, typed: Typed): Set<string> {
  return new Set(marksIn(tree.children, typed).filter((m) => m.words && !m.missing).map((m) => m.id))
}

/** A mark typed with a backslash is words. The pieces a text is cut into join the record. */
function findMissing(tree: Root, record: Typed) {
  const visit = (parent: { children: Nodes[] }) => {
    parent.children = parent.children.flatMap((n): Nodes[] => {
      if ('children' in n) visit(n as { children: Nodes[] })
      if (n.type !== 'text' || !n.value.includes('[^')) return [n]
      const typed = record.get(n) ?? []
      const out: Nodes[] = []
      let done = 0
      const words = (to: number) => {
        if (to <= done) return
        const piece: Text = { type: 'text', value: n.value.slice(done, to) }
        record.set(piece, typed.filter((at) => at >= done && at < to).map((at) => at - done))
        out.push(piece)
      }
      for (const m of n.value.matchAll(/\[\^([^\]\s]+)\]/g)) {
        const end = m.index + m[0].length
        if (typed.includes(m.index) || typed.includes(end - 1)) continue
        words(m.index)
        out.push({ type: 'footnoteReference', identifier: m[1].toLowerCase(), label: m[1], missing: true } as MissingMark)
        done = end
      }
      words(n.value.length)
      return out
    })
  }
  visit(tree)
}

/** A name for a heading that has none, made from its words. The publisher makes the same one before it
 *  sends a deck, and tests itself against the same list (__fixtures__/heading-ids.json). */
function nameFrom(words: string): string {
  const slug = words.normalize('NFKD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/_/g, '-').replace(/[^a-z0-9\s-]/g, '').replace(/\s/g, '-')
  if (!/[a-z0-9]/.test(slug)) return 'section'
  return PLACE_NAME.test(slug) && !RESERVED_NAMES.includes(slug) ? slug : `s-${slug}`.slice(0, MAX_NAME_CHARS)
}

function untaken(base: string, taken: ReadonlySet<string>): string {
  let name = base
  for (let k = 1; taken.has(name); k++) name = base.slice(0, MAX_NAME_CHARS - `-${k}`.length) + `-${k}`
  return name
}

/** The body's blocks as slides: what comes first is the cover's, then one slide for each heading at the
 *  shallowest depth the body itself uses. */
export function slidesIn(tree: Root): { heading: Heading | null; nodes: RootContent[] }[] {
  const depth = Math.min(...tree.children.map((n) => (n.type === 'heading' ? n.depth : Infinity)))
  const parts: { heading: Heading | null; nodes: RootContent[] }[] = [{ heading: null, nodes: [] }]
  for (const n of tree.children) {
    if (n.type === 'heading' && n.depth === depth) parts.push({ heading: n, nodes: [n] })
    else parts.at(-1)!.nodes.push(n)
  }
  return parts
}

type Slide = { place: Place; heading: Heading | null; name: string | null; nodes: RootContent[] }

function read(markdown: string, page: { title: string }): { tree: Root; typed: Typed; slides: Slide[]; pages: FootnoteDefinition[] } {
  const { body, comments: hidden } = splitComments(markdown)
  const tree = parse(body)
  const typed = noteTyped(tree, body)
  findMissing(tree, typed)

  const pages: FootnoteDefinition[] = []
  const collect = (n: Nodes) => {
    if (n.type === 'footnoteDefinition') pages.push(n)
    if ('children' in n) (n.children as Nodes[]).forEach(collect)
  }
  collect(tree)

  const parts = slidesIn(tree)

  // A comment belongs to the claim's page it is written in, else to the slide. The parser never saw
  // it, so one at the end of a page is known by its indent.
  const written = markdown.split('\n')
  const lines = body.split('\n')
  const onSlide = parts.map((): string[] => [])
  const onPage = new Map(pages.map((p) => [p, [] as string[]]))
  for (const c of hidden) {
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
    const title = heading ? tidy(say(heading, typed)) : page.title
    const name = names[i]
    const id = !heading ? COVER : name ? untaken(name, taken) : untaken(nameFrom(title), new Set([...taken, ...chosen]))
    taken.add(id)
    const claims = new Map<string, Claim>()
    for (const m of marksIn(nodes, typed)) {
      const def = m.words ? pages.find((p) => p.identifier === m.id) : undefined
      if (!def || claims.has(m.id)) continue
      const head = def.children.find((n) => n.type === 'heading')
      const comments = onPage.get(def)!
      claims.set(m.id, {
        id: m.id, n: claims.size + 1, run: ++run, words: m.words!,
        title: (head && tidy(say(head, typed))) || m.words!, text: tidy(sayBlocks(def.children, typed)),
        asks: comments.filter((t) => isAsk.test(t)).flatMap((t) => t.replace(isAsk, '').split(',').map((a) => a.trim()).filter(Boolean)),
        notes: notesOf(comments),
      })
    }
    const text = tidy(sayBlocks(heading ? nodes.slice(1) : nodes, typed))
    return { place: { id, n: i + 1, title, text, notes: notesOf(onSlide[i]), claims: [...claims.values()] }, heading, name, nodes }
  })
  return { tree, typed, slides, pages }
}

/** Every heading, leaving out those in the footnotes `skip` names. */
function headingsIn(n: Nodes, skip: ReadonlySet<string>): Heading[] {
  if (n.type === 'heading') return [n]
  if (n.type === 'footnoteDefinition' && skip.has(n.identifier)) return []
  return 'children' in n ? (n.children as Nodes[]).flatMap((c) => headingsIn(c, skip)) : []
}

/** Does this draw `{#` or `{ #`, a name the reader would see because it was not written as one? */
function showsName(heading: Heading): boolean {
  const plain = (n: Nodes): string => (n.type === 'text' ? n.value : 'children' in n ? (n.children as Nodes[]).map(plain).join('') : '')
  const words = plain(heading)
  return /\{\s*#/.test(nameOf(heading) ? headingName(words).text : words)
}

/** Does this draw anything at all? */
function draws(n: Nodes): boolean {
  if (n.type === 'text') return !!n.value.trim()
  return 'children' in n ? (n.children as Nodes[]).some(draws) : true
}

/** Every slide of a page in order, the cover first, each with its claims. */
export function placesOf(markdown: string, page: { title: string }): Place[] {
  return read(markdown, page).slides.map((s) => s.place)
}

/** What is wrong with a deck, in words that name the slide; [] when it is right. `offset` is the front matter's line count. */
export function deckProblems(markdown: string, page: { title: string }, offset = 0): string[] {
  const { tree, typed, slides, pages } = read(markdown, page)
  const out: string[] = []
  const called = ({ place }: Slide) => `slide ${place.n}, "${place.title}"`
  const lineOf = (n: Nodes) => `line ${n.position!.start.line + offset}`

  for (const h of headingsIn(tree, new Set()))
    if (showsName(h)) out.push(`${lineOf(h)}: the name on the heading "${tidy(say(h, typed))}" is not written right, so it would show. Put it last, in lowercase letters, digits and dashes, starting with a letter, at most ${MAX_NAME_CHARS} characters, like {#why-us}. To show it, put it in backticks.`)

  const byName = new Map<string, Slide>()
  for (const s of slides) {
    if (!s.name) continue
    const first = byName.get(s.name)
    if (s.name === COVER) out.push(`${called(s)}: the name {#cover} is always the first slide's. Give this one another.`)
    else if (first) out.push(`two slides are named {#${s.name}}: ${called(first)} and ${called(s)}. Give one of them another name.`)
    else byName.set(s.name, s)
  }

  const claimed = claimPagesIn(tree, typed)
  for (const h of headingsIn(tree, claimed)) {
    const name = nameOf(h)
    if (name && RESERVED_NAMES.includes(name)) out.push(`${lineOf(h)}: the name {#${name}} is one the deck uses for its own controls. Give this heading another, like {#s-${name}}.`)
    const same = name && !slides.some((s) => s.heading === h) && slides.find((s) => s.place.id === name)
    if (same) out.push(`${lineOf(h)}: the heading "${tidy(say(h, typed))}" is named {#${name}}, which is the address of ${called(same)}. Give it another name.`)
  }

  const opened = new Set<string>()
  const walked = new Set<string>()
  const named = new Set<string>()
  const plain = new Set<string>()
  for (const s of slides) {
    const said = new Set<string>()
    const check = (nodes: readonly Nodes[], onSlide: boolean) => {
      for (const m of marksIn(nodes, typed)) {
        if (m.holdsMark && !m.missing) out.push(`line ${m.line + offset}: the words in brackets before [^${m.label}] hold another mark, so they would open nothing. Take the other mark out of the brackets.`)
        if (m.inLink && m.words && !m.missing) out.push(`line ${m.line + offset}: the claim [^${m.label}] is inside the words of a link, so it would open nothing. Take it out of the link.`)
        if (!said.has(m.id)) {
          if (m.missing) out.push(`${called(s)}: the claim [^${m.label}] has no page behind it. Write one that starts with [^${m.label}]: at the end of the file.`)
          else if (m.noName) out.push(`${called(s)}: the claim [^${m.label}] needs a name that can be part of an address: lowercase letters, digits and dashes, starting with a letter, at most ${MAX_NAME_CHARS} characters.`)
          if (m.missing || m.noName) said.add(m.id)
        }
        if (m.words && !m.missing && RESERVED_NAMES.includes(m.id) && !named.has(m.id)) {
          named.add(m.id)
          out.push(`line ${m.line + offset}: the claim [^${m.label}] has a name the deck uses for its own controls. Give it another, like [^s-${m.id}].`)
        }
        // The list a plain footnote leads to is behind the slides, where nobody can read it.
        if (!m.words && !m.missing && !m.noName && !m.holdsMark && !claimed.has(m.id) && !named.has(m.id)) {
          named.add(m.id)
          plain.add(`line ${m.line + offset}: the footnote [^${m.label}] would open nothing on a deck. Write it as a claim, with the words it is about in brackets and a name: [some words][^name].`)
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

  out.push(...plain)
  const firsts = new Map<string, FootnoteDefinition>()
  for (const p of pages) {
    const label = p.label ?? p.identifier
    const first = firsts.get(p.identifier)
    if (first) {
      out.push(`${lineOf(p)}: there are two pages named [^${label}], and only the first, on ${lineOf(first)}, would open. Give one of them another name, or take it out.`)
      continue
    }
    firsts.set(p.identifier, p)
    if (claimed.has(p.identifier) && !p.children.some(draws)) out.push(`${lineOf(p)}: the page [^${label}] is empty. Write it under [^${label}]: with four spaces before every line.`)
    if (!opened.has(p.identifier)) out.push(`${lineOf(p)}: no slide opens the page [^${label}]. Put [some words][^${label}] on a slide, or take the page out.`)
  }
  return out
}
