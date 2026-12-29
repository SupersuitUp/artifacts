// Hidden comments (`<!-- ... -->`) are for whoever writes a page, never for its reader: a presenter's
// note, where a claim was checked. The renderer escapes raw HTML, so before this they were printed as
// words. A comment runs from its `<!--` to the next `-->`, whatever markdown makes of the lines
// between: a list, a table or a description cuts through one, and its words were printed again. So the
// parser is asked one thing only, what is code, and a comment there stays only when it is plainly
// shown on purpose: a stray backtick makes code out of a note too.
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import type { Nodes, Root } from 'mdast'
import { EMBED_KINDS } from './simulator.js'

export type HiddenComment = { text: string; line: number; start: number; end: number }

/** The fences the renderer draws as a widget. They are not code shown on purpose, so a comment inside
 *  one is hidden like any other. */
export const WIDGET_FENCES = ['links', 'notes', 'checklist', 'askcard', 'transcript', 'chat', 'page', ...EMBED_KINDS]
const WIDGET_FENCE = new RegExp(`^(?:${WIDGET_FENCES.join('|')})\\b`)

/** Where one piece of code is, and the part of it whose comments are shown on purpose. */
type Code = { from: number; to: number; shownFrom: number; shownTo: number }

/** A fence shows its comments, except on the line that opens it. Backticks show one that starts and
 *  ends inside them, or a bare `<!--`. A single backtick can be a stray one or a mistyped apostrophe,
 *  so a pair of those must also sit tight on what it holds, with no letter or digit before it. A block
 *  made by its indent shows what starts and ends inside it, unless it holds nothing but comments:
 *  that is a note somebody indented. */
function codeIn(markdown: string): Code[] {
  const out: Code[] = []
  // The parser drops a byte order mark before it counts, so its offsets start one short of the source's.
  const mark = markdown.startsWith('\uFEFF') ? 1 : 0
  const visit = (n: Nodes) => {
    if (n.type === 'inlineCode' || n.type === 'code') {
      const from = n.position!.start.offset! + mark
      const to = n.position!.end.offset! + mark
      const source = markdown.slice(from, to)
      const none = { from, to, shownFrom: to, shownTo: to }
      if (n.type === 'code' && /^(?:```|~~~)/.test(source)) {
        const opened = source.indexOf('\n')
        out.push(opened === -1 || WIDGET_FENCE.test(n.lang ?? '') ? none : { from, to, shownFrom: from + opened, shownTo: to })
      } else {
        const stray = n.type === 'code'
          ? !n.value.replace(/<!--[\s\S]*?(?:-->|$)/g, '').trim()
          : /^`(?:\s|[^`][\s\S]*\s`$)/.test(source) || (/^`[^`]/.test(source) && /[\p{L}\p{N}]$/u.test(markdown.slice(Math.max(0, from - 2), from)))
        const whole = [...source.matchAll(/<!--[\s\S]*?-->/g)].pop()
        if (/^`+<!--`+$/.test(source)) out.push({ from, to, shownFrom: from, shownTo: to })
        else out.push(stray || !whole ? none : { from, to, shownFrom: from, shownTo: from + whole.index + whole[0].length })
      }
    }
    if ('children' in n) (n.children as Nodes[]).forEach(visit)
  }
  visit(unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root)
  return out
}

type Found = { start: number; end: number; closed: boolean }

/** Every comment not shown on purpose, in order. One that never ends runs to the end of the body.
 *  Code that starts inside a comment and ends after it was misread, and so was what follows: the pass
 *  ends there, and the next one reads the body without that comment. */
function scan(markdown: string, readCode = true): Found[] {
  const out: Found[] = []
  if (!markdown.includes('<!--')) return out
  const code = readCode ? codeIn(markdown) : []
  for (let start = markdown.indexOf('<!--'); start !== -1; ) {
    const shown = code.find((c) => c.shownFrom <= start && start < c.shownTo)
    if (shown) { start = markdown.indexOf('<!--', shown.shownTo); continue }
    const close = markdown.indexOf('-->', start + 4)
    const end = close === -1 ? markdown.length : close + 3
    out.push({ start, end, closed: close !== -1 })
    if (code.some((c) => start < c.from && c.from < end && end < c.to)) break
    start = markdown.indexOf('<!--', end)
  }
  return out
}

/** How often the parser may be asked about one body. A page with a note that upsets the code after it on
 *  every slide would ask once a slide, for minutes. After this many, no comment counts as shown. */
const MAX_READS = 4

/** The body without its comments, and where each one is in the text as given. Taking one out can change
 *  what the parser calls code further down, so it is asked again until the body it reads has none left:
 *  what is returned is what the page draws. Line breaks stay, so every other line keeps its number.
 *  Words after a comment keep one space at most, and none at the start of a line, where four would make
 *  them code. */
function strip(markdown: string): { body: string; comments: Found[] } {
  const first = scan(markdown)
  if (!first.length) return { body: markdown, comments: [] }
  let body = markdown
  let at = [...Array(markdown.length).keys()] // where each character of `body` is in `markdown`
  let comments: Found[] = []
  for (let reads = 1, found = first; found.length; found = scan(body, ++reads <= MAX_READS)) {
    let next = ''
    const nextAt: number[] = []
    const keep = (from: number, to: number) => {
      next += body.slice(from, to)
      for (let i = from; i < to; i++) nextAt.push(at[i])
    }
    let done = 0
    for (const c of found) {
      const start = at[c.start]
      const end = at[c.end - 1] + 1
      comments = [...comments.filter((o) => o.end <= start || o.start >= end), { start, end, closed: c.closed }]
      keep(done, c.start)
      for (let i = body.indexOf('\n', c.start); i !== -1 && i < c.end; i = body.indexOf('\n', i + 1)) keep(i, i + 1)
      done = c.end
      const space = /[ \t]+(?=\S)/y
      space.lastIndex = c.end
      if (space.test(body)) {
        done = space.lastIndex
        if (!/^$|[\n\t]$|\s\s$/.test(next.slice(-2))) { next += ' '; nextAt.push(at[done - 1]) }
      }
    }
    keep(done, body.length)
    body = next
    at = nextAt
  }
  return { body, comments: comments.sort((a, b) => a.start - b.start) }
}

const lineAt = (markdown: string, offset: number) => markdown.slice(0, offset).split('\n').length

/** A comment's words on one line. In a quote each further line starts with the quote's marks, which are
 *  not its words; `depth` is how many the line it starts on has. */
function wordsIn(markdown: string, start: number, end: number): string {
  const before = markdown.slice(markdown.lastIndexOf('\n', start - 1) + 1, start)
  const marks = /^(?:[ \t>]|(?:[-*+]|\d{1,9}[.)])(?=[ \t])|\[\^[^\]\s]+\]:)*/.exec(before)![0]
  const depth = marks.split('>').length - 1
  const inQuote = new RegExp(`\\n(?:[ \\t]*>){0,${depth}}`, 'g')
  return markdown.slice(start + 4, end - 3).replace(inQuote, '\n').replace(/\s*\n\s*/g, ' ').trim()
}

/** The body as a reader may have it, and everything taken out of it, from one reading. */
export function splitComments(markdown: string): { body: string; comments: HiddenComment[] } {
  const { body, comments } = strip(markdown)
  return { body, comments: comments.map(({ start, end, closed }) => ({
    text: closed ? wordsIn(markdown, start, end) : '', line: lineAt(markdown, start), start, end,
  })) }
}

/** Everything `readerMarkdown` hides, with its words and its place in the text as given. One that never
 *  ends has no words here: what it hides is the rest of the page. */
export function hiddenCommentsOf(markdown: string): HiddenComment[] {
  return splitComments(markdown).comments
}

/** The body as a reader may have it. A comment that never ends hides everything after it. */
export function readerMarkdown(markdown: string): string {
  return strip(markdown).body
}

/** The first comment that would hide too much or show by mistake, for the publish check to refuse. */
export function commentProblem(markdown: string): { line: number; why: string } | null {
  const { body, comments } = strip(markdown)
  const bad = comments.find((c) => !c.closed || markdown.slice(c.start + 4, c.end).includes('<!--'))
  const typed = body.replace(/<![\u2013\u2014]/g, '<!--').replace(/[\u2013\u2014]>/g, '-->')
  const dashed = scan(typed)[0]
  const line = bad ? lineAt(markdown, bad.start) : Infinity
  if (dashed && lineAt(typed, dashed.start) < line)
    return { line: lineAt(typed, dashed.start), why: 'the two hyphens of a hidden comment were turned into a dash here, so it would show. Type <!-- and -->, or put it in a code fence to show it.' }
  if (!bad) return null
  return { line, why: bad.closed
    ? 'another <!-- starts inside this hidden comment, which ends at the first -->, so what follows would show. Close each one before the next starts.'
    : 'a hidden comment starts here and never ends. Close it with -->, or put it in a code fence to show it.' }
}
