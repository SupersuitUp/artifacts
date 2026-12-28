// Draws a page's claims: `[words][^name]` becomes the words with a small number after them, a link to
// the page behind it, and those pages stand once each at the end of the body. Which marks are claims,
// their numbers and their addresses come from the one list of places (deck.ts), never from here. With
// no script a tap jumps to the page at the end.
//
// The number is drawn by CSS from an attribute, so it is in no copied words and in no word the
// read-along counts.
import type { FootnoteDefinition, Nodes, Root, RootContent, Text } from 'mdast'
import { claimAt, noteTyped, slidesIn, type Claim, type Place, type Typed } from './deck.js'

/** The node that holds the claims' pages, which is no part of the page's last section. */
export const CLAIM_PAGES = 'artifactClaimPages'
const CLAIM = 'artifactClaim'
const NUMBER = 'artifactClaimNumber'

type Parent = { children: Nodes[] }
type At = { place: Place; claim: Claim }
const isParent = (n: Nodes): n is Nodes & Parent => 'children' in n
/** A node of our own, drawn as `tag`. */
const drawn = (type: string, tag: string, hProperties: Record<string, unknown>, children: Nodes[]) =>
  ({ type, data: { hName: tag, hProperties }, children }) as unknown as RootContent

const addressOf = ({ place, claim }: At) => `${place.id}/${claim.id}`
const numbers = ({ claim }: At) => ({ dataN: String(claim.n), dataRun: String(claim.run) })

/** Links as their words: a link cannot stand inside a link. */
const unlinked = (nodes: Nodes[]): Nodes[] => nodes.flatMap((n) => {
  if (isParent(n)) n.children = unlinked(n.children)
  return n.type === 'link' || n.type === 'linkReference' ? (n.children as Nodes[]) : [n]
})

/** The nodes between the brackets, and what stands before them in the text that holds the first. */
function cut(siblings: Nodes[], from: number, at: number, index: number): { before: Nodes[]; words: Nodes[] } {
  const words = siblings.slice(from, index)
  const before = (words[0] as Text).value.slice(0, at)
  words[0] = { ...words[0], value: (words[0] as Text).value.slice(at + 1) } as Text
  const last = words.length - 1
  words[last] = { ...words[last], value: (words[last] as Text).value.slice(0, -1).trimEnd() } as Text
  return { before: before ? [{ type: 'text', value: before }] : [], words: words.filter((n) => n.type !== 'text' || n.value) }
}

/** Finds the claims. It goes straight after remark-gfm: anything that cuts or adds text before it
 *  would change what stands between the brackets. `format` is the page's: a deck says a claim's number
 *  on its slide, an ordinary page the one that runs through the page. */
export function remarkClaims({ places, format }: { places: Place[]; format?: 'deck' }) {
  return (tree: Root, file: { toString(): string }) => {
    // Where each claim's page is opened from first: its own address.
    const home = new Map<string, At>()
    for (const place of places) for (const claim of place.claims) if (!home.has(claim.id)) home.set(claim.id, { place, claim })
    if (!home.size) return
    const typed: Typed = noteTyped(tree, String(file))

    const mark = (at: At, words: Nodes[]) => drawn(CLAIM, 'a', {
      className: ['artifact-claim'], href: `#${addressOf(at)}`, dataClaim: at.claim.id, dataSlideOf: at.place.id, ...numbers(at),
      ariaHasPopup: 'dialog', ariaLabel: `${at.claim.words}, claim ${format === 'deck' ? at.claim.n : at.claim.run}`,
    }, unlinked(words)) as Nodes

    /** `place` is the slide these nodes are on, null inside a footnote's page: nothing opens from there. */
    const join = (parent: Parent, place: Place | null) => {
      const kids = parent.children
      for (let i = kids.length - 1; i >= 0; i--) {
        const n = kids[i]
        if (n.type === 'footnoteReference' && home.has(n.identifier)) {
          const c = claimAt(kids, i, typed)
          const { before, words } = c ? cut(kids, c.from, c.at, i) : { before: [], words: [] }
          const claim = place?.claims.find((x) => x.id === n.identifier)
          const from = c ? c.from : i
          kids.splice(from, i - from + 1, ...before, ...(place ? [mark(claim ? { place, claim } : home.get(n.identifier)!, words)] : words))
          i = from
        } else if (isParent(n)) join(n, n.type === 'footnoteDefinition' ? null : place)
      }
    }
    slidesIn(tree).forEach(({ nodes }, i) => {
      // A block is never itself a mark, so joining inside each leaves the tree's own list as it was.
      if (places[i]) join({ children: nodes }, places[i])
    })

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
    tree.children.push(drawn(CLAIM_PAGES, 'section', { dataClaimPages: '', dataNospeak: '' }, [...home].map(([id, at]) => {
      // The other slides that open this page have an address each, and it is here too.
      const others = places.flatMap((place) => place.claims.filter((c) => c.id === id && c !== at.claim).map((claim) => ({ place, claim })))
      return drawn('artifactClaimPage', 'div', { dataClaimPage: id, id: addressOf(at), ...numbers(at) }, [
        ...others.map((o) => drawn('artifactClaimAddress', 'span', { id: addressOf(o) }, []) as Nodes),
        drawn('artifactClaimWords', 'p', { dataClaimWords: '' }, [{ type: 'text', value: at.claim.words }]) as Nodes,
        ...((pages.get(id)?.children ?? []) as Nodes[]),
      ]) as Nodes
    })))
  }
}

/** Past this, a last word is left free to break: it could be wider than a phone. */
const MAX_HELD_CHARS = 24

/** Puts the number after each claim's words, held to the last of them so a line never breaks between.
 *  It goes after the definitions: a defined term must still be one piece of text when they look for it. */
export function remarkClaimNumbers() {
  return (tree: Root) => {
    const end = (parent: Parent, number: Nodes) => {
      const last = parent.children.at(-1)
      if (last?.type === 'emphasis' || last?.type === 'strong') return end(last as Parent, number)
      const word = last?.type === 'text' ? /\S+$/.exec(last.value)?.[0] : undefined
      const held: Nodes[] = []
      if (word && word.length <= MAX_HELD_CHARS) {
        const rest = (last as Text).value.slice(0, -word.length)
        parent.children.splice(-1, 1, ...(rest ? [{ type: 'text', value: rest } as Text] : []))
        held.push({ type: 'text', value: word })
      }
      parent.children.push(drawn('artifactClaimEnd', 'span', { className: ['artifact-claim-end'] }, [...held, number]) as Nodes)
    }
    const visit = (n: Nodes) => {
      if ((n.type as string) === CLAIM) {
        const { dataN, dataRun } = (n.data as { hProperties: Record<string, unknown> }).hProperties
        end(n as unknown as Parent, drawn(NUMBER, 'span', { className: ['artifact-claim-n'], dataN, dataRun, ariaHidden: 'true' }, []) as Nodes)
      } else if (isParent(n)) n.children.forEach(visit)
    }
    visit(tree)
  }
}

/** How claims look on an ordinary page, in the page's own colours. */
export const CLAIM_CSS =
  '.artifact-claim{color:inherit;text-decoration:none;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
  '.artifact-claim-end{white-space:nowrap}' +
  '.artifact-claim-n::after{content:attr(data-run);margin-left:.15em;font-size:.68em;font-style:normal;font-weight:600;line-height:0;vertical-align:super;color:var(--a-accent)}' +
  '.artifact-claim:hover{text-decoration:underline;text-decoration-color:var(--a-line-strong);text-underline-offset:.2em}' +
  '.artifact-claim:focus-visible{outline:2px solid var(--a-accent);outline-offset:2px;border-radius:2px}' +
  '[data-claim-pages]{margin-top:3rem;border-top:1px solid var(--a-line)}' +
  '[data-claim-page]{margin-top:2rem;scroll-margin-top:6rem}' +
  '[data-claim-page]>span{scroll-margin-top:6rem}' +
  '[data-claim-page]::before{content:attr(data-run);float:left;margin-right:.6em;font-weight:600;color:var(--a-accent)}' +
  '[data-claim-words]{margin:0;font-weight:600;color:var(--a-strong)}'
