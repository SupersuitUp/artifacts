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
/** A deck in another window, as far as this one can tell. `say` is a person's move in it, `close` is a
 *  window that says it goes, and `die` one that cannot. `got` is what it was told to do. */
let decks = 0
const deck = (at: string) => {
  const c = new Channel(NAME)
  const name = `deck${++decks}`
  const got: string[] = []
  const it = {
    got, at, name, answers: true,
    say: (to: string) => act(() => { it.at = to; c.postMessage({ kind: 'at', deck: name, at: to, moved: true }) }),
    close: () => act(() => { c.postMessage({ kind: 'bye', deck: name }); c.close() }),
    die: () => c.close(),
  }
  c.onmessage = ({ data }) => {
    const m = Object(data) as { kind: string; deck?: string; to: string }
    if (m.kind === 'go' && m.deck !== name) return
    if (m.kind === 'go') got.push(m.to)
    if (m.kind === 'go' || m.kind === 'hello') { if (it.answers) c.postMessage({ kind: 'at', deck: name, at: it.at, moved: false }) }
  }
  return it
}
const openDeck = async () => {
  const root = await mount(
    <DeckView page={page} places={places} brand={freedomDefault} player={<DeckBar pageId={page.id} places={outlineOf(places)} ask={false} />}>
      <ArtifactMarkdown markdown={readerMarkdown(markdown)} format="deck" places={places} deck={page} lang="en" definitions={[{ term: 'Words', text: 'What is said.' }]} />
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
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) }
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
    for (const data of [null, 'at', { kind: 'at' }, { kind: 'at', at: 3 }, { kind: 'at', at: 'end' }, { kind: 'at', deck: 4, at: 'end' }, { kind: 'at', deck: d.name, at: 'nowhere' }, { kind: 'at', deck: d.name, at: '__proto__/x' }]) act(() => { new Channel(NAME).postMessage(data) })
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
    expect(d.got).toEqual(['next', 'back', 'next', 'back', 'next', 'back'])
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
    expect(d.got).toEqual(['what/helps'])
  })
  it('sends places and nothing else, under the name of its own page', async () => {
    deck('what')
    await openNotes()
    click(button('Next')); click(button('knows'))
    expect(new Set(Channel.said.map((m) => m.name))).toEqual(new Set([NAME]))
    expect(JSON.stringify(Channel.said)).not.toMatch(/look at Ben|wait|only when|slowly/)
    const before = count()
    act(() => { new Channel('artifact-deck:zzzz2345').postMessage({ kind: 'at', deck: 'other', at: 'end', moved: true }) })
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
    d.die()
    press('ArrowRight'); press('ArrowRight')
    await pass(1500)
    expect(count()).toBe('3 / 3')
    expect(alone()).toBe(true)
  })
  it('still moves a deck that was too slow to answer', async () => {
    vi.useFakeTimers()
    const d = deck('cover')
    await openNotes()
    d.answers = false
    await pass(7500)
    expect(alone()).toBe(true)
    press('ArrowRight')
    expect(count()).toBe('2 / 3')
    expect(d.got).toEqual(['next'])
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

describe('with the same deck open twice', () => {
  const alone = () => notes().textContent!.includes('No deck is open in this browser.')
  const clock = () => $('[data-notes-clock]').textContent
  it('holds to the first that answers, and one that nobody touches changes nothing and is told nothing', async () => {
    vi.useFakeTimers()
    const talk = deck('what'), forgotten = deck('cover')
    await openNotes()
    for (let i = 0; i < 4; i++) {
      await pass(3000)
      expect([count(), clock()]).toEqual(['2 / 3', '0:00'])
    }
    talk.say('end')
    for (let i = 0; i < 4; i++) {
      await pass(3000)
      expect(count()).toBe('3 / 3')
    }
    expect(clock()).toBe('0:12')
    press('ArrowLeft')
    expect([talk.got, forgotten.got]).toEqual([['back'], []])
  })
  it('changes to the other when a person moves it, and starts the clock then, also at the same place', async () => {
    vi.useFakeTimers()
    const forgotten = deck('what'), talk = deck('cover')
    await openNotes()
    expect(count()).toBe('2 / 3')
    talk.say('what')
    await pass(4000)
    expect([count(), clock()]).toEqual(['2 / 3', '0:04'])
    talk.say('end')
    await pass(6000)
    expect(count()).toBe('3 / 3')
    press('ArrowLeft')
    expect([talk.got, forgotten.got]).toEqual([['back'], []])
  })
  it('takes the other when the one it holds is closed, or is gone and could not say so', async () => {
    vi.useFakeTimers()
    const first = deck('what'), second = deck('end'), third = deck('cover')
    await openNotes()
    second.at = 'cover'
    first.close()
    expect(count()).toBe('2 / 3')
    await pass(3500)
    expect([count(), alone(), clock()]).toEqual(['1 / 3', false, '0:00'])
    third.at = 'end'
    second.die()
    await pass(12_000)
    expect([count(), alone(), clock()]).toEqual(['3 / 3', false, '0:00'])
    press('ArrowLeft')
    expect([second.got, third.got]).toEqual([[], ['back']])
  })
  it('goes on with the one that was loaded again, and gives it what was pressed meanwhile', async () => {
    vi.useFakeTimers()
    const talk = deck('what')
    await openNotes()
    deck('cover')
    talk.close()
    await pass(500)
    press('ArrowRight')
    const again = deck('what')
    act(() => { new Channel(NAME).postMessage({ kind: 'at', deck: again.name, at: 'what', moved: false }) })
    expect(again.got).toEqual(['next'])
    expect(count()).toBe('2 / 3')
    await pass(6000)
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
    kept.set(KEY, JSON.stringify([q('Who keeps it?'), q('<b>And then?</b>', { id: 'q2', slide: 3, title: 'The end', claim: 'so far' }), q('No title', { title: 3 })]))
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: KEY })) })
    expect(listed()).toEqual(['Who keeps it?Slide 2, It knows and helps', '<b>And then?</b>Slide 3, The end, “so far”'])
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
    const name = (said('at')[0] as { deck: string }).deck
    expect(name).toMatch(/^[a-z0-9]{6,}$/)
    act(() => { new Channel(NAME).postMessage({ kind: 'hello' }) })
    expect(said('at')).toEqual([{ kind: 'at', deck: name, at: 'cover', moved: false }, { kind: 'at', deck: name, at: 'cover', moved: false }])
    click($('#next'))
    expect(said('at').slice(2)).toEqual([{ kind: 'at', deck: name, at: 'what', moved: true }])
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
  it('ignores a place it does not have, what is no message, and what is for another deck', async () => {
    await openDeck()
    heard = []
    const me = (said('at')[0] as { deck: string }).deck
    const other = new Channel(NAME)
    for (const data of [null, 7, { kind: 'go' }, { kind: 'go', deck: me, to: 5 }, { kind: 'go', deck: me, to: 'nowhere' }, { kind: 'go', deck: me, to: 'what/gone' }, { kind: 'go', deck: me, to: 'back' }, { kind: 'go', to: 'next' }, { kind: 'go', deck: 'another', to: 'next' }]) act(() => other.postMessage(data))
    expect(heard).toEqual([])
    expect(shown()).toBe('cover')
    act(() => other.postMessage({ kind: 'go', deck: me, to: 'next' }))
    expect(shown()).toBe('what')
  })
  it('closes its own Contents, or a definition, and moves, with one signal', async () => {
    await openDeck()
    await openNotes()
    click($('[data-deck-contents]'))
    expect($('dialog').hasAttribute('open')).toBe(true)
    heard = []
    click(button('Next'))
    expect($('dialog').hasAttribute('open')).toBe(false)
    expect($('dialog').childElementCount).toBe(0)
    expect(heard).toEqual([{ at: 'what', slide: 2, of: 3, how: 'move' }])
    click(button('Back'))
    click($('section.s.on [data-defined-term]'))
    expect(document.querySelectorAll('[data-definition-sheet]')).toHaveLength(1)
    heard = []
    click(button('Next'))
    expect($('[data-definition-sheet]')).toBeNull()
    expect(document.querySelector('[data-defined-term][aria-expanded="true"]')).toBeNull()
    expect(heard).toEqual([{ at: 'what', slide: 2, of: 3, how: 'move' }])
    // And its keys are its own again.
    press('ArrowRight')
    expect(shown()).toBe('end')
  })
  it('says that it goes, and stops listening', async () => {
    const root = await openDeck()
    const me = (said('at')[0] as { deck: string }).deck
    window.dispatchEvent(new Event('pagehide'))
    expect(said('bye')).toEqual([{ kind: 'bye', deck: me }])
    await act(async () => root.unmount())
    roots = []
    expect(Channel.all).toHaveLength(0)
  })
})
