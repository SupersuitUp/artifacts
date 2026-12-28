import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ArtifactMarkdown } from './render.js'
import { narrationTextFromMarkdown, normalizeWord } from './narration.js'
import { wrapWords } from '../reader/artifact-reader.js'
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
      class: 'artifact-claim', href: '#cover/knows', 'data-claim': 'knows', 'data-slide-of': 'cover', 'data-n': '1', 'data-run': '1', 'aria-haspopup': 'dialog', 'aria-label': 'knows your own work, claim 1',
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
  it('hold a defined term, and never its definition as part of the claim', () => {
    const d = dom(`It [grows your Agentic Edge][^a].${PAGE}`, { definitions: [{ term: 'Agentic Edge', text: 'What you build.' }] })
    const [a] = marks(d)
    expect(a.getAttribute('aria-label')).toBe('grows your Agentic Edge, claim 1')
    expect(a.querySelector('[data-defined-term]')!.textContent).toBe('Agentic Edge')
    expect(a.lastElementChild!.className).toBe('artifact-claim-end')
    expect(d.querySelector('[data-claim-words]')!.textContent).toBe('grows your Agentic Edge')
  })
  it('hold a link as words, because a link cannot stand inside a link', () => {
    const [a] = marks(dom(`[see [the **plan**](https://example.com)][^a]${PAGE}`))
    expect(a.innerHTML).toContain('see the <strong><span class="artifact-claim-end">plan')
    expect(a.querySelector('a')).toBeNull()
  })
  it('that end in code, or in one very long word, keep their number and may break', () => {
    for (const w of ['`npm test`', 'x'.repeat(60)]) {
      const end = marks(dom(`[${w}][^a]${PAGE}`))[0].querySelector('.artifact-claim-end')!
      expect(end.textContent).toBe('')
      expect(end.querySelector('.artifact-claim-n')).toBeTruthy()
    }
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
    expect(d.querySelector('[data-claim-page="a"]')!.textContent).toBe('aSee the other.')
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
    expect([...d.querySelectorAll('h2')].map((h) => [h.id, h.textContent])).toEqual([['it-stays-with-you', 'It stays with you'], ['b--c-', 'B  c'], ['deep', 'Deep']])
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
  it('a pack\'s sections never take the claims\' pages in', () => {
    const Section = ({ heading, children }: SectionProps) => <section data-pack>{heading}{children}</section>
    const d = dom('## A\n\n[a][^a] [n](https://example.com)[^1]\n\n[^a]: P\n\n[^1]: N\n', { Section })
    expect(d.querySelectorAll('[data-pack]')).toHaveLength(1)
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
