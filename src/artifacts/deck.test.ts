import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { claimAt, deckProblems, headingName, outlineOf, placesOf, PLACE_NAME, RESERVED_NAMES } from './deck.js'
import { parseArtifactSource } from './front-matter.js'
import { headingsOf } from './widgets.js'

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
    expect(ids.slice(0, 5)).toEqual(['cover', 'why-1', 'why', 'cover-1', 'cafe-menu'])
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(PLACE_NAME)
  })
})

// The publisher makes these ids too, and tests itself against the same list.
const IDS = JSON.parse(readFileSync(join(__dirname, '__fixtures__', 'heading-ids.json'), 'utf8')) as { heading: string; id: string }[]
it.each(IDS)('the slide "$heading" is #$id', ({ heading, id }) => {
  expect(placesOf(`## ${heading}\n\n[^how]: So.\n`, page)[1].id).toBe(id)
})

describe('words typed with a backslash, and what a widget says', () => {
  const words = (md: string) => placesOf(`${md}\n\n[^a]: Page.`, page)[0].claims.map((c) => c.words)
  it('brackets typed with a backslash are words, not a claim', () => {
    expect(words('\\[x\\][^a]')).toEqual([])
    expect(words('[x\\][^a]')).toEqual([])
    expect(words('&#91;x&#93;[^a]')).toEqual([])
    expect(words('[x \\] y][^a]')).toEqual(['x ] y'])
    expect(words('\\[no\\] [yes][^a]')).toEqual(['yes'])
  })
  it('also after a byte order mark', () => {
    expect(words('\uFEFF[y][^a] \\[x\\][^a] z')).toEqual(['y'])
    expect(headingsOf('\uFEFF## A\n\n\\[x\\][^a]\n\n[^a]:\n    ## B', { format: 'deck' }).map((h) => h.text)).toEqual(['A', 'B'])
  })
  it('also beside an email address, which the parser cuts out of the words', () => {
    expect(words('ana@example.com \\[x\\][^a]')).toEqual([])
    expect(words('ana@example.com [x][^a] ben@example.com')).toEqual(['x'])
    expect(deckProblems('ana@example.com \\[^y] [z][^gone]', page)).toHaveLength(1)
  })
  it('a links block and a checklist give the words on them, no address and no setting', () => {
    const md = '```links\nhttps://example.com/a | The plan\nhttps://example.com/b\n```\n\n```checklist\nsend: anyone\n- [ ] Bring a **pen** {#pen}\n  A [blue](https://example.com/pen) one.\n```\n'
    expect(placesOf(md, page)[0].text).toBe('The plan Bring a pen A blue one.')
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
  it('in a quote, without the marks of the quote', () => {
    const md = '> <!--\n> source: SECRET\n> -->\n> Hi. <!-- say\n> this > that -->\n\n> > <!-- two\n> > deep -->\n\n[w][^x]\n\n[^x]:\n    > <!--\n    > ask: a,\n    > b\n    > -->\n    > Words.\n'
    expect(at(md)).toEqual([[['say this > that', 'two deep'], ['x', [], ['a', 'b']]]])
    expect(JSON.stringify(placesOf(md, page))).not.toContain('SECRET')
  })
  it('never takes the rest of the page from a comment that does not end, or a word to ask with from a slide', () => {
    expect(at('## A\n\n<!-- ask: x -->\nHi.\n\n<!-- never\n\nask: more')).toEqual([[[]], [[]]])
  })
})

describe('outlineOf', () => {
  it('sends the browser the fields it uses and no other, so a new private one stays here', () => {
    const [cover] = placesOf('[Words][^own]\n\n[^own]:\n    <!-- ask: is it mine -->\n    Yes.\n', { title: 'A deck' })
    const more = { ...cover, secret: 1, claims: cover.claims.map((c) => ({ ...c, secret: 1 })) }
    const [sent] = outlineOf([more])
    expect(Object.keys(sent).sort()).toEqual(['claims', 'id', 'n', 'text', 'title'])
    expect(Object.keys(sent.claims[0]).sort()).toEqual(['asks', 'id', 'n', 'run', 'text', 'title', 'words'])
  })
})

describe('claimAt', () => {
  const t = (value: string) => ({ type: 'text' as const, value })
  const ref = { type: 'footnoteReference' as const, identifier: 'x' }
  it('says where the words begin', () => {
    expect(claimAt([t('A [an '), { type: 'strong', children: [t('AI')] }, t(' on]'), ref], 3, new WeakMap())).toEqual({ from: 0, at: 2, words: 'an AI on' })
  })
  it.each([
    ['no brackets', [t('A note.'), ref]],
    ['a space before the mark', [t('[a] '), ref]],
    ['nothing in the brackets', [t('[]'), ref]],
    ['a bracket that never opened', [t('a]'), ref]],
    ['another mark inside', [t('[a'), ref, t(' b]'), ref]],
  ])('is no claim: %s', (_, nodes) => {
    expect(claimAt(nodes, nodes.length - 1, new WeakMap())).toBeNull()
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
    expect(deckProblems('## [A][^1]\n\n[^1]: x\n', page)).toEqual([expect.stringMatching(/^slide 2, .*the claim \[\^1\] needs a name that can be part of an address/)])
    expect(deckProblems('[w][^a]\n\n[^a]: See [this][^1].\n\n[^1]: x\n', page)).toEqual([expect.stringContaining('the claim [^1] needs a name')])
  })
  it('names the slide wherever the missing claim is, once for each', () => {
    const md = '[**bold**][^a] and [again][^a]\n\n| a |\n|---|\n| [cell][^b] |\n\n[in][^page]\n\n[^page]: See [this][^c].'
    const r = deckProblems(md, page)
    expect(r.map((p) => /\[\^\w+\]/.exec(p)![0])).toEqual(['[^a]', '[^b]', '[^c]'])
    for (const p of r) expect(p).toContain('slide 1, "What is it?"')
  })
  it.each([
    ['capitals', '## Why {#Why}'],
    ['words after it', '## Why {#why} us'],
    ['inside bold', '## **Why {#why}**'],
    ['a smaller heading', 'Hi.\n\n### Why {#Why}'],
  ])('refuses a name written wrong: %s', (_, md) => {
    const line = md.split('\n').length + 4
    const r = deckProblems(md, page, 4)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatch(new RegExp(`^line ${line}: the name on the heading "Why`))
  })
  it('allows braces that are no name, or shown as code', () => {
    expect(deckProblems('## Why {braces}\n\n## Write `{#Why}`', page)).toEqual([])
  })
  it('refuses two pages with one name', () => {
    expect(deckProblems('[w][^a]\n\n[^a]: one\n\n[^a]: two\n', page, 2)).toEqual(['line 7: there are two pages named [^a], and only the first, on line 5, would open. Give one of them another name, or take it out.'])
  })
  it.each([['nothing', ''], ['only a comment', '    <!-- later -->'], ['words not indented', 'Some words.']])('refuses a claim whose page is empty: %s', (_, rest) => {
    expect(deckProblems(`[w][^a]\n\n[^a]:\n${rest}\n`, page, 2)).toEqual(['line 5: the page [^a] is empty. Write it under [^a]: with four spaces before every line.'])
  })
  it('a page that is only a picture is not empty', () => {
    expect(deckProblems('[w][^a]\n\n[^a]: ![](https://example.com/a.png)\n', page)).toEqual([])
  })
  it('refuses brackets that hold another mark', () => {
    for (const id of ['1', 'x']) {
      const r = deckProblems(`Hi.\n\n[one[^b] two][^${id}]\n\n[^${id}]: x\n\n[^b]: y\n`, page, 1)
      expect(r).toEqual([`line 4: the words in brackets before [^${id}] hold another mark, so they would open nothing. Take the other mark out of the brackets.`, expect.stringMatching(/^line 4: the footnote \[\^b\] would open nothing/)])
    }
  })
  it.each(['{# why}', '{ #why}', '{ #why }', '{ # why }'])('refuses a name with a space in it, %s', (name) => {
    expect(deckProblems(`## A ${name}`, page)).toEqual([expect.stringMatching(/^line 1: the name on the heading "A \{.*is not written right/)])
  })
  it('refuses a claim inside a link\'s words, where it would open nothing', () => {
    const says = 'line 4: the claim [^a] is inside the words of a link, so it would open nothing. Take it out of the link.'
    expect(deckProblems('Hi.\n\n[see **[a][^a]** now](https://example.com)\n\n[^a]: x\n', page, 1)).toEqual([says])
    expect(deckProblems('Hi.\n\n[see [a][^a] now][u]\n\n[u]: https://example.com\n\n[^a]: x\n', page, 1)).toEqual([says])
    expect(deckProblems('[see [this](https://example.com)][^a]\n\n[^a]: x\n', page)).toEqual([])
  })
  it('refuses brackets that hold another mark in bold words', () => {
    expect(deckProblems('[one **two[^b]**][^a]\n\n[^a]: x\n\n[^b]: y\n', page)[0]).toMatch(/^line 1: the words in brackets before \[\^a\] hold another mark/)
  })
  it('refuses a smaller heading with a slide\'s name, and leaves one inside a claim\'s page alone', () => {
    expect(deckProblems('## Why\n\n### More {#why}', page)).toEqual(['line 3: the heading "More" is named {#why}, which is the address of slide 2, "Why". Give it another name.'])
    expect(deckProblems('## Why\n\n> ### More {#cover}', page)[0]).toBe('line 3: the heading "More" is named {#cover}, which is the address of slide 1, "What is it?". Give it another name.')
    expect(deckProblems('## [Why][^a] {#why}\n\n[^a]:\n    ### More {#why}\n', page)).toEqual([])
  })
  it('a page opened only from inside another claim\'s page is refused', () => {
    expect(deckProblems('[w][^a]\n\n[^a]: See [this][^b].\n\n[^b]: x\n', page)).toEqual([expect.stringContaining('no slide opens the page [^b]')])
  })
  it('leaves alone a mark shown as code or typed with a backslash', () => {
    expect(deckProblems('Type `[^x]` or \\[^y].', page)).toEqual([])
  })
  it('refuses a name that one of the player\'s own controls has, on a slide, a smaller heading or a claim', () => {
    for (const name of RESERVED_NAMES) {
      expect(deckProblems(`Hi.\n\n## A {#${name}}`, page, 2)).toEqual([`line 5: the name {#${name}} is one the deck uses for its own controls. Give this heading another, like {#s-${name}}.`])
      expect(deckProblems(`Hi.\n\n## A\n\n### B {#${name}}`, page)).toEqual([expect.stringMatching(/^line 5: the name \{#/)])
      expect(deckProblems(`Hi.\n\n[w][^${name}] and [v][^${name}]\n\n[^${name}]: x\n`, page, 2)).toEqual([`line 5: the claim [^${name}] has a name the deck uses for its own controls. Give it another, like [^s-${name}].`])
    }
    expect(deckProblems('## Next\n\n[w][^a]\n\n[^a]:\n    ### B {#next}\n', page)).toEqual([])
  })
  it('refuses a plain footnote, whose words nobody could open, on a slide or in a claim\'s page', () => {
    const says = (n: number, id = '1') => `line ${n}: the footnote [^${id}] would open nothing on a deck. Write it as a claim, with the words it is about in brackets and a name: [some words][^name].`
    expect(deckProblems('Hi.[^1] Again.[^1]\n\n[^1]: A note.\n', page, 3)).toEqual([says(4)])
    expect(deckProblems('Hi.\n\nA word.[^why]\n\n[^why]: A note.\n', page)).toEqual([says(3, 'why')])
    expect(deckProblems('[w][^a]\n\n[^a]: So.[^1]\n\n[^1]: A note.\n', page)).toEqual([says(3)])
    // With no words of its own, a mark of a page that is a claim's opens that page.
    expect(deckProblems('[w][^a] and more.[^a]\n\n[^a]: So.\n', page)).toEqual([])
  })
  it('says where a page nobody opens is in the file', () => {
    expect(deckProblems('Hi.\n\n[^lost]: x\n', page, 5)).toEqual(['line 8: no slide opens the page [^lost]. Put [some words][^lost] on a slide, or take the page out.'])
  })
})

describe("the README's first deck", () => {
  it('is right as it is written, so a person can start from it', async () => {
    const readme = readFileSync(join(import.meta.dirname, '../../README.md'), 'utf8')
    const source = /### Write your first one\n[\s\S]*?````markdown\n([\s\S]*?)\n````/.exec(readme)![1]
    const parsed = parseArtifactSource(source)
    if (!parsed.ok) throw new Error(parsed.error)
    expect(parsed.meta.format).toBe('deck')
    expect(deckProblems(parsed.body, parsed.meta)).toEqual([])
    expect(placesOf(parsed.body, parsed.meta).map((p) => [p.id, p.claims.map((c) => c.id)])).toEqual([['cover', []], ['what', ['knows', 'asks']], ['sees', ['numbers']]])
  })
})
