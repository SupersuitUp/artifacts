import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ArtifactMarkdown } from './render.js'
import { narrationTextFromMarkdown, normalizeWord } from './narration.js'
import { seekableWord, wrapWords } from '../reader/artifact-reader.js'
import { headingsOf } from './widgets.js'
import { tocOf } from './toc.js'
import { placesOf } from './deck.js'
import type { SectionProps } from '../brand/pack.js'

type Props = Omit<Parameters<typeof ArtifactMarkdown>[0], 'markdown'>
const draw = (md: string, props: Props = {}) => renderToStaticMarkup(<ArtifactMarkdown markdown={md} {...props} />)
const dom = (md: string, props: Props = {}) => new DOMParser().parseFromString(draw(md, props), 'text/html')
const marks = (d: Document) => [...d.querySelectorAll('a.artifact-claim')]
/** Under a claim's name, with the four spaces its page needs. */
const under = (id: string, body: string) => `[^${id}]:\n${body.split('\n').map((l) => (l ? `    ${l}` : '')).join('\n')}\n`

const MD = 'It [knows your *own* work][^knows], and [keeps it][^kept].\n\nA plain note.[^1]\n\n[^knows]:\n    ### It learns\n    - [x](https://example.com)\n\n[^kept]: On your computer.\n\n[^1]: Just a note.\n'
const html = draw(MD)

describe('a claim on a page', () => {
  it('draws the words with their mark, and no bracket', () => {
    expect(html).not.toMatch(/\]\[|\[knows|\[\^/)
    expect(html).toMatch(/data-claim="knows"[^>]*data-run="1"/)
    expect(html).toContain('<em>own</em>')
  })
  it('is a link to its address, named by its words and its number, which is never in the words', () => {
    const [a, b] = marks(dom(MD))
    expect(Object.fromEntries([...a.attributes].map((x) => [x.name, x.value]))).toEqual({
      class: 'artifact-claim', href: '#cover/knows', 'data-claim': 'knows', 'data-slide-of': 'cover', 'data-n': '1', 'data-run': '1', 'aria-haspopup': 'dialog', 'aria-label': 'knows your own work, claim 1', id: 'mark:cover/knows',
    })
    expect(a.innerHTML).toBe('knows your <em>own</em> <span class="artifact-claim-end">work<span class="artifact-claim-n" data-n="1" data-run="1" aria-hidden="true"></span></span>')
    expect([a.textContent, b.textContent]).toEqual(['knows your own work', 'keeps it'])
    expect(html).toContain('.artifact-claim-n::after{content:attr(data-run)')
  })
  it('puts each claim\'s page once at the end, drawn as a page is', () => {
    expect(html.match(/data-claim-page="knows"/g)).toHaveLength(1)
    expect(html).toMatch(/data-claim-page="knows"[\s\S]*<h3[^>]*>It learns/)
    const d = dom(MD)
    const page = d.querySelector('section[data-claim-pages] > [data-claim-page="knows"]')!
    expect([page.id, page.getAttribute('data-n'), page.getAttribute('data-run')]).toEqual(['cover/knows', '1', '1'])
    expect(page.querySelector('p[data-claim-words]')!.textContent).toBe('knows your own work')
    expect(page.querySelector('ul a')!.getAttribute('href')).toBe('https://example.com')
    expect([...d.querySelectorAll('[data-claim-page]')].map((p) => p.getAttribute('data-claim-page'))).toEqual(['knows', 'kept'])
  })
  it('leaves a plain footnote exactly as it was', () => {
    const footnotes = (s: string) => /<section data-footnotes[\s\S]*?<\/section>/.exec(s)?.[0]
    expect(html).toContain('Just a note.')
    expect(footnotes(html)).toBeTruthy()
    expect(footnotes(html)).toBe(footnotes(draw('A plain note.[^1]\n\n[^1]: Just a note.\n')))
    expect(html).toMatch(/<sup><a href="#user-content-fn-1"/)
  })
  it('one page claimed from two slides is drawn once, and both marks open it', () => {
    const d = dom('## One\n\nIt [keeps it][^kept].\n\n## Two {#second}\n\nStill [there][^kept], and [more][^more].\n\n[^kept]: On your computer.\n\n[^more]: More.\n')
    expect(marks(d).map((a) => [a.getAttribute('href'), a.getAttribute('data-n'), a.getAttribute('data-run')])).toEqual([['#one/kept', '1', '1'], ['#second/kept', '1', '2'], ['#second/more', '2', '3']])
    expect(d.querySelectorAll('[data-claim-page="kept"]')).toHaveLength(1)
    // With no script a tap jumps to the page, so each address is on it.
    for (const a of marks(d)) expect(d.getElementById(a.getAttribute('href')!.slice(1))?.closest('[data-claim-page]')?.getAttribute('data-claim-page')).toBe(a.getAttribute('data-claim'))
  })
  it('a checklist and a voice note inside a claim draw as they do on a page', () => {
    const list = '```checklist\n- Bring a pen {#pen}\n```'
    const voice = '![Dana, to Ben](https://cdn.example.com/x/hello.abc12345.m4a)\n\n```transcript\n0.00 0.62 Hello!\n0.80 1.10 Ben\n```'
    const d = dom(`[Ready][^ready]\n\n${under('ready', `${list}\n\n${voice}`)}`)
    const page = d.querySelector('[data-claim-page="ready"]')!
    expect(page.querySelector('[data-artifact-checklist] [data-checklist-item="pen"]')).toBeTruthy()
    const note = page.querySelector('[data-artifact-voicenote]')!
    expect([...note.querySelectorAll('.vn-word')].map((w) => w.textContent)).toEqual(['Hello!', 'Ben'])
    expect(page.querySelector('pre')).toBeNull()
    expect(page.textContent).not.toContain('0.80')
  })
  it('a film, a table, a list and a links block inside a claim draw', () => {
    const film = '![sound: At the river](https://cdn.example.com/x/river.abc12345.mp4)'
    const d = dom(`[All][^all]\n\n${under('all', `${film}\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- one\n- two\n\n\`\`\`links\nhttps://example.com/a | The plan\n\`\`\``)}`)
    const page = d.querySelector('[data-claim-page="all"]')!
    expect(page.querySelector('video')!.hasAttribute('controls')).toBe(true)
    expect([...page.querySelectorAll('td')].map((c) => c.textContent)).toEqual(['1', '2'])
    expect([...page.querySelectorAll('ul:not([data-artifact-links]) > li')].map((l) => l.textContent)).toEqual(['one', 'two'])
    expect(page.querySelector('[data-artifact-links] a')!.getAttribute('href')).toBe('https://example.com/a')
  })
  it('a claim inside a table cell and inside a list item is joined', () => {
    const d = dom('| x |\n|---|\n| [a][^kept] |\n\n- [b][^kept]\n\n[^kept]: K\n')
    expect(marks(d).map((a) => [a.parentElement!.tagName, a.textContent])).toEqual([['TD', 'a'], ['LI', 'b']])
    expect(d.querySelector('table')!.textContent! + d.querySelector('ul')!.textContent).not.toMatch(/[[\]]/)
  })
  it('a page with no claim draws none of this', () => {
    for (const md of ['Words.[^1]\n\n[^1]: Note.\n', '[a](https://example.com) and [b][^gone]\n']) expect(draw(md)).not.toMatch(/claim/)
  })
})

// Drawn at bb38072, before claims existed.
const NUMBERED = `<div class="break-words text-[17px] text-[color:var(--a-body)]"><p data-block="b-p-27ec215a" class="my-4 leading-relaxed">See [the <em>words</em>]<sup><a href="#user-content-fn-1" target="_blank" rel="noopener noreferrer" class="text-[color:var(--a-strong)] underline decoration-[color:var(--a-line-strong)] underline-offset-4 hover:decoration-[color:var(--a-strong)]">1</a></sup> here.</p>
<section data-footnotes="true" class="footnotes"><h2 class="mt-10 mb-3 scroll-mt-24 font-serif text-2xl text-[color:var(--a-strong)]">Footnotes</h2>
<ol class="my-4 list-decimal space-y-1 pl-6">
<li id="user-content-fn-1">
<p class="my-4 leading-relaxed">Just a note. <a href="#user-content-fnref-1" target="_blank" rel="noopener noreferrer" class="text-[color:var(--a-strong)] underline decoration-[color:var(--a-line-strong)] underline-offset-4 hover:decoration-[color:var(--a-strong)]">↩</a></p>
</li>
</ol>
</section></div>`

describe('a number behind words in brackets is a footnote, never a claim', () => {
  const OLD = 'See [the *words*][^1] here.\n\n[^1]: Just a note.\n'
  it('is drawn as it always was, bracket and all', () => {
    expect(draw(OLD)).toBe(NUMBERED)
  })
  it('also beside a real claim, and its note stays in the footnotes', () => {
    const both = draw(`${OLD}\nIt [keeps it][^kept].\n\n[^kept]: On your computer.\n`)
    const inner = NUMBERED.slice(NUMBERED.indexOf('<p '), -'</div>'.length)
    const [words, note] = [inner.slice(0, inner.indexOf('\n')), inner.slice(inner.indexOf('<section'))]
    expect(both).toContain(words)
    expect(both).toContain(note)
    expect(both.match(/data-claim="[^"]*"/g)).toEqual(['data-claim="kept"'])
    expect(both.match(/Just a note\./g)).toHaveLength(1)
    expect(both).not.toContain('/1"')
  })
  it.each(['1', '2b', 'a_b', 'a.b', 'x'.repeat(49)])('never gives an address to [^%s]', (id) => {
    const md = `## The [words][^${id}]\n\n[^${id}]: Note.\n`
    expect(placesOf(md, { title: '' }).flatMap((p) => p.claims)).toEqual([])
    expect(headingsOf(md)[0].text).toBe('The [words]')
    expect(draw(md)).not.toMatch(/claim/)
  })
})

describe('the words of a claim', () => {
  const PAGE = '\n\n[^a]: Page.\n'
  it('typed with a backslash are words, also beside a defined term', () => {
    const d = dom(`The Agentic Edge \\[x\\][^a] and [y][^a].${PAGE}`, { definitions: [{ term: 'Agentic Edge', text: 'What you build.' }] })
    expect(marks(d).map((a) => a.textContent)).toEqual(['', 'y'])
    expect(d.querySelector('p')!.textContent).toContain('[x]')
    expect(d.querySelector('[data-defined-term]')!.textContent).toBe('Agentic Edge')
  })
  it('leave a defined term to its next plain place, because one tap cannot do two things', () => {
    const definitions = [{ term: 'Agentic Edge', text: 'What you build.' }]
    const d = dom(`It [grows your Agentic Edge][^a]. The Agentic Edge is yours.${PAGE}`, { definitions })
    expect(marks(d)[0].getAttribute('aria-label')).toBe('grows your Agentic Edge, claim 1')
    expect(marks(d)[0].querySelector('[data-defined-term]')).toBeNull()
    expect(d.querySelectorAll('[data-defined-term]')).toHaveLength(1)
    expect(d.querySelector('p > [data-defined-term]')!.previousSibling!.textContent).toBe('. The ')
  })
  it('leave it to the page behind the claim too, never to the line that repeats the words', () => {
    const d = dom('It [grows your Agentic Edge][^a].\n\n[^a]: Your Agentic Edge is what you build.\n', { definitions: [{ term: 'Agentic Edge', text: 'What you build.' }] })
    const term = d.querySelector('[data-defined-term]')!
    expect(term.closest('[data-claim-page]')).toBeTruthy()
    expect(term.closest('[data-claim-words], a')).toBeNull()
  })
  it('name each mark, also when one slide claims a page twice', () => {
    const d = dom(`[It learns][^a] daily. It [never forgets][^a] you.[^a]${PAGE}`)
    expect(marks(d).map((a) => a.getAttribute('aria-label'))).toEqual(['It learns, claim 1', 'never forgets, claim 1', 'It learns, claim 1'])
  })
  it('keep the space typed inside the brackets out of the link', () => {
    const d = dom(`It[ keeps it ][^a]here.${PAGE}`)
    expect(marks(d)[0].textContent).toBe('keeps it')
    expect(d.querySelector('p')!.textContent).toBe('It keeps it here.')
  })
  it('inside a link are the link\'s words, never a link in a link, and their number stands right after it', () => {
    const d = dom(`[See [the plan][^a] now[^a]](https://example.com) and [more][^b]${PAGE}\n[^b]: B\n`)
    const link = d.querySelector('p a')!
    expect(link.textContent).toBe('See the plan now(example.com)')
    expect(d.querySelector('a a, a sup')).toBeNull()
    expect(marks(d).map((a) => [a.textContent, a.getAttribute('data-run'), a.getAttribute('aria-label')])).toEqual([['', '1', 'the plan, claim 1'], ['more', '2', 'more, claim 2']])
    expect(link.nextElementSibling).toBe(marks(d)[0])
    expect(d.querySelector('[data-claim-page="a"] [data-claim-back]')!.getAttribute('href')).toBe(`#${marks(d)[0].id}`)
  })
  it.each([
    ['one more mark on its slide', `It [stays][^a]. [See [the plan][^a]](https://example.com)`, ['stays']],
    ['a mark with no words on its slide', `[See [the plan][^a]](https://example.com) again.[^a]`, ['']],
    ['two links on its slide, only after the first', `[See [the plan][^a]](https://example.com) or [read [it][^a]](https://example.com/b)`, ['']],
    ['a link on each of two slides', `[[One][^a]](https://example.com)\n\n## B\n\n[[Two][^a]][x]\n\n[x]: https://example.com/b`, ['', '']],
    ['a link in a heading, a list and bold words', `## [[One][^a]](https://example.com) {#x}\n\n- **[[Two][^b]](https://example.com)**\n\n[^b]: B`, ['', '']],
  ])('inside a link, with %s, have as many marks as they need', (_, md, drawn) => {
    const d = dom(md + PAGE)
    expect(marks(d).map((a) => a.textContent)).toEqual(drawn)
    expect(d.querySelector('a a')).toBeNull()
    for (const back of d.querySelectorAll('[data-claim-back]')) expect(d.getElementById(back.getAttribute('href')!.slice(1))).toBeTruthy()
    if (drawn[0] === '') expect(d.querySelector('a[href="https://example.com"]')!.parentElement!.querySelector('a.artifact-claim')).toBeTruthy()
  })
  it('hold a link as words, because a link cannot stand inside a link', () => {
    const [a] = marks(dom(`[see [the **plan**](https://example.com)][^a]${PAGE}`))
    expect(a.innerHTML).toContain('see the <strong><span class="artifact-claim-end">plan')
    expect(a.querySelector('a')).toBeNull()
  })
  it.each([
    ['a short word whole', '[keeps your work][^a]', 'work'],
    ['a word of twelve letters whole', '[an organization][^a]', 'organization'],
    ['the end of a long word', '[internationalization][^a]', 'ion'],
    ['the end of a long word with hyphens, in a large heading', '# It is [state-of-the-art-and-self-explanatory][^a]', 'ory'],
    ['the end of a sentence with no spaces', '[它会记住你做出的每一个决定][^a]', '个决定'],
    ['a letter with its accents', `[${'x'.repeat(20)}e\u0301e\u0301e\u0301][^a]`, 'e\u0301e\u0301e\u0301'],
    ['nothing of code', '[run `npm test`][^a]', ''],
  ])('hold to the number %s', (_, md, held) => {
    const [a] = marks(dom(md + PAGE))
    const end = a.querySelector('.artifact-claim-end')!
    expect(end.textContent).toBe(held)
    expect(end.lastElementChild!.className).toBe('artifact-claim-n')
    expect(`${a.textContent}, claim 1`).toBe(a.getAttribute('aria-label'))
  })
  it('light and are spoken as one word when their end is held, and a tap on them never moves the voice', () => {
    const el = document.createElement('div')
    el.innerHTML = draw(`It knows [internationalization][^a], and more.${PAGE}`)
    const words = wrapWords(el)
    expect(words.map((w) => w.dataset.said ?? w.textContent)).toEqual(['It', 'knows', 'internationalization', 'and', 'more.'])
    expect(seekableWord(words[2])).toBeNull()
    expect(seekableWord(words[1])).toBe(words[1])
  })
  it.each([['a quote mark', '"[keeps][^a]" it', '"', 'keeps'], ['a bracket', '([works][^a]) now', '(', 'works']])('light whole right after %s', (_, md, mark, word) => {
    const el = document.createElement('div')
    el.innerHTML = draw(md + PAGE)
    const words = wrapWords(el)
    expect(words.slice(0, 2).map((w) => [w.textContent, w.dataset.said])).toEqual([[mark, undefined], [word, undefined]])
    expect(words[1].closest('a.artifact-claim')).toBeTruthy()
  })
  it('typed against the end of a word are one word with it, as they are narrated', () => {
    const md = `It is "un[believable][^a]" now.${PAGE}`
    const el = document.createElement('div')
    el.innerHTML = draw(md)
    const words = wrapWords(el).map((w) => normalizeWord(w.dataset.said ?? w.textContent ?? ''))
    expect(words).toEqual(['it', 'is', 'unbelievable', 'now'])
    expect(words).toEqual(narrationTextFromMarkdown(md).split(/\s+/).map(normalizeWord))
  })
  it('are narrated without their brackets, and a page with no claim is narrated as before', () => {
    expect(narrationTextFromMarkdown(`## It [ stays ][^a] {#x}\n\nIt [knows *you*][^a], [see [this][^a]](https://example.com).${PAGE}`)).toBe('It stays\nIt knows you, see this.')
    expect(narrationTextFromMarkdown('A [b][^1] \\[c\\][^a] [d] [e][^gone].\n\n[^1]: N\n\n[^a]: A\n')).toBe('A [b] [c] [d] [e][^gone].')
  })
  it('may stand in a note, which keeps its label off the words', () => {
    const d = dom(`> [!note] It [keeps it][^a].\n\n> [!note]\n> Plain.${PAGE}`)
    const [box, plain] = d.querySelectorAll('[data-callout="note"]')
    expect(box.querySelector('a.artifact-claim')!.textContent).toBe('keeps it')
    expect(box.textContent!.replace(/\s+/g, ' ').trim()).toBe('note It keeps it.')
    expect(plain.innerHTML).toContain('<p class="mt-1 text-[color:var(--a-strong)]">Plain.</p>')
  })
  it('are read aloud in step, and the pages behind them are not', () => {
    const el = document.createElement('div')
    el.innerHTML = html
    const said = narrationTextFromMarkdown(MD).split(/\s+/).map(normalizeWord).filter(Boolean)
    expect(wrapWords(el).map((s) => normalizeWord(s.textContent ?? '')).filter(Boolean).slice(0, said.length)).toEqual(said)
    expect([...el.querySelectorAll('[data-claim-pages] .artifact-word')]).toEqual([])
  })
})

describe('marks to a claim\'s page from other places', () => {
  it('a mark with no words opens the same page', () => {
    const [, bare] = marks(dom('## A\n\n[keeps it][^kept]\n\n## B\n\nAgain.[^kept]\n\n[^kept]: K\n'))
    expect([bare.textContent, bare.getAttribute('href'), bare.getAttribute('aria-label')]).toEqual(['', '#a/kept', 'keeps it, claim 1'])
  })
  it('nothing opens from inside a claim\'s page', () => {
    const d = dom('[a][^a] [b][^b]\n\n[^a]: See [the other][^b].[^b]\n\n[^b]: B\n')
    expect(marks(d)).toHaveLength(2)
    expect(d.querySelector('[data-claim-page="a"]')!.textContent).toBe('aSee the other. ↩')
  })
})

describe('headings that hold a claim', () => {
  const HEAD = '## It stays [with you][^own]\n\nHi.\n\n## B [ c ][^own]\n\n[^own]:\n    ## Deep\n'
  it('have no bracket in Contents, and keep the ids they always had', () => {
    expect(headingsOf(HEAD).map((h) => [h.text, h.slug])).toEqual([['It stays with you', 'it-stays-with-you'], ['B c', 'b--c-'], ['Deep', 'deep']])
    expect(tocOf(HEAD, { format: 'deck' }).map((t) => t.text)).toEqual(['It stays with you', 'B c'])
    expect(headingsOf('## A [b][^gone] and [c]').map((h) => h.text)).toEqual(['A [b][^gone] and [c]'])
  })
  it('are drawn with those ids and their claim, on an ordinary page and in a deck', () => {
    const d = dom(HEAD)
    expect([...d.querySelectorAll('h2')].map((h) => [h.id, h.textContent])).toEqual([['it-stays-with-you', 'It stays with you'], ['b--c-', 'B  c '], ['deep', 'Deep']])
    const deck = dom(HEAD, { format: 'deck' })
    expect(deck.querySelector('[data-claim-page] h2')!.id).toBe('')
  })
  it('address the slide by its place, not by the heading\'s id', () => {
    const d = dom('## 3 rules\n\n[One][^one]\n\n[^one]: 1\n')
    expect(d.querySelector('h2')!.id).toBe('3-rules')
    expect(marks(d)[0].getAttribute('href')).toBe('#s-3-rules/one')
  })
})

describe('the rest of the page around the claims', () => {
  const TWICE = '## One\n\nIt [keeps it][^kept], it [does][^kept].\n\n## Two\n\n[There][^kept].\n\n[^kept]:\n    - A list.\n'
  it('names the pages, and each ends with a way back to every slide\'s mark', () => {
    const d = dom(TWICE)
    expect(d.querySelector('[data-claim-pages]')!.getAttribute('aria-label')).toBe('What is behind each claim')
    const back = [...d.querySelectorAll('[data-claim-page="kept"] > p:last-child > a[data-claim-back]')]
    expect(back.map((a) => [a.getAttribute('href'), a.getAttribute('aria-label'), a.getAttribute('target')])).toEqual([['#mark:one/kept', 'Back to claim 1', null], ['#mark:two/kept', 'Back to claim 2', null]])
    for (const a of back) expect(d.getElementById(a.getAttribute('href')!.slice(1))!.className).toBe('artifact-claim')
    expect(d.getElementById('mark:one/kept')!.textContent).toBe('keeps it')
    expect(d.querySelectorAll('[id="mark:one/kept"]')).toHaveLength(1)
    const inWords = dom(MD).querySelector('[data-claim-page="kept"]')!
    expect(inWords.lastElementChild!.textContent).toBe('On your computer. ↩')
  })
  it('in a deck draws no way back, and says all of it in the page\'s language', () => {
    expect(dom(TWICE, { format: 'deck' }).querySelector('[data-claim-back]')).toBeNull()
    const es = dom(TWICE, { lang: 'es' })
    expect(marks(es)[0].getAttribute('aria-label')).toBe('keeps it, afirmación 1')
    expect(es.querySelector('[data-claim-back]')!.getAttribute('aria-label')).toBe('Volver a la afirmación 1')
  })
  it('a pack\'s sections never take the claims\' pages in', () => {
    const Section = ({ heading, children }: SectionProps) => <section data-pack>{heading}{children}</section>
    const d = dom('## A\n\n[a][^a] [n](https://example.com)[^1]\n\n[^a]: P\n\n[^1]: N\n', { Section })
    expect(d.querySelectorAll('[data-pack]')).toHaveLength(1)
    expect(d.querySelector('section[data-claim-pages]')!.getAttribute('aria-label')).toBe('What is behind each claim')
    expect(d.querySelector('section[data-claim-pages]')!.closest('[data-pack]')).toBeNull()
    expect(marks(d)).toHaveLength(1)
  })
  it('the number a deck says is the one on its slide', () => {
    const md = '## A\n\n[a][^a]\n\n## B\n\n[b][^b]\n\n[^a]: A\n\n[^b]: B\n'
    expect(marks(dom(md)).map((a) => a.getAttribute('aria-label'))).toEqual(['a, claim 1', 'b, claim 2'])
    expect(marks(dom(md, { format: 'deck' })).map((a) => a.getAttribute('aria-label'))).toEqual(['a, claim 1', 'b, claim 1'])
  })
  it('words to ask with, notes and sources are never drawn', () => {
    expect(draw('[a][^a]\n\n[^a]:\n    <!-- ask: brokerage -->\n    <!-- source: SECRET -->\n    Hi. <!-- slowly -->\n')).not.toMatch(/brokerage|SECRET|slowly/)
  })
  it('a list of places the caller already has is used as it is', () => {
    const places = [{ id: 'cover', n: 1, title: '', text: '', notes: [], claims: [{ id: 'a', n: 4, run: 9, words: 'a', title: 'a', text: '', asks: [], notes: [] }] }]
    expect(marks(dom('[a][^a]\n\n[^a]: A\n', { places }))[0].getAttribute('data-run')).toBe('9')
  })
})
