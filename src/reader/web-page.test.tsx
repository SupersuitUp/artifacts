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
