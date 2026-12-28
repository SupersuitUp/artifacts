// Hidden comments (`<!-- ... -->`) are for whoever writes a page, never for its reader: a presenter's
// note, where a claim was checked. The renderer escapes raw HTML, so before this they were printed as
// words. Found by the parser, not by a pattern over the text, so one shown on purpose inside code stays.
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import type { Nodes, Root } from 'mdast'

export type HiddenComment = { text: string; line: number; start: number; end: number }

export function hiddenCommentsOf(markdown: string): HiddenComment[] {
  if (!markdown.includes('<!--')) return []
  const out: HiddenComment[] = []
  // The parser drops a byte order mark before it counts, so its offsets start one short of the source's.
  const mark = markdown.startsWith('\uFEFF') ? 1 : 0
  const visit = (n: Nodes) => {
    if (n.type === 'html') {
      // The node's own text can lose indentation (inside a footnote), so the source slice is searched.
      const from = n.position!.start.offset! + mark, slice = markdown.slice(from, n.position!.end.offset! + mark)
      for (const m of slice.matchAll(/<!--([\s\S]*?)-->/g)) {
        const start = from + m.index!
        out.push({ text: m[1].replace(/\s*\n\s*/g, ' ').trim(), line: markdown.slice(0, start).split('\n').length, start, end: start + m[0].length })
      }
    }
    if ('children' in n) (n.children as Nodes[]).forEach(visit)
  }
  visit(unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root)
  return out
}

/** The body as a reader may have it. Line breaks inside a comment stay, so every other line keeps its number. */
export function readerMarkdown(markdown: string): string {
  let out = markdown
  for (const c of hiddenCommentsOf(markdown).reverse()) out = out.slice(0, c.start) + out.slice(c.start, c.end).replace(/[^\n]/g, '') + out.slice(c.end)
  return out
}
