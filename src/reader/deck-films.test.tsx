// What plays in a deck. The browser here plays nothing, so playing is what the page was told.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { freedomDefault } from '../brand/pack.js'
import { outlineOf, placesOf } from '../artifacts/deck.js'
import { DeckView } from '../artifacts/deck-view.js'
import { ArtifactMarkdown } from '../artifacts/render.js'
import { DeckBar } from './deck-bar.js'
import type { SignedLink } from './deck-films.js'
import { MediaViewer } from './media-viewer.js'
import { VISIT_ASK } from './page-bridge.js'
import { QuietView } from './quiet-view.js'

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
const withPictures = `Words.

## One [here][^web] and [there][^pic] {#one}

[^web]:
    \`\`\`page
    url: https://example.com/x
    caption: Numbers
    live: yes
    picture: ${at('numbers.webp')}
    \`\`\`
[^pic]: ![A drawing](${at('drawing.webp')})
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
const had = Object.fromEntries(['play', 'pause', 'paused', 'currentTime', 'error', 'src', 'playbackRate'].map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)]))
const seconds = new WeakMap<HTMLMediaElement, number>()
const speeds = new WeakMap<HTMLMediaElement, number>()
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
const start = async (hash: string, signed: SignedLink | null = link, more: ReactNode = null, md = markdown) => {
  const places = placesOf(md, page)
  history.replaceState(null, '', `/abcd2345${hash}`)
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => root.render(
    <DeckView page={page} places={places} brand={freedomDefault} player={<DeckBar pageId={page.id} places={outlineOf(places)} ask={false} privateFilms={signed ?? undefined} />}>
      <ArtifactMarkdown markdown={md} format="deck" places={places} deck={page} lang="en" />
      {more}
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
    playbackRate: { configurable: true, get() { return speeds.get(this) ?? 1 }, set(r: number) { speeds.set(this, r) } },
    // A new address stops the film and takes it to the start at the usual speed, as in a browser.
    src: { configurable: true, set(url: string) { this.setAttribute('src', url); playing.delete(this); faults.delete(this); seconds.delete(this); speeds.delete(this) } },
    pause: { configurable: true, value(this: HTMLMediaElement) { if (playing.delete(this)) this.dispatchEvent(new Event('pause')) } },
  })
  document.addEventListener(VISIT_ASK, visit)
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { if (this.open) { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) } }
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
    await closeClaim()
    expect(film('slide').paused).toBe(false)
    await openClaim('a')
    await tap($('#next'))
    await tap($('#prev'))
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

describe('a film under something that covers the deck', () => {
  const openContents = () => tap($('[data-deck-contents]'))
  /** Puts something over the deck, as a host or another part of the page does, and gives the way to take it off. */
  const put = async (html: string) => {
    const box = document.createElement('div')
    box.innerHTML = html
    await act(async () => { document.body.append(box) })
    return () => act(async () => { box.remove() })
  }
  it('stops while Contents is open, and goes on when it closes without a pick', async () => {
    await start('#one')
    await watch(film('slide'), 12)
    await openContents()
    expect(film('slide').paused).toBe(true)
    expect(play).not.toHaveBeenCalled()
    await tap($('dialog [aria-label="Close"]'))
    expect(play.mock.calls).toEqual([[film('slide')]])
    expect(film('slide').currentTime).toBe(12)
    film('slide').pause()
    await openClaim('a')
    await watch(film('a'), 7)
    await openContents()
    expect(film('a').paused).toBe(true)
    await tap($('dialog [aria-label="Close"]'))
    expect(film('a').paused).toBe(false)
    expect(film('slide').paused).toBe(true)
  })
  it('stays stopped after a pick of another slide, and waits there when the reader comes back', async () => {
    await start('#one')
    await watch(film('slide'), 12)
    await openContents()
    await tap([...document.querySelectorAll('dialog button')].find((b) => b.textContent?.includes('Next'))!)
    expect(document.querySelector('section.s.on')!.id).toBe('two')
    await tap($('#prev'))
    expect(film('slide').paused).toBe(true)
  })
  it('that the reader had stopped stays stopped', async () => {
    await start('#one')
    await watch(film('slide'), 12)
    film('slide').pause()
    await openContents()
    await tap($('dialog [aria-label="Close"]'))
    expect(play).not.toHaveBeenCalled()
  })
  it.each([
    ['a blank screen', '<div id="blank"></div>'],
    ['a sheet that takes the whole page', '<div role="dialog" aria-modal="true"></div>'],
  ])('stops under %s, on a wide screen too', async (_name, html) => {
    await start('#one')
    await watch(film('slide'), 12)
    const off = await put(html)
    expect(film('slide').paused).toBe(true)
    await off()
    expect(film('slide').paused).toBe(false)
  })
  it('stops under a menu or a side panel on a phone, and plays on beside one on a wide screen', async () => {
    for (const phone of [true, false]) {
      narrow = phone
      await start('#one')
      for (const html of ['<div role="menu"></div>', '<div role="dialog" aria-label="Comments"></div>']) {
        await watch(film('slide'), 12)
        const off = await put(html)
        expect(film('slide').paused).toBe(phone)
        await off()
        expect(film('slide').paused).toBe(false)
      }
      if (phone) await act(async () => root.unmount())
    }
  })
  it('takes no notice of a menu that a host keeps in its page while it is closed', async () => {
    narrow = true
    await start('#one')
    await watch(film('slide'), 12)
    await put('<div style="display:none"><div role="menu"></div></div>')
    expect(film('slide').paused).toBe(false)
  })
  it('goes on when it was covered while a fresh address was on its way', async () => {
    await start('#one')
    now += HOUR
    let come!: (r: Response) => void
    answer = () => new Promise((r) => { come = r })
    await openClaim('a')
    await watch(film('a'), 2)
    await openContents()
    await tap($('dialog [aria-label="Close"]'))
    await act(async () => { come(Response.json({ url: 'https://signed.example.com/late.mp4' })) })
    expect(film('a').paused).toBe(false)
  })
  it('is tried once when the browser will not start it', async () => {
    await start('#one')
    await watch(film('slide'), 12)
    const refuse = vi.spyOn(proto, 'play').mockImplementation(() => Promise.reject(new DOMException('no', 'NotAllowedError')))
    await openContents()
    await tap($('dialog [aria-label="Close"]'))
    await (await put('<p></p>'))()
    expect(refuse).toHaveBeenCalledTimes(1)
    refuse.mockRestore()
  })
  it('gets its fresh address first when it was covered for an hour', async () => {
    await start('#one')
    await watch(film('slide'), 12)
    await openContents()
    now += HOUR
    await tap($('dialog [aria-label="Close"]'))
    expect(film('slide').getAttribute('src')).toBe('https://signed.example.com/x/new.mp4?sig=new#t=12')
    expect(film('slide').paused).toBe(false)
  })
})

describe('plays, for the person who sent the page', () => {
  it('one press and two openings again is one play', async () => {
    const quiet = <QuietView id={page.id} {...link} token="t" />
    document.removeEventListener(VISIT_ASK, visit)
    answer = () => Response.json({ beat: 'b'.repeat(16) })
    await start('#one', link, quiet)
    await vi.waitFor(() => expect(asked.map((a) => a.body.event)).toEqual(['view']), { timeout: 4000 })
    await act(async () => {})
    await openClaim('a')
    await watch(film('a'), 4)
    for (let i = 0; i < 2; i++) {
      await closeClaim()
      await openClaim('a')
      expect(film('a').paused).toBe(false)
    }
    const plays = () => asked.filter((a) => a.body.event === 'play').length
    expect(plays()).toBe(1)
    film('a').pause()
    await watch(film('a'), 4)
    expect(plays()).toBe(2)
  })
})

describe('the address of a private film', () => {
  it('is asked for with no link by the owner signed in', async () => {
    await start('#one', {})
    now += HOUR
    document.removeEventListener(VISIT_ASK, visit)
    await openClaim('a')
    expect(asked[0].body).toEqual({ event: 'media', media: 'a.mp4' })
    expect(film('a').getAttribute('src')).toContain('new.mp4')
  })
  it('keeps the speed that the reader chose', async () => {
    await start('#one')
    await openClaim('a')
    film('a').playbackRate = 1.5
    await watch(film('a'), 41)
    await closeClaim()
    now += HOUR
    await openClaim('a')
    expect(film('a').getAttribute('src')).toContain('new.mp4')
    expect(film('a').playbackRate).toBe(1.5)
  })
  it('is asked for in the full-screen view too, which goes on from the same second', async () => {
    await start('#one', link, <MediaViewer />)
    await watch(film('slide'), 100)
    await tap($('section.s.on [data-artifact-expand]'))
    const big = $<HTMLVideoElement>('[data-artifact-viewer] video')
    big.dispatchEvent(new Event('loadedmetadata'))
    expect(big.currentTime).toBe(100)
    big.currentTime = 130
    now += HOUR
    await fail(big)
    expect(asked.map((a) => a.body.media)).toEqual(['slide.mp4'])
    expect(big.getAttribute('src')).toBe('https://signed.example.com/x/new.mp4?sig=new#t=130')
    big.currentTime = 130
    big.dispatchEvent(new Event('loadedmetadata'))
    expect(big.currentTime).toBe(130)
  })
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

describe('the picture on a private film', () => {
  const posters = markdown.replace('"poster: p.jpg")\n\n## Next', `"poster: ${at('slide.jpg')}")\n\n## Next`).replace('"poster: p.jpg")', `"poster: ${at('a.jpg')}")`)
  const names = () => asked.map((a) => a.body.media)
  beforeEach(() => { answer = () => Response.json({ url: `https://signed.example.com/x/${asked.at(-1)!.body.media}?sig=new` }) })

  it('gets a fresh address after an hour, as the film does, on a slide and in a claim, and asks for it once', async () => {
    await start('#two', link, null, posters)
    expect(film('slide').poster).toBe(at('slide.jpg'))
    now += HOUR
    await tap($('#prev'))
    expect(film('slide').poster).toBe('https://signed.example.com/x/slide.jpg?sig=new')
    await openClaim('a')
    expect(film('a').poster).toBe('https://signed.example.com/x/a.jpg?sig=new')
    await closeClaim()
    await openClaim('a')
    expect(names().filter((n) => String(n).endsWith('.jpg')).sort()).toEqual(['a.jpg', 'slide.jpg'])
  })
  it('stays on a young page, on a film that was started, and on a page that is open to all', async () => {
    await start('#one', link, null, posters)
    await openClaim('a')
    expect(asked).toEqual([])
    await watch(film('a'), 41)
    await closeClaim()
    now += HOUR
    await openClaim('a')
    expect(film('a').poster).toBe(at('a.jpg'))
  })
})

describe('a picture in a claim, on a private page', () => {
  const pic = (name: string) => $<HTMLImageElement>(`[data-open] img[src*="${name}"]`)
  const broke = (el: Element) => act(async () => { el.dispatchEvent(new Event('error')) })
  const swap = () => tap($('[data-open] [data-web-page] button'))
  beforeEach(() => { answer = () => Response.json({ url: `https://signed.example.com/x/${asked.at(-1)!.body.media}?sig=new` }) })

  it('gets a fresh address when it is opened on an old page, once for all that show it', async () => {
    await start('#one', link, null, withPictures)
    now += HOUR
    await openClaim('web')
    await swap()
    expect(pic('numbers').getAttribute('src')).toContain('sig=new')
    await swap()
    await swap()
    expect(pic('numbers').getAttribute('src')).toContain('sig=new')
    expect(asked.map((a) => a.body.media)).toEqual(['numbers.webp'])
    expect(asked[0]).toMatchObject({ url: '/api/artifacts/abcd2345/seen', body: { event: 'media', ...link, session: 's1', beat: 'b1' } })
    await openClaim('pic')
    expect(pic('drawing').getAttribute('src')).toContain('sig=new')
  })
  it('asks nothing on a young page, and asks once when the picture fails', async () => {
    await start('#one', link, null, withPictures)
    await openClaim('web')
    await swap()
    expect(asked).toEqual([])
    await broke(pic('numbers'))
    expect(pic('numbers').getAttribute('src')).toContain('sig=new')
    await broke(pic('numbers'))
    expect(asked).toHaveLength(1)
  })
  it('that nobody will sign is not asked for again and again', async () => {
    answer = () => new Response(null, { status: 410 })
    await start('#one', link, null, withPictures)
    now += HOUR
    await openClaim('web')
    for (let i = 0; i < 4; i++) await swap()
    expect(asked).toHaveLength(1)
    expect($('[data-open] a[target]')).not.toBeNull()
  })
  it('is left as it is on a page that is open to all', async () => {
    await start('#one', null, null, withPictures)
    now += HOUR
    await openClaim('web')
    await swap()
    await broke(pic('numbers'))
    expect(asked).toEqual([])
  })
})
