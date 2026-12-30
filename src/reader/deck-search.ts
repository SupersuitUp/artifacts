// Finds a deck's slides and claims by what someone types into Contents. It forgives a typing mistake,
// knows a few words that ask for the same thing, and puts a question that the deck's writer said a
// claim answers (`ask:`) above everything else. Pure.
import type { DeckOutline } from '../artifacts/deck.js'

export type DeckHit = { slide: string; claim?: string; score: number }

/** What a question is matched against, and how much each is worth. */
const WORTH = { asks: 10, title: 6, text: 2 }
type Field = keyof typeof WORTH

const STOP = new Set(('a an the and or of to for with by at in on from that this these those it its ' +
  'i you your my me we our us they their he she is am be are was were been do does did have has had ' +
  'can could would will should what which who where when why how about please tell much many').split(' '))

/** Words that ask for the same thing. */
const GROUPS = [['cost', 'price', 'pricing'], ['job', 'work', 'career'], ['start', 'begin'],
  ['help', 'support'], ['risk', 'danger'], ['money', 'funding'],
  ['price', 'cost', 'pay'], ['chatgpt', 'claude', 'chatbot'], ['privacy', 'private', 'data', 'see'],
  ['secure', 'safe', 'hack', 'security'], ['cancel', 'leave', 'quit', 'stop'],
  ['hallucinate', 'wrong', 'mistake'], ['iphone', 'phone'], ['android', 'phone'],
  ['windows', 'pc', 'computer'], ['mac', 'computer'], ['confidential', 'private', 'sensitive'],
  ['staff', 'team'], ['employee', 'team']]

/** Letters and digits of any language. */
const every = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
const unique = <T,>(list: T[]): T[] => [...new Set(list)]

function stem(word: string): string {
  if (word.length <= 3) return word
  return word.replace(/ies$/, 'y').replace(/(ch|sh|ss|x)es$/, '$1')
    .replace(/([^s])s$/, '$1').replace(/(.{3})(ing|ed)$/, '$1')
    .replace(/([bdgmnprt])\1$/, '$1').replace(/(.{4})e$/, '$1')
}
const ROOTS = GROUPS.map((g) => g.map(stem))

/** One letter missing, added, changed, or two swapped, in a word of five letters or more. */
function typo(a: string, b: string): boolean {
  if (a.length > b.length) return typo(b, a)
  if (b.length < 5 || b.length - a.length > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1)
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
}

/** How alike two questions are, common words included: "How much is it?" is made of nothing else. */
function alike(a: Set<string>, b: Set<string>): number {
  let same = 0
  for (const w of a) if (b.has(w)) same++
  return same / (a.size + b.size - same || 1)
}

/** The most words of a question that are looked for. */
const MOST_TERMS = 12
export const MOST_TYPED = 200

/** One slide or claim: the different words of each field, by their place in `Index.words`, and the
 *  stems of each question that its writer said it answers. */
type Target = { slide: string; claim?: string; fields: [worth: number, words: number[]][]; asks: Set<string>[] }
/** A deck's words, split and stemmed once. Contents asks again at every key. */
type Index = { words: { word: string; root: string; common: boolean }[]; targets: Target[] }
const indexes = new WeakMap<DeckOutline[], Index>()

function indexOf(places: DeckOutline[]): Index {
  const known = indexes.get(places)
  if (known) return known
  const words: Index['words'] = []
  const seen = new Map<string, number>()
  const numbers = (text: string) => unique(every(text)).map((word) => {
    let k = seen.get(word)
    if (k === undefined) {
      seen.set(word, k = words.length)
      words.push({ word, root: stem(word), common: STOP.has(word) })
    }
    return k
  })
  const target = (slide: string, claim: string | undefined, of: Record<Field, string[]>): Target => ({
    slide, claim,
    fields: (Object.keys(WORTH) as Field[]).map((field) => [WORTH[field], numbers(of[field].join(' '))]),
    asks: of.asks.map((ask) => new Set(numbers(ask).map((k) => words[k].root))),
  })
  const targets = places.flatMap((p) => [
    target(p.id, undefined, { asks: [], title: [p.title], text: [p.text] }),
    ...p.claims.map((c) => target(p.id, c.id, { asks: c.asks, title: [c.words, c.title], text: [c.text] })),
  ])
  const index = { words, targets }
  indexes.set(places, index)
  return index
}

/** The slides and claims that answer `query`, the best first. With nothing typed, every slide in order. */
export function searchDeck(places: DeckOutline[], query: string): DeckHit[] {
  const typed = every(query.slice(0, MOST_TYPED))
  if (!typed.length) return places.map(({ id }) => ({ slide: id, score: 0 }))
  const { words, targets } = indexOf(places)
  const real = unique(typed.filter((w) => !STOP.has(w)))
  const roots = new Map(unique(typed).map((w) => [w, stem(w)]))
  const asked = new Set(roots.values())
  // A question of common words only is matched on those.
  const terms = (real.length ? real : unique(typed)).slice(0, MOST_TERMS).map((term) => {
    const root = roots.get(term)!
    return { term, root, aliases: ROOTS.filter((g) => g.includes(root)).flat(), unfinished: term === typed.at(-1) && term.length > 1 }
  })

  // How near each word of the deck is to each term, found once for the whole deck.
  const near = new Map<number, [term: number, share: number][]>()
  words.forEach(({ word, root, common }, k) => {
    if (common && real.length) return
    terms.forEach((t, i) => {
      const share = root === t.root ? 1 : t.aliases.includes(root) ? 0.8 : typo(t.term, word) ? 0.75 : t.unfinished && word.startsWith(t.term) ? 0.7 : 0
      if (!share) return
      const shares = near.get(k)
      if (shares) shares.push([i, share])
      else near.set(k, [[i, share]])
    })
  })

  const score = ({ fields, asks }: Target): number => {
    const best = new Map<number, number>()
    for (const [worth, held] of fields) for (const k of held) for (const [i, share] of near.get(k) ?? []) {
      if (share * worth > (best.get(i) ?? 0)) best.set(i, share * worth)
    }
    const points = [...best.values()]
    const phrase = Math.max(0, ...asks.map((ask) => alike(asked, ask)))
    // One weak word out of several is not an answer.
    if (phrase < 0.6 && (!points.length || (terms.length > 1 && points.length === 1 && points[0] < 6))) return 0
    return points.reduce((a, b) => a + b, 0) * points.length / terms.length + 12 * phrase
  }

  return targets.map((t): DeckHit => ({ slide: t.slide, ...(t.claim === undefined ? {} : { claim: t.claim }), score: score(t) }))
    .filter((hit) => hit.score > 0).sort((a, b) => b.score - a.score)
}
