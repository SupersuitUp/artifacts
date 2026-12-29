// Draws a page's claims: `[words][^name]` becomes the words with a small number after them, a link to
// the page behind it, and those pages stand once each at the end of the body. Which marks are claims,
// their numbers and their addresses come from the one list of places (deck.ts), never from here. With
// no script a tap jumps to the page at the end.
//
// The number is drawn by CSS from an attribute, so it is in no copied words and in no word the
// read-along counts.
import type { FootnoteDefinition, Nodes, Root, RootContent, Text } from 'mdast'
import { frameWords } from './frame-words.js'
import { claimAt, noteTyped, slidesIn, type Claim, type Place, type Typed } from './deck.js'

/** The node that holds the claims' pages, which is no part of the page's last section. */
export const CLAIM_PAGES = 'artifactClaimPages'
const CLAIM = 'artifactClaim'

type Parent = { children: Nodes[] }
type At = { place: Place; claim: Claim }
type Props = Record<string, unknown>
const propsOf = (n: Nodes) => (n.data as { hProperties: Props }).hProperties
const isParent = (n: Nodes): n is Nodes & Parent => 'children' in n
/** A node of our own, drawn as `tag`. */
export const drawn = (type: string, tag: string, hProperties: Record<string, unknown>, children: Nodes[]) =>
  ({ type, data: { hName: tag, hProperties }, children }) as unknown as RootContent

const addressOf = ({ place, claim }: At) => `${place.id}/${claim.id}`
/** Where a claim's mark stands, for the way back from its page. */
const markOf = (at: At) => `mark:${addressOf(at)}`
const numbers = ({ claim }: At) => ({ dataN: String(claim.n), dataRun: String(claim.run) })

/** Links as their words: a link cannot stand inside a link. */
const unlinked = (nodes: Nodes[]): Nodes[] => nodes.flatMap((n) => {
  if (isParent(n)) n.children = unlinked(n.children)
  return isLink(n) ? (n as Parent).children : [n]
})

const isLink = (n: Nodes): boolean => n.type === 'link' || n.type === 'linkReference'

/** A claim written only inside a link's words can hold no mark there. This puts one with no words right
 *  after the link, so that its page has a number that shows. `nodes` are the slide's. */
function markAfterLinks(nodes: Nodes[], place: Place): void {
  const marksOf = (n: Nodes, intoLinks: boolean): string[] => {
    if (n.type === 'footnoteReference') return [n.identifier]
    if (!isParent(n) || n.type === 'footnoteDefinition' || (!intoLinks && isLink(n))) return []
    return n.children.flatMap((c) => marksOf(c, intoLinks))
  }
  const shown = new Set(nodes.flatMap((n) => marksOf(n, false)))
  const visit = (n: Nodes) => {
    if (!isParent(n) || n.type === 'footnoteDefinition') return
    n.children = n.children.flatMap((c): Nodes[] => {
      if (!isLink(c)) {
        visit(c)
        return [c]
      }
      const hidden = [...new Set(marksOf(c, true))].filter((id) => !shown.has(id) && place.claims.some((x) => x.id === id))
      hidden.forEach((id) => shown.add(id))
      return [c, ...hidden.map((identifier): Nodes => ({ type: 'footnoteReference', identifier }))]
    })
  }
  nodes.forEach(visit)
}

/** The nodes between the brackets, and the text around them. A space typed inside the brackets is not
 *  part of the link. */
function cut(siblings: Nodes[], from: number, at: number, index: number): { before: Nodes[]; words: Nodes[]; after: Nodes[] } {
  const words = siblings.slice(from, index)
  const last = words.length - 1
  const text = (value: string): Nodes[] => (value ? [{ type: 'text', value }] : [])
  let before = (words[0] as Text).value.slice(0, at)
  let first = (words[0] as Text).value.slice(at + 1, last ? undefined : -1)
  before += /^\s*/.exec(first)![0]
  first = first.trimStart()
  const end = last ? (words[last] as Text).value.slice(0, -1) : first
  const after = text(/\s*$/.exec(end)![0])
  const inside = last ? [...text(first), ...words.slice(1, last), ...text(end.trimEnd())] : text(end.trimEnd())
  return { before: text(before), words: inside, after }
}

/** As wide as this, in letters, a claim's last word is held whole to its number. A letter of Chinese or
 *  Japanese is as wide as two. In the largest heading that still fits on the narrowest phone. */
const MAX_HELD = 12
const HELD_LETTERS = 3
const letters = (s: string) => Array.from(new Intl.Segmenter().segment(s), (x) => x.segment)

/** What of a claim's last text is held to the number: its last word, or only the end of a long one. */
function heldEnd(value: string): string {
  const word = letters(/\S*$/.exec(value)![0])
  const wide = word.reduce((n, c) => n + (c.codePointAt(0)! >= 0x1100 ? 2 : 1), 0)
  return (wide <= MAX_HELD ? word : word.slice(-HELD_LETTERS)).join('')
}

/** Puts the number after a claim's words, held to the end of them, so that no line starts with it. */
function addNumber(parent: Parent, number: Nodes): void {
  const last = parent.children.at(-1)
  if (last?.type === 'emphasis' || last?.type === 'strong') return addNumber(last as Parent, number)
  const held = last?.type === 'text' ? heldEnd(last.value) : ''
  if (held) {
    const rest = (last as Text).value.slice(0, -held.length)
    parent.children.splice(-1, 1, ...(rest ? [{ type: 'text', value: rest } as Text] : []))
  }
  parent.children.push(drawn('artifactClaimEnd', 'span', { className: ['artifact-claim-end'] }, [...(held ? [{ type: 'text', value: held } as Text] : []), number]) as Nodes)
}

/** Finds the claims. It goes straight after remark-gfm: anything that cuts or adds text before it
 *  would change what stands between the brackets. `format` is the page's: a deck says a claim's number
 *  on its slide, an ordinary page the one that runs through the page. */
export function remarkClaims({ places, format, lang }: { places: Place[]; format?: 'deck'; lang?: string }) {
  const say = frameWords(lang).claim
  return (tree: Root, file: { toString(): string }) => {
    // Where each claim's page is opened from first: its own address.
    const home = new Map<string, At>()
    for (const place of places) for (const claim of place.claims) if (!home.has(claim.id)) home.set(claim.id, { place, claim })
    if (!home.size) return
    const typed: Typed = noteTyped(tree, String(file))

    /** `called` is what this mark's own brackets hold. One slide can claim a page twice, in other words. */
    const mark = (at: At, words: Nodes[], called = at.claim.words) => {
      const a = drawn(CLAIM, 'a', {
        className: ['artifact-claim'], href: `#${addressOf(at)}`, dataClaim: at.claim.id, dataSlideOf: at.place.id, ...numbers(at),
        ariaHasPopup: 'dialog', ariaLabel: say.name(called, format === 'deck' ? at.claim.n : at.claim.run),
      }, unlinked(words)) as Nodes
      addNumber(a as unknown as Parent, drawn('artifactClaimNumber', 'span', { className: ['artifact-claim-n'], ...numbers(at), ariaHidden: 'true' }, []) as Nodes)
      return a
    }

    /** `place` is the slide these nodes are on, null where a claim is only its words: inside a footnote's
     *  page, from which nothing opens, and inside a link, which cannot hold another (markAfterLinks). */
    const join = (parent: Parent, place: Place | null) => {
      const kids = parent.children
      for (let i = kids.length - 1; i >= 0; i--) {
        const n = kids[i]
        if (n.type === 'footnoteReference' && home.has(n.identifier)) {
          const c = claimAt(kids, i, typed)
          const { before, words, after } = c ? cut(kids, c.from, c.at, i) : { before: [], words: [], after: [] }
          const claim = place?.claims.find((x) => x.id === n.identifier)
          const from = c ? c.from : i
          kids.splice(from, i - from + 1, ...before, ...(place ? [mark(claim ? { place, claim } : home.get(n.identifier)!, words, c?.words)] : words), ...after)
          i = from
        } else if (isParent(n)) join(n, ['footnoteDefinition', 'link', 'linkReference'].includes(n.type) ? null : place)
      }
    }
    slidesIn(tree).forEach(({ nodes }, i) => {
      // A block is never itself a mark, so joining inside each leaves the tree's own list as it was.
      if (!places[i]) return
      markAfterLinks(nodes, places[i])
      join({ children: nodes }, places[i])
    })

    // The first mark with an address is the one its page leads back to.
    const marked = new Set<string>()
    const address = (n: Nodes) => {
      if ((n.type as string) === CLAIM) {
        const props = propsOf(n)
        const id = `mark:${String(props.href).slice(1)}`
        if (!marked.has(id)) props.id = id
        marked.add(id)
      } else if (isParent(n)) n.children.forEach(address)
    }
    address(tree)

    // Each page leaves the place it was written in. The first of two with one name is the one that opens.
    const pages = new Map<string, FootnoteDefinition>()
    const take = (parent: Parent) => {
      parent.children = parent.children.filter((n) => {
        if (isParent(n)) take(n)
        if (n.type !== 'footnoteDefinition' || !home.has(n.identifier)) return true
        if (!pages.has(n.identifier)) pages.set(n.identifier, n)
        return false
      })
    }
    take(tree as Parent)
    tree.children.push(drawn(CLAIM_PAGES, 'section', { dataClaimPages: '', dataNospeak: '', ariaLabel: say.pages }, [...home].map(([id, at]) => {
      // Every slide that opens this page has an address for it, and each of them is here.
      const all = places.flatMap((place) => place.claims.filter((c) => c.id === id).map((claim) => ({ place, claim })))
      const body = [...((pages.get(id)?.children ?? []) as Nodes[])]
      // An open claim in a deck has its own way to close.
      const back = format === 'deck' ? [] : all.filter((o) => marked.has(markOf(o))).flatMap((o): Nodes[] => [
        { type: 'text', value: ' ' },
        drawn('artifactClaimBack', 'a', { href: `#${markOf(o)}`, dataClaimBack: '', ariaLabel: say.back(o.claim.run) }, [{ type: 'text', value: '↩' }]) as Nodes,
      ])
      const last = body.at(-1)
      if (back.length && last?.type === 'paragraph') last.children.push(...(back as typeof last.children))
      else if (back.length) body.push({ type: 'paragraph', children: back.slice(1) } as Nodes)
      return drawn('artifactClaimPage', 'div', { dataClaimPage: id, id: addressOf(at), ...numbers(at) }, [
        ...all.filter((o) => o.claim !== at.claim).map((o) => drawn('artifactClaimAddress', 'span', { id: addressOf(o) }, []) as Nodes),
        drawn('artifactClaimWords', 'p', { dataClaimWords: '' }, [{ type: 'text', value: at.claim.words }]) as Nodes,
        ...body,
      ]) as Nodes
    })))
  }
}

/** How claims look on an ordinary page, in the page's own colours. */
export const CLAIM_CSS =
  '.artifact-claim{scroll-margin-top:6rem;color:inherit;text-decoration:none;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
  '.artifact-claim-end{white-space:nowrap}' +
  '.artifact-claim-n::after{content:attr(data-run);margin-left:.15em;font-size:.68em;font-style:normal;font-weight:600;line-height:0;vertical-align:super;color:var(--a-accent)}' +
  '.artifact-claim:hover{text-decoration:underline;text-decoration-color:var(--a-line-strong);text-underline-offset:.2em}' +
  '.artifact-claim:focus-visible{outline:2px solid var(--a-accent);outline-offset:2px;border-radius:2px}' +
  '[data-claim-pages]{margin-top:3rem;border-top:1px solid var(--a-line)}' +
  '[data-claim-page]{margin-top:2rem;scroll-margin-top:6rem}' +
  '[data-claim-page]>span{scroll-margin-top:6rem}' +
  '[data-claim-page]::before{content:attr(data-run);float:left;margin-right:.6em;font-weight:600;color:var(--a-accent)}' +
  '[data-claim-back]{padding:0 .3em;text-decoration:none;color:var(--a-accent)}' +
  '[data-claim-words]{margin:0;font-weight:600;color:var(--a-strong)}'
