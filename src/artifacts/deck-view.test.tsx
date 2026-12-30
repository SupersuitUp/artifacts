import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { freedomDefault } from '../brand/pack.js'
import { ArtifactMarkdown } from './render.js'
import { DeckView } from './deck-view.js'
import { DECK_CSS } from './deck-css.js'
import { placesOf, RESERVED_NAMES } from './deck.js'

const hexRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const mixed = (a: number[], b: number[], share: number) => a.map((x, i) => x * share + b[i] * (1 - share))
const lightOf = (c: number[]) => { const [r, g, b] = c.map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrastOf = (a: number[], b: number[]) => { const [x, y] = [lightOf(a), lightOf(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
/** A pack's accent, written as a color or as a mix of two. */
const accentRgb = (css: string) => { const m = /^color-mix\(in srgb,(#\w{6}) (\d+)%,(#\w{6})\)$/.exec(css); return m ? mixed(hexRgb(m[1]), hexRgb(m[3]), Number(m[2]) / 100) : hexRgb(css) }

const page = { id: 'abcd2345', title: 'What it is', summary: 'Tap any number.', lang: 'en' }
type Page = typeof page & { subtitle?: string; cover?: string }
const html = (md: string, over: Partial<Page> = {}, definitions?: { term: string; text: string }[]) => {
  const p: Page = { ...page, ...over }
  const places = placesOf(md, p)
  return renderToStaticMarkup(
    <DeckView page={p} places={places} brand={freedomDefault} player={<footer data-test-player />}>
      <ArtifactMarkdown markdown={md} format="deck" places={places} deck={p} lang={p.lang} definitions={definitions} />
    </DeckView>,
  )
}
const dom = (md: string, over?: Partial<Page>) => new DOMParser().parseFromString(html(md, over), 'text/html')
const slide = (md: string, over?: Partial<Page>) => dom(md, over).querySelectorAll('section.s')[1] as HTMLElement
const shape = (rest: string) => slide(`## The heading {#it}\n\n${rest}`).dataset.shape

describe('the shape of a slide comes from what is on it', () => {
  it.each([
    ['words', ''],
    ['words', 'One sentence.'],
    ['split', 'Words.\n\n![A room](https://example.com/room.png)'],
    ['split', '![sound: A film](https://example.com/film.mp4)'],
    ['split', '- one\n- two\n\n![A room](https://example.com/room.png)'],
    ['quote', '> I am excited.\n>\n> — Ben, who runs a company'],
    ['quote', '> I am excited.\n> — Ben, who runs a company'],
    ['quote', '> I am excited.\n\n— Ben, who runs a company'],
    ['quote', '> I am excited.\n>\n> -- Ben'],
    ['paper', '> Hi Ana,\n>\n> The proposal is attached.\n>\n> Best,'],
    ['words', '> [!note] Check this first.'],
    ['table', 'Words.\n\n| A | B |\n|---|---|\n| 1 | 2 |'],
    ['list', 'Words.\n\n- one\n- two'],
    ['chat', '```chat\nme: Send it.\nthem: Done.\n```'],
    ['words', '![One](https://example.com/1.png)\n\n![Two](https://example.com/2.png)'],
    ['words', '![A voice](https://example.com/voice.mp3)'],
  ])('%s: %s', (want, rest) => expect(shape(rest)).toBe(want))
})

describe('a slide', () => {
  it('is a section with its own address, that can take the focus, and the only thing with that address', () => {
    const d = dom('## Why us {#why}\n\nWords.')
    const s = d.querySelectorAll('section.s')
    expect([...s].map((x) => x.id)).toEqual(['cover', 'why'])
    expect([...s].map((x) => x.getAttribute('data-slide'))).toEqual(['cover', 'why'])
    expect(s[1].outerHTML).toMatch(/^<section class="s" id="why" data-slide="why" data-shape="words" tabindex="-1"><div class="in"><h2>Why us<\/h2><p/)
    expect(d.querySelectorAll('[id="why"]')).toHaveLength(1)
    expect(s[0].parentElement!.id).toBe('stage')
    expect(s[0].parentElement!.parentElement!.hasAttribute('data-deck-room')).toBe(true)
  })
  it('keeps the addresses of the list, whatever its headings are called or how deep they are', () => {
    const md = '### 3 rules\n\n#### 4 rules\n\n### 4 rules\n\n### 4 rules\n'
    const d = dom(md)
    expect([...d.querySelectorAll('section.s')].map((s) => s.id)).toEqual(placesOf(md, page).map((p) => p.id))
    expect(d.querySelectorAll('section.s > .in > h2')).toHaveLength(3)
    const ids = [...d.querySelectorAll('[id]')].map((x) => x.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('has the line in italics after its heading above it', () => {
    const [kicker, h] = slide('## Send this? {#a}\n*Before I explain anything*\n\nWords.').querySelector('.in')!.children
    expect([kicker.outerHTML, h.tagName]).toEqual(['<p data-kicker="">Before I explain anything</p>', 'H2'])
    expect(slide('## A\n\nWords.\n\n*Later italics*').querySelector('[data-kicker]')).toBeNull()
    expect(slide('## A\n\n*Italics* and more.').querySelector('[data-kicker]')).toBeNull()
  })
  it('with a picture holds its words on one side and the picture on the other', () => {
    const box = slide('## A\n*Small*\n\nBefore.\n\n![A room](https://example.com/room.png)\n\nAfter.').querySelector('.in')!
    expect([...box.children].map((c) => c.className)).toEqual(['words', 'media'])
    expect(box.querySelector('.words')!.textContent).toMatch(/^Small\s*A\s*Before\.\s*After\.$/)
    expect(box.querySelector('.media img')!.getAttribute('src')).toBe('https://example.com/room.png')
  })
  it('that quotes a person has the heading as the small line and the name below', () => {
    for (const md of ['> I am [excited][^so].\n>\n> — Ben, who runs a company', '> I am [excited][^so].\n> — Ben, who runs a company']) {
      const s = slide(`## What changes {#q}\n\n${md}\n\n[^so]: Yes.`)
      const [kicker, quote, who] = s.querySelector('.in')!.children
      expect(kicker.outerHTML).toBe('<h2 data-kicker="">What changes</h2>')
      expect([quote.tagName, quote.textContent!.trim()]).toEqual(['BLOCKQUOTE', 'I am excited.'])
      expect(quote.querySelector('a.artifact-claim')).toBeTruthy()
      expect(who.outerHTML).toBe('<p class="who">Ben, who runs a company</p>')
    }
  })
  it('sets every quotation on it like the first, each with its own name', () => {
    const named = slide('## A\n\n> One.\n>\n> — Ben\n\n> Two.\n\n— Ana\n\n> Three.').querySelector('.in')!
    expect([...named.children].slice(1).map((c) => c.tagName === 'BLOCKQUOTE' ? `${c.hasAttribute('data-quote')} ${c.textContent!.trim()}` : c.outerHTML)).toEqual([
      'true One.', '<p class="who">Ben</p>', 'true Two.', '<p class="who">Ana</p>', 'true Three.',
    ])
    // What stands between two of them stays where it was.
    expect(slide('## A\n\nFirst.\n\n> One.\n> — Ben\n\nThen.\n\n> [!note] Hm.\n\n> Two.\n> — Ana').textContent).toMatch(/A\s*First\.\s*One\.\s*Ben\s*Then\.\s*note\s*Hm\.\s*Two\.\s*Ana/)
  })
  it('with a letter has its first line in italics as the top of the paper', () => {
    const paper = slide('## A\n\n> *To Ana · Your installation*\n>\n> Hi Ana,').querySelector('.paper')!
    expect(paper.firstElementChild!.outerHTML).toBe('<p data-paper-top="">To Ana · Your installation</p>')
  })
  it('with a table names each cell by its column, for a phone', () => {
    const cells = slide('## A\n\n| Who | *What* |\n|---|---|\n| Ana | Calls |').querySelectorAll('td')
    expect([...cells].map((c) => c.getAttribute('data-label'))).toEqual(['Who', 'What'])
    expect(slide('## A\n\n- One\n\n  | Who |\n  |---|\n  | Ana |').querySelector('td')!.getAttribute('data-label')).toBe('Who')
  })
  it('keeps a table\'s headings in sight on a phone when one of them can be opened', () => {
    const kept = (heading: string) => slide(`## A\n\n| ${heading} | What |\n|---|---|\n| Ana | Calls |\n\n[^so]: Yes.`).querySelector('table')!.parentElement!.hasAttribute('data-headings')
    expect([kept('[Who][^so]'), kept('**[Who](https://example.com)**'), kept('https://example.com'), kept('Who')]).toEqual([true, true, true, false])
  })
  it('keeps them for whatever takes the focus there, and never prints a hidden note as a column\'s name', () => {
    const md = '## A\n\n| Plan | Margin | `Code` *and* **more** |\n|---|---|---|\n| Small | 10 | x |'
    const of = (h: string) => new DOMParser().parseFromString(h, 'text/html').querySelector('table')!
    const table = of(html(md, {}, [{ term: 'Margin', text: 'What is left after costs.' }]))
    expect(table.querySelector('th [tabindex="0"]')!.textContent).toBe('Margin')
    expect(table.parentElement!.hasAttribute('data-headings')).toBe(true)
    expect([...table.querySelectorAll('td')].map((c) => c.getAttribute('data-label'))).toEqual(['Plan', 'Margin', 'Code and more'])
    expect(of(html(md)).parentElement!.hasAttribute('data-headings')).toBe(false)
    for (const media of ['![A film](https://example.com/a.mp4)', '![A voice](https://example.com/a.mp3)', '![A room](https://example.com/a.png)'])
      expect(of(html(`## A\n\nWords.\n\n| ${media} | What |\n|---|---|\n| Ana | Calls |`)).parentElement!.hasAttribute('data-headings')).toBe(true)
  })
  it('does the same for a table in a callout, a list or a quotation, and clips no table it did not mark', () => {
    const t = '| [Who][^so] | What |\n|---|---|\n| Ana | Calls |'
    const within = (start: string, rest: string, before = '') => slide(`## A\n\n${before}${t.split('\n').map((l, i) => (i ? rest : start) + l).join('\n')}\n\n[^so]: Yes.`).querySelector('table')!
    for (const table of [within('> ', '> ', '> [!note] Hm.\n>\n'), within('> > ', '> > ', '> [!note] Hm.\n>\n'), within('- ', '  '), within('> ', '> ', '> Hi Ana,\n>\n')]) {
      expect([...table.parentElement!.attributes].map((a) => a.name)).toEqual(expect.arrayContaining(['data-own', 'data-headings']))
      expect([...table.querySelectorAll('td')].map((c) => c.getAttribute('data-label'))).toEqual(['Who', 'What'])
    }
    const callout = slide('## A\n\n> [!note] Read [this][^so].\n>\n> - one\n\n[^so]: Yes.').querySelector('aside')!
    expect(callout.querySelector('[data-own]')).toBeNull()
    const phone = /@container \(max-width:599px\)\{\n([\s\S]*?)\n\}/.exec(DECK_CSS)![1].split('\n')
    for (const rule of phone) expect(rule).toMatch(/^\[data-deck\] \.s (?:div\[data-own\]|\[data-headings\])/)
  })
  it('marks its own words, so that a widget on it keeps the look it has on a page', () => {
    const s = slide('## A\n\nWords.\n\n### Deep\n\n- one\n  - two\n\n1. three\n\n- [ ] four\n\n> [!note] Hm.\n\n```links\nhttps://example.com | Plan\n```\n\n| a |\n|---|\n| b |')
    expect([...s.querySelectorAll('[data-own]')].map((x) => x.tagName)).toEqual(['P', 'H3', 'UL', 'UL', 'OL', 'UL', 'DIV'])
    expect([...s.querySelectorAll('ul')].map((x) => x.hasAttribute('data-tasks'))).toEqual([false, false, true, false])
    expect(s.querySelector('[data-artifact-links]')!.outerHTML).not.toMatch(/data-own/)
  })
})

describe('the cover', () => {
  const at = 'https://example.com/room.webp'
  it('holds the title, the line under it, the summary, the picture and any words before the first heading', () => {
    const s = dom('Read [this][^so] first.\n\n## A\n\n[^so]: Yes.', { subtitle: 'In short', cover: at }).querySelector<HTMLElement>('#cover')!
    expect(s.dataset.shape).toBe('cover')
    expect(s.querySelector('h1')!.textContent).toBe('What it is')
    expect(s.querySelector('p.lead')!.textContent).toBe('Tap any number.')
    expect(s.querySelector('.in')!.textContent).toMatch(/What it is\s*In short\s*Tap any number\.\s*Read this first\./)
    expect(s.querySelector('img')!.getAttribute('src')).toBe(at)
    expect(s.hasAttribute('data-picture')).toBe(true)
  })
  it('is there with nothing before the first heading, and with no heading at all', () => {
    expect(dom('## A').querySelector('#cover')!.innerHTML).toBe('<div class="in"><h1>What it is</h1><p class="lead">Tap any number.</p></div>')
    expect(dom('Only words.').querySelectorAll('section.s')).toHaveLength(1)
  })
})

describe('the deck around its slides', () => {
  const md = '## One\n\nIt [works][^how].\n\n## Two\n\n[^how]:\n    ### How\n\n    So.\n'
  it('puts what is behind each claim after the stage, its words apart from its page, and the player last', () => {
    const d = dom(md)
    const deck = d.querySelector('[data-deck]')!
    expect([deck.getAttribute('data-deck'), deck.getAttribute('lang')]).toEqual(['abcd2345', 'en'])
    const room = deck.querySelector('[data-deck-room]')!
    expect([...room.children].filter((c) => c.tagName !== 'STYLE').map((c) => c.id || Object.keys((c as HTMLElement).dataset)[0])).toEqual(['stage', 'claimPages'])
    expect(deck.lastElementChild!.hasAttribute('data-test-player')).toBe(true)
    const claim = room.querySelector('[data-claim-page="how"]')!
    expect(claim.querySelector(':scope > [data-claim-head] > [data-claim-words]')!.textContent).toBe('works')
    expect(claim.querySelector(':scope > [data-claim-body]')!.textContent).toMatch(/How\s*So\./)
    expect(claim.id).toBe('one/how')
    expect(claim.querySelector('[data-claim-back]')).toBeNull()
  })
  it('has every heading in a claim\'s page under the slide\'s own', () => {
    const tags = (body: string) => [...dom(`[a][^x]\n\n[^x]:\n${body.replace(/^/gm, '    ')}`).querySelectorAll('[data-claim-body] :is(h1,h2,h3,h4,h5,h6)')].map((h) => h.tagName)
    expect(tags('# One\n\n## Two\n\n> # Three')).toEqual(['H3', 'H4', 'H3'])
    expect(tags('### One\n\n#### Two')).toEqual(['H3', 'H4'])
  })
  it('says it is on by a script that is the first thing in it, so nothing hides where scripts do not run', () => {
    const d = dom(md)
    const first = d.querySelector('[data-deck]')!.firstElementChild!
    expect(first.tagName).toBe('SCRIPT')
    const run = (hash: string) => {
      const set: string[] = []
      new Function('document', 'location', first.textContent!)({ documentElement: { setAttribute: (...a: string[]) => set.push(...a) } }, { hash })
      return set
    }
    expect(run('#two')).toEqual(['data-deck-on', 'two'])
    expect(run('#one/how')).toEqual(['data-deck-on', 'one'])
    expect(run('#"]nothing')).toEqual(['data-deck-on', 'cover'])
  })
  it('is never on without a player, which alone can turn a slide', () => {
    const places = placesOf(md, page)
    expect(renderToStaticMarkup(<DeckView page={page} places={places} brand={freedomDefault} player={null}><p /></DeckView>)).not.toMatch(/<script/)
  })
  it('gives nothing on it the id of one of the player\'s own controls', () => {
    const d = dom('## Next\n\n### Scrub\n\n## Stage\n\n### No')
    for (const name of RESERVED_NAMES) expect(d.querySelectorAll(`[id="${name}"]`)).toHaveLength(name === 'stage' ? 1 : 0)
    expect(d.getElementById('stage')!.tagName).toBe('DIV')
  })
  it('puts what a reader must see on every slide over the stage, inside the deck', () => {
    const places = placesOf(md, page)
    const d = new DOMParser().parseFromString(renderToStaticMarkup(<DeckView page={page} places={places} brand={freedomDefault} player={<footer />} notice={<p data-deck-notice>Confidential</p>}><p /></DeckView>), 'text/html')
    expect(d.querySelector('[data-deck] > [data-deck-notice]')!.nextElementSibling!.hasAttribute('data-deck-room')).toBe(true)
  })
  it('has cards nearly white on a light page, for any brand, with words that read on them', () => {
    const rgb = hexRgb, mix = mixed, contrast = contrastOf
    const white = Number(/\[data-artifact-theme="light"\] \[data-deck\]\{--card:color-mix\(in srgb,#fff (\d+)%,var\(--a-ground\)\)\}/.exec(DECK_CSS)![1]) / 100
    const soft = Number(/--soft:color-mix\(in srgb,var\(--a-ink\) (\d+)%,var\(--a-ground\)\)/.exec(DECK_CSS)![1]) / 100
    expect(DECK_CSS).toMatch(/@media \(prefers-color-scheme:light\)\{\[data-artifact-theme="system"\] \[data-deck\]\{--card:color-mix/)
    for (const [p, card] of [
      [freedomDefault.light!, (g: number[]) => mix([255, 255, 255], g, white)], [freedomDefault, (g: number[], i: number[]) => mix(i, g, 0.04)],
    ] as const) {
      const [g, i] = [rgb(p.ground), rgb(p.ink)]
      expect(contrast(i, card(g, i))).toBeGreaterThan(4.5)
      expect(contrast(mix(i, g, soft), card(g, i))).toBeGreaterThan(4.5)
    }
    for (const c of mix([255, 255, 255], rgb(freedomDefault.light!.ground), white)) expect(c).toBeGreaterThan(245)
  })
  it('has a brand\'s accent as words, on the small line over a heading, at 4.5 to 1 in both modes', () => {
    expect(DECK_CSS).toMatch(/\[data-kicker\]\{[^}]*color:var\(--accent\)/)
    for (const p of [freedomDefault, freedomDefault.light!]) expect(contrastOf(accentRgb(p.accent), hexRgb(p.ground))).toBeGreaterThan(4.5)
  })
  it('hides a slide, hides what is behind claims and fixes itself to the screen only when it is on, and never on paper', () => {
    const screen = /@media screen\{([\s\S]*)\}\/\* screen \*\//.exec(DECK_CSS)![1]
    const always = DECK_CSS.replace(screen, '')
    // On paper the bar, the ways to close and the buttons of the questions go: nothing a reader reads.
    const controls = '[data-deck]>footer,[data-deck] :is([data-claim-close],[data-claim-done]){display:none}'
    const asked = '[data-deck] [data-deck-asked] :is(button,textarea,a,[role=status]){display:none}'
    expect(always).toContain(controls)
    expect(always).toContain(asked)
    expect(always.replace(controls, '').replace(asked, '')).not.toMatch(/display:none|position:fixed|visibility:hidden|100vh/)
    const selectors = screen.replace(/@keyframes [\w-]+\{(?:[^{}]*\{[^{}]*\})+\}/g, '').replace(/@(?:media|starting-style)[^{]*\{/g, '').match(/[^{}]+(?=\{)/g)!
    for (const s of selectors) for (const one of s.trim().split(/,(?![^(]*\))/)) expect(one.trim()).toMatch(/^html(?:\[data-deck-on|:not\(\[data-deck-on\]\) \[data-deck\]>footer$)/)
    expect(screen).toMatch(/html\[data-deck-on\],html\[data-deck-on\] body\{height:100%;overflow:hidden;overscroll-behavior:none\}/)
  })
  it('keeps the accent under a number\'s white, and has a lighter tone of it for lines and the bar', () => {
    const of = (selector: string) => DECK_CSS.split('\n').find((l) => l.includes(selector))!
    expect(DECK_CSS).toMatch(/--tone:oklch\(from var\(--a-accent\) max\(l,/)
    expect(of('.artifact-claim-n{')).toContain('background:var(--accent)')
    for (const s of ['a.artifact-claim{', '.artifact-claim-n[data-seen]){', '#scrub .fill{background']) expect(of(s)).toContain('var(--tone)')
  })
  it('tints an open claim no higher than its line, so the line over it keeps its rule', () => {
    const lines = Number(/\.in :is\(h1,h2\)\{[^}]*line-height:([\d.]+)/.exec(DECK_CSS)![1])
    const tint = Number(/a\.artifact-claim\[data-open\]\{background-size:100% ([\d.]+)em/.exec(DECK_CSS)![1])
    expect(tint).toBeLessThan(lines)
  })
  it('gives the page menu\'s button a target of 44, and leaves its look', () => {
    const [, out] = /\[data-page-menu-button\]::after\{content:"";position:absolute;inset:-(\d+)px/.exec(DECK_CSS)!
    expect(36 - 2 + 2 * Number(out)).toBeGreaterThanOrEqual(44) // from inside its line of 1
  })
  it('wears the brand\'s own faces', () => {
    const style = dom(md).querySelector('[data-deck]')!.getAttribute('style')!
    expect(style).toContain('DM Serif Display')
    expect(style).toContain('DM Sans')
  })
  it('leaves a page that is no deck as it was', () => {
    expect(renderToStaticMarkup(<ArtifactMarkdown markdown={md} />)).not.toMatch(/class="s"|id="stage"|data-claim-head/)
  })
})
