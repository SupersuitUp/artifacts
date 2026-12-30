import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { freedomDefault } from '../brand/pack.js'
import { outlineOf, placesOf, RESERVED_NAMES } from '../artifacts/deck.js'
import { DeckView } from '../artifacts/deck-view.js'
import { ArtifactMarkdown } from '../artifacts/render.js'
import { DeckBar } from './deck-bar.js'
import { pageViewUrl } from './deck-player.js'
import { ASK_EVENT, askPlace, PLACE_EVENT, type PlaceDetail } from './page-bridge.js'
import { holdSheet } from './sheet.js'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const markdown = `Words on the cover.

<!-- say this slowly -->

## An AI that [knows][^knows] and [helps][^helps] {#what}

<details><summary>More</summary></details>

## Who sees it, and who [knows][^knows] {#sees}

It [is kept][^kept], and it [knows][^knows].

![A room](room.png)

## The end {#end}

[^knows]:
    ### It learns
    From your calls.
[^helps]:
    <!-- ask: my brokerage account -->
    You say yes.
[^kept]: On your computer.
`
const page = { id: 'abcd2345', title: 'What is it?', summary: 'Tap any number.', lang: 'en' }
const places = placesOf(markdown, page)

let root: Root
let host: HTMLElement
let heard: PlaceDetail[]
const listen = (e: Event) => { heard.push((e as CustomEvent<PlaceDetail>).detail) }

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!
const at = () => $('section.s.on').id
const mark = (href: string, nth = 0) => document.querySelectorAll<HTMLElement>(`section.s.on a[href="#${href}"]`)[nth]
const opened = () => [...document.querySelectorAll('[data-claim-page][data-open]')].map((p) => p.getAttribute('data-claim-page'))
const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
const key = (k: string, el: Element = document.activeElement ?? document.body) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
  act(() => { el.dispatchEvent(e) })
  return e
}
const wait = (ms = 100) => act(() => new Promise((r) => setTimeout(r, ms)))
/** Waits for the address, because a step back lands when the browser gets to it. */
const address = (hash: string) => act(() => vi.waitFor(() => expect(location.hash).toBe(hash), { timeout: 3000 }))
// As a server sends it: the same elements each time.
const body = <ArtifactMarkdown markdown={markdown} format="deck" places={places} deck={page} lang="en" />
const draw = async (ask = false) => {
  await act(async () => root.render(
    <DeckView page={page} places={places} brand={freedomDefault} player={<DeckBar pageId={page.id} places={outlineOf(places)} ask={ask && { ownerName: 'Dana', version: 1, who: { name: '', is: 'unsigned' }, comments: 'off', canSend: false, known: false, requireName: false, own: false, everyoneSees: false, signIn: null, closesAt: null }} />}>
      {body}
    </DeckView>,
  ))
}
/** Waits for the player, which is loaded once the deck is on the screen. */
const started = () => vi.waitFor(async () => { await act(async () => {}); expect('__deckFit' in window).toBe(true) }, { timeout: 3000 })
const start = async (hash = '', { ask = false, state = null as unknown } = {}) => {
  history.replaceState(state, '', `/abcd2345${hash}`)
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await draw(ask)
  await started()
}
/** Gives an element a size, because jsdom lays nothing out. */
const tall = (el: Element, height: number, screen: number) => {
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => height })
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => screen })
}

class ResizeObserverStub {
  static last: () => void
  constructor(seen: () => void) { ResizeObserverStub.last = seen }
  observe() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub)
  heard = []
  document.addEventListener(PLACE_EVENT, listen)
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) }
})
afterEach(async () => {
  document.removeEventListener(PLACE_EVENT, listen)
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
  // A step back that the test started must land before the next test sets the address.
  await wait()
})

describe('a web page behind a claim', () => {
  it('loads when its claim opens, goes when it closes, and stays under Contents', async () => {
    const md = '## A [page][^page] {#what}\n\n[^page]:\n    ```page\n    url: https://example.com/numbers\n    caption: Numbers\n    live: yes\n    ```\n'
    const all = placesOf(md, page)
    history.replaceState(null, '', '/abcd2345#what')
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root.render(
      <DeckView page={page} places={all} brand={freedomDefault} player={<DeckBar pageId={page.id} places={outlineOf(all)} ask={false} />}>
        <ArtifactMarkdown markdown={md} format="deck" places={all} deck={page} lang="en" />
      </DeckView>,
    ))
    await started()
    const frames = () => document.querySelectorAll('iframe').length
    expect(frames()).toBe(0)
    click(mark('what/page'))
    expect(frames()).toBe(1)
    click($('[data-deck-contents]'))
    expect(frames()).toBe(1)
    click($('dialog [aria-label="Close"]'))
    click($('[data-open] [data-claim-close]'))
    expect(frames()).toBe(0)
    await address('#what')
  })
})

describe('the bar', () => {
  it('starts on the cover, and on the slide the address names', async () => {
    await start()
    expect(at()).toBe('cover')
    expect($('#no').textContent).toBe('1 / 4')
    expect($<HTMLButtonElement>('#prev').disabled).toBe(true)
    expect(document.documentElement.hasAttribute('data-deck-on')).toBe(true)
    await act(async () => root.unmount())
    expect(document.documentElement.hasAttribute('data-deck-on')).toBe(false)
    await start('#sees')
    expect(at()).toBe('sees')
    expect(heard.at(-1)).toEqual({ at: 'sees', slide: 3, of: 4, how: 'link' })
  })
  it('goes on and back, and says so once each time', async () => {
    await start()
    heard = []
    click($('#next'))
    expect([at(), location.hash, $('#no').textContent]).toEqual(['what', '#what', '2 / 4'])
    click($('#prev'))
    expect(heard).toEqual([{ at: 'what', slide: 2, of: 4, how: 'move' }, { at: 'cover', slide: 1, of: 4, how: 'move' }])
    expect($('#stage').hasAttribute('data-back')).toBe(true)
    key('ArrowLeft', document.body)
    expect(heard).toHaveLength(2)
  })
  it('goes to a slide by its number and Enter, and stops at the last', async () => {
    await start()
    key('4', document.body); key('Enter', document.body)
    expect(at()).toBe('end')
    expect($<HTMLButtonElement>('#next').disabled).toBe(true)
    click($('#next'))
    expect(at()).toBe('end')
  })
  it('keeps working by keys after the last slide takes the button away', async () => {
    await start('#sees')
    $('#next').focus()
    click($('#next'))
    expect(document.activeElement).toBe(document.body)
  })
  it('takes its hands off the page when it leaves', async () => {
    await start()
    await act(async () => root.unmount())
    expect(key('ArrowRight', document.body).defaultPrevented).toBe(false)
    expect('__deckFit' in window).toBe(false)
    await start()
    click($('#next'))
    expect(at()).toBe('what')
  })
  it('gives the page no id that a slide could also have', async () => {
    await start()
    const own = [...document.querySelectorAll('footer [id], dialog [id]')].map((el) => el.id)
    expect(own.length).toBeGreaterThan(0)
    expect(own.filter((id) => !RESERVED_NAMES.includes(id))).toEqual([])
  })
  it('says the slide\'s title with the count, once the reader moves', async () => {
    await start()
    const said = $('footer [aria-live]')
    expect(said.textContent).toBe('')
    click($('#next'))
    expect(said.textContent).toBe('2 / 4, An AI that knows and helps')
    expect($('#no').textContent).toBe('2 / 4')
  })
  it('stays on its slide at an address that is no place in the deck', async () => {
    await start('#sees')
    location.hash = 'nowhere'
    await wait()
    expect(at()).toBe('sees')
    await act(async () => root.unmount())
    await start('#nowhere')
    expect(at()).toBe('cover')
  })
  it('scrolls a slide that is too long with the arrows, and turns it at its end', async () => {
    await start('#what')
    const slide = $('#what')
    tall(slide, 400, 300)
    expect(key('ArrowDown', document.body).defaultPrevented).toBe(true)
    expect([at(), slide.scrollTop]).toEqual(['what', 60])
    key('ArrowUp', document.body)
    expect([at(), slide.scrollTop]).toEqual(['what', 0])
    slide.scrollTop = 100
    key('ArrowDown', document.body)
    expect(at()).toBe('sees')
    key('ArrowLeft', document.body)
    key('ArrowRight', document.body)
    expect(at()).toBe('sees')
  })
  it('does not turn for a finger that moves a zoomed picture', async () => {
    await start('#what')
    const drag = () => {
      for (const [type, x] of [['touchstart', 200], ['touchend', 60]] as const) {
        const touch = [{ clientX: x, clientY: 100 }]
        act(() => { $('#stage').dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches: type === 'touchend' ? [] : touch, changedTouches: touch })) })
      }
    }
    vi.stubGlobal('visualViewport', { scale: 2 })
    drag()
    expect(at()).toBe('what')
    vi.stubGlobal('visualViewport', { scale: 1 })
    drag()
    expect(at()).toBe('sees')
  })
  it('does not start again when a host hands it the same places', async () => {
    await start('#what')
    click($('#next'))
    heard = []
    await draw()
    expect([at(), heard]).toEqual(['sees', []])
  })
  it('lets go of the page when the host lets no script run', async () => {
    const append = document.head.append
    document.head.append = () => {}
    history.replaceState(null, '', '/abcd2345')
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await draw()
    await vi.waitFor(async () => { await act(async () => {}); expect(document.documentElement.hasAttribute('data-deck-on')).toBe(false) }, { timeout: 3000 })
    document.head.append = append
    expect(document.querySelector('[data-claim-close]')).toBeNull()
    expect('__deckFit' in window).toBe(false)
  })
  it('keeps a tap on the bar that came before the player', async () => {
    history.replaceState(null, '', '/abcd2345')
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const { flushSync } = await import('react-dom')
    act(() => { flushSync(() => root.render(<div data-deck=""><div data-deck-room=""><div id="stage">{['cover', 'what'].map((id) => <section key={id} className="s" id={id}><div className="in" /></section>)}</div></div><DeckBar pageId="abcd2345" places={outlineOf(places).slice(0, 2)} ask={false} /></div>)) })
    expect('__deckFit' in window).toBe(false)
    click($('#next'))
    await started()
    expect(at()).toBe('what')
  })
  it('says how each slide fits', async () => {
    await start('#what')
    heard = []
    expect(window.__deckFit!()).toEqual(['cover', 'what', 'sees', 'end'].map((id) => ({ id, scale: 1, overflows: false })))
    expect([at(), location.hash, heard]).toEqual(['what', '#what', []])
  })
})

describe('a claim', () => {
  it('opens its page on a tap', async () => {
    await start('#what')
    click(mark('what/knows'))
    expect(opened()).toEqual(['knows'])
    expect($('[data-deck-room]').hasAttribute('data-deep')).toBe(true)
    expect(location.hash).toBe('#what/knows')
    expect(document.activeElement).toBe($('[data-claim-page="knows"] [data-claim-close]'))
    expect(mark('what/knows').hasAttribute('data-seen')).toBe(true)
    expect(mark('what/helps').hasAttribute('data-seen')).toBe(false)
    expect(heard.at(-1)).toEqual({ at: 'what/knows', slide: 2, of: 4, how: 'tap' })
  })
  it('has its X last in its head, the way back last in its page, and says that it opens something', async () => {
    await start('#what')
    for (const p of document.querySelectorAll('[data-claim-page]')) {
      expect(p.querySelector('[data-claim-head]')!.lastElementChild!.getAttribute('aria-label')).toBe('Close')
      expect(p.lastElementChild!.textContent).toBe('Back to the slide')
    }
    expect(mark('what/knows').getAttribute('aria-haspopup')).toBe('dialog')
  })
  it.each([
    ['Escape', () => { key('Escape') }],
    ['the X', () => { click($('[data-open] [data-claim-close]')) }],
    ['Back to the slide', () => { click($('[data-open] [data-claim-done]')) }],
    ['a second tap on its words', () => { click(mark('what/knows')) }],
    ['a tap on the slide behind it', () => { click($('[data-claim-pages]')) }],
    ['the back button', () => { history.back() }],
  ])('closes by %s, and the reader is where they were', async (_, close) => {
    await start('#what')
    $('#what').scrollTop = 40
    click(mark('what/knows'))
    const entries = history.length
    close()
    await address('#what')
    expect(opened()).toEqual([])
    expect($('[data-deck-room]').hasAttribute('data-deep')).toBe(false)
    expect(document.activeElement).toBe(mark('what/knows'))
    expect($('#what').scrollTop).toBe(40)
    expect(heard.filter((h) => h.how === 'close')).toEqual([{ at: 'what', slide: 2, of: 4, how: 'close' }])
    // It went back over its own entry: the next one opened takes its place.
    click(mark('what/helps'))
    expect(history.length).toBe(entries)
  })
  it('keeps the focus on the mark when the browser gives it to the slide its address names', async () => {
    await start('#what')
    click(mark('what/knows'))
    const browser = () => $('#what').focus()
    window.addEventListener('popstate', browser)
    key('Escape')
    await address('#what')
    await wait()
    window.removeEventListener('popstate', browser)
    expect(document.activeElement).toBe(mark('what/knows'))
  })
  it('a step back that a busy browser takes late neither turns the slide back nor closes the next claim', async () => {
    await start('#what')
    const real = history.back.bind(history)
    const late = vi.spyOn(history, 'back').mockImplementation(() => { setTimeout(real, 700) })
    onTestFinished(() => late.mockRestore())
    click(mark('what/knows'))
    click($('[data-open] [data-claim-close]'))
    click($('#next'))
    await wait(1000)
    expect([$('section.s.on').id, location.hash]).toEqual(['sees', '#sees'])
    click($('#prev'))
    click(mark('what/knows'))
    click($('[data-open] [data-claim-close]'))
    await wait(500)
    click(mark('what/knows'))
    await wait(600)
    expect([opened(), location.hash]).toEqual([['knows'], '#what/knows'])
    // The step came, so the back button is the reader's again.
    late.mockRestore()
    act(() => real())
    await address('#what')
    expect(opened()).toEqual([])
  })
  it('keeps the focus on the button that turned the slide, when the step back takes it away', async () => {
    await start('#what')
    click(mark('what/knows'))
    const next = $('#next')
    next.focus()
    // The slide that the address names is not on the screen by then, so the browser leaves the focus nowhere.
    const browser = () => (document.activeElement as HTMLElement).blur()
    window.addEventListener('popstate', browser)
    click(next)
    await address('#sees')
    await wait()
    expect(document.activeElement).toBe(next)
    // From inside the claim it goes to the new slide.
    click($('#prev'))
    click(mark('what/knows'))
    key('ArrowRight', $('[data-open] [data-claim-close]'))
    await address('#sees')
    await wait()
    window.removeEventListener('popstate', browser)
    expect(document.activeElement).toBe($('#sees'))
  })
  it('shows the ring around what has the focus to someone on a keyboard only', async () => {
    await start('#what')
    const deck = $('[data-deck]')
    expect(deck.hasAttribute('data-by-hand')).toBe(true)
    key('2', document.body)
    expect(deck.hasAttribute('data-by-hand')).toBe(false)
    act(() => { mark('what/knows').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
    expect(deck.hasAttribute('data-by-hand')).toBe(true)
    await act(async () => root.unmount())
    expect(deck.hasAttribute('data-by-hand')).toBe(false)
  })
  it('gives way to another, with one page open at a time and one step back', async () => {
    await start('#what')
    click(mark('what/knows'))
    const entries = history.length
    click(mark('what/helps'))
    expect(opened()).toEqual(['helps'])
    expect([location.hash, history.length]).toEqual(['#what/helps', entries])
    history.back()
    await address('#what')
    expect([opened(), location.hash]).toEqual([[], '#what'])
  })
  it.each([
    ['Escape', () => { key('Escape') }],
    ['the back button', () => { history.back() }],
  ])('opens from its own address, and %s closes it without leaving the page', async (_, close) => {
    const entries = history.length
    await start('#what/helps', { state: { host: 1 } })
    expect([at(), opened(), location.hash]).toEqual(['what', ['helps'], '#what/helps'])
    expect(heard.at(-1)).toEqual({ at: 'what/helps', slide: 2, of: 4, how: 'link' })
    expect(history.length === entries + 1 || history.length === entries).toBe(true)
    expect(history.state).toMatchObject({ host: 1 })
    close()
    await address('#what')
    expect([at(), opened()]).toEqual(['what', []])
    expect(history.state).toEqual({ host: 1 })
  })
  it('steps back over its own entry after a step forward, and after a reload', async () => {
    await start('#what')
    click(mark('what/knows'))
    history.back()
    await address('#what')
    history.forward()
    await address('#what/knows')
    await wait()
    expect(opened()).toEqual(['knows'])
    const back = vi.spyOn(history, 'back')
    key('Escape')
    await address('#what')
    expect(back).toHaveBeenCalledTimes(1)
    history.forward()
    await address('#what/knows')
    await wait()
    await act(async () => root.unmount())
    const [state, entries] = [history.state, history.length]
    await start('#what/knows', { state })
    expect([opened(), history.length]).toEqual([['knows'], entries])
    back.mockClear()
    key('Escape')
    await address('#what')
    expect(back).toHaveBeenCalledTimes(1)
    back.mockRestore()
  })
  it('keeps what a sheet over it listens to its own, when an address opened the claim', async () => {
    const [first, later] = [vi.fn(), vi.fn()]
    const hears = () => document.addEventListener('keydown', first)
    document.addEventListener(PLACE_EVENT, hears, { once: true })
    await start('#what/helps')
    const over = document.body.appendChild(document.createElement('div'))
    over.setAttribute('role', 'dialog')
    holdSheet({ sheet: over, onClose: later })
    key('Escape')
    expect(later).toHaveBeenCalledWith('escape')
    expect(first).toHaveBeenCalledTimes(1)
    expect(opened()).toEqual(['helps'])
    over.remove()
    await act(async () => root.unmount())
    key('a', document.body)
    expect(first).toHaveBeenCalledTimes(2)
    document.removeEventListener('keydown', first)
  })
  it('leaves the slide beside it where the reader has scrolled it', async () => {
    await start('#what')
    $('#what').scrollTop = 40
    click(mark('what/knows'))
    const slide = $('#what')
    slide.scrollTop = 90
    slide.dispatchEvent(new Event('scroll'))
    key('Escape')
    await wait()
    const settled = ResizeObserverStub.last
    settled()
    expect(slide.scrollTop).toBe(40)
    slide.scrollTop = 40
    click(mark('what/knows'))
    slide.dispatchEvent(new Event('wheel', { bubbles: true }))
    slide.scrollTop = 90
    slide.dispatchEvent(new Event('scroll'))
    key('Escape')
    await wait()
    slide.scrollTop = 90
    settled()
    expect(slide.scrollTop).toBe(90)
  })
  it('leaves it there too when a busy browser says that it scrolled before it says that the wheel turned', async () => {
    await start('#what')
    const slide = $('#what')
    slide.scrollTop = 40
    click(mark('what/knows'))
    const turned = new Event('wheel', { bubbles: true })
    await wait()
    slide.scrollTop = 90
    slide.dispatchEvent(new Event('scroll'))
    slide.dispatchEvent(turned)
    key('Escape')
    await wait()
    const settled = ResizeObserverStub.last
    settled()
    expect(slide.scrollTop).toBe(90)
    // A wheel that turned after the slide was moved for another reason did not move it.
    slide.scrollTop = 40
    click(mark('what/knows'))
    slide.scrollTop = 0
    slide.dispatchEvent(new Event('scroll'))
    await wait()
    slide.dispatchEvent(new Event('wheel', { bubbles: true }))
    key('Escape')
    await wait()
    settled()
    expect(slide.scrollTop).toBe(40)
  })
  it('that is too long takes the arrows, Home and End from its own X', async () => {
    await start('#what')
    click(mark('what/knows'))
    const body = $('[data-open] [data-claim-body]')
    tall(body, 1000, 300)
    expect(document.activeElement!.hasAttribute('data-claim-close')).toBe(true)
    expect(key('ArrowDown').defaultPrevented).toBe(true)
    expect([at(), body.scrollTop > 0]).toEqual(['what', true])
    key('ArrowUp')
    expect(body.scrollTop).toBe(0)
    key('End')
    expect([at(), body.scrollTop]).toEqual(['what', 1000])
    key('Home')
    expect(body.scrollTop).toBe(0)
    key('PageDown')
    expect(at()).toBe('sees')
  })
  it('stays as it is when a second mark of it is tapped, with the number of that mark', async () => {
    await start('#sees')
    const second = mark('sees/knows').cloneNode(true) as HTMLElement
    second.dataset.n = '7'
    click(mark('sees/knows'))
    const body = $('[data-open] [data-claim-body]')
    body.scrollTop = 30
    heard = []
    // The deck reads its marks once, at the start, but a tap on any of them counts.
    $('#sees .in').append(second)
    click(second)
    expect([opened(), heard, body.scrollTop]).toEqual([['knows'], [], 30])
    expect($('[data-open] [data-claim-head]').dataset.n).toBe('7')
  })
  it('takes the keys under a menu that is in the page and closed', async () => {
    await start('#what')
    const menu = document.body.appendChild(document.createElement('div'))
    menu.innerHTML = '<div role="menu"></div>'
    menu.hidden = true
    key('ArrowRight', document.body)
    expect(at()).toBe('sees')
    menu.hidden = false
    key('ArrowRight', document.body)
    expect(at()).toBe('sees')
  })
  it('opened again at once keeps its address', async () => {
    await start('#what')
    click(mark('what/knows'))
    key('Escape')
    click(mark('what/helps'))
    await address('#what/helps')
    // A step back that comes late must not take it away again.
    await wait()
    expect([opened(), location.hash]).toEqual([['helps'], '#what/helps'])
  })
  it('never steps back when a page inside it has moved on', async () => {
    await start('#what')
    click(mark('what/knows'))
    const back = vi.spyOn(history, 'back')
    const frame = $('[data-open] [data-claim-body]').appendChild(document.createElement('iframe'))
    for (let i = 0; i < 2; i++) act(() => { frame.dispatchEvent(new Event('load')) })
    key('Escape')
    await wait()
    expect(back).not.toHaveBeenCalled()
    expect(location.hash).toBe('#what')
    back.mockRestore()
  })
  it('steps back over what a page inside it added, where the browser can step back for the deck alone', async () => {
    // As the browser counts: a link followed in a frame is a step of the window, and not of the deck.
    const navigation = { currentEntry: { key: 'slide' }, back: vi.fn(() => { const to = history.state; history.replaceState(to, '', '#what'); window.dispatchEvent(new PopStateEvent('popstate')); return { committed: Promise.reject(new Error('late')), finished: Promise.reject(new Error('late')) } }) }
    vi.stubGlobal('navigation', navigation)
    await start('#what')
    navigation.currentEntry = { key: 'claim' }
    click(mark('what/knows'))
    const back = vi.spyOn(history, 'back')
    const frame = $('[data-open] [data-claim-body]').appendChild(document.createElement('iframe'))
    for (let i = 0; i < 2; i++) act(() => { frame.dispatchEvent(new Event('load')) })
    key('Escape')
    await wait()
    expect(navigation.back).toHaveBeenCalledTimes(1)
    expect([back.mock.calls.length, location.hash, opened()]).toEqual([0, '#what', []])
    // Another entry than the claim's own is never left this way.
    click(mark('what/knows'))
    const again = $('[data-open] [data-claim-body]').appendChild(document.createElement('iframe'))
    for (let i = 0; i < 2; i++) act(() => { again.dispatchEvent(new Event('load')) })
    navigation.currentEntry = { key: 'of the host' }
    key('Escape')
    await wait()
    expect(navigation.back).toHaveBeenCalledTimes(1)
    back.mockRestore()
  })
  it('closes when the slide changes, and its address does not come back', async () => {
    await start('#what')
    click(mark('what/knows'))
    heard = []
    click($('#next'))
    await wait()
    expect([at(), opened(), location.hash]).toEqual(['sees', [], '#sees'])
    expect(heard.map((h) => [h.at, h.how])).toEqual([['what', 'close'], ['sees', 'move']])
  })
  it('takes the number of the mark that was tapped', async () => {
    await start('#what')
    click(mark('what/helps'))
    expect($('[data-claim-page="helps"] [data-claim-head]').dataset.n).toBe('2')
    click($('#next'))
    await wait()
    click(mark('sees/knows'))
    expect($('[data-claim-page="knows"] [data-claim-head]').dataset.n).toBe('1')
  })
  it('opens by its number after a moment, unless Enter follows', async () => {
    await start('#what')
    key('2', document.body)
    expect(opened()).toEqual([])
    await wait(400)
    expect(opened()).toEqual(['helps'])
    expect(heard.at(-1)!.how).toBe('key')
    key('9')
    await wait(400)
    expect(opened()).toEqual(['helps'])
    key('3'); key('Enter')
    await wait(400)
    expect([at(), opened()]).toEqual(['sees', []])
  })
  it('stays when another sheet over the deck takes Escape and the keys', async () => {
    await start('#what')
    click(mark('what/knows'))
    const menu = document.body.appendChild(document.createElement('div'))
    menu.setAttribute('role', 'menu')
    // It may be gone by the time the deck hears the same key.
    const gone = () => menu.remove()
    document.addEventListener('keydown', gone)
    key('Escape')
    document.removeEventListener('keydown', gone)
    expect(opened()).toEqual(['knows'])
    document.body.append(menu)
    key('ArrowRight', document.body)
    key('2', document.body)
    await wait(400)
    expect([at(), opened()]).toEqual(['what', ['knows']])
    menu.remove()
    key('Escape')
    expect(opened()).toEqual([])
  })
  it('leaves Space and Enter to what has the focus', async () => {
    await start('#what')
    const more = $('#what .in').appendChild(document.createElement('details'))
    more.innerHTML = '<summary tabindex="0">More</summary><p>Words</p><b role="button" tabindex="0">x</b>'
    for (const el of [more.querySelector('summary')!, more.querySelector('b')!, $('#next')]) for (const k of [' ', 'Enter']) expect(key(k, el).defaultPrevented).toBe(false)
    expect(at()).toBe('what')
    key('ArrowRight', more.querySelector('summary')!)
    expect(at()).toBe('sees')
  })
  it('lets the arrows scroll an open page that has the focus', async () => {
    await start('#what')
    click(mark('what/knows'))
    const body = $('[data-open] [data-claim-body]')
    tall(body, 1000, 300)
    expect(key('ArrowDown', body).defaultPrevented).toBe(false)
    expect(opened()).toEqual(['knows'])
    key('ArrowRight', body)
    expect(at()).toBe('sees')
  })
})

describe('a part of the page that came later', () => {
  it('is told the last place and how the reader came there, and nothing once the deck is gone', async () => {
    expect(askPlace()).toBeNull()
    await start('#what/knows')
    expect(askPlace()).toEqual({ at: 'what/knows', slide: 2, of: 4, how: 'link' })
    expect(askPlace()).toEqual(heard.at(-1))
    key('Escape')
    expect(askPlace()).toEqual({ at: 'what', slide: 2, of: 4, how: 'close' })
    await act(async () => root.unmount())
    expect(askPlace()).toBeNull()
  })
})

describe('Contents', () => {
  const contents = () => { click($('[data-deck-contents]')); return $('dialog') }
  const type = (words: string) => act(() => {
    const field = $<HTMLInputElement>('dialog input')
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, words)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const rows = () => [...document.querySelectorAll('dialog [data-deck-list] button')].map((b) => b.textContent)

  it('lists each slide with its claims, and opens what is tapped', async () => {
    await start()
    const d = contents()
    expect(d.hasAttribute('open')).toBe(true)
    expect(rows()).toEqual(['1What is it?', '2An AI that knows and helps', '1knows', '2helps', '3Who sees it, and who knows', '1knows', '2is kept', '4The end'])
    click(d.querySelectorAll('[data-deck-list] button')[6])
    await wait()
    expect(d.hasAttribute('open')).toBe(false)
    expect([at(), opened(), location.hash]).toEqual(['sees', ['kept'], '#sees/kept'])
    expect(heard.slice(-2).map((h) => [h.at, h.how])).toEqual([['sees', 'search'], ['sees/kept', 'search']])
    expect(document.activeElement).toBe($('[data-open] [data-claim-close]'))
  })
  it('goes to a slide, and closes a claim that was open', async () => {
    await start('#what/knows')
    contents()
    click(document.querySelectorAll('dialog [data-deck-list] button')[1])
    await wait()
    expect([at(), opened(), location.hash]).toEqual(['what', [], '#what'])
  })
  it('finds a claim by what it answers, and says when nothing does', async () => {
    await start()
    contents()
    type('brokrage')
    expect(rows()).toEqual(['2An AI that knows and helps', '2helps'])
    type('zebra')
    expect(rows()).toEqual([])
    expect($('dialog').textContent).toContain('Nothing in this deck says that.')
  })
  it('shows the deck as one page, at the slide on the screen, keeping the reader\'s own link', async () => {
    await start('#sees')
    contents()
    const link = [...document.querySelectorAll('dialog a')].find((a) => a.textContent === 'Show as one page')!
    expect(link.getAttribute('href')).toMatch(/\/abcd2345\?view=page#sees$/)
    expect(pageViewUrl('https://example.com/a?r=x.y&key=k#what/knows', 'what')).toBe('https://example.com/a?r=x.y&key=k&view=page#what')
    expect(pageViewUrl('https://example.com/a#comment-9', 'comment-9')).toBe('https://example.com/a?view=page#comment-9')
  })
})

describe('what a reader is told', () => {
  it('is never what the owner can see, nor the presenter\'s notes', async () => {
    await start()
    click($('[data-deck-contents]'))
    expect(host.textContent).not.toMatch(/can see which|say this slowly|brokerage/)
    expect(JSON.stringify(outlineOf(places))).not.toMatch(/say this slowly|notes/)
  })
  it('has a way to ask only where questions are taken', async () => {
    await start()
    expect(document.querySelector('[data-deck-ask]')).toBeNull()
    await act(async () => root.unmount())
    await start('#what', { ask: true })
    const asked = vi.fn()
    document.addEventListener(ASK_EVENT, (e) => asked((e as CustomEvent).detail), { once: true })
    expect($('[data-deck-ask]').textContent).toBe('Ask a question')
    click($('[data-deck-ask]'))
    expect(asked).toHaveBeenCalledWith({ page: 'abcd2345', at: 'what' })
  })
  it('hides the bar where nothing could turn a slide', () => {
    const html = renderToStaticMarkup(<DeckView page={page} places={places} brand={freedomDefault} player={<DeckBar pageId={page.id} places={outlineOf(places)} ask={false} />}>{null}</DeckView>)
    expect(html).toContain('<footer')
    expect(html).toContain('html:not([data-deck-on]) [data-deck]>footer{display:none}')
  })
})
