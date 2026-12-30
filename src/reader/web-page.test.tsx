import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FRAME_RULES, type PageBlock } from '../artifacts/page-block.js'
import { PLACE_EVENT, announcePlace } from './page-bridge.js'
import { WebPage } from './web-page.js'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const LIVE: PageBlock = { url: 'https://example.com/numbers?a=1', caption: "Dana's numbers", live: true, picture: 'https://cdn.example.com/a.webp', taken: '2026-12-28' }
let root: Root
let host: HTMLElement
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => host.querySelector<T>(sel)
const frames = () => [...host.querySelectorAll('iframe')]
const button = (words: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === words)
const press = (words: string) => act(() => { button(words)!.click() })
/** `where` is the element that holds the block: a claim's page, a slide, or an ordinary page. */
const draw = (block: PageBlock, where = '<div data-deck><article data-claim-page="how"><div id="here"></div></article></div>') => {
  host = document.body.appendChild(document.createElement('div'))
  host.innerHTML = where
  root = createRoot(host.querySelector('#here')!)
  act(() => root.render(<WebPage block={block} />))
}
const claim = (open: boolean) => act(() => {
  $('[data-claim-page]')!.toggleAttribute('data-open', open)
  announcePlace({ at: open ? 'a/how' : 'a', slide: 1, of: 2, how: open ? 'tap' : 'close' })
})
const ORDINARY = '<main><div id="here"></div></main>'

beforeEach(() => { vi.useRealTimers() })
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = '' })

describe('a live page behind a claim', () => {
  it('is asked for only when its claim opens, once, by the rules of the frame', () => {
    draw(LIVE)
    expect(frames()).toEqual([])
    claim(true)
    const [f, ...more] = frames()
    expect(more).toEqual([])
    expect(f.getAttribute('src')).toBe(LIVE.url)
    expect(Object.fromEntries(f.getAttributeNames().filter((n) => !['src', 'title', 'class', 'style'].includes(n)).map((n) => [n, f.getAttribute(n)])))
      .toEqual({ sandbox: FRAME_RULES.sandbox, referrerpolicy: FRAME_RULES.referrerPolicy, allow: FRAME_RULES.allow })
    expect(f.title).toBe(LIVE.caption)
    act(() => announcePlace({ at: 'a/how', slide: 1, of: 2, how: 'link' }))
    expect(frames()).toEqual([f])
  })
  it('is taken off the page when its claim closes, and is a new one when it opens again', () => {
    draw(LIVE)
    claim(true)
    const [first] = frames()
    claim(false)
    expect(frames()).toEqual([])
    claim(true)
    expect(frames()).toHaveLength(1)
    expect(frames()[0]).not.toBe(first)
  })
  it('is there when the claim was open before this began', () => {
    draw(LIVE, '<div data-deck><article data-claim-page="how" data-open><div id="here"></div></article></div>')
    expect(frames()).toHaveLength(1)
  })
  it('gives way to the saved copy and comes back, and the next opening begins with the live page', () => {
    draw(LIVE)
    claim(true)
    press('See the saved copy')
    expect(frames()).toEqual([])
    expect($<HTMLImageElement>('figure img')!.src).toBe(LIVE.picture)
    expect(host.textContent).toContain('saved 28 December 2026')
    press('Go back to the live page')
    expect(frames()).toHaveLength(1)
    expect($('figure')).toBeNull()
    expect(host.textContent).not.toContain('saved 28')
    press('See the saved copy')
    claim(false)
    claim(true)
    expect(frames()).toHaveLength(1)
  })
  it('with no picture has no saved copy to see', () => {
    draw({ ...LIVE, picture: null, taken: null })
    claim(true)
    expect(frames()).toHaveLength(1)
    expect(host.querySelectorAll('button')).toHaveLength(0)
  })
  it('marks its claim while it is on the screen, and says nothing of its own', () => {
    const heard = vi.fn()
    draw(LIVE)
    claim(true)
    document.addEventListener(PLACE_EVENT, heard)
    const page = $('[data-claim-page]')!
    expect(page.hasAttribute('data-live')).toBe(true)
    press('See the saved copy')
    expect(page.hasAttribute('data-live')).toBe(false)
    press('Go back to the live page')
    expect(page.hasAttribute('data-live')).toBe(true)
    expect(heard).not.toHaveBeenCalled()
    document.removeEventListener(PLACE_EVENT, heard)
    claim(false)
    expect(page.hasAttribute('data-live')).toBe(false)
  })
  it('keeps the mark while another live page of the same claim is on the screen', () => {
    draw(LIVE)
    act(() => root.render(<><WebPage block={LIVE} /><WebPage block={LIVE} /></>))
    claim(true)
    press('See the saved copy')
    expect($('[data-claim-page]')!.hasAttribute('data-live')).toBe(true)
  })
  it('is never a page of the host it is on', () => {
    draw({ ...LIVE, url: `https://${location.hostname}/abcd2345` })
    claim(true)
    expect(frames()).toEqual([])
    expect($('figure img')).not.toBeNull()
  })
})

describe('a frame that was led to a page of this very host', () => {
  /** A page has come into the frame. Its address can be read only when it is of this host. */
  const comes = (url: string | null) => act(() => {
    const [f] = frames()
    Object.defineProperty(f, 'contentDocument', { configurable: true, get: () => (url === null ? null : { URL: url }) })
    f.dispatchEvent(new Event('load'))
  })
  it('is taken off at once, for the saved copy, and is not offered again', () => {
    draw(LIVE)
    claim(true)
    comes(null)
    comes('about:blank')
    expect(frames()).toHaveLength(1)
    comes(`${location.origin}/abcd2345`)
    expect(frames()).toEqual([])
    expect($<HTMLImageElement>('figure img')!.src).toBe(LIVE.picture)
    expect(host.querySelectorAll('button')).toHaveLength(0)
    claim(false)
    claim(true)
    expect(frames()).toEqual([])
  })
  it('leaves "Open the page" where there is no saved copy, on an ordinary page too', () => {
    draw({ ...LIVE, picture: null, taken: null }, ORDINARY)
    press('See the live page')
    comes(`${location.origin}/abcd2345`)
    expect(frames()).toEqual([])
    expect(host.querySelectorAll('button')).toHaveLength(0)
    expect($<HTMLAnchorElement>('[data-web-head] a')!.textContent).toBe('Open the page')
  })
})

describe('the keys, while a live page is on the screen', () => {
  let active = false
  let clock = 0
  const frame = () => frames()[0]
  /** What a browser does when a page in a frame takes the focus. */
  const enter = () => { frame().focus(); window.dispatchEvent(new Event('blur')) }
  const into = () => frame().dispatchEvent(new Event('pointerover', { bubbles: true }))
  const later = (ms: number) => { clock += ms; vi.advanceTimersByTime(ms) }
  const pressed = (pointerType = 'mouse') => document.body.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true }), { pointerType }))
  const begin = () => {
    vi.useFakeTimers()
    clock = 10_000
    active = false
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    vi.spyOn(window, 'focus').mockImplementation(() => {})
    Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { get isActive() { return active } } })
    draw(LIVE, '<button id="x">x</button><div data-deck><article data-claim-page="how"><div id="here"></div></article></div>')
    pressed()
    active = true
    claim(true)
    $('#x')!.focus()
  }
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); Reflect.deleteProperty(navigator, 'userActivation') })

  it('come back to where they were when the page takes them, as often as it tries', () => {
    begin()
    for (let i = 0; i < 5; i++) {
      enter()
      later(150)
      expect(document.activeElement).toBe($('#x'))
      later(1500)
      if (i === 3) active = false
    }
  })
  it('come back to the page itself when nothing had them', () => {
    begin()
    $('#x')!.blur()
    later(1000)
    enter()
    later(150)
    expect(document.activeElement).toBe(document.body)
  })
  it('stay with a reader who presses in the page', () => {
    begin()
    later(8000)
    enter()
    later(9000)
    expect(document.activeElement).toBe(frame())
  })
  it('stay with one who presses there soon after the claim opened, by mouse or finger', () => {
    for (const how of ['mouse', 'touch']) {
      begin()
      pressed(how)
      if (how === 'mouse') into()
      later(1500)
      enter()
      later(9000)
      expect(document.activeElement).toBe(frame())
      act(() => root.unmount())
    }
    draw(LIVE)
  })
  it('come back late when only that first press could have been the reader', () => {
    begin()
    into()
    later(1500)
    enter()
    later(1000)
    expect(document.activeElement).toBe(frame())
    active = false
    later(4000)
    expect(document.activeElement).toBe($('#x'))
  })
  it('come back though a key of the presenter fell in the page the moment it took them', () => {
    begin()
    active = false
    later(8000)
    enter()
    active = true
    later(150)
    expect(document.activeElement).toBe($('#x'))
    // That key was no press in the page: it does not get them by it the next time either.
    later(300)
    enter()
    later(150)
    expect(document.activeElement).toBe($('#x'))
  })
  it('are not fought over: a page that takes them at once again waits a tenth of a second', () => {
    begin()
    const back = vi.spyOn($('#x')!, 'focus')
    for (let i = 0; i < 100; i++) { if (document.activeElement !== frame()) enter(); later(5) }
    expect(back.mock.calls.length).toBeGreaterThan(2)
    expect(back.mock.calls.length).toBeLessThan(8)
  })
  it('stay where they went when nothing had taken them for long: a screen reader goes in with no press', () => {
    begin()
    frame().dispatchEvent(new Event('load'))
    active = false
    later(12_000)
    enter()
    later(9000)
    expect(document.activeElement).toBe(frame())
  })
  it('come back each time from a page that tries every 400 ms, however long', () => {
    begin()
    frame().dispatchEvent(new Event('load'))
    for (let i = 0; i < 80; i++) {
      if (i === 10) active = false
      enter()
      later(150)
      expect(document.activeElement).toBe($('#x'))
      later(250)
    }
  })
  it('come back from a page that takes them while it still loads', () => {
    begin()
    active = false
    later(20_000)
    enter()
    later(150)
    expect(document.activeElement).toBe($('#x'))
  })
  it('stay with one who comes by Tab just after the page had tried', () => {
    begin()
    enter()
    later(50)
    $('#x')!.focus()
    $('#x')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    enter()
    later(60)
    later(9000)
    expect(document.activeElement).toBe(frame())
  })
  it('stay with one who came by Tab on a slow computer, and not for a Tab that went elsewhere', () => {
    begin()
    const tab = () => $('#x')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    tab()
    later(700)
    enter()
    later(200)
    expect(document.activeElement).toBe(frame())
    $('#x')!.focus()
    tab()
    $<HTMLElement>('[data-web-head] a')!.focus()
    later(100)
    enter()
    later(150)
    expect(document.activeElement).not.toBe(frame())
  })
  it('stay with one who came by Tab', () => {
    begin()
    active = false
    $('#x')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    enter()
    later(9000)
    expect(document.activeElement).toBe(frame())
  })
})

describe('a picture that does not come', () => {
  const fail = (type = 'error') => act(() => { $('figure img')!.dispatchEvent(new Event(type)) })
  it('says what to do, until it comes', () => {
    draw({ ...LIVE, live: false }, ORDINARY)
    expect(host.textContent).not.toContain('did not load')
    fail()
    expect(host.textContent).toContain('This picture did not load. Load this page again to see it.')
    fail('load')
    expect(host.textContent).not.toContain('did not load')
  })
  it('in a deck gives the deck time to get a new address first', () => {
    vi.useFakeTimers()
    draw({ ...LIVE, live: false })
    fail()
    expect(host.textContent).not.toContain('did not load')
    act(() => { vi.advanceTimersByTime(5000) })
    expect(host.textContent).toContain('did not load')
  })
})

describe('what stands around it', () => {
  it('always has a way to open the page in a tab of its own, which learns nothing', () => {
    for (const block of [LIVE, { ...LIVE, live: false }, { ...LIVE, live: false, picture: null, taken: null }]) {
      draw(block)
      claim(true)
      const a = $<HTMLAnchorElement>('a')!
      expect([a.textContent, a.getAttribute('href'), a.target, a.rel]).toEqual(['Open the page', LIVE.url, '_blank', 'noreferrer noopener'])
      act(() => root.unmount())
      document.body.innerHTML = ''
    }
    draw(LIVE)
  })
  it('is only the dated picture when it is not live', () => {
    draw({ ...LIVE, live: false })
    claim(true)
    expect(frames()).toEqual([])
    expect($('figure')).not.toBeNull()
    expect(host.textContent).toContain('saved 28 December 2026')
    expect(host.querySelectorAll('button')).toHaveLength(0)
    expect($('[data-claim-page]')!.hasAttribute('data-live')).toBe(false)
  })
  it('is only the caption and the way to open it when there is no picture', () => {
    draw({ ...LIVE, live: false, picture: null, taken: null })
    expect(host.textContent).toBe("Dana's numbersexample.comOpen the page")
  })
  it('has no way to open it, and no host, when there is no address', () => {
    draw({ ...LIVE, url: null, live: false })
    expect($('a')).toBeNull()
    expect(host.textContent).toBe("Dana's numberssaved 28 December 2026")
  })
})

describe('outside a claim', () => {
  it('on an ordinary page is its picture, and live only after a tap', () => {
    draw(LIVE, ORDINARY)
    expect(frames()).toEqual([])
    expect($('figure')).not.toBeNull()
    press('See the live page')
    expect(frames()).toHaveLength(1)
    press('See the saved copy')
    expect(frames()).toEqual([])
    expect(button('Go back to the live page')).toBeDefined()
  })
  it('on an ordinary page is the same in a claim\'s page, which is always open there', () => {
    draw(LIVE, '<main><article data-claim-page="how"><div id="here"></div></article></main>')
    expect(frames()).toEqual([])
    press('See the live page')
    expect(frames()).toHaveLength(1)
  })
  it('on a slide waits for a tap, and goes when the slide is left', () => {
    draw(LIVE, '<div data-deck><section class="s on"><div id="here"></div></section></div>')
    expect(frames()).toEqual([])
    press('See the live page')
    expect(frames()).toHaveLength(1)
    act(() => announcePlace({ at: 'a/how', slide: 1, of: 2, how: 'tap' }))
    expect(frames()).toHaveLength(1)
    act(() => { $('section')!.classList.remove('on'); announcePlace({ at: 'b', slide: 2, of: 2, how: 'move' }) })
    expect(frames()).toEqual([])
  })
})
