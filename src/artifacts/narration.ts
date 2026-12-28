// The text a narrator reads for an artifact, derived from the markdown TREE with the
// same skip rules the renderer marks in the markup (data-nospeak, link cards, code,
// footnotes), so the words on screen are exactly the words spoken. The client-side
// highlighter skips the same nodes, which is what keeps the two in step.
//
// Built from the tree rather than the rendered HTML because Next refuses
// react-dom/server inside app code. Any block the renderer adds must be mirrored here.
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import type { Nodes, Root, RootContent, PhrasingContent } from 'mdast'
import { readerMarkdown } from './hidden-comments.js'
import { headingName, nameOf, noteTyped, withoutBrackets, type Typed } from './deck.js'

const CALLOUT = /^\[!(note|warning)\]\s*/i

/** With `typed`, the words without the brackets of a claim, which the page does not draw either. */
function inline(nodes: PhrasingContent[], typed?: Typed): string {
  const said = nodes.map((n) => {
    switch (n.type) {
      case 'text':
      case 'inlineCode':
        return n.value
      case 'emphasis':
      case 'strong':
      case 'delete':
      case 'link':
      case 'linkReference':
        return inline(n.children as PhrasingContent[], typed)
      case 'break':
        return ' '
      // footnoteReference, image, imageReference, html: not spoken
      default:
        return ''
    }
  })
  return typed ? withoutBrackets(nodes as Nodes[], said, typed) : said.join('')
}

function blocks(nodes: RootContent[], out: string[], typed?: Typed): void {
  for (const n of nodes) {
    switch (n.type) {
      case 'heading': {
        const said = inline(n.children, typed)
        out.push(nameOf(n) ? headingName(said).text : said)
        break
      }
      case 'paragraph':
        out.push(inline(n.children as PhrasingContent[], typed))
        break
      case 'blockquote': {
        const inner: string[] = []
        blocks(n.children as RootContent[], inner, typed)
        if (inner.length) inner[0] = inner[0].replace(CALLOUT, '')
        out.push(...inner)
        break
      }
      case 'list':
        for (const item of n.children) blocks(item.children as RootContent[], out, typed)
        break
      case 'table':
        for (const row of n.children) {
          out.push(row.children.map((c) => inline(c.children as PhrasingContent[], typed)).join(', '))
        }
        break
      // code (including ```links), image, footnoteDefinition, thematicBreak, html: not spoken
      default:
        break
    }
  }
}

function clean(lines: string[]): string {
  return lines
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

export function narrationTextFromMarkdown(markdown: string): string {
  // The body the page draws: words after a hidden comment on its line are on the page, so they are read.
  const body = readerMarkdown(markdown)
  const tree = unified().use(remarkParse).use(remarkGfm).parse(body) as Root
  const out: string[] = []
  // `][^` is in every claim: a page without it is read as it always was.
  blocks(tree.children, out, /\]\[\^/.test(body) ? noteTyped(tree, body) : undefined)
  return clean(out)
}

// The subtitle renders between the title and the summary with no data-nospeak, so the
// highlighter expects it there; leaving it out made the narrator skip the page's first line.
export function narrationText(input: { title: string; subtitle?: string; summary: string; markdown: string }): string {
  return [input.title.trim(), (input.subtitle ?? '').trim(), input.summary.trim(), narrationTextFromMarkdown(input.markdown)]
    .filter(Boolean)
    .join('\n')
}

/** Tokens the highlighter and the timings agree on: whitespace-split, lowercased, letters and digits only. */
export function normalizeWord(w: string): string {
  return w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}
