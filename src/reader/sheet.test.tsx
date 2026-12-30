import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DefinitionLayer } from './definition-layer.js'
import { holdSheet, isPhone, themeVarsOf } from './sheet.js'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const undo: (() => void)[] = []
afterEach(() => {
  undo.splice(0).forEach((f) => f())
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

const el = (html: string, into: Element = document.body) => {
  into.insertAdjacentHTML('beforeend', html)
  return into.lastElementChild as HTMLElement
}
/** A sheet with a grip, a body to scroll and a button, held open by `opener`. */
function open(more: Partial<Parameters<typeof holdSheet>[0]> = {}) {
  const opener = el('<button>Open</button>')
  const sheet = el('<div><div data-grip><i></i></div><div data-body>Words<button>In</button></div></div>')
  const grip = sheet.querySelector<HTMLElement>('[data-grip]')!
  const body = sheet.querySelector<HTMLElement>('[data-body]')!
  const onClose = vi.fn()
  const focus = vi.spyOn(opener, 'focus')
  const release = holdSheet({ sheet, grip, opener, onClose, ...more })
  undo.push(release)
  return { opener, sheet, grip, body, onClose, focus, release }
}
const escape = (on: EventTarget = document) => on.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
const press = (on: Element) => on.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
type Point = [x: number, y: number]
function touch(type: string, on: Element, ...points: Point[]) {
  const at = points.map(([clientX, clientY]) => ({ clientX, clientY }))
  const e = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(e, { touches: type === 'touchend' ? [] : at, changedTouches: at })
  on.dispatchEvent(e)
  return e
}
const swipe = (on: Element, x: number, y: number) => {
  touch('touchstart', on, [100, 300])
  const move = touch('touchmove', on, [100 + x, 300 + y])
  touch('touchend', on, [100 + x, 300 + y])
  return move
}

describe('holdSheet', () => {
  it('Escape closes it once, and the focus goes back to what opened it with no scroll', () => {
    const s = open()
    escape()
    escape()
    expect(s.onClose.mock.calls).toEqual([['escape']])
    expect(s.focus.mock.calls).toEqual([[{ preventScroll: true }]])
    expect(document.activeElement).toBe(s.opener)
  })
  it('leaves Escape to something over it that closes another way, for as long as it is there', () => {
    let covered = true
    const s = open({ covered: () => covered })
    escape()
    expect(s.onClose).not.toHaveBeenCalled()
    covered = false
    escape()
    expect(s.onClose.mock.calls).toEqual([['escape']])
  })
  it('gives the focus back after onClose, which may be what makes the page usable again', () => {
    const order: string[] = []
    const s = open({ onClose: () => order.push('close') })
    s.focus.mockImplementation(() => { order.push('focus') })
    escape()
    expect(order).toEqual(['close', 'focus'])
  })
  it('another key does nothing', () => {
    const s = open()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(s.onClose).not.toHaveBeenCalled()
  })

  it('a swipe down on the grip closes it when the finger lifts', () => {
    const s = open()
    touch('touchstart', s.grip.firstElementChild!, [100, 300])
    touch('touchmove', s.grip.firstElementChild!, [100, 370])
    expect(s.onClose).not.toHaveBeenCalled()
    touch('touchend', s.grip.firstElementChild!, [100, 370])
    expect(s.onClose.mock.calls).toEqual([['swipe']])
    expect(document.activeElement).toBe(s.opener)
  })
  it.each([['short', 0, 30], ['up', 0, -70], ['sideways', 90, 70]])('a swipe that is %s does not', (_, x, y) => {
    const s = open()
    swipe(s.grip, x, y)
    expect(s.onClose).not.toHaveBeenCalled()
  })
  it('nor does one that comes back, is taken over, or gains a second finger', () => {
    const s = open()
    touch('touchstart', s.grip, [100, 300])
    touch('touchmove', s.grip, [100, 380])
    touch('touchend', s.grip, [100, 310])
    touch('touchstart', s.grip, [100, 300])
    touch('touchcancel', s.grip, [100, 380])
    touch('touchend', s.grip, [100, 380])
    touch('touchstart', s.grip, [100, 300])
    touch('touchstart', s.grip, [100, 300], [200, 300])
    touch('touchend', s.grip, [100, 380])
    expect(s.onClose).not.toHaveBeenCalled()
  })
  it('a finger in the body of the sheet scrolls it, and one on the grip scrolls nothing', () => {
    const s = open()
    expect(swipe(s.body, 0, 90).defaultPrevented).toBe(false)
    expect(s.onClose).not.toHaveBeenCalled()
    expect(swipe(s.grip, 0, 20).defaultPrevented).toBe(true)
  })
  it('only the grip listens to touches, and it says that it may stop the scroll', () => {
    const spy = vi.spyOn(EventTarget.prototype, 'addEventListener')
    const s = open()
    const touches = spy.mock.calls.flatMap(([type, , options], i) => (type.startsWith('touch') ? [{ on: spy.mock.contexts[i], type, options }] : []))
    spy.mockRestore()
    expect(touches.every((t) => t.on === s.grip)).toBe(true)
    expect(touches.find((t) => t.type === 'touchmove')!.options).toEqual({ passive: false })
  })
  it('two fingers on the grip are left to the browser', () => {
    const s = open()
    touch('touchstart', s.grip, [100, 300], [200, 300])
    expect(touch('touchmove', s.grip, [90, 300], [210, 300]).defaultPrevented).toBe(false)
  })

  it.each(['<button><i>X</i></button>', '<a href="#x"><i>X</i></a>', '<label><input></label>', '<b role="button"><i>X</i></b>'])('a finger that lands on %s in the grip is a tap, however it moves', (html) => {
    const s = open()
    const inner = el(html, s.grip).querySelector('i, input')!
    expect(swipe(inner, 0, 4).defaultPrevented).toBe(false)
    expect(swipe(inner, 0, 90).defaultPrevented).toBe(false)
    expect(s.onClose).not.toHaveBeenCalled()
  })
  it('a held-down Escape is one press', () => {
    const s = open()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, repeat: true }))
    expect(s.onClose).not.toHaveBeenCalled()
  })
  it.each([['press', 'pointerdown'], ['key', 'keydown']])('the %s that opened it does not close it', (_, type) => {
    const word = el('<span>Open</span>')
    let s: ReturnType<typeof open> | undefined
    // Another sheet is open, so the document already listens when the press gets there.
    const under = open()
    word.addEventListener(type, () => { s = open() }, { once: true })
    const act = () => word.dispatchEvent(type === 'keydown' ? new KeyboardEvent(type, { key: 'Escape', bubbles: true }) : new MouseEvent(type, { bubbles: true }))
    act()
    expect(s!.onClose).not.toHaveBeenCalled()
    expect(under.onClose).not.toHaveBeenCalled()
    act()
    expect(s!.onClose).toHaveBeenCalledTimes(1)
  })

  it('a press outside closes it, a press inside does not', () => {
    const s = open()
    press(s.body)
    expect(s.onClose).not.toHaveBeenCalled()
    press(document.body)
    expect(s.onClose.mock.calls).toEqual([['outside']])
  })
  it('a press that `outside` says no to does not close it', () => {
    const outside = vi.fn((t: Node) => t !== document.body)
    const s = open({ outside })
    press(document.body)
    expect(outside).toHaveBeenCalledWith(document.body)
    expect(s.onClose).not.toHaveBeenCalled()
    press(s.opener)
    expect(s.onClose).toHaveBeenCalledTimes(1)
  })
  it('a press outside takes the focus back only out of the sheet, never from where the reader pressed', () => {
    const field = el('<input>')
    const a = open()
    field.focus()
    press(field)
    expect(a.focus).not.toHaveBeenCalled()
    const b = open()
    b.body.querySelector('button')!.focus()
    press(document.body)
    expect(document.activeElement).toBe(b.opener)
  })

  it('lets go of everything', () => {
    const s = open()
    s.release()
    s.release()
    escape()
    press(document.body)
    expect(swipe(s.grip, 0, 70).defaultPrevented).toBe(false)
    expect(s.onClose).not.toHaveBeenCalled()
    expect(s.focus).not.toHaveBeenCalled()
  })
  it('needs no grip and no opener', () => {
    const s = open({ grip: null, opener: null })
    swipe(s.grip, 0, 90)
    escape()
    expect(s.onClose.mock.calls).toEqual([['escape']])
  })
})

describe('two sheets, one over the other', () => {
  it.each([['Escape', () => escape(), 'escape'], ['a press outside', () => press(document.body), 'outside']] as const)('%s closes only the top one', (_, act, why) => {
    const [under, over] = [open(), open()]
    act()
    expect(over.onClose.mock.calls).toEqual([[why]])
    expect(under.onClose).not.toHaveBeenCalled()
    act()
    expect(under.onClose.mock.calls).toEqual([[why]])
    expect(over.onClose).toHaveBeenCalledTimes(1)
  })
  it('a press on the lower one closes the top one alone', () => {
    const [under, over] = [open(), open()]
    press(under.body)
    expect(over.onClose).toHaveBeenCalledTimes(1)
    press(under.body)
    expect(under.onClose).not.toHaveBeenCalled()
  })
  it('the lower one may go first', () => {
    const [under, over] = [open(), open()]
    under.release()
    escape()
    expect(over.onClose).toHaveBeenCalledTimes(1)
    expect(under.onClose).not.toHaveBeenCalled()
  })
  it.each([['Escape', () => escape(), 'escape'], ['a press outside', () => press(document.body), 'outside']] as const)('one taken off the page without a word does not keep %s from the one under it', (_, act, why) => {
    const [under, over] = [open(), open()]
    over.sheet.remove()
    act()
    expect(over.onClose).not.toHaveBeenCalled()
    expect(under.onClose.mock.calls).toEqual([[why]])
  })
  it('a swipe on the lower one closes only the top one, and scrolls nothing', () => {
    const [under, over] = [open(), open()]
    press(under.grip)
    expect(swipe(under.grip, 0, 90).defaultPrevented).toBe(true)
    expect(over.onClose.mock.calls).toEqual([['outside']])
    expect(under.onClose).not.toHaveBeenCalled()
    press(under.grip)
    swipe(under.grip, 0, 90)
    expect(under.onClose.mock.calls).toEqual([['swipe']])
  })
  it('a sheet opened by the closing of another waits for the next press', () => {
    let next: ReturnType<typeof open> | undefined
    open({ onClose: () => { next = open() } })
    escape()
    expect(next!.onClose).not.toHaveBeenCalled()
    escape()
    expect(next!.onClose).toHaveBeenCalledTimes(1)
  })

  it('a definition opened inside a claim\'s page closes first, and the page behind it stays', () => {
    const claim = open()
    claim.body.innerHTML = 'An <span data-defined-term="Edge" tabindex="0" aria-describedby="d">edge</span><span id="d" data-definition="What you build."></span>'
    const root = createRoot(el('<div></div>'))
    act(() => root.render(<DefinitionLayer />))
    const term = claim.body.querySelector<HTMLElement>('[data-defined-term]')!
    const definition = () => document.querySelector('[data-definition-sheet]')
    const tap = () => act(() => { press(term); term.click() })

    tap()
    expect(definition()).not.toBeNull()
    act(() => { press(definition()!) })
    expect(definition()).not.toBeNull()
    act(() => { escape() })
    expect(definition()).toBeNull()
    expect(document.activeElement).toBe(term)
    tap()
    act(() => { press(document.body) })
    expect(definition()).toBeNull()
    tap()
    act(() => { press(claim.grip); swipe(claim.grip, 0, 90) })
    expect(definition()).toBeNull()
    expect(claim.onClose).not.toHaveBeenCalled()
    tap()
    tap()
    expect(definition()).toBeNull()
    expect(claim.onClose).not.toHaveBeenCalled()
    act(() => { escape() })
    expect(claim.onClose.mock.calls).toEqual([['escape']])
    act(() => root.unmount())
  })
})

describe('what a sheet takes from the page', () => {
  it('knows a phone by its width', () => {
    const matchMedia = vi.fn(() => ({ matches: true }))
    vi.stubGlobal('matchMedia', matchMedia)
    expect(isPhone()).toBe(true)
    expect(matchMedia).toHaveBeenCalledWith('(max-width: 639px)')
    vi.stubGlobal('matchMedia', undefined)
    vi.stubGlobal('innerWidth', 639)
    expect(isPhone()).toBe(true)
    vi.stubGlobal('innerWidth', 640)
    expect(isPhone()).toBe(false)
  })
  it('carries the page\'s colours and font, and leaves out what the page does not set', () => {
    const page = el('<div style="--a-ground: #fff; --a-line-strong: red; font-family: Georgia"><p>x</p></div>')
    expect(themeVarsOf(page)).toEqual({ '--a-ground': '#fff', '--a-line-strong': 'red', fontFamily: 'Georgia' })
  })
})
