// The voice eCard in a browser (jsdom): the phases on BlessOut's clock, Esc and the medallion back
// to idle, the geometry at a phone, a landscape phone and a desktop with the re-layout on rotation,
// the reduced-motion fade, the read-along off the recording's clock, the reply sheet, and the
// listen signal.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { paleRgb, VoiceEcard, type VoiceEcardProps } from './voice-ecard.js'
import { FITTED, FITTED_CSS, FLAP, MATTE_CSS, STATIONERY_CSS, VOICE_ECARD_CSS } from './voice-ecard-css.js'
import { LISTENED } from './page-bridge.js'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { REF_PAGE, REF_LETTER_FONT, closeSpot, letterFontPx, spreadGeom, pocketSpot, GIFT_RESERVE, type VoiceEcardTiming } from '../artifacts/voice-ecard.js'

const WORDS: VoiceEcardTiming[] = [
  { w: 'Dear', s: 4.0, e: 4.3 }, { w: 'Robin,', s: 4.35, e: 4.9, br: 1 },
  { w: 'Thank', s: 5.6, e: 5.9 }, { w: 'you.', s: 5.95, e: 6.4 },
]
const props: VoiceEcardProps = {
  rootId: 'voice-ecard-root', to: 'Robin', from: 'Sam', letter: 'Dear Robin,\n\nThank you.', words: WORDS,
  envelope: 'url("data:image/webp;base64,AA")', liner: 'none', paper: 'none', cover: 'https://cdn.example.com/wrap.webp',
  audio: 'https://cdn.example.com/card.m4a', media: 'card.m4a', foil: '#e7cb75', navy: '#09164d', face: 'Georgia', italic: true,
  title: 'Georgia', mark: true, reply: true, blockId: 'b-card-0123abcd', artifactId: 'card2345', version: 1, ownerName: 'Sam',
}

let roots: Root[] = []
let reducedMotion = false
function size(w: number, h: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h })
  Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: w })
  Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: h })
}
function render(over: Partial<VoiceEcardProps> = {}) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  roots.push(root)
  act(() => root.render(<VoiceEcard {...props} {...over} />))
  return el
}
const q = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)
const phase = () => q('[data-voice-ecard]')!.getAttribute('data-phase')
const advance = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
/** The three timed phases, one at a time (each timer is set by the phase before it). */
const openAll = async () => { await advance(800); await advance(950); await advance(700) }
const click = (el: Element | null) => act(() => { el!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
/** A finger: the pointer says touch, then the click lands. */
const tap = (el: Element | null) => act(() => {
  const down = new MouseEvent('pointerdown', { bubbles: true }) as MouseEvent & { pointerType: string }
  Object.defineProperty(down, 'pointerType', { value: 'touch' })
  el!.dispatchEvent(down)
  el!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
})

beforeEach(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  reducedMotion = false
  size(1280, 800)
  document.body.innerHTML = ''
  window.matchMedia = ((m: string) => ({ matches: m.includes('reduce') ? reducedMotion : m.includes('hover: none') ? window.innerWidth < 768 : false, media: m, addEventListener() {}, removeEventListener() {} })) as any
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(performance.now()), 16) as unknown as number)
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
  Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, value: function () { return Promise.resolve() } })
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', { configurable: true, value: () => {} })
})
afterEach(() => {
  for (const r of roots.splice(0)) act(() => r.unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the opening, on BlessOut\'s clock', () => {
  it('idle → rising 800 → opening 950 → zooming 700 → open', async () => {
    render()
    expect(phase()).toBe('idle')
    click(q('.ve-letter'))
    expect(phase()).toBe('rising')
    await advance(799); expect(phase()).toBe('rising')
    await advance(1); expect(phase()).toBe('opening')
    expect(q('.ve-fold')!.className).toContain('is-open')
    await advance(949); expect(phase()).toBe('opening')
    await advance(1); expect(phase()).toBe('zooming')
    await advance(699); expect(phase()).toBe('zooming')
    await advance(1); expect(phase()).toBe('open')
    expect(q('[data-voice-ecard-page]')).not.toBeNull()
    expect(q('.ve-li')).toBeNull()
  })
  it('the scene recedes while the card flies, and the card art was warmed while it idled', async () => {
    const made: string[] = []
    vi.stubGlobal('Image', class { set src(v: string) { made.push(v) } })
    render({ inner: 'https://cdn.example.com/inner.webp', liner: "url('/liner.webp')" })
    // The envelope's own papers too, so its lining is drawn before the flap can lift (0.92.0).
    expect([...made].sort()).toEqual(['/liner.webp', 'data:image/webp;base64,AA', 'https://cdn.example.com/inner.webp', 'https://cdn.example.com/wrap.webp'])
    click(q('.ve-letter'))
    expect(q('.ve-hover')!.className).toContain('ve-receding')
  })
  it('Esc closes: closing for 450 ms, then idle with the envelope back', async () => {
    render()
    click(q('.ve-letter'))
    await openAll()
    expect(phase()).toBe('open')
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(phase()).toBe('closing')
    expect(q('.ve-hover')!.className).toContain('ve-returning')
    await advance(449); expect(phase()).toBe('closing')
    await advance(1); expect(phase()).toBe('idle')
    expect(q('.ve-li')).not.toBeNull()
  })
  it('the medallion on the card\'s corner closes it too', async () => {
    render()
    click(q('.ve-letter'))
    await openAll()
    const btn = q<HTMLButtonElement>('button[aria-label="Close card"]')!
    const spot = closeSpot(spreadGeom({ vw: 1280, vh: 800 }))
    expect(parseFloat(btn.style.top)).toBeCloseTo(spot.top)
    expect(parseFloat(btn.style.left)).toBeCloseTo(spot.left)
    click(btn)
    await advance(450)
    expect(phase()).toBe('idle')
  })
  it('Enter on the envelope opens it from a keyboard', async () => {
    render()
    act(() => { q('.ve-li')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    expect(phase()).toBe('rising')
  })
  it('reduced motion: straight to the open card, no flight, and a short fade back', async () => {
    reducedMotion = true
    render()
    click(q('.ve-letter'))
    expect(phase()).toBe('open')
    click(q('button[aria-label="Close card"]'))
    await advance(320)
    expect(phase()).toBe('idle')
  })
})

describe('desktop hover and phone tap', () => {
  it('a desktop says "Hover over me" and a click opens the card; a phone says "Tap me", and its first tap opens the flap, its second the card', async () => {
    render()
    expect(q('.ve-hover-text')!.textContent).toBe('Hover over me')
    for (const r of roots.splice(0)) act(() => r.unmount())
    document.body.innerHTML = ''
    size(390, 844)
    render()
    expect(q('.ve-hover-text')!.textContent).toBe('Tap me')
    tap(q('.ve-letter'))
    expect(phase()).toBe('idle')
    expect(q('.ve-li')!.className).toContain('is-open')
    tap(q('.ve-letter'))
    expect(phase()).toBe('rising')
  })
})

describe('geometry: one card, scaled as a unit', () => {
  const host = () => q<HTMLElement>('[data-voice-ecard-page]')!
  /** The letter page as drawn: its reference box, scaled from its top-left corner. */
  const drawn = () => {
    const h = host()
    const s = Number(/scale\(([\d.]+)\)/.exec(h.style.transform)?.[1])
    return { left: parseFloat(h.style.left), top: parseFloat(h.style.top), width: parseFloat(h.style.width) * s, height: parseFloat(h.style.height) * s, s }
  }
  const sizes: [number, number][] = [[844, 390], [390, 844], [932, 430], [1280, 800], [2000, 921]]
  for (const [w, h] of sizes) {
    it(`${w}x${h}: the letter page is the reference page scaled to fit, its type a fixed size inside it`, async () => {
      size(w, h)
      render()
      const press = w < 768 ? tap : click
      press(q('.ve-letter')); if (w < 768) press(q('.ve-letter'))
      await openAll()
      const g = spreadGeom({ vw: w, vh: h })
      const d = drawn()
      expect(host().style.width).toBe(`${REF_PAGE.w}px`)
      expect(host().style.height).toBe(`${REF_PAGE.h}px`)
      expect(d.s).toBeCloseTo(g.scale, 6)
      expect(d.left).toBeCloseTo(g.spineX)
      expect(d.top + d.height).toBeLessThanOrEqual(h)
      expect(d.left + d.width).toBeLessThanOrEqual(w)
      expect(d.width / d.height).toBeCloseTo(3 / 4, 2)
      // On screen the letter's type is the reference size times the scale, whatever the screen.
      expect(q<HTMLElement>('[data-voice-ecard-letter]')!.style.fontSize).toBe(`${REF_LETTER_FONT}px`)
      expect(REF_LETTER_FONT * d.s).toBeCloseTo(letterFontPx(g), 6)
      expect(!!q('.ve-tilt')).toBe(w < 768 && h > w)
    })
  }
  it('a rotation from 390x844 to 844x390 re-lays out to the whole spread and the hint goes', async () => {
    size(390, 844)
    render()
    tap(q('.ve-letter')); tap(q('.ve-letter'))
    await openAll()
    expect(q('.ve-tilt')).not.toBeNull()
    size(844, 390)
    act(() => { window.dispatchEvent(new Event('orientationchange')) })
    await advance(900)
    const g = spreadGeom({ vw: 844, vh: 390 })
    expect(drawn().left).toBe(422)
    expect(drawn().s).toBeCloseTo(g.scale, 6)
    expect(q('.ve-tilt')).toBeNull()
  })
})

describe('the letter on the open card', () => {
  async function opened(over: Partial<VoiceEcardProps> = {}) {
    render(over)
    click(q('.ve-letter'))
    await openAll()
  }
  it('is the timings\' words, in their paragraphs, inside the comment root', async () => {
    await opened()
    const letter = q('#voice-ecard-root [data-voice-ecard-letter]')!
    expect([...letter.querySelectorAll('p')].map((p) => p.textContent!.trim())).toEqual(['Dear Robin,', 'Thank you.'])
    expect(q('#voice-ecard-root [data-block="b-card-0123abcd"]')).not.toBeNull()
  })
  it('the sign-off breaks after its comma, on the card, every word still timed', async () => {
    const words: VoiceEcardTiming[] = [...WORDS.slice(0, 3), { w: 'you.', s: 5.95, e: 6.4, br: 1 }, { w: 'With', s: 7, e: 7.2 }, { w: 'love,', s: 7.25, e: 7.6 }, { w: 'Sam.', s: 7.7, e: 8 }]
    render({ words })
    click(q('.ve-letter'))
    await openAll()
    const last = [...document.querySelectorAll('[data-voice-ecard-letter] p')].at(-1)!
    expect(last.innerHTML).toMatch(/love, <\/span><br data-letter-break="true"><span[^>]*data-word="6"/)
    expect([...document.querySelectorAll('.ve-word')].map((w) => w.getAttribute('data-word'))).toEqual(['0', '1', '2', '3', '4', '5', '6'])
  })
  it('lights the word at the recording\'s time, said words in full ink, the rest faded', async () => {
    await opened()
    const a = q<HTMLAudioElement>('audio')!
    expect(a.getAttribute('data-artifact-media')).toBe('card.m4a')
    let t = 0
    Object.defineProperty(a, 'currentTime', { configurable: true, get: () => t, set: (v) => { t = v } })
    click(q('.ve-listen'))
    const states = () => [...document.querySelectorAll('.ve-word')].map((w) => w.className.replace('ve-word', '').trim())
    t = 4.5; await advance(20)
    expect(states()).toEqual(['ve-said', 've-saying', 've-coming', 've-coming'])
    t = 5.7; await advance(20)
    expect(states()).toEqual(['ve-said', 've-said', 've-saying', 've-coming'])
  })
  // The operator, 2026-12-09: the letter follows the voice until the reader scrolls it themselves.
  describe('a long letter follows the voice in its own scrolling page', () => {
    const realRect = Element.prototype.getBoundingClientRect
    let scrolled: { el: Element; o: unknown }[] = []
    let t = 0
    async function playing() {
      await opened()
      const host = q('.ve-page-host')!
      Object.defineProperty(host, 'scrollHeight', { configurable: true, value: 1600 })
      Object.defineProperty(host, 'clientHeight', { configurable: true, value: 600 })
      host.getBoundingClientRect = () => ({ top: 100, bottom: 700, left: 0, right: 400, width: 400, height: 600, x: 0, y: 100, toJSON: () => ({}) }) as DOMRect
      // Every word below the page's visible part.
      Element.prototype.getBoundingClientRect = function (this: Element) {
        if (!this.classList.contains('ve-word')) return realRect.call(this)
        return { top: 1200, bottom: 1230, left: 0, right: 40, width: 40, height: 30, x: 0, y: 1200, toJSON: () => ({}) } as DOMRect
      }
      scrolled = []
      Element.prototype.scrollIntoView = function (this: Element, o?: unknown) { scrolled.push({ el: this, o }) } as never
      const a = q<HTMLAudioElement>('audio')!
      t = 0
      Object.defineProperty(a, 'currentTime', { configurable: true, get: () => t, set: (v) => { t = v } })
      click(q('.ve-listen'))
      t = 4.5; await advance(20)
    }
    afterEach(() => {
      Element.prototype.getBoundingClientRect = realRect
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
    })
    const word = (i: number) => q(`.ve-word[data-word="${i}"]`)!
    const back = () => q<HTMLButtonElement>('[data-follow-voice]')

    it('scrolls the lit word to the middle of the letter\'s page', async () => {
      await playing()
      expect(scrolled.map((s) => s.el)).toEqual([word(1)])
      expect(scrolled[0].o).toEqual({ block: 'center', behavior: 'smooth' })
    })
    it('the reader scrolling the letter stops it, and Back to the voice brings it back', async () => {
      await playing()
      act(() => { q('.ve-page-host')!.dispatchEvent(new WheelEvent('wheel', { deltaY: 80, bubbles: true })) })
      scrolled = []
      t = 5.7; await advance(20)
      expect(scrolled).toEqual([])
      expect(back()!.textContent).toBe('Back to the voice')
      click(back())
      expect(back()).toBeNull()
      expect(scrolled.map((s) => s.el)).toEqual([word(2)])
    })
    it('a finger dragging the letter takes over; listening again follows again', async () => {
      await playing()
      act(() => { word(0).dispatchEvent(new Event('touchmove', { bubbles: true })) })
      expect(back()).not.toBeNull()
      click(q('.ve-listen'))
      expect(back()).toBeNull()
      click(q('.ve-listen'))
      scrolled = []
      t = 5.7; await advance(20)
      expect(scrolled.map((s) => s.el)).toEqual([word(2)])
    })
  })
  it('tells the quiet view once when the play reaches the last word', async () => {
    await opened()
    const heard: unknown[] = []
    window.addEventListener(LISTENED, (e) => heard.push((e as CustomEvent).detail))
    const a = q<HTMLAudioElement>('audio')!
    let t = 0
    Object.defineProperty(a, 'currentTime', { configurable: true, get: () => t, set: (v) => { t = v } })
    click(q('.ve-listen'))
    t = 5.0; await advance(20)
    expect(heard).toEqual([])
    t = 6.0; await advance(40)
    expect(heard).toEqual([{ media: 'card.m4a' }])
  })
  it('"Reply with your voice" stops the voice and opens the reply sheet over the card: no comment card', async () => {
    await opened()
    const a = q<HTMLAudioElement>('audio')!
    const paused = vi.fn()
    Object.defineProperty(a, 'pause', { configurable: true, value: paused })
    click(q('.ve-listen'))
    click(q('[data-voice-reply]'))
    expect(paused).toHaveBeenCalled()
    expect(q('[data-reply-sheet] [data-voice-reply-panel]')).not.toBeNull()
    expect(q('[data-voice-ecard-page] [data-voice-reply-panel]')).toBeNull()
    expect(q('textarea')).toBeNull()
    expect(document.querySelector('[data-comment-layer], [data-comment-pin], [data-comment-button]')).toBeNull()
    expect(q('[data-reply-sheet]')!.textContent).not.toMatch(/comment/i)
  })
  it('no reply control when the page takes no comments; no Supersuit line with mark: false', async () => {
    await opened({ reply: false, mark: false })
    expect(q('[data-voice-reply]')).toBeNull()
    expect(document.body.textContent).not.toContain('Made with Supersuit')
  })
  it('names: false draws no To or From label on the open card', async () => {
    render({ names: false, cover: undefined })
    click(q('.ve-letter'))
    await advance(800)
    expect(document.body.textContent).not.toMatch(/To:|From:/)
    await advance(950); await advance(700)
    expect(q('.ve-names')).toBeNull()
    expect(document.body.textContent).not.toMatch(/To:|From:/)
    expect(q('[aria-label="A card for Robin from Sam"]')).not.toBeNull()
  })
  it('a greeting is the letter\'s first line, in the letter itself, and the timed words keep their indexes', async () => {
    render({ greeting: 'Dear Testy,' })
    click(q('.ve-letter'))
    await advance(800); await advance(950); await advance(700)
    const first = q('[data-voice-ecard-letter] .ve-para')!
    expect(first.textContent).toBe('Dear Testy,')
    expect(first.hasAttribute('data-letter-greeting')).toBe(true)
    expect(document.querySelectorAll('[data-voice-ecard-letter] [data-word]').length).toBe(WORDS.length)
  })
  it('no greeting prop draws no extra line', async () => {
    await opened()
    expect(q('[data-letter-greeting]')).toBeNull()
  })
  it('the closed envelope says "Made with Supersuit", linking to supersuit.co', () => {
    render()
    expect(q<HTMLAnchorElement>('.ve-made')!.href).toBe('https://supersuit.co/')
  })
  it('draws the brand seal on the flap when it has one', () => {
    render({ seal: <svg data-test-mark /> })
    expect(q('.ve-seal [data-test-mark]')).not.toBeNull()
    expect(q('.ve-stationery')).toBeNull()
    expect(q('.ve-wax')).toBeNull()
  })
  it('on close the seal is pressed on only once the flap is down', () => {
    const rule = (name: string) => VOICE_ECARD_CSS.split(`\n.${name} {`)[1].split('}')[0]
    const flap = /transition: transform ([\d.]+)s ([\d.]+)s/.exec(rule('ve-flap-turn'))!
    const down = Number(flap[1]) + Number(flap[2])
    const seal = [.../transition: ([^;]+);/.exec(rule('ve-seal'))![1].matchAll(/(?:opacity|transform) [\d.]+s ([\d.]+)s/g)].map((m) => Number(m[1]))
    expect(seal).toHaveLength(2)
    for (const wait of seal) expect(wait).toBeGreaterThanOrEqual(down)
  })
  it('the flap is one sheet with two sides: the paper turns, and nothing on a clock picks the side', () => {
    // 0.91: the outside and the liner were two sheets on the same turn, and a z-index timer swapped them 0.1s after
    // edge-on, so the raised flap flashed its outside colour before the liner appeared.
    render({ wax: 'data:image/webp;base64,AA' })
    const turn = q('.ve-flap > .ve-flap-turn')!
    expect([...turn.children].map((c) => c.className)).toEqual(['ve-flap-side', 've-flap-side is-inside'])
    expect(q('.ve-flap-side:not(.is-inside) .ve-top-fold')).not.toBeNull()
    expect(q('.ve-flap-side.is-inside .ve-flap-in .ve-top-fold-back')).not.toBeNull()
    const rule = (name: string) => VOICE_ECARD_CSS.split(`\n.${name} {`)[1].split('}')[0]
    expect(rule('ve-flap-turn')).toContain('transform-style: preserve-3d')
    expect(rule('ve-flap-side')).toContain('backface-visibility: hidden')
    for (const side of ['ve-flap-side', 've-flap-side.is-inside', 've-top-fold, .ve-flap-in', 've-top-fold-back']) expect(rule(side)).not.toMatch(/transition|z-index|opacity|visibility: visible/)
    // What flattens the 3D in WebKit stays off the stage and the turning sheet.
    for (const name of ['ve-flap', 've-flap-turn']) expect(rule(name)).not.toMatch(/clip-path|filter|opacity|overflow/)
  })
  it('the raised flap drops behind the letter after it is edge-on and before the letter rises, and comes back before it is edge-on again', () => {
    expect(FLAP.under).toBeGreaterThan(FLAP.turn / 2)
    expect(FLAP.under).toBeLessThan(FLAP.rise)
    expect(FLAP.over).toBeLessThan(FLAP.wait + FLAP.turn / 2)
    // Edge-on is half the time only while the turn is symmetric.
    const ease = /\.ve-flap-turn \{[^}]*cubic-bezier\(([^)]+)\)/.exec(VOICE_ECARD_CSS)![1].split(',').map(Number)
    expect(ease[0] + ease[2]).toBeCloseTo(1)
    expect(ease[1] + ease[3]).toBeCloseTo(1)
  })
  it('the letter moves and is never resized while it rises, on any envelope', () => {
    for (const css of [VOICE_ECARD_CSS, FITTED_CSS]) {
      const opening = css.split('\n').filter((l) => /(is-open|:hover|:focus-visible) \.ve-letter/.test(l))
      expect(opening.length).toBeGreaterThan(0)
      for (const l of opening) expect(l).not.toContain('height')
    }
  })
  it('the closed envelope hides the whole letter: the pocket cuts it off at the envelope\'s bottom edge', () => {
    render({ cover: undefined })
    expect(q('.ve-pocket > .ve-letter')).not.toBeNull()
    const pocket = VOICE_ECARD_CSS.split('\n.ve-pocket {')[1].split('}')[0]
    expect(pocket).toMatch(/clip-path: inset\(-\d+px -\d+px 0\)/)
    // The pocket itself never takes the tap; the letter in it does.
    expect(pocket).toContain('pointer-events: none')
    expect(VOICE_ECARD_CSS).toContain('.ve-pocket > * { pointer-events: auto; }')
  })
  it('the envelope arrives whole: nothing inside it fades in on its own', () => {
    const rule = (name: string) => VOICE_ECARD_CSS.split(`\n.${name} {`)[1].split('}')[0]
    for (const part of ['ve-env-inner', 've-letter']) expect(rule(part)).not.toMatch(/animation|opacity/)
    // Only what the compositor can move on its own changes while the flap turns.
    expect(rule('ve-letter')).toMatch(/transition: transform [^,;]+\([^)]*\);/)
  })
  it('the envelope waits for its papers, and shows without them when they are slow', async () => {
    let drawn = () => {}
    const decode = vi.fn(() => new Promise<void>((r) => { drawn = r }))
    ;(window.Image.prototype as any).decode = decode
    try {
      render({ cover: undefined })
      expect(q('.ve-li')!.classList.contains('is-waiting')).toBe(true)
      await act(async () => { drawn() })
      expect(q('.ve-li')!.classList.contains('is-waiting')).toBe(false)
      document.body.innerHTML = ''
      render({ cover: undefined })
      expect(q('.ve-li')!.classList.contains('is-waiting')).toBe(true)
      await advance(2500)
      expect(q('.ve-li')!.classList.contains('is-waiting')).toBe(false)
    } finally { delete (window.Image.prototype as any).decode }
  })
  it('a second tap while the flap is still opening waits for the letter to rise, then takes it out once', async () => {
    render()
    let risen = () => {}
    const finished = new Promise<void>((r) => { risen = r })
    tap(q('.ve-top-fold'))
    ;(q('.ve-letter') as any).getAnimations = () => [{ transitionProperty: 'transform', finished }]
    tap(q('.ve-letter')); tap(q('.ve-letter'))
    expect(phase()).toBe('idle')
    await act(async () => { risen() })
    expect(phase()).toBe('rising')
  })
  it('a flap closed again before the letter has risen drops the waiting tap', async () => {
    render()
    let cancel = () => {}
    const finished = new Promise<void>((_, no) => { cancel = () => no(new Error('cancelled')) })
    tap(q('.ve-top-fold'))
    ;(q('.ve-letter') as any).getAnimations = () => [{ transitionProperty: 'transform', finished }]
    tap(q('.ve-letter'))
    await act(async () => { cancel() })
    expect(phase()).toBe('idle')
  })
  it('a phone toolbar sliding away does not blink the envelope out; a change of width does', () => {
    size(390, 844)
    render()
    size(390, 780)
    act(() => { window.dispatchEvent(new Event('resize')) })
    expect(q('.ve-resizing')).toBeNull()
    size(844, 390)
    act(() => { window.dispatchEvent(new Event('resize')) })
    expect(q('.ve-resizing')).not.toBeNull()
  })
  it('the open pocket has a thin line on both sides of its mouth, under the folds, and no wide smear over the card', () => {
    for (const over of [{ wax: 'data:image/webp;base64,AA' }, { matte: 'data:image/webp;base64,AA' }]) {
      const el = render(over)
      const mouth = el.querySelector('.ve-mouth-shade path')!
      const [x0, y0, x1, y1, x2, y2] = mouth.getAttribute('d')!.match(/-?[\d.]+/g)!.map(Number)
      expect([x0, x1, x2]).toEqual([0, 200, 400])
      expect(y0).toBe(y2)
      expect(y1).toBeGreaterThan(y0)
      for (const p of el.querySelectorAll('.ve-fold-foil path[filter], .ve-mouth-shade path, .ve-seam-shade path')) expect(Number(p.getAttribute('stroke-width'))).toBeLessThanOrEqual(4)
    }
    for (const css of [STATIONERY_CSS, MATTE_CSS]) expect(css).toMatch(/\.ve-mouth-shade \{ z-index: 5; \}/)
  })
  it('the light is above: the envelope\'s shadow is drawn in at the sides, so none rims its top edge', () => {
    const shadows = [...VOICE_ECARD_CSS.matchAll(/\.ve-env-back \{[^}]*box-shadow: ([^;]+);/g)].map((m) => m[1])
    expect(shadows).toHaveLength(2)
    for (const one of shadows) for (const [, y, blur, spread] of one.matchAll(/0 (\d+)px (\d+)px (-?\d+)px/g)) expect(Number(y) - Number(blur) - Number(spread)).toBeGreaterThanOrEqual(-2)
    for (const css of [STATIONERY_CSS, MATTE_CSS]) expect(css).not.toMatch(/\.ve-env-back \{[^}]*box-shadow/)
  })
  it('a stationery envelope is foiled along its folds and closed with wax: the seal pressed in, else the initial', () => {
    render({ wax: 'data:image/webp;base64,AA', seal: <img data-test-mark src="/m.png" alt="" /> })
    expect(q('.ve-root')!.classList.contains('ve-stationery')).toBe(true)
    expect(q('.ve-top-fold .ve-flap-foil')).not.toBeNull()
    expect(q('.ve-fold-foil')).not.toBeNull()
    expect(q<HTMLImageElement>('.ve-wax-body')!.src).toContain('data:image/webp')
    expect(document.querySelectorAll('.ve-wax-press [data-test-mark]').length).toBe(2)
  })
  it('a cover\'s foil shines on the front, cut to its own shape', () => {
    render({ cover: '/c.webp', foilArt: '/f.webp' })
    expect(q<HTMLElement>('.ve-letter-front .ve-sheen')!.style.maskImage).toContain('/f.webp')
  })
  it('the words on the flap turn to ink on a pale paper, and stay cream on a dark one', () => {
    expect(paleRgb(236, 228, 212)).toBe(true)
    expect(paleRgb(220, 190, 188)).toBe(true)
    expect(paleRgb(120, 24, 30)).toBe(false)
    expect(STATIONERY_CSS.lastIndexOf('.ve-pale .ve-hover-text')).toBeGreaterThan(STATIONERY_CSS.indexOf('.ve-stationery .ve-hover-text'))
  })
  it('a cover with no foil line has no light on it', () => {
    render({ cover: '/c.webp' })
    expect(q('.ve-sheen')).toBeNull()
  })
  it('a stationery envelope with no mark presses the sender\'s initial into the wax', () => {
    render({ wax: 'data:image/webp;base64,AA' })
    expect(q('.ve-wax-dark')!.textContent).toBe('S')
  })
})

// A card with no gift: renders byte for byte as it did before `gift:` existed. The golden was
// written by the release before the gift (0.81.0) from this same file; regenerate it only on
// purpose, with WRITE_GOLDEN=1, and say why in the commit. (0.85.0: the envelope stopped showing the letter.)
describe('what the envelope shows before the card is opened (0.85.0)', () => {
  it('a card with a cover lies in it on its side, whole, and says none of its letter', () => {
    render()
    expect(q('.ve-root')!.classList.contains('ve-fitted')).toBe(true)
    expect(q('.ve-letter .ve-letter-front')!.style.backgroundImage).toContain('wrap.webp')
    expect(q('.ve-letter')!.textContent).toBe('')
    expect(FITTED_CSS).toMatch(/\.ve-letter-front \{[^}]*rotate\(-90deg\)/)
    // It fits: the card's long side runs along the envelope's, and the whole of it is inside.
    expect(FITTED.card.w).toBeGreaterThan(FITTED.card.h)
    expect(FITTED.card.left + FITTED.card.w).toBeLessThan(FITTED.w)
    expect(FITTED.card.top + FITTED.card.h).toBeLessThan(FITTED.h)
    // Risen, its foot is still behind the folds: no lining shows under it.
    expect(FITTED.card.top + FITTED.card.h - FITTED.rise).toBeGreaterThan(FITTED.h / 2)
  })
  it('turns upright as it is lifted out, uncovered as it goes', async () => {
    render()
    vi.spyOn(q('.ve-letter')!, 'getBoundingClientRect').mockReturnValue({ top: 100, left: 200, width: 372, height: 279 } as DOMRect)
    click(q('.ve-letter'))
    const s = () => q('.ve-card3d')!.style
    expect(s().transform).toBe('rotate(-90deg)')
    expect([s().width, s().height]).toEqual(['279px', '372px'])
    expect(s().clipPath).toContain('polygon')
    await advance(100)
    expect(s().transform).toBe('rotate(0deg)')
    await advance(700)
    expect(s().transform).toBe('')
  })
  it('a card with no cover shows its front too: the sender\'s mark, never a name or a word of the letter', async () => {
    render({ cover: undefined, seal: <svg data-test-mark /> })
    expect(q('.ve-root')!.classList.contains('ve-fitted')).toBe(false)
    expect(q('.ve-letter .ve-bare-front [data-test-mark]')).not.toBeNull()
    expect(q('.ve-letter')!.textContent).toBe('')
    // The front that stood in the envelope is the front that flies out.
    const front = q('.ve-letter')!.innerHTML
    click(q('.ve-letter'))
    expect(q('.ve-card3d .ve-front')!.innerHTML).toBe(front)
  })
  it('with no cover and no mark, the front carries the sender\'s initial', () => {
    render({ cover: undefined })
    expect(q('.ve-letter')!.textContent).toBe('S')
  })
})

describe('a card with no gift is unchanged', () => {
  const GOLDEN = join(__dirname, '__golden__', 'voice-ecard-no-gift.json')
  it('the closed envelope and the open card are the markup they were before gift: existed', async () => {
    const closed = render().innerHTML
    click(q('.ve-letter'))
    await openAll()
    const open = document.body.innerHTML
    const got = { closed, open }
    if (process.env.WRITE_GOLDEN) { mkdirSync(dirname(GOLDEN), { recursive: true }); writeFileSync(GOLDEN, JSON.stringify(got, null, 1) + '\n') }
    const want = JSON.parse(readFileSync(GOLDEN, 'utf8')) as typeof got
    expect(got.closed).toBe(want.closed)
    expect(got.open).toBe(want.open)
  })
})

describe('the gift in the pocket', () => {
  const GIFT = { title: 'Dinner for two', amount: '$200', note: 'For you and Robin, on me.', link: 'https://www.example.com/menu', how: 'The code is in your email from the vendor.' }
  const openCard = async (over: Partial<VoiceEcardProps> = {}) => { render(over); click(q('.ve-letter')); await openAll() }
  const giftPhase = () => q('[data-gift-flyer]')?.getAttribute('data-gift-phase') ?? 'pocket'

  it('no gift, no pocket; a gift draws its pocket only on the open card, as a real button', async () => {
    await openCard()
    expect(q('[data-gift-pocket]')).toBeNull()
    for (const r of roots.splice(0)) act(() => r.unmount())
    document.body.innerHTML = ''
    render({ gift: GIFT })
    expect(q('[data-gift-pocket]')).toBeNull()
    click(q('.ve-letter'))
    await openAll()
    const btn = q<HTMLButtonElement>('[data-gift-pocket]')!
    expect(btn.tagName).toBe('BUTTON')
    expect(btn.getAttribute('aria-label')).toBe('Open your gift')
  })
  it('a tap lifts the card out, turns it over to its face, and a tap outside puts it back', async () => {
    await openCard({ gift: GIFT })
    click(q('[data-gift-pocket]'))
    expect(giftPhase()).toBe('lifting')
    await advance(520); expect(giftPhase()).toBe('turning')
    await advance(760); expect(giftPhase()).toBe('shown')
    const face = q('[role="dialog"][aria-label="Your gift"]')!
    expect(face.textContent).toContain('Dinner for two')
    expect(face.textContent).toContain('$200')
    expect(face.textContent).toContain('For you and Robin, on me.')
    expect(face.textContent).toContain('The code is in your email from the vendor.')
    const a = face.querySelector<HTMLAnchorElement>('a[data-gift-link]')!
    expect(a.href).toBe('https://www.example.com/menu')
    expect(a.textContent).toContain('Open')
    expect(a.target).toBe('_blank')
    expect(a.rel).toContain('noopener')
    click(q('[data-gift-dim]'))
    expect(giftPhase()).toBe('returning')
    await advance(560); expect(giftPhase()).toBe('sinking')
    await advance(380)
    expect(q('[data-gift-flyer]')).toBeNull()
    expect(phase()).toBe('open')
  })
  it('link_style apple-wallet draws the Add to Apple Wallet badge, in the same tab, label ignored', async () => {
    await openCard({ gift: { ...GIFT, link: 'https://www.example.com/pass.pkpass', link_label: 'See the menu', link_style: 'apple-wallet' } })
    click(q('[data-gift-pocket]'))
    await advance(520); await advance(760)
    const a = q<HTMLAnchorElement>('a[data-gift-link]')!
    expect(a.href).toBe('https://www.example.com/pass.pkpass')
    expect(a.getAttribute('aria-label')).toBe('Add to Apple Wallet')
    expect(a.classList.contains('ve-gift-wallet')).toBe(true)
    expect(a.hasAttribute('target')).toBe(false)
    expect(a.textContent).not.toContain('See the menu')
    expect(a.querySelector('.ve-wallet-small')!.textContent).toBe('Add to')
    expect(a.querySelector('.ve-wallet-big')!.textContent).toBe('Apple Wallet')
    const glyph = a.querySelector('svg')!
    expect(glyph.getAttribute('aria-hidden')).toBe('true')
    expect(glyph.querySelectorAll('rect').length).toBeGreaterThanOrEqual(4)
    expect(q('.ve-gift-foot')!.classList.contains('has-wallet')).toBe(true)
  })
  it('without link_style the link is the plain pill, opening a new tab', async () => {
    await openCard({ gift: GIFT })
    click(q('[data-gift-pocket]'))
    await advance(520); await advance(760)
    const a = q<HTMLAnchorElement>('a[data-gift-link]')!
    expect(a.classList.contains('ve-gift-wallet')).toBe(false)
    expect(a.target).toBe('_blank')
    expect(a.querySelector('svg')).toBeNull()
    expect(q('.ve-gift-foot')!.classList.contains('has-wallet')).toBe(false)
  })
  it('the link takes its label; Esc puts the gift back before it closes the card', async () => {
    await openCard({ gift: { ...GIFT, link_label: 'See the menu' } })
    click(q('[data-gift-pocket]'))
    await advance(520); await advance(760)
    expect(q('a[data-gift-link]')!.textContent).toContain('See the menu')
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(giftPhase()).toBe('returning')
    expect(phase()).toBe('open')
    click(q('[data-gift-close]'))
    expect(phase()).toBe('open')
  })
  it('the flyer clips, the stage inside it turns: no clip on the 3D context (WebKit)', async () => {
    await openCard({ gift: GIFT })
    click(q('[data-gift-pocket]'))
    const flyer = q('[data-gift-flyer]')!
    expect(flyer.style.clipPath).toMatch(/inset/)
    const stage = flyer.querySelector<HTMLElement>(':scope > .ve-gift-stage')!
    expect(stage).not.toBeNull()
    expect(stage.style.clipPath).toBe('')
    expect(stage.querySelector(':scope > .ve-gift-turn')).not.toBeNull()
  })
  it('on a portrait phone with a gift, the open card sits higher to keep the pocket clear of the tilt pill', async () => {
    size(393, 659)
    await openCard({ gift: GIFT })
    const g = spreadGeom({ vw: 393, vh: 659 }, GIFT_RESERVE)
    expect(parseFloat(q('[data-voice-ecard-page]')!.style.top)).toBeCloseTo(g.pTop)
    const p = pocketSpot(g, true)
    expect(parseFloat(q<HTMLElement>('[data-gift-pocket]')!.style.top)).toBeCloseTo(p.top)
  })
  it('without a gift the open card keeps its place', async () => {
    size(393, 659)
    await openCard()
    expect(parseFloat(q('[data-voice-ecard-page]')!.style.top)).toBeCloseTo(spreadGeom({ vw: 393, vh: 659 }).pTop)
  })
  it('a gift with no link draws no button', async () => {
    await openCard({ gift: { title: 'A book of your choosing' } })
    click(q('[data-gift-pocket]'))
    await advance(520); await advance(760)
    expect(q('a[data-gift-link]')).toBeNull()
  })
  it('reduced motion: no flight, no turn; the face fades in and out', async () => {
    reducedMotion = true
    await openCard({ gift: GIFT })
    click(q('[data-gift-pocket]'))
    expect(giftPhase()).toBe('shown')
    click(q('[data-gift-close]'))
    await advance(320)
    expect(q('[data-gift-flyer]')).toBeNull()
  })
  it('the peeking card glints 2 s after a card with no voice opens', async () => {
    await openCard({ gift: GIFT, audio: undefined, words: undefined })
    expect(q('[data-gift-pocket]')!.hasAttribute('data-glint')).toBe(false)
    await advance(2000)
    expect(q('[data-gift-pocket]')!.hasAttribute('data-glint')).toBe(true)
  })
  it('with a voice, it glints only once the voice has finished', async () => {
    await openCard({ gift: GIFT })
    await advance(5000)
    expect(q('[data-gift-pocket]')!.hasAttribute('data-glint')).toBe(false)
    act(() => { q('audio')!.dispatchEvent(new Event('ended')) })
    await advance(2000)
    expect(q('[data-gift-pocket]')!.hasAttribute('data-glint')).toBe(true)
  })
})

describe('layout: verse', () => {
  const POEM: VoiceEcardTiming[] = ['Roses', 'are', 'red,', 'violets', 'blue,', 'thank', 'you', 'Robin.'].map((w, i) => ({ w, s: 4 + i, e: 4.6 + i, ...(i === 4 ? { br: 1 } : {}) }))
  const VERSE = 'Roses are red,\nviolets blue,\n\nthank you\nRobin.'
  it('keeps each line of a stanza as a line, stanzas as paragraphs, every word timed', async () => {
    render({ words: POEM, letter: VERSE, verse: VERSE })
    expect(q('.ve-letter')!.textContent).toBe('')
    click(q('.ve-letter'))
    await openAll()
    const paras = [...document.querySelectorAll('[data-voice-ecard-letter] .ve-para')]
    expect(paras.length).toBe(2)
    expect(paras.map((p) => p.querySelectorAll('[data-letter-break]').length)).toEqual([1, 1])
    expect(paras[0].innerHTML.indexOf('data-letter-break')).toBeGreaterThan(paras[0].innerHTML.indexOf('red,'))
    expect(paras[0].innerHTML.indexOf('data-letter-break')).toBeLessThan(paras[0].innerHTML.indexOf('violets'))
    expect(document.querySelectorAll('[data-voice-ecard-letter] [data-word]').length).toBe(POEM.length)
  })
  it('the highlight still lands word by word', async () => {
    render({ words: POEM, letter: VERSE, verse: VERSE })
    click(q('.ve-letter'))
    await openAll()
    let t = 0
    Object.defineProperty(q<HTMLAudioElement>('audio')!, 'currentTime', { configurable: true, get: () => t, set: (v) => { t = v } })
    click(q('.ve-listen'))
    t = 7.2; await advance(40)
    expect(q('.ve-saying')!.textContent!.trim()).toBe('violets')
  })
  it('without verse, the same letter runs as before', async () => {
    render({ words: POEM, letter: VERSE })
    click(q('.ve-letter'))
    await openAll()
    expect(q('[data-voice-ecard-letter] .ve-para')!.querySelectorAll('[data-letter-break]').length).toBe(0)
  })
})
