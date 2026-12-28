// Hidden comments (`<!-- ... -->`) are for whoever writes a page, never for its reader: a presenter's
// note, where a claim was checked. The renderer escapes raw HTML, so before this they were printed as
// words. A comment runs from its `<!--` to the next `-->`, whatever markdown makes of the lines
// between: a list, a table or a description cuts through one, and its words were printed again. So the
// parser is asked one thing only, what is code: a comment shown on purpose there stays.
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import type { Nodes, Root } from 'mdast'
import { EMBED_KINDS } from './simulator.js'

export type HiddenComment = { text: string; line: number; start: number; end: number }

/** The fences the renderer draws as a widget. They are not code shown on purpose, so a comment inside
 *  one is hidden like any other. */
export const WIDGET_FENCES = ['links', 'notes', 'checklist', 'askcard', 'transcript', ...EMBED_KINDS]
const WIDGET_FENCE = new RegExp(`^(?:${WIDGET_FENCES.join('|')})\\b`)

/** Where code shown on purpose starts and ends, in source order. */
function codeIn(markdown: string): [number, number][] {
  const out: [number, number][] = []
  // The parser drops a byte order mark before it counts, so its offsets start one short of the source's.
  const mark = markdown.startsWith('\uFEFF') ? 1 : 0
  const visit = (n: Nodes) => {
    if (n.type === 'inlineCode' || (n.type === 'code' && !WIDGET_FENCE.test(n.lang ?? '')))
      out.push([n.position!.start.offset! + mark, n.position!.end.offset! + mark])
    if ('children' in n) (n.children as Nodes[]).forEach(visit)
  }
  visit(unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root)
  return out
}

/** Every comment outside code, in order. One that never ends runs to the end of the body. */
function scan(markdown: string): (HiddenComment & { closed: boolean })[] {
  const out: (HiddenComment & { closed: boolean })[] = []
  if (!markdown.includes('<!--')) return out
  const code = codeIn(markdown)
  let cut = 0 // where the last comment ended: code that began inside a comment is not code
  for (let start = markdown.indexOf('<!--'); start !== -1; ) {
    const shown = code.find(([from, to]) => from >= cut && from <= start && start < to)
    if (shown) { start = markdown.indexOf('<!--', shown[1]); continue }
    const close = markdown.indexOf('-->', start + 4)
    cut = close === -1 ? markdown.length : close + 3
    const text = markdown.slice(start + 4, close === -1 ? cut : close).replace(/\s*\n\s*/g, ' ').trim()
    out.push({ text, line: markdown.slice(0, start).split('\n').length, start, end: cut, closed: close !== -1 })
    start = markdown.indexOf('<!--', cut)
  }
  return out
}

/** The body without one comment. Its line breaks stay, so every other line keeps its number. Words
 *  after it keep one space at most, and none at the start of a line, where four would make them code. */
function without(markdown: string, c: HiddenComment): string {
  const before = markdown.slice(0, c.start) + markdown.slice(c.start, c.end).replace(/[^\n]/g, '')
  const space = /^$|[\n\t]$|\s\s$/.test(before.slice(-2)) ? '' : ' '
  return before + markdown.slice(c.end).replace(/^[ \t]+(?=\S)/, space)
}

/** Taking a comment out can change what the parser calls code further down, so it is asked again until
 *  the body it reads has none left: what is returned is what the page draws. */
function strip(markdown: string): { body: string; unclosed: number | null } {
  let body = markdown
  let unclosed: number | null = null
  for (let found = scan(body); found.length; found = scan(body)) {
    unclosed ??= found.find((c) => !c.closed)?.line ?? null
    for (const c of found.reverse()) body = without(body, c)
  }
  return { body, unclosed }
}

/** Each comment that ends, with its words. One that never ends is left out: its words are the page's. */
export function hiddenCommentsOf(markdown: string): HiddenComment[] {
  return scan(markdown).flatMap(({ closed, ...c }) => (closed ? [c] : []))
}

/** The body as a reader may have it. A comment that never ends hides everything after it. */
export function readerMarkdown(markdown: string): string {
  return strip(markdown).body
}

/** The line of a comment that never ends, or null. The publish check refuses the page over it. */
export function unclosedCommentLine(markdown: string): number | null {
  return strip(markdown).unclosed
}
