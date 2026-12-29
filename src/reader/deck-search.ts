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
function alike(a: string[], b: string[]): number {
  const same = a.filter((w) => b.includes(w)).length
  return same / (a.length + b.length - same || 1)
}

/** The slides and claims that answer `query`, the best first. With nothing typed, every slide in order. */
export function searchDeck(places: DeckOutline[], query: string): DeckHit[] {
  const typed = every(query)
  if (!typed.length) return places.map(({ id }) => ({ slide: id, score: 0 }))
  const asked = unique(typed.map(stem))
  const real = unique(typed.filter((w) => !STOP.has(w)))
  // A question of common words only is matched on those.
  const terms = real.length ? real : unique(typed)
  const wordsOf = (text: string) => every(text).filter((w) => !real.length || !STOP.has(w))
  const targets = terms.map((term) => {
    const root = stem(term)
    return { term, root, aliases: ROOTS.filter((g) => g.includes(root)).flat(), unfinished: term === typed.at(-1) && term.length > 1 }
  })

  const score = (fields: Record<Field, string[]>): number => {
    const best = new Map<string, number>()
    for (const field of Object.keys(WORTH) as Field[]) {
      for (const word of wordsOf(fields[field].join(' '))) {
        for (const t of targets) {
          const root = stem(word)
          const share = root === t.root ? 1 : t.aliases.includes(root) ? 0.8 : typo(t.term, word) ? 0.75 : t.unfinished && word.startsWith(t.term) ? 0.7 : 0
          if (share && share * WORTH[field] > (best.get(t.term) ?? 0)) best.set(t.term, share * WORTH[field])
        }
      }
    }
    const points = [...best.values()]
    const phrase = Math.max(0, ...fields.asks.map((ask) => alike(asked, unique(every(ask).map(stem)))))
    // One weak word out of several is not an answer.
    if (phrase < 0.6 && (!points.length || (terms.length > 1 && points.length === 1 && points[0] < 6))) return 0
    return points.reduce((a, b) => a + b, 0) * points.length / terms.length + 12 * phrase
  }

  return places.flatMap((p): DeckHit[] => [
    { slide: p.id, score: score({ asks: [], title: [p.title], text: [p.text] }) },
    ...p.claims.map((c) => ({ slide: p.id, claim: c.id, score: score({ asks: c.asks, title: [c.words, c.title], text: [c.text] }) })),
  ]).filter((hit) => hit.score > 0).sort((a, b) => b.score - a.score)
}
