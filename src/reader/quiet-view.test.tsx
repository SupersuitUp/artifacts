import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QuietView } from './quiet-view.js'
import { LISTENED, PLACE_ASK, announcePlace, askVisit, type PlaceDetail } from './page-bridge.js'

let visibility: 'visible' | 'hidden' = 'visible'
let prerendering = false
const posts: { url: string; body: Record<string, unknown> }[] = []
const roots: Root[] = []

function render(el: React.ReactElement) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  roots.push(root)
  act(() => root.render(el))
  return { container }
}

beforeEach(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  posts.length = 0
  visibility = 'visible'
  prerendering = false
  document.body.innerHTML = ''
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  Object.defineProperty(document, 'prerendering', { configurable: true, get: () => prerendering })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => { posts.push({ url, body: JSON.parse(String(init.body)) }); return new Response(JSON.stringify({ beat: 'b'.repeat(16) }), { status: 200 }) }))
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: vi.fn(() => true) })
})
afterEach(() => {
  for (const r of roots.splice(0)) act(() => r.unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const props = { id: 'abcd2345', rid: 'r0r0r0r0r0r0', sig: '0'.repeat(16), token: 'tok' }
const hide = () => { visibility = 'hidden'; document.dispatchEvent(new Event('visibilitychange')) }
const show = () => { visibility = 'visible'; document.dispatchEvent(new Event('visibilitychange')) }

describe('QuietView', () => {
  it('says which visit this is to a part of the page that asks, once the view has counted, and sends nothing for it', async () => {
    render(<QuietView {...props} />)
    expect(askVisit()).toEqual({})
    await vi.advanceTimersByTimeAsync(2000)
    const sent = posts.length
    expect(askVisit()).toEqual({ session: posts[0].body.session, beat: 'b'.repeat(16) })
    expect(posts).toHaveLength(sent)
    act(() => roots.splice(0).forEach((r) => r.unmount()))
    expect(askVisit()).toEqual({})
  })
  it('renders nothing on the page', () => {
    const { container } = render(<QuietView {...props} />)
    expect(container.innerHTML).toBe('')
  })
  it('a page shown for two seconds sends exactly one view', async () => {
    render(<QuietView {...props} />)
    await vi.advanceTimersByTimeAsync(1999)
    expect(posts).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(posts.filter((p) => p.body.event === 'view')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(posts.filter((p) => p.body.event === 'view')).toHaveLength(1)
    expect(posts[0].url).toBe('/api/artifacts/abcd2345/seen')
    expect(posts[0].body).toMatchObject({ rid: props.rid, token: 'tok' })
  })
  it('a page rendered in a background tab never sends a view', async () => {
    visibility = 'hidden'
    render(<QuietView {...props} />)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(posts).toHaveLength(0)
  })
  it('a hidden prerender never sends a view, until it is shown', async () => {
    prerendering = true
    render(<QuietView {...props} />)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(posts).toHaveLength(0)
    prerendering = false
    document.dispatchEvent(new Event('prerenderingchange'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(posts.filter((p) => p.body.event === 'view')).toHaveLength(1)
  })
  it('a page opened in the background counts its two seconds from when it is shown', async () => {
    visibility = 'hidden'
    render(<QuietView {...props} />)
    await vi.advanceTimersByTimeAsync(1500)
    show()
    await vi.advanceTimersByTimeAsync(1999)
    expect(posts).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(posts).toHaveLength(1)
  })
  it('hiding before two seconds resets the wait', async () => {
    render(<QuietView {...props} />)
    await vi.advanceTimersByTimeAsync(1500)
    hide()
    await vi.advanceTimersByTimeAsync(5000)
    show()
    await vi.advanceTimersByTimeAsync(1500)
    expect(posts).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(500)
    expect(posts).toHaveLength(1)
  })
  it('sends a beat every fifteen seconds while visible, and one by beacon on hide', async () => {
    render(<QuietView {...props} />)
    await vi.advanceTimersByTimeAsync(2000 + 15_000)
    expect(posts.find((p) => p.body.event === 'beat')?.body).toMatchObject({ beat: 'b'.repeat(16), seconds: 15 })
    await vi.advanceTimersByTimeAsync(4000)
    hide()
    expect(navigator.sendBeacon).toHaveBeenCalledTimes(1)
  })
  it('a play on a tracked video is sent once the view is in', async () => {
    document.body.innerHTML = '<video data-artifact-media="river.mp4"></video>'
    render(<QuietView {...props} />)
    await vi.advanceTimersByTimeAsync(2000)
    document.querySelector('video')!.dispatchEvent(new Event('play'))
    await vi.advanceTimersByTimeAsync(0)
    expect(posts.find((p) => p.body.event === 'play')?.body).toMatchObject({ media: 'river.mp4', beat: 'b'.repeat(16) })
  })
  it('a CTA pressed before the view waits for its beat, one pressed after goes at once, and a plain link sends nothing (issue #12)', async () => {
    document.body.innerHTML = '<a id="cta" href="#got-it" data-artifact-cta="ack"><span id="inner">Got it</span></a><a id="plain" href="#x">x</a>'
    render(<QuietView {...props} />)
    document.getElementById('inner')!.click()
    await vi.advanceTimersByTimeAsync(0)
    expect(posts.filter((p) => p.body.event === 'click')).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(2000)
    expect(posts.filter((p) => p.body.event === 'click').map((p) => p.body)).toMatchObject([{ cta: 'ack', beat: 'b'.repeat(16), rid: props.rid }])
    document.getElementById('cta')!.click()
    document.getElementById('plain')!.click()
    await vi.advanceTimersByTimeAsync(0)
    expect(posts.filter((p) => p.body.event === 'click')).toHaveLength(2)
  })
  it('a voice eCard heard to the end sends listened under the view\'s beat, waiting for it when early (0.74.0)', async () => {
    render(<QuietView {...props} />)
    window.dispatchEvent(new CustomEvent(LISTENED, { detail: { media: 'card.m4a' } }))
    await vi.advanceTimersByTimeAsync(0)
    expect(posts.filter((p) => p.body.event === 'listened')).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(2000)
    expect(posts.filter((p) => p.body.event === 'listened').map((p) => p.body)).toMatchObject([{ media: 'card.m4a', beat: 'b'.repeat(16), rid: props.rid }])
    window.dispatchEvent(new CustomEvent(LISTENED, { detail: {} }))
    await vi.advanceTimersByTimeAsync(0)
    expect(posts.filter((p) => p.body.event === 'listened')).toHaveLength(1)
  })
})

describe('a last report that the browser will not carry', () => {
  it('is sent the other way, on any page', async () => {
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: vi.fn(() => false) })
    render(<QuietView {...props} />)
    await vi.advanceTimersByTimeAsync(7000)
    hide()
    await vi.advanceTimersByTimeAsync(0)
    expect(navigator.sendBeacon).toHaveBeenCalledTimes(1)
    expect(posts.filter((p) => p.body.event === 'beat').map((p) => p.body)).toMatchObject([{ seconds: 5, beat: 'b'.repeat(16) }])
  })
})

describe('QuietView on a deck', () => {
  const kept = new Map<string, string>()
  const beacons: string[] = []
  let deckAt: PlaceDetail | null = null
  const answer = (e: Event) => { if (deckAt) Object.assign((e as CustomEvent).detail, deckAt) }
  /** A deck says where it is, as deck-player.tsx does. */
  const go = (at: string, how: PlaceDetail['how'] = 'move') => { deckAt = { at, slide: 1, of: 9, how }; announcePlace(deckAt) }
  const beats = () => posts.filter((p) => p.body.event === 'beat').map((p) => p.body)
  const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000)
  const open = async (deck: { version: number; whole?: true } = { version: 8 }) => {
    render(<QuietView {...props} deck={deck} />)
    await vi.dynamicImportSettled()
  }
  const close = () => act(() => { for (const r of roots.splice(0)) r.unmount() })
  beforeEach(() => {
    kept.clear(); beacons.length = 0; deckAt = null
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] })
    vi.stubGlobal('Blob', class { words: string; constructor([words]: string[]) { this.words = words } })
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) } })
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: vi.fn((_: string, b: { words: string }) => { beacons.push(b.words); return true }) })
    document.documentElement.setAttribute('data-deck-on', 'what')
    document.addEventListener(PLACE_ASK, answer)
  })
  afterEach(() => { document.removeEventListener(PLACE_ASK, answer); document.documentElement.removeAttribute('data-deck-on') })

  it('sends the seconds of each place with its beat, counts the first two once, and says its version', async () => {
    await open()
    go('what', 'link')
    await pass(9)
    go('what/knows', 'tap')
    await pass(8)
    const [b] = beats()
    expect(b).toMatchObject({ beat: 'b'.repeat(16), version: 8, seconds: 15, places: { what: 9, 'what/knows': 8 }, live: {}, opened: [{ place: 'what/knows', how: 'tap' }], at: 'what/knows' })
    expect(Object.keys(b).sort()).toEqual(['at', 'beat', 'device', 'event', 'live', 'opened', 'places', 'report', 'rid', 'seconds', 'session', 'sig', 'version'])
    go('what', 'close')
    await pass(15)
    expect(beats()[1]).toMatchObject({ seconds: 15, places: { what: 15 }, opened: [], at: 'what' })
    expect(beats()[1].report).not.toBe(b.report)
    expect(Number.isInteger(b.report) && (b.report as number) > 0).toBe(true)
  })
  it('knows the place when the deck started first, and a claim that its address opened, as when it starts later', async () => {
    go('what', 'link'); go('what/knows', 'link')
    await open()
    await pass(17)
    const first = beats()[0]
    expect(first).toMatchObject({ places: { 'what/knows': 17 }, opened: [{ place: 'what/knows', how: 'link' }], at: 'what/knows' })
    close()
    posts.length = 0; deckAt = null; kept.clear()
    await open()
    go('what', 'link'); go('what/knows', 'link')
    await pass(17)
    expect(beats()[0]).toMatchObject({ places: { 'what/knows': 17 }, opened: first.opened, at: first.at })
  })
  it('sends what is left when the page is hidden or left, and nothing when nothing happened', async () => {
    await open()
    go('what', 'link')
    await pass(6)
    go('sees'); go('end')
    hide()
    expect(JSON.parse(beacons[0])).toMatchObject({ event: 'beat', seconds: 4, places: { what: 6, sees: 0, end: 0 }, at: 'end' })
    await pass(100)
    window.dispatchEvent(new Event('pagehide'))
    expect(beacons).toHaveLength(1)
    show()
    await pass(3)
    window.dispatchEvent(new Event('pagehide'))
    expect(JSON.parse(beacons[1])).toMatchObject({ seconds: 3, places: { end: 3 } })
  })
  it('stops after a minute with no touch, and each kind of touch starts it again', async () => {
    await open()
    go('what', 'link')
    const seconds = () => beats().reduce((n, b) => n + (b.seconds as number), 0)
    await pass(200)
    expect(seconds()).toBe(58)
    for (const kind of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
      const before = seconds()
      document.body.dispatchEvent(new Event(kind, { bubbles: true }))
      await pass(100)
      expect(seconds() - before).toBe(60)
    }
  })
  it('counts no night that the computer slept through with a film going', async () => {
    document.body.innerHTML = '<video id="film"></video>'
    Object.defineProperty(document.getElementById('film'), 'paused', { configurable: true, get: () => false })
    const real = performance.now.bind(performance)
    let slept = 0
    vi.spyOn(performance, 'now').mockImplementation(() => real() + slept)
    await open()
    go('what', 'link')
    await pass(20)
    slept = 8 * 3600_000
    await pass(20)
    // Forty seconds were read, and the sleep adds the longest wait that can be a busy browser's.
    const seconds = beats().reduce((n, b) => n + (b.seconds as number), 0)
    expect(seconds).toBeGreaterThanOrEqual(28)
    expect(seconds).toBeLessThanOrEqual(60)
  })
  it('counts no sleep before its first beat, and all that is read while the first answer is late', async () => {
    document.body.innerHTML = '<video id="film"></video>'
    Object.defineProperty(document.getElementById('film'), 'paused', { configurable: true, get: () => false })
    const real = performance.now.bind(performance)
    let slept = 0
    vi.spyOn(performance, 'now').mockImplementation(() => real() + slept)
    const answers = fetch
    let letGo = () => {}
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (JSON.parse(String(init.body)).event === 'view') await new Promise<void>((r) => { letGo = r })
      return answers(url, init)
    }))
    await open()
    go('what', 'link')
    await pass(50)
    slept = 3600_000
    await pass(1)
    letGo()
    await pass(16)
    const seconds = beats().reduce((n, b) => n + (b.seconds as number), 0)
    expect(seconds).toBeGreaterThanOrEqual(60)
    expect(seconds).toBeLessThanOrEqual(88)
  })
  it('goes on while a film plays, and not for a loop that plays by itself', async () => {
    document.body.innerHTML = '<video id="film"></video><video id="loop" data-artifact-video></video>'
    let playing = false
    for (const [id, on] of [['film', () => playing], ['loop', () => true]] as const) Object.defineProperty(document.getElementById(id), 'paused', { configurable: true, get: () => !on() })
    await open()
    go('what', 'link')
    const seconds = () => beats().reduce((n, b) => n + (b.seconds as number), 0)
    document.getElementById('loop')!.dispatchEvent(new Event('play'))
    await pass(200)
    expect(seconds()).toBe(58)
    playing = true
    document.getElementById('film')!.dispatchEvent(new Event('play'))
    await pass(195)
    expect(seconds()).toBeGreaterThanOrEqual(58 + 180)
    const before = seconds()
    playing = false
    document.getElementById('film')!.dispatchEvent(new Event('pause'))
    await pass(300)
    expect(seconds() - before).toBeLessThanOrEqual(75)
  })
  it('counts the time a live web page is open on its own', async () => {
    document.body.innerHTML = '<div id="numbers" data-claim-page="numbers"></div>'
    const page = document.getElementById('numbers')!
    await open()
    go('what', 'link')
    await pass(5)
    page.setAttribute('data-open', '')
    go('what/numbers', 'tap')
    page.setAttribute('data-live', '')
    await pass(12)
    expect(beats()[0]).toMatchObject({ places: { what: 5, 'what/numbers': 0 }, live: { 'what/numbers': 12 } })
    page.removeAttribute('data-open')
    go('what', 'close')
    page.removeAttribute('data-live')
    await pass(15)
    expect(beats()[1]).toMatchObject({ places: { what: 15 }, live: {} })
  })
  it('names no place when the deck never started', async () => {
    await open()
    document.documentElement.removeAttribute('data-deck-on')
    await pass(17)
    expect(beats()[0]).toMatchObject({ seconds: 15 })
    expect(beats()[0]).not.toHaveProperty('places')
  })
  it('is the same visit as one page and after a reload, and another after half an hour away', async () => {
    const session = () => posts.filter((p) => p.body.event === 'view').at(-1)!.body.session
    await open(); await pass(3)
    const first = session()
    close()
    await open({ version: 8, whole: true }); await pass(17)
    expect(session()).toBe(first)
    // One page sends what every page sends.
    expect(Object.keys(beats().at(-1)!).sort()).toEqual(['beat', 'device', 'event', 'rid', 'seconds', 'session', 'sig'])
    close()
    await pass(29 * 60)
    await open(); await pass(3)
    expect(session()).toBe(first)
    close()
    await pass(31 * 60)
    await open(); await pass(3)
    expect(session()).not.toBe(first)
  })
  it('works where the browser keeps nothing, and when every beat is lost', async () => {
    vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('refused') }, setItem: () => { throw new Error('refused') } })
    await open()
    go('what', 'link')
    await pass(3)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    await pass(30)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe('QuietView on an ordinary page', () => {
  it('keeps no visit, and sends what it always sent', async () => {
    const setItem = vi.fn()
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem })
    render(<QuietView {...props} />)
    announcePlace({ at: 'what', slide: 1, of: 2, how: 'move' })
    await vi.advanceTimersByTimeAsync(17_000)
    expect(setItem).not.toHaveBeenCalled()
    expect(posts.map((p) => Object.keys(p.body).sort())).toEqual([['device', 'event', 'rid', 'session', 'sig', 'token'], ['beat', 'device', 'event', 'rid', 'seconds', 'session', 'sig']])
  })
})
