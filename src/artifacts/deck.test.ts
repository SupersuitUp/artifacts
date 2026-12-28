import { describe, expect, it } from 'vitest'
import { claimAt, deckProblems, headingName, placesOf, PLACE_NAME } from './deck.js'

const DECK = `Words on the cover.

## A supersuit is [an **AI** on your computer][^own] that [knows your work][^knows]. {#what}
*So, what is it?*

<!-- Say this slowly. -->
Pluma is who you talk to.

## Your files stay [with you][^own] {#sees}

[^own]:
    <!-- source: checked 2026-12-28 -->
    ### Three parts
    One is yours.

[^knows]:
    <!-- ask: does it read my texts, catch me up -->
    <!-- Only if they ask. -->
    ### It learns
    Say it.
`
const page = { title: 'What is it?' }

describe('placesOf', () => {
  const places = placesOf(DECK, page)
  it('is the cover, then one place for each large heading', () => {
    expect(places.map((p) => [p.n, p.id, p.title])).toEqual([
      [1, 'cover', 'What is it?'],
      [2, 'what', 'A supersuit is an AI on your computer that knows your work.'],
      [3, 'sees', 'Your files stay with you'],
    ])
  })
  it('numbers claims from 1 on each slide, and straight through the page', () => {
    expect(places.map((p) => p.claims.map((c) => [c.id, c.n, c.run, c.words]))).toEqual([
      [], [['own', 1, 1, 'an AI on your computer'], ['knows', 2, 2, 'knows your work']], [['own', 1, 3, 'with you']],
    ])
  })
  it('keeps the presenter\'s notes, and never the source line', () => {
    expect(places[1].notes).toEqual(['Say this slowly.'])
    expect(places[1].claims[1].notes).toEqual(['Only if they ask.'])
    expect(JSON.stringify(places)).not.toContain('checked 2026')
  })
  it('keeps the words people ask with', () => {
    expect(places[1].claims[1].asks).toEqual(['does it read my texts', 'catch me up'])
  })
  it('a page with no heading is one slide', () => {
    expect(placesOf('Just words.', page)).toHaveLength(1)
  })
  it('names a heading that has none by its words, once each', () => {
    expect(placesOf('## Same\n\n## Same\n\n## 3 rules', page).map((p) => p.id)).toEqual(['cover', 'same', 'same-1', 's-3-rules'])
  })
})

describe('placesOf, on the shapes people write', () => {
  const claims = (md: string) => placesOf(md, page).flatMap((p) => p.claims)
  it('numbers a claim used twice on one slide once', () => {
    expect(claims('[a][^x], [b][^y] and [a again][^x]\n\n[^x]: X\n\n[^y]: Y').map((c) => [c.id, c.n, c.run, c.words])).toEqual([['x', 1, 1, 'a'], ['y', 2, 2, 'b']])
  })
  it.each([
    ['a table cell', '| a |\n|---|\n| [two *words*][^x] |\n\n[^x]: X'],
    ['a list item', '- one\n- [two *words*][^x]\n\n[^x]: X'],
    ['bold', '**[two *words*][^x]**\n\n[^x]: X'],
    ['a quote, over two lines', '> [two\n> *words*][^x]\n\n[^x]: X'],
    ['a link inside the words', '[two [words](https://example.com)][^x]\n\n[^x]: X'],
    ['brackets inside the words', '[[two] words][^x]\n\n[^x]: X'],
  ])('finds a claim in %s', (_, md) => {
    expect(claims(md).map((c) => c.words.replace(/[[\]]/g, ''))).toEqual(['two words'])
  })
  it('leaves a plain footnote, and the page of one, out of the claims and the words', () => {
    const [cover] = placesOf('A note.[^1] More [^1]\n\n[^1]: Just a note.\n    <!-- mine -->', page)
    expect(cover).toMatchObject({ claims: [], notes: [], text: 'A note. More' })
  })
  it('titles a claim by its page\'s first heading, or by its words', () => {
    expect(claims('[a][^x] [b][^y]\n\n[^x]:\n    ### Why {#why}\n    So.\n\n[^y]: No heading.').map((c) => [c.title, c.text])).toEqual([['Why', 'Why So.'], ['b', 'No heading.']])
  })
  it('a slide\'s text is its words under the heading, without brackets, names or a claim\'s page', () => {
    const [, a] = placesOf('## A {#a}\n\nIt [works][^x] now.\n\n### Deep {#d}\n\n- one\n- two\n\n[^x]:\n    Hidden away.', page)
    expect(a.text).toBe('It works now. Deep one two')
  })
  it('the shallowest heading starts a slide, whatever a claim\'s page or a quote uses', () => {
    const md = '### A\n\n#### Not one\n\n> # Nor this\n\n[w][^x]\n\n[^x]:\n    # Nor this\n\n### B'
    expect(placesOf(md, page).map((p) => p.title)).toEqual(['What is it?', 'A', 'B'])
  })
  it('a name the writer chose wins over one made from words, and every name is one an address can hold', () => {
    const md = '## Why\n\n## Other {#why}\n\n## Cover\n\n## Café menu\n\n## 日本\n\n## ' + 'long '.repeat(20) + '\n\n## ' + 'long '.repeat(20)
    const ids = placesOf(md, page).map((p) => p.id)
    expect(ids.slice(0, 5)).toEqual(['cover', 'why-1', 'why', 'cover-1', 's-cafe-menu'])
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(PLACE_NAME)
  })
})

describe('notes belong to the place they are written in', () => {
  const at = (md: string) => placesOf(md, page).map((p) => [p.notes, ...p.claims.map((c) => [c.id, c.notes, c.asks])])
  it('in a list, a table and a heading', () => {
    expect(at('<!-- first -->\nHi.\n\n## A <!-- on the heading -->\n\n- one <!-- in a\n  list -->\n\n| a |\n|---|\n| b <!-- in a cell --> |\n\n## B\n\n<!-- last -->\n')).toEqual([[['first']], [['on the heading', 'in a list', 'in a cell']], [['last']]])
  })
  it('in a claim\'s page, first, last, alone and running back to the margin', () => {
    const md = '## A\n\n[w][^x] [v][^y]\n\n[^x]:\n    <!-- one\ntwo -->\n    Words.\n\n    <!-- three -->\n\n[^y]:\n    <!-- ASK: a, , b -->\n    <!-- Source: secret -->\n\n<!-- the slide\'s -->\n'
    expect(at(md)[1]).toEqual([['the slide\'s'], ['x', ['one two', 'three'], []], ['y', [], ['a', 'b']]])
    expect(JSON.stringify(placesOf(md, page))).not.toContain('secret')
  })
  it('never takes the rest of the page from a comment that does not end, or a word to ask with from a slide', () => {
    expect(at('## A\n\n<!-- ask: x -->\nHi.\n\n<!-- never\n\nask: more')).toEqual([[[]], [[]]])
  })
})

describe('claimAt', () => {
  const t = (value: string) => ({ type: 'text' as const, value })
  const ref = { type: 'footnoteReference' as const, identifier: 'x' }
  it('says where the words begin', () => {
    expect(claimAt([t('A [an '), { type: 'strong', children: [t('AI')] }, t(' on]'), ref], 3)).toEqual({ from: 0, at: 2, words: 'an AI on' })
  })
  it.each([
    ['no brackets', [t('A note.'), ref]],
    ['a space before the mark', [t('[a] '), ref]],
    ['nothing in the brackets', [t('[]'), ref]],
    ['a bracket that never opened', [t('a]'), ref]],
    ['another mark inside', [t('[a'), ref, t(' b]'), ref]],
  ])('is no claim: %s', (_, nodes) => {
    expect(claimAt(nodes, nodes.length - 1)).toBeNull()
  })
})

describe('headingName', () => {
  it.each([['Why us {#why}', 'Why us', 'why'], ['Why {braces}', 'Why {braces}', null], ['A {#Bad Name}', 'A {#Bad Name}', null]])('%s', (raw, text, name) => {
    expect(headingName(raw)).toEqual({ text, name })
  })
})

describe('deckProblems', () => {
  it('is quiet on a good deck', () => expect(deckProblems(DECK, page)).toEqual([]))
  it('names the slide of a claim that opens nothing', () => {
    expect(deckProblems('## Good\n\n## It [works][^gone] {#w}\n', page)[0]).toBe('slide 3, "It works": the claim [^gone] has no page behind it. Write one that starts with [^gone]: at the end of the file.')
  })
  it('names a page that no slide uses', () => {
    expect(deckProblems('## A\n\n[^lost]:\n    Words.\n', page)[0]).toContain('[^lost]')
  })
  it('refuses two slides with one name, a slide called cover, and a claim name that cannot be an address', () => {
    expect(deckProblems('## A {#x}\n\n## B {#x}\n', page)[0]).toContain('two slides are named {#x}')
    expect(deckProblems('## A {#cover}\n', page)[0]).toContain('cover')
    expect(deckProblems('## [A][^1]\n\n[^1]: x\n', page)[0]).toContain('[^1]')
  })
  it('names the slide wherever the missing claim is, once for each', () => {
    const md = '[**bold**][^a] and [again][^a]\n\n| a |\n|---|\n| [cell][^b] |\n\n[in][^page]\n\n[^page]: See [this][^c].'
    const r = deckProblems(md, page)
    expect(r.map((p) => /\[\^\w+\]/.exec(p)![0])).toEqual(['[^a]', '[^b]', '[^c]'])
    for (const p of r) expect(p).toContain('slide 1, "What is it?"')
  })
  it('leaves alone a mark shown as code or typed with a backslash', () => {
    expect(deckProblems('Type `[^x]` or \\[^y].', page)).toEqual([])
  })
  it('counts a plain footnote as used, and says where a page nobody opens is in the file', () => {
    expect(deckProblems('Hi.[^1]\n\n[^1]: A note.\n', page)).toEqual([])
    expect(deckProblems('Hi.\n\n[^lost]: x\n', page, 5)).toEqual(['line 8: no slide opens the page [^lost]. Put [some words][^lost] on a slide, or take the page out.'])
  })
})
