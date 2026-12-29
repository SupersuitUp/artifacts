// What plays in a deck. The browser here plays nothing, so playing is what the page was told.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { freedomDefault } from '../brand/pack.js'
import { outlineOf, placesOf } from '../artifacts/deck.js'
import { DeckView } from '../artifacts/deck-view.js'
import { ArtifactMarkdown } from '../artifacts/render.js'
import { DeckBar } from './deck-bar.js'
import { VISIT_ASK } from './page-bridge.js'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const at = (name: string) => `https://signed.example.com/x/${name}?sig=old`
const markdown = `Words.

## One film [here][^a] and [another][^b] {#one}

![sound: On the slide](${at('slide.mp4')} "poster: p.jpg")

## Next {#two}

![A loop](${at('loop.mp4')})

[^a]: ![sound: In a claim](${at('a.mp4')} "poster: p.jpg")
[^b]: ![sound: In another](${at('b.mp4')})
`
const page = { id: 'abcd2345', title: 'Films', summary: 'Watch.', lang: 'en' }
const places = placesOf(markdown, page)
const link = { rid: 'r0r0r0r0r0r0', sig: '0'.repeat(16) }
const HOUR = 3_600_000

let root: Root
let narrow = false
let now: number
let answer: () => Response | Promise<Response>
let asked: { url: string; body: Record<string, unknown> }[]
const playing = new WeakSet<HTMLMediaElement>()
const proto = HTMLMediaElement.prototype
const had = Object.fromEntries(['play', 'pause', 'paused', 'currentTime', 'error', 'src'].map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)]))
const seconds = new WeakMap<HTMLMediaElement, number>()
const faults = new WeakMap<HTMLMediaElement, { code: number }>()
let play: ReturnType<typeof vi.fn>

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!
const film = (name: string) => $<HTMLVideoElement>(`video[data-artifact-media="${name}.mp4"]`)
const tap = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
const openClaim = (id: string) => tap($(`section.s.on a[href$="/${id}"]`))
const closeClaim = () => tap($('[data-open] [data-claim-close]'))
/** The reader starts a film, and it gets to `t`. */
const watch = async (v: HTMLVideoElement, t: number) => { await act(async () => { await v.play() }); v.currentTime = t; play.mockClear() }
const fail = (v: HTMLVideoElement, code = 2) => act(async () => { faults.set(v, { code }); v.dispatchEvent(new Event('error')) })
const start = async (hash: string, signed: typeof link | null = link) => {
  history.replaceState(null, '', `/abcd2345${hash}`)
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => root.render(
    <DeckView page={page} places={places} brand={freedomDefault} player={<DeckBar pageId={page.id} places={outlineOf(places)} ask={false} link={signed ?? undefined} />}>
      <ArtifactMarkdown markdown={markdown} format="deck" places={places} deck={page} lang="en" />
    </DeckView>,
  ))
  await vi.waitFor(async () => { await act(async () => {}); expect('__deckFit' in window).toBe(true) }, { timeout: 3000 })
}
const visit = (e: Event) => { Object.assign((e as CustomEvent).detail, { session: 's1', beat: 'b1' }) }

beforeEach(() => {
  now = Date.parse('2026-12-28T12:00:00Z')
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  narrow = false
  asked = []
  answer = () => Response.json({ url: 'https://signed.example.com/x/new.mp4?sig=new' })
  play = vi.fn()
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: narrow, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => { asked.push({ url, body: JSON.parse(String(init.body)) }); return answer() }))
  Object.defineProperties(proto, {
    paused: { configurable: true, get() { return !playing.has(this) } },
    currentTime: { configurable: true, get() { return seconds.get(this) ?? 0 }, set(t: number) { seconds.set(this, t) } },
    error: { configurable: true, get() { return faults.get(this) ?? null } },
    play: { configurable: true, value(this: HTMLMediaElement) { play(this); playing.add(this); this.dispatchEvent(new Event('play')); return Promise.resolve() } },
    // A new address stops the film and takes it to the start, as in a browser.
    src: { configurable: true, set(url: string) { this.setAttribute('src', url); playing.delete(this); faults.delete(this); seconds.delete(this) } },
    pause: { configurable: true, value(this: HTMLMediaElement) { if (playing.delete(this)) this.dispatchEvent(new Event('pause')) } },
  })
  document.addEventListener(VISIT_ASK, visit)
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.removeEventListener(VISIT_ASK, visit)
  for (const [k, was] of Object.entries(had)) {
    if (was) Object.defineProperty(proto, k, was)
    else delete (proto as unknown as Record<string, unknown>)[k]
  }
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
  await act(() => new Promise((r) => setTimeout(r, 100)))
})

describe('a film in a claim', () => {
  it('stops when the claim closes, and goes on from the same second when it is opened again', async () => {
    await start('#one')
    await openClaim('a')
    await watch(film('a'), 41)
    await closeClaim()
    expect(film('a').paused).toBe(true)
    await openClaim('b')
    expect(play).not.toHaveBeenCalled()
    await openClaim('a')
    expect(play.mock.calls).toEqual([[film('a')]])
    expect(film('a').currentTime).toBe(41)
    expect(film('a').getAttribute('src')).toBe(at('a.mp4'))
  })
  it('stops with its sound off too, and when another claim or slide takes its place', async () => {
    await start('#one')
    await openClaim('a')
    film('a').muted = true
    await watch(film('a'), 3)
    await openClaim('b')
    expect(film('a').paused).toBe(true)
    await watch(film('b'), 3)
    await tap($('#next'))
    expect(film('b').paused).toBe(true)
  })
  it('that the reader had stopped stays stopped', async () => {
    await start('#one')
    await openClaim('a')
    await watch(film('a'), 5)
    film('a').pause()
    await closeClaim()
    await openClaim('a')
    expect(play).not.toHaveBeenCalled()
  })
  it('cannot start with nothing on the screen to stop it', async () => {
    await start('#one')
    await openClaim('a')
    await closeClaim()
    await act(async () => { await film('a').play() })
    expect(film('a').paused).toBe(true)
  })
})

describe('a film on a slide', () => {
  it('stops when the slide is left, and waits for the reader at the same second', async () => {
    await start('#one')
    await watch(film('slide'), 12)
    await tap($('#next'))
    expect(film('slide').paused).toBe(true)
    await tap($('#prev'))
    expect(play).not.toHaveBeenCalled()
    expect(film('slide').currentTime).toBe(12)
  })
  it('stops under a claim that covers it on a phone, and plays on beside one on a wide screen', async () => {
    narrow = true
    await start('#one')
    await watch(film('slide'), 12)
    await openClaim('a')
    expect(film('slide').paused).toBe(true)
    await act(async () => root.unmount())
    narrow = false
    await start('#one')
    await watch(film('slide'), 12)
    await openClaim('a')
    expect(film('slide').paused).toBe(false)
  })
  it('leaves a silent loop to the part that starts and stops loops', async () => {
    await start('#two')
    await watch(film('loop'), 1)
    await tap($('#prev'))
    expect(film('loop').paused).toBe(false)
  })
})

describe('the address of a private film', () => {
  it('is asked for again when a claim opens after 45 minutes, and set before the film goes on', async () => {
    await start('#one')
    await openClaim('a')
    await watch(film('a'), 41)
    await closeClaim()
    now += 3 * HOUR
    let src = ''
    play.mockImplementation((v: HTMLVideoElement) => { src = v.getAttribute('src')! })
    await openClaim('a')
    expect(play).toHaveBeenCalledTimes(1)
    expect(asked).toEqual([{ url: '/api/artifacts/abcd2345/seen', body: { event: 'media', ...link, media: 'a.mp4', session: 's1', beat: 'b1' } }])
    expect(src).toBe('https://signed.example.com/x/new.mp4?sig=new#t=41')
    await closeClaim()
    await openClaim('a')
    expect(asked).toHaveLength(1)
  })
  it('is not asked for while it still works', async () => {
    await start('#one')
    now += 44 * 60_000
    await openClaim('a')
    expect(asked).toEqual([])
  })
  it('is asked for on a slide too, and keeps the time that the old one named', async () => {
    await start('')
    now += HOUR
    await tap($('#next'))
    expect(asked.map((a) => a.body.media)).toEqual(['slide.mp4'])
    expect(film('slide').getAttribute('src')).toBe('https://signed.example.com/x/new.mp4?sig=new')
    await openClaim('b')
    expect(film('b').getAttribute('src')).toBe('https://signed.example.com/x/new.mp4?sig=new#t=0.001')
  })
  it('stays when the answer is no, or no answer comes, and the film goes on', async () => {
    await start('#one')
    for (const no of [() => Response.json({ error: 'gone' }, { status: 410 }), () => Response.json({}), () => { throw new Error('offline') }]) {
      answer = no
      await openClaim('a')
      await watch(film('a'), 41)
      await closeClaim()
      now += HOUR
      await openClaim('a')
      expect(film('a').getAttribute('src')).toBe(at('a.mp4'))
      expect(play).toHaveBeenCalledTimes(1)
      film('a').pause()
      await closeClaim()
    }
  })
  it('never changes under a film that the reader started while it was asked for', async () => {
    await start('#one')
    now += HOUR
    let come!: (r: Response) => void
    answer = () => new Promise((r) => { come = r })
    await openClaim('a')
    await watch(film('a'), 2)
    await act(async () => { come(Response.json({ url: 'https://signed.example.com/late.mp4' })) })
    expect(film('a').getAttribute('src')).toBe(at('a.mp4'))
    expect(film('a').paused).toBe(false)
  })
  it('starts no film whose claim closed before the answer came', async () => {
    await start('#one')
    await openClaim('a')
    await watch(film('a'), 9)
    await closeClaim()
    now += HOUR
    let come!: (r: Response) => void
    answer = () => new Promise((r) => { come = r })
    await openClaim('a')
    await closeClaim()
    await act(async () => { come(Response.json({ url: 'https://signed.example.com/late.mp4' })) })
    expect(play).not.toHaveBeenCalled()
  })
  it.each([['Safari', false], ['Chrome', true]])('is asked for once when a film stops because its own no longer works, and the film goes on, in %s', async (_name, saysPaused) => {
    await start('#one')
    await watch(film('slide'), 100)
    now += HOUR + 1
    if (saysPaused) playing.delete(film('slide'))
    await fail(film('slide'))
    expect(asked).toHaveLength(1)
    expect(film('slide').getAttribute('src')).toBe('https://signed.example.com/x/new.mp4?sig=new#t=100')
    expect(play.mock.calls).toEqual([[film('slide')]])
    await fail(film('slide'))
    await fail(film('a'))
    expect(asked).toHaveLength(1)
  })
  it('that failed while the reader had stopped the film gives it a new one, and does not start it', async () => {
    await start('#one')
    await watch(film('slide'), 100)
    film('slide').pause()
    await fail(film('slide'))
    expect(film('slide').getAttribute('src')).toBe('https://signed.example.com/x/new.mp4?sig=new#t=100')
    expect(play).not.toHaveBeenCalled()
  })
  it('is never asked for on a page whose films are open to all', async () => {
    await start('#one', null)
    now += HOUR
    await openClaim('a')
    await fail(film('a'))
    expect(asked).toEqual([])
  })
})
