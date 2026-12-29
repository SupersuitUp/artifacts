import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { outlineOf, placesOf } from '../artifacts/deck.js'
import { DeckView } from '../artifacts/deck-view.js'
import { readerMarkdown } from '../artifacts/hidden-comments.js'
import { ArtifactMarkdown } from '../artifacts/render.js'
import { freedomDefault } from '../brand/pack.js'
import { DeckBar } from './deck-bar.js'
import { DeckNotes } from './deck-notes.js'
import { PLACE_EVENT, type PlaceDetail } from './page-bridge.js'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const markdown = `Words on the cover.

<!-- say this slowly -->

## It [knows][^knows] and [helps][^helps] {#what}

<!-- look at Ben here -->
<!-- then wait -->

## The end {#end}

[^knows]:
    <!-- only when they ask -->
    From your calls.
[^helps]: You say yes.
`
const page = { id: 'abcd2345', title: 'What is it?', summary: 'Tap any number.', lang: 'en' }
const places = placesOf(markdown, page)

/** The channels of this browser, each window's own. What one says, the others hear at once. */
class Channel {
  static all: Channel[] = []
  static said: { name: string; data: unknown }[] = []
  onmessage: ((e: { data: unknown }) => void) | null = null
  constructor(readonly name: string) { Channel.all.push(this) }
  postMessage(data: unknown) {
    Channel.said.push({ name: this.name, data })
    for (const c of [...Channel.all]) if (c !== this && c.name === this.name) c.onmessage?.({ data })
  }
  close() { Channel.all = Channel.all.filter((c) => c !== this) }
}
const NAME = `artifact-deck:${page.id}`
const KEY = `artifact_questions:${page.id}`

const kept = new Map<string, string>()
let roots: Root[] = []
let heard: PlaceDetail[] = []
const listen = (e: Event) => { heard.push((e as CustomEvent<PlaceDetail>).detail) }
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!
const notes = () => $('[data-deck-notes]')
const said = (kind: string) => Channel.said.filter((m) => (m.data as { kind: string }).kind === kind).map((m) => m.data)
const press = (key: string, more = {}) => {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more })
  act(() => { document.body.dispatchEvent(e) })
  return e
}
const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
const button = (words: string) => [...notes().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent!).includes(words))!
const count = () => $('[data-notes-count]').textContent
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

const mount = async (node: React.ReactNode) => {
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  roots.push(root)
  await act(async () => root.render(node))
  return root
}
const openNotes = (all = places, pageId = page.id) => mount(<DeckNotes pageId={pageId} places={all} />)
/** A deck in another window, as far as this one can tell. */
const deck = (at: string, answers = true) => {
  const c = new Channel(NAME)
  const got: unknown[] = []
  const it = { got, at, say: (to: string) => act(() => { it.at = to; c.postMessage({ kind: 'at', at: to }) }), close: () => c.close() }
  c.onmessage = ({ data }) => { got.push(data); if (answers) c.postMessage({ kind: 'at', at: it.at }) }
  return it
}
const openDeck = async () => {
  const root = await mount(
    <DeckView page={page} places={places} brand={freedomDefault} player={<DeckBar pageId={page.id} places={outlineOf(places)} ask={false} />}>
      <ArtifactMarkdown markdown={readerMarkdown(markdown)} format="deck" places={places} deck={page} lang="en" />
    </DeckView>,
  )
  await vi.waitFor(async () => { await act(async () => {}); expect('__deckFit' in window).toBe(true) }, { timeout: 5000 })
  return root
}
const shown = () => $('section.s.on').id
const opened = () => $('[data-claim-page][data-open]')?.dataset.claimPage

beforeEach(() => {
  Channel.all = []
  Channel.said = []
  heard = []
  vi.stubGlobal('BroadcastChannel', Channel)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  document.addEventListener(PLACE_EVENT, listen)
  kept.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null })
  history.replaceState(null, '', '/abcd2345')
})
afterEach(async () => {
  vi.useRealTimers()
  for (const r of roots) await act(async () => r.unmount())
  roots = []
  document.removeEventListener(PLACE_EVENT, listen)
  document.body.innerHTML = ''
  await new Promise((r) => setTimeout(r, 60))
  vi.unstubAllGlobals()
})

describe('the notes window', () => {
  it('shows where the deck is, what to say there, its claims with theirs, and what comes next', async () => {
    deck('what')
    await openNotes()
    expect(count()).toBe('2 / 3')
    expect(notes().querySelector('h1')!.textContent).toBe('It knows and helps')
    expect([...notes().querySelectorAll('[data-notes-say] p')].map((p) => p.textContent)).toEqual(['look at Ben here', 'then wait'])
    expect([...notes().querySelectorAll('[data-notes-claims] li')].map((c) => c.textContent)).toEqual(['1knowsonly when they ask', '2helps'])
    expect($('[data-notes-next]').textContent).toBe('The end')
    expect(notes().querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull()
  })
  it('says so where there is nothing to say, no claim, and no slide after it', async () => {
    deck('end')
    await openNotes()
    expect($('[data-notes-say]').textContent).toBe('No note on this slide.')
    expect($('[data-notes-claims]')).toBeNull()
    expect($('[data-notes-next]').textContent).toBe('The end of the deck')
    expect(button('Next').getAttribute('aria-disabled')).toBe('true')
    expect(button('Back').hasAttribute('aria-disabled')).toBe(false)
  })
  it('follows the deck, an open claim too, and passes over what is not in it', async () => {
    const d = deck('cover')
    await openNotes()
    d.say('what/helps')
    expect(count()).toBe('2 / 3')
    expect([...notes().querySelectorAll('[data-notes-claims] button')].map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true'])
    for (const data of [null, 'at', { kind: 'at' }, { kind: 'at', at: 3 }, { kind: 'at', at: 'nowhere' }, { kind: 'at', at: '__proto__/x' }]) act(() => { new Channel(NAME).postMessage(data) })
    expect(count()).toBe('2 / 3')
    d.say('what/gone')
    expect(notes().querySelector('[aria-pressed="true"]')).toBeNull()
  })
  it('asks the deck to move, by its arrows, the arrow keys and a clicker', async () => {
    const d = deck('what')
    await openNotes()
    d.got.length = 0
    click(button('Next'))
    click(button('Back'))
    expect(press('ArrowRight').defaultPrevented).toBe(true)
    press('ArrowLeft'); press('PageDown'); press('PageUp')
    expect(d.got).toEqual(['next', 'back', 'next', 'back', 'next', 'back'].map((to) => ({ kind: 'go', to })))
    d.got.length = 0
    expect(press('ArrowRight', { metaKey: true }).defaultPrevented).toBe(false)
    expect(press('ArrowDown').defaultPrevented).toBe(false)
    expect(d.got).toEqual([])
  })
  it('opens and closes a claim by its address', async () => {
    const d = deck('what')
    await openNotes()
    d.got.length = 0
    click(button('helps'))
    expect(d.got).toEqual([{ kind: 'go', to: 'what/helps' }])
  })
  it('sends places and nothing else, under the name of its own page', async () => {
    deck('what')
    await openNotes()
    click(button('Next')); click(button('knows'))
    expect(new Set(Channel.said.map((m) => m.name))).toEqual(new Set([NAME]))
    expect(JSON.stringify(Channel.said)).not.toMatch(/look at Ben|wait|only when|slowly/)
    const before = count()
    act(() => { new Channel('artifact-deck:zzzz2345').postMessage({ kind: 'at', at: 'end' }) })
    expect(count()).toBe(before)
  })
})

describe('its clock', () => {
  const clock = () => $('[data-notes-clock]').textContent
  it('starts on the first move and not on joining, runs on, and can start again', async () => {
    vi.useFakeTimers()
    const d = deck('what')
    await openNotes()
    await pass(5000)
    expect(clock()).toBe('0:00')
    expect(button('Start again')).toBeUndefined()
    d.say('end')
    await pass(65_000)
    expect(clock()).toBe('1:05')
    // Behind another window its timers hardly run, and the time is right when it is seen again.
    vi.setSystemTime(Date.now() + 3_600_000)
    await pass(1000)
    expect(clock()).toBe('61:06')
    click(button('Start again'))
    expect(clock()).toBe('0:00')
    await pass(3000)
    expect(clock()).toBe('0:03')
  })
})

describe('with no deck', () => {
  const alone = () => notes().textContent!.includes('No deck is open in this browser.')
  it('says so, works on its own, and joins one that opens', async () => {
    vi.useFakeTimers()
    await openNotes()
    expect(alone()).toBe(false)
    await pass(1500)
    expect(alone()).toBe(true)
    press('ArrowRight')
    expect(count()).toBe('2 / 3')
    click(button('helps'))
    expect(button('helps').getAttribute('aria-pressed')).toBe('true')
    click(button('helps'))
    expect(button('helps').getAttribute('aria-pressed')).toBe('false')
    press('ArrowRight'); press('ArrowRight')
    expect(count()).toBe('3 / 3')
    const d = deck('cover')
    await pass(3500)
    expect(alone()).toBe(false)
    expect(count()).toBe('1 / 3')
    d.close()
    await pass(3000)
    expect(alone()).toBe(false)
    await pass(5000)
    expect(alone()).toBe(true)
  })
  it('makes the moves that a deck which has just gone never answered', async () => {
    vi.useFakeTimers()
    const d = deck('cover')
    await openNotes()
    d.close()
    press('ArrowRight'); press('ArrowRight')
    await pass(1500)
    expect(count()).toBe('3 / 3')
    expect(alone()).toBe(true)
  })
  it('still moves a deck that was too slow to answer', async () => {
    vi.useFakeTimers()
    const d = deck('cover', false)
    await openNotes()
    await pass(1500)
    expect(alone()).toBe(true)
    d.got.length = 0
    press('ArrowRight')
    expect(count()).toBe('2 / 3')
    expect(d.got).toEqual([{ kind: 'go', to: 'next' }])
    d.say('end')
    expect(alone()).toBe(false)
    expect(count()).toBe('3 / 3')
  })
  it('works in a browser that has no such channel', async () => {
    vi.stubGlobal('BroadcastChannel', undefined)
    await openNotes()
    expect(alone()).toBe(true)
    press('ArrowRight')
    expect(count()).toBe('2 / 3')
  })
})

describe('the questions kept in this browser', () => {
  const q = (text: unknown, more = {}) => ({ id: 'q1', at: '2026-12-28T10:00:00.000Z', place: 'what', slide: 2, title: 'It knows and helps', text, sent: true, ...more })
  const listed = () => [...notes().querySelectorAll('[data-notes-questions] li')].map((li) => li.textContent)
  it('are listed with their slide, and a new one shows as it is asked', async () => {
    kept.set(KEY, JSON.stringify([q('Who keeps it?')]))
    await openNotes()
    expect(listed()).toEqual(['Who keeps it?Slide 2, It knows and helps'])
    kept.set(KEY, JSON.stringify([q('Who keeps it?'), q('<b>And then?</b>', { slide: 'x', title: 3 })]))
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: KEY })) })
    expect(listed()).toEqual(['Who keeps it?Slide 2, It knows and helps', '<b>And then?</b>'])
  })
  it('are none, and nothing breaks, when what is kept is missing or broken', async () => {
    for (const value of [null, '', '{', 'null', '3', '{"0":1}', JSON.stringify([null, 4, 'x', {}, q(''), q(7)])]) {
      if (value === null) kept.delete(KEY)
      else kept.set(KEY, value)
      const root = await openNotes()
      expect($('[data-notes-questions]')).toBeNull()
      expect(count()).toBe('1 / 3')
      await act(async () => root.unmount())
      roots = []
    }
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('refused') } })
    await openNotes()
    expect(count()).toBe('1 / 3')
  })
})

describe('the deck beside it', () => {
  it('says where it is when it opens and when asked, and says no note', async () => {
    await openDeck()
    expect(said('at')).toEqual([{ kind: 'at', at: 'cover' }])
    act(() => { new Channel(NAME).postMessage({ kind: 'hello' }) })
    expect(said('at')).toHaveLength(2)
    expect(JSON.stringify(Channel.said)).not.toMatch(/slowly|Ben/)
  })
  it('moves as its own controls do, with one signal for each change, and the notes with it', async () => {
    await openDeck()
    await openNotes()
    heard = []
    click(button('Next'))
    expect(shown()).toBe('what')
    expect(heard).toEqual([{ at: 'what', slide: 2, of: 3, how: 'move' }])
    expect(count()).toBe('2 / 3')
    click(button('knows'))
    expect(opened()).toBe('knows')
    expect(heard.slice(1)).toEqual([{ at: 'what/knows', slide: 2, of: 3, how: 'tap' }])
    expect(button('knows').getAttribute('aria-pressed')).toBe('true')
    click(button('knows'))
    expect(opened()).toBeUndefined()
    expect(heard.slice(2)).toEqual([{ at: 'what', slide: 2, of: 3, how: 'close' }])
    click(button('helps'))
    click(button('Next'))
    expect([shown(), opened(), count()]).toEqual(['end', undefined, '3 / 3'])
    click($('#prev'))
    expect(count()).toBe('2 / 3')
  })
  it('ignores a place it does not have, and what is no message', async () => {
    await openDeck()
    heard = []
    const other = new Channel(NAME)
    for (const data of [null, 7, { kind: 'go' }, { kind: 'go', to: 5 }, { kind: 'go', to: 'nowhere' }, { kind: 'go', to: 'what/gone' }, { kind: 'go', to: 'back' }]) act(() => other.postMessage(data))
    expect(heard).toEqual([])
    expect(shown()).toBe('cover')
  })
  it('stops listening when it goes', async () => {
    const root = await openDeck()
    await act(async () => root.unmount())
    roots = []
    expect(Channel.all).toHaveLength(0)
  })
})
