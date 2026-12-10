// The rules for following the voice, on their own: when the lit word is far enough out of the middle
// to scroll, what counts as the reader taking over, and that our own scroll never does.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { FOLLOW_BAND, followWord, isUserScrollKey, onScrollbar, scrollerOf, shouldFollow, watchReaderScroll } from './follow-voice.js'

const view = { top: 0, bottom: 1000 }
const word = (top: number) => ({ top, bottom: top + 20 })

describe('shouldFollow', () => {
  it('leaves a word inside the middle 60% alone', () => {
    expect(FOLLOW_BAND).toBe(0.6)
    for (const top of [200, 500, 780]) expect(shouldFollow({ following: true, playing: true, word: word(top), view })).toBe(false)
  })
  it('scrolls once the word leaves the band, above or below', () => {
    expect(shouldFollow({ following: true, playing: true, word: word(190), view })).toBe(true)
    expect(shouldFollow({ following: true, playing: true, word: word(790), view })).toBe(true)
    expect(shouldFollow({ following: true, playing: true, word: word(-400), view })).toBe(true)
    expect(shouldFollow({ following: true, playing: true, word: word(2400), view })).toBe(true)
  })
  it('never scrolls once the reader has taken over, while paused, or with no word', () => {
    expect(shouldFollow({ following: false, playing: true, word: word(2400), view })).toBe(false)
    expect(shouldFollow({ following: true, playing: false, word: word(2400), view })).toBe(false)
    expect(shouldFollow({ following: true, playing: true, word: null, view })).toBe(false)
  })
  it('judges against a scrolling box\'s own edges, not the screen', () => {
    const box = { top: 300, bottom: 500 }
    expect(shouldFollow({ following: true, playing: true, word: word(390), view: box })).toBe(false)
    expect(shouldFollow({ following: true, playing: true, word: word(200), view: box })).toBe(true)
  })
  it('a view with no height (no layout) never scrolls', () => {
    expect(shouldFollow({ following: true, playing: true, word: word(10), view: { top: 0, bottom: 0 } })).toBe(false)
  })
})

describe('followWord', () => {
  afterEach(() => { document.body.innerHTML = '' })
  const rect = (top: number) => () => ({ top, bottom: top + 20, left: 0, right: 10, width: 10, height: 20, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
  it('centres a word that left the screen, smoothly; instantly under reduced motion', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    const el = document.createElement('span')
    document.body.appendChild(el)
    el.getBoundingClientRect = rect(1500)
    const calls: unknown[] = []
    el.scrollIntoView = ((o: unknown) => { calls.push(o) }) as never
    window.matchMedia = ((m: string) => ({ matches: false, media: m })) as never
    expect(followWord(el, { following: true, playing: true })).toBe(true)
    window.matchMedia = ((m: string) => ({ matches: m.includes('reduce'), media: m })) as never
    followWord(el, { following: true, playing: true })
    expect(calls).toEqual([{ block: 'center', behavior: 'smooth' }, { block: 'center', behavior: 'auto' }])
  })
  it('a word comfortably on screen is not moved', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    const el = document.createElement('span')
    document.body.appendChild(el)
    el.getBoundingClientRect = rect(390)
    el.scrollIntoView = vi.fn()
    expect(followWord(el, { following: true, playing: true })).toBe(false)
    expect(el.scrollIntoView).not.toHaveBeenCalled()
  })
  it('finds the box the words scroll in, and the page when there is none', () => {
    const box = document.createElement('div')
    box.style.overflowY = 'auto'
    Object.defineProperty(box, 'scrollHeight', { value: 900 })
    Object.defineProperty(box, 'clientHeight', { value: 300 })
    const el = document.createElement('span')
    box.appendChild(el)
    document.body.appendChild(box)
    expect(scrollerOf(el)).toBe(box)
    const flowing = document.createElement('span')
    document.body.appendChild(flowing)
    expect(scrollerOf(flowing)).toBeNull()
  })
})

describe('the reader taking over', () => {
  let stop: (() => void) | null = null
  afterEach(() => { stop?.(); stop = null; document.body.innerHTML = '' })
  const watch = () => { const fn = vi.fn(); stop = watchReaderScroll(fn); return fn }

  it('a wheel, a finger dragging the page, or a scrolling key takes over', () => {
    const fn = watch()
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 }))
    document.body.dispatchEvent(new Event('touchmove', { bubbles: true }))
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }))
    expect(fn).toHaveBeenCalledTimes(3)
  })
  it('a scroll we start (scrollIntoView, a scroll event) is never theirs', () => {
    const fn = watch()
    const el = document.createElement('span')
    document.body.appendChild(el)
    el.scrollIntoView = vi.fn()
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    window.dispatchEvent(new Event('scroll'))
    document.dispatchEvent(new Event('scroll'))
    expect(fn).not.toHaveBeenCalled()
  })
  it('a tap (no movement) and a drag on the seek slider are not a takeover', () => {
    const fn = watch()
    const word = document.createElement('span')
    const slider = document.createElement('input')
    slider.type = 'range'
    document.body.append(word, slider)
    word.dispatchEvent(new Event('touchstart', { bubbles: true }))
    word.dispatchEvent(new Event('touchend', { bubbles: true }))
    word.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    slider.dispatchEvent(new Event('touchmove', { bubbles: true }))
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
    expect(fn).not.toHaveBeenCalled()
  })
  it('a press on a scrolling box\'s scrollbar takes over; a press on its text does not', () => {
    const fn = watch()
    const box = document.createElement('div')
    Object.defineProperty(box, 'scrollHeight', { value: 900 })
    Object.defineProperty(box, 'clientHeight', { value: 300 })
    Object.defineProperty(box, 'clientWidth', { value: 285 })
    box.getBoundingClientRect = () => ({ top: 0, bottom: 300, left: 0, right: 300, width: 300, height: 300, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    document.body.appendChild(box)
    box.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100 }))
    expect(fn).not.toHaveBeenCalled()
    box.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 292, clientY: 100 }))
    expect(fn).toHaveBeenCalledTimes(1)
  })
  it('onScrollbar: the page\'s own scrollbar, past the document\'s width', () => {
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 375 })
    expect(onScrollbar({ clientX: 380, clientY: 10, target: document.documentElement })).toBe(true)
    expect(onScrollbar({ clientX: 200, clientY: 10, target: document.documentElement })).toBe(false)
  })
  it('space on a focused play button presses it; it is not a scroll', () => {
    expect(isUserScrollKey(' ', document.createElement('button'))).toBe(false)
    expect(isUserScrollKey(' ', document.body)).toBe(true)
    expect(isUserScrollKey('PageDown', document.createElement('button'))).toBe(true)
  })
  it('stops listening once unsubscribed', () => {
    const fn = vi.fn()
    watchReaderScroll(fn)()
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 }))
    expect(fn).not.toHaveBeenCalled()
  })
})
