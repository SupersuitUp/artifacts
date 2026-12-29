// A question asked in a deck: kept first, sent once, and never lost. The page's real state route answers.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
import { mergeCommentsState, type CommentsMode, type CommentValue } from '../artifacts/comments.js'
import { outlineOf, placesOf, type DeckOutline } from '../artifacts/deck.js'
import { DeckView } from '../artifacts/deck-view.js'
import { ArtifactMarkdown } from '../artifacts/render.js'
import { GRANT_COOKIE, mintGrant } from '../artifacts/reader.js'
import { createMemoryStateStore } from '../artifacts/state-store.js'
import { freedomDefault } from '../brand/pack.js'
import { createStateRoutes } from '../routes/state-routes.js'
import { memoryArtifactStore } from '../routes/test-config.js'
import { DeckBar } from './deck-bar.js'
import { DeckNotes } from './deck-notes.js'
import type { DeckAsk } from './deck-questions.js'
import { MOST_CHARS, MOST_KEPT, questionBook, type Question } from './question-book.js'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
// The first test also loads the player, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

const markdown = `Words on the cover.

## An AI that [knows your work][^knows] {#what}

It learns.

## The end {#end}

[^knows]: From your calls.
`
const page = { id: 'abcd2345', title: 'What is it?', summary: 'Tap any number.', lang: 'en' }
const places = placesOf(markdown, page)
const KEY = `artifact_questions:${page.id}`
const DRAFT = `artifact_question_draft:${page.id}`
const ASK: DeckAsk = { ownerName: 'Dana', version: 3, comments: 'anyone', canSend: true, known: true, requireName: false, own: false, everyoneSees: false, signIn: 'https://accounts.example.com/sign-in?to=x', closesAt: null }

// ---- the page's own route, and what can go wrong on the way to it ----
let state: ReturnType<typeof createMemoryStateStore>
let routes: ReturnType<typeof createStateRoutes>
let jar: string
/** Each request that left, and what was kept in this browser as it did. */
let left: { method: string; kept: Question[] }[]
/** What becomes of the next requests, in order. `lost`: it arrives, and its answer does not. */
let fate: ('offline' | 'lost' | 'broken')[]
let offline: boolean
const serve = (comments: CommentsMode) => {
  const merged = mergeCommentsState(undefined, comments, 'owner') as { state?: never }
  routes = createStateRoutes({
    store: memoryArtifactStore([{ id: page.id, comments, state: merged.state }]), state, readerSecret: () => 'rs', publishKey: () => 'k',
    pageUrl: (id) => `https://artifacts.example.com/${id}`, siteUrl: 'https://artifacts.example.com', signInOrigin: 'https://accounts.example.com',
  })
}
const server = async (url: string, init: RequestInit = {}) => {
  const how = offline ? 'offline' : fate.shift()
  const method = init.method ?? 'GET'
  left.push({ method, kept: kept() })
  if (how === 'offline') throw new TypeError('Load failed')
  if (how === 'broken') return new Response('oops', { status: 502 })
  const request = new NextRequest(new URL(url, 'https://artifacts.example.com'), { method, body: init.body as string, headers: { 'content-type': 'application/json', ...(jar ? { cookie: jar } : {}) } })
  const r = await (method === 'POST' ? routes.STATE_POST : routes.STATE_GET)(request, { params: Promise.resolve({ id: page.id }) })
  if (how === 'lost') throw new TypeError('Load failed')
  jar = r.headers.get('set-cookie')?.split(';')[0] ?? jar
  return r
}
const comments = async () => (await state.entries(page.id)).map((e) => e.value as CommentValue)
const posts = () => left.filter((r) => r.method === 'POST').length

// ---- the browser ----
let root: Root | null
const kept = (): Question[] => JSON.parse(localStorage.getItem(KEY) ?? '[]')
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!
const box = () => $<HTMLDialogElement>('[data-deck-question]')
const field = () => $<HTMLTextAreaElement>('[data-deck-question] textarea')
const listed = () => [...document.querySelectorAll('section.s:last-of-type [data-deck-asked] li > div')].map((li) => li.textContent)
const says = () => $('[data-ask-send] [role=status]').textContent
const settle = (ms = 0) => act(() => new Promise((r) => setTimeout(r, ms)))
const click = async (el: Element) => { act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) }); await settle() }
const key = (k: string, el: Element) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })) })
const type = (text: string, into: HTMLTextAreaElement | HTMLInputElement = field()) => act(() => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(into), 'value')!.set!.call(into, text)
  into.dispatchEvent(new Event('input', { bubbles: true }))
})
const button = (words: string, inside: ParentNode = document) => [...inside.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === words)!
const ask = () => click($('[data-deck-ask]'))
const close = () => click(button('Close', box()))
const sendIt = () => click($('[data-deck-question] [type=submit]'))
const asks = async (text: string) => { await ask(); type(text); await sendIt(); await close() }
const open = async (hash = '#what', over: Partial<DeckAsk> = {}, all: { places: DeckOutline[]; md: string } = { places: outlineOf(places), md: markdown }) => {
  history.replaceState(null, '', `/abcd2345${hash}`)
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => root!.render(
    <DeckView page={page} places={all.places as typeof places} brand={freedomDefault} player={<DeckBar pageId={page.id} places={all.places} ask={{ ...ASK, ...over }} />}>
      <ArtifactMarkdown markdown={all.md} format="deck" places={placesOf(all.md, page)} deck={page} lang="en" />
    </DeckView>,
  ))
  await vi.waitFor(async () => { await act(async () => {}); expect('__deckFit' in window).toBe(true) }, { timeout: 20_000 })
  await settle()
}
const leave = async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = '' }

/** What this browser keeps, over a reload too. */
const disk = new Map<string, string>()
const storage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, String(v)) }, removeItem: (k: string) => { disk.delete(k) } }

beforeEach(() => {
  disk.clear()
  vi.stubGlobal('localStorage', storage)
  state = createMemoryStateStore()
  jar = `${GRANT_COOKIE}=${mintGrant('rs', { uid: 'u1', email: 'ana@example.com', name: 'Ana', member: false })}`
  left = []
  fate = []
  offline = false
  serve('anyone')
  vi.stubGlobal('fetch', server)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) }
})
afterEach(async () => {
  await leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await new Promise((r) => setTimeout(r, 60))
})

describe('the box', () => {
  it('says which slide the question is about, and who gets it, before a word is written', async () => {
    await open()
    expect(box().open).toBe(false)
    expect(box().getAttribute('aria-modal')).toBeNull()
    await ask()
    expect(box().open).toBe(true)
    expect(box().getAttribute('role')).toBe('dialog')
    expect(box().getAttribute('aria-modal')).toBe('true')
    expect(document.activeElement).toBe(field())
    expect($('[data-ask-about]').textContent).toBe('Slide 2, An AI that knows your work')
    expect($('[data-ask-who]').textContent).toBe('It goes to Dana, with the slide it is about.')
    expect(parseFloat(field().style.fontSize)).toBeGreaterThanOrEqual(17)
  })
  it('says which claim, in its own words, and closing it goes back to that claim', async () => {
    await open('#what/knows')
    await ask()
    expect($('[data-ask-about]').textContent).toBe('“knows your work” Slide 2, An AI that knows your work')
    key('Escape', field())
    expect($('[data-claim-page][data-open]')).not.toBeNull()
    await close()
    expect($('[data-claim-page][data-open]').dataset.claimPage).toBe('knows')
    expect(location.hash).toBe('#what/knows')
    await ask()
    type('Which calls?')
    await sendIt()
    expect(kept()[0]).toMatchObject({ place: 'what/knows', slide: 2, title: 'An AI that knows your work', claim: 'knows your work' })
    expect((await comments())[0].anchor).toEqual({ kind: 'text', quote: 'knows your work', prefix: '', suffix: '' })
  })
  it('keeps every key that is typed in it from the deck', async () => {
    await open()
    await ask()
    for (const k of ['ArrowRight', 'PageDown', ' ', '1', 'n', 'End', 'b', 'Enter']) key(k, field())
    await settle(400)
    expect($('section.s.on').id).toBe('what')
    expect($('[data-claim-page][data-open]')).toBeNull()
    expect(document.getElementById('blank')).toBeNull()
  })
  it('stays over a phone\'s keyboard, and gives the page back as it was', async () => {
    const seen = Object.assign(new EventTarget(), { scale: 1, offsetTop: 0, height: 844 })
    vi.stubGlobal('visualViewport', seen)
    await open()
    await ask()
    const set = () => [box().style.getPropertyValue('--ask-top'), box().style.getPropertyValue('--ask-room'), box().hasAttribute('data-tight')]
    expect(set()).toEqual(['0px', '844px', false])
    Object.assign(seen, { offsetTop: 20, height: 390 })
    act(() => { seen.dispatchEvent(new Event('resize')) })
    expect(set()).toEqual(['20px', '390px', true])
    Object.assign(seen, { scale: 2, height: 200 })
    act(() => { seen.dispatchEvent(new Event('scroll')) })
    expect(set()).toEqual(['20px', '390px', true])
    const scrolls = vi.fn()
    vi.stubGlobal('scrollTo', scrolls)
    vi.stubGlobal('scrollY', 40)
    await close()
    expect(scrolls).toHaveBeenCalledWith(0, 0)
  })
  it.each<[string, Partial<DeckAsk>, string]>([
    ['every reader', { everyoneSees: true }, 'It goes to Dana, with the slide it is about. Everyone who can open this deck can read it.'],
    ['nobody', { comments: 'off', canSend: false }, 'This deck sends no questions. Yours is kept on this device, and you can copy it from the last slide.'],
    ['readers who are signed in', { comments: 'signed-in', canSend: false, known: false }, 'It goes to Dana once you are signed in. Until then it is kept on this device.'],
    ['nobody any more', { closesAt: '2020-01-01T00:00:00Z' }, 'Feedback on this draft is closed. Your question is kept on this device, and you can copy it from the last slide.'],
    ['the owner, on a link where they must sign in', { own: true, canSend: false }, 'It goes to Dana once you are signed in. Until then it is kept on this device.'],
    ['the owner', { own: true }, "It goes in this page's comments, with the slide it is about."],
  ])('says only what the page\'s setting makes true: %s', async (_who, over, words) => {
    await open('#what', over)
    await ask()
    expect($('[data-ask-who]').textContent).toBe(words)
    expect(box().textContent).not.toMatch(/answer|reply|minutes|days|can see which/i)
  })
})

describe('a question', () => {
  it('is on this device before it leaves, and is one comment on that slide', async () => {
    await open()
    await ask()
    type('  Does it break? ')
    await sendIt()
    expect(left[0]).toMatchObject({ method: 'POST', kept: [{ text: 'Does it break?', sent: false }] })
    expect(await comments()).toEqual([{ anchor: { kind: 'text', quote: 'An AI that knows your work', prefix: '', suffix: '' }, body: 'Does it break?', version: 3 }])
    expect(kept()).toEqual([expect.objectContaining({ place: 'what', slide: 2, title: 'An AI that knows your work', text: 'Does it break?', sent: true })])
    expect(says()).toBe('Sent to Dana.')
    expect(field().value).toBe('')
  })
  it('is marked as sent by a yes only, and goes once when the page works again', async () => {
    fate = ['broken']
    await open()
    await ask()
    type('Does it break?')
    await sendIt()
    expect(kept()[0].sent).toBe(false)
    expect(says()).toContain('Kept on this device. It was not sent.')
    await click(button('Try again', box()))
    expect(kept()[0].sent).toBe(true)
    expect(await comments()).toHaveLength(1)
  })
  it('waits with no network, says so, and is sent once when the deck is opened again', async () => {
    offline = true
    await open()
    await ask()
    type('Does it break?')
    await sendIt()
    expect(says()).toContain('Kept on this device. It will be sent when you are back online.')
    await leave()
    offline = false
    await open('#end')
    expect(await comments()).toHaveLength(1)
    expect(listed()).toEqual(['Does it break?Slide 2, An AI that knows your work. Sent'])
    await leave()
    await open('#end')
    expect(await comments()).toHaveLength(1)
  })
  it('is sent when the network is back, once, however often it says so', async () => {
    offline = true
    await open()
    await asks('Does it break?')
    offline = false
    act(() => { for (let i = 0; i < 3; i++) window.dispatchEvent(new Event('online')) })
    await settle(20)
    expect(await comments()).toHaveLength(1)
    expect(kept()[0].sent).toBe(true)
  })
  it('that arrived though its answer never came is found, and not sent again', async () => {
    fate = ['lost']
    await open()
    await asks('Does it break?')
    expect(kept()[0]).toMatchObject({ sent: false, tried: true })
    await leave()
    await open()
    expect(posts()).toBe(1)
    expect(await comments()).toHaveLength(1)
    expect(kept()[0]).toMatchObject({ sent: true })
  })
  it('that says the same as an earlier one is still sent', async () => {
    await open()
    await asks('Why?')
    fate = ['offline']
    await asks('Why?')
    expect(await comments()).toHaveLength(1)
    act(() => { window.dispatchEvent(new Event('online')) })
    await settle(20)
    expect(await comments()).toHaveLength(2)
  })
  it('is one question after two quick taps', async () => {
    await open()
    await ask()
    type('Does it break?')
    act(() => { const b = $('[data-deck-question] [type=submit]'); b.click(); b.click() })
    await settle(20)
    expect(kept()).toHaveLength(1)
    expect(await comments()).toHaveLength(1)
  })
  it('is sent by one of two tabs', async () => {
    let turn: Promise<unknown> = Promise.resolve()
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { locks: { request: (_: string, run: () => Promise<unknown>) => (turn = turn.then(run)) } }))
    offline = true
    const [one, two] = [questionBook(page.id), questionBook(page.id)]
    one.write({ place: 'what', slide: 2, title: 'An AI', text: 'Does it break?' })
    one.keep(3)
    await one.send()
    offline = false
    await Promise.all([one.send(), two.send(), one.send()])
    expect(await comments()).toHaveLength(1)
    expect(posts()).toBe(2)
  })
  it('is kept first where a sign-in is needed, says how to send it, and goes once they are signed in', async () => {
    serve('signed-in')
    const signedIn = jar
    jar = ''
    await open('#what', { comments: 'signed-in', canSend: false, known: false })
    await ask()
    type('Does it break?')
    await sendIt()
    expect(kept()[0]).toMatchObject({ text: 'Does it break?', sent: false })
    expect(says()).toBe('Kept on this device. Sign in to send it. Sign in')
    expect(new URL($<HTMLAnchorElement>('[data-ask-send] a').href).searchParams.get('to')).toBe(location.href)
    expect(await comments()).toHaveLength(0)
    await leave()
    jar = signedIn
    await open('#what', { comments: 'signed-in' })
    expect(await comments()).toHaveLength(1)
    expect(kept()[0].sent).toBe(true)
  })
  it('is never sent where the page takes no comments', async () => {
    await open('#end', { comments: 'off', canSend: false })
    await ask()
    type('Does it break?')
    expect($('[data-deck-question] [type=submit]').textContent).toBe('Keep it')
    await sendIt()
    act(() => { window.dispatchEvent(new Event('online')) })
    await settle(20)
    expect(left).toEqual([])
    expect(says()).toContain('Kept on this device')
    expect(listed()).toEqual(['Does it break?Slide 3, The end. Kept on this device'])
  })
  it('that still waits is not sent once the page has turned comments off', async () => {
    offline = true
    await open()
    await asks('Does it break?')
    await leave()
    offline = false
    left = []
    await open('#end', { comments: 'off', canSend: false })
    expect(left).toEqual([])
    expect(listed()).toEqual(['Does it break?Slide 2, An AI that knows your work. Not sent yet'])
  })
  it('that was kept as one nobody is sent is not sent later, when the page takes comments', async () => {
    await open('#end', { comments: 'off', canSend: false })
    await asks('Only for me?')
    await leave()
    await open('#end')
    await asks('For Dana?')
    expect((await comments()).map((c) => c.body)).toEqual(['For Dana?'])
    expect(listed()).toEqual(['Only for me?Slide 3, The end. Kept on this device', 'For Dana?Slide 3, The end. Sent'])
    expect($('[data-deck-asked]').textContent).not.toMatch(/Try again|Not sent yet/)
  })
  it('carries a name only from somebody the page does not know, and waits for one where it must', async () => {
    jar = ''
    await open()
    await ask()
    expect(box().querySelector('input')).toBeNull()
    await leave()
    await open('#what', { known: false, requireName: true })
    await ask()
    type('Does it break?')
    await sendIt()
    expect(says()).toBe('Add your first name first.')
    expect(field().value).toBe('Does it break?')
    type('Ben', box().querySelector('input')!)
    await sendIt()
    expect((await comments())[0].by).toBe('Ben')
  })
  it('is still sent and shown where this browser stores nothing', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('no') }, removeItem: () => { throw new Error('no') } })
    offline = true
    await open('#end')
    await ask()
    type('Does it break?')
    await sendIt()
    expect(says()).toContain('Kept until you close this page.')
    offline = false
    act(() => { window.dispatchEvent(new Event('online')) })
    await settle(20)
    expect(await comments()).toHaveLength(1)
    expect(listed()).toEqual(['Does it break?Slide 3, The end. Sent'])
  })
  it('shows in the presenter\'s notes, in the other window', async () => {
    await open('#what/knows')
    const notes = document.body.appendChild(document.createElement('div'))
    const other = createRoot(notes)
    await act(async () => other.render(<DeckNotes pageId={page.id} places={places} />))
    await asks('Which calls?')
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: KEY })) })
    expect($('[data-notes-questions] li').textContent).toBe('Which calls?Slide 2, An AI that knows your work, “knows your work”')
    await act(async () => other.unmount())
  })
})

describe('words that are not sent yet', () => {
  it('stay when the box is closed, the slide is left, and the page is loaded again', async () => {
    await open()
    await ask()
    type('Does it')
    await close()
    await click($('#next'))
    await ask()
    expect(field().value).toBe('Does it')
    expect($('[data-ask-about]').textContent).toBe('Slide 2, An AI that knows your work')
    await leave()
    await open('#end')
    await ask()
    expect(field().value).toBe('Does it')
    await click(button('Ask about slide 3 instead'))
    expect($('[data-ask-about]').textContent).toBe('Slide 3, The end')
    expect(field().value).toBe('Does it')
    type('')
    expect(localStorage.getItem(DRAFT)).toBeNull()
    expect(left).toEqual([])
  })
  it('are taken from another tab once they were sent there', async () => {
    await open()
    await ask()
    type('Does it break?')
    localStorage.removeItem(DRAFT)
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: DRAFT })) })
    expect(field().value).toBe('')
  })
  it('are never cut: too many stay, and the box says the most', async () => {
    await open()
    await ask()
    type('a'.repeat(MOST_CHARS + 12))
    expect(says()).toBe(`This is 12 characters too long. The most is ${MOST_CHARS}.`)
    await sendIt()
    expect(kept()).toEqual([])
    expect(field().value).toHaveLength(MOST_CHARS + 12)
    type('é'.repeat(MOST_CHARS))
    await sendIt()
    expect(await comments()).toHaveLength(1)
  })
})

describe('the list on the last slide', () => {
  const old = (n: number, over: Partial<Question> = {}): Question => ({ id: `q${n}`, at: '2026-12-01T00:00:00Z', place: 'what', slide: 2, title: 'An AI that knows your work', text: `Question ${n}`, sent: true, version: 3, ...over })
  const keep = (all: unknown) => localStorage.setItem(KEY, JSON.stringify(all))
  it('is not there until something is asked, and then has all, oldest first, after a reload too', async () => {
    await open('#end')
    expect($('[data-deck-asked]')).toBeNull()
    await asks('One?')
    await asks('Two?')
    await leave()
    await open('#end')
    expect(listed()).toEqual(['One?Slide 3, The end. Sent', 'Two?Slide 3, The end. Sent'])
  })
  it('copies them all with their slides', async () => {
    const written = vi.fn(async () => {})
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: written } }))
    keep([old(1), old(2, { place: 'what/knows', claim: 'knows your work' })])
    await open('#end')
    await click(button('Copy'))
    expect(written).toHaveBeenCalledWith('Slide 2, An AI that knows your work\nQuestion 1\n\nSlide 2, An AI that knows your work\n“knows your work”\nQuestion 2')
    expect($('[data-deck-asked] [role=status]').textContent).toBe('Copied')
  })
  it('shows them to be selected where the browser does not let it copy, and the page does not stop that copy', async () => {
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: async () => { throw new Error('no') } } }))
    keep([old(1)])
    await open('#end')
    await click(button('Copy'))
    const words = $<HTMLTextAreaElement>('[data-deck-asked] textarea')
    expect(words.value).toBe('Slide 2, An AI that knows your work\nQuestion 1')
    expect(document.activeElement).toBe(words)
    expect([words.selectionStart, words.selectionEnd]).toEqual([0, words.value.length])
    const heard = vi.fn()
    document.addEventListener('copy', heard)
    words.dispatchEvent(new Event('copy', { bubbles: true }))
    document.removeEventListener('copy', heard)
    expect(heard).not.toHaveBeenCalled()
  })
  it('shows one whose slide is gone with the title it had, and one that moved with its new number', async () => {
    keep([old(1, { place: 'price', slide: 5, title: 'What it costs' }), old(2)])
    const md = markdown.replace('## An AI', '## New {#new}\n\nWords.\n\n## An AI')
    await open('#end', {}, { places: outlineOf(placesOf(md, page)), md })
    expect(listed()).toEqual(['Question 1What it costs. Sent', 'Question 2Slide 3, An AI that knows your work. Sent'])
  })
  it('never has the questions of another deck, nor what is no question', async () => {
    localStorage.setItem('artifact_questions:other234', JSON.stringify([old(1)]))
    keep([null, 7, { text: 'No place' }, old(2)])
    await open('#end')
    expect(listed()).toEqual(['Question 2Slide 2, An AI that knows your work. Sent'])
  })
  it('takes one off in two presses', async () => {
    keep([old(1), old(2)])
    await open('#end')
    await click(button('Remove: Question 1'))
    expect(kept()).toHaveLength(2)
    await click(button('Remove from this device?'))
    expect(kept().map((q) => q.id)).toEqual(['q2'])
  })
  it('keeps a set number, says so, and never lets one go that was not sent', async () => {
    keep([old(0, { sent: false }), ...Array.from({ length: MOST_KEPT - 1 }, (_, i) => old(i + 1))])
    offline = true
    await open('#end')
    expect($('[data-deck-asked]').textContent).toContain(`This device keeps ${MOST_KEPT} questions.`)
    await asks('One more?')
    expect(kept()).toHaveLength(MOST_KEPT)
    expect(kept()[0].id).toBe('q0')
    expect(kept().some((q) => q.id === 'q1')).toBe(false)
    act(() => { keep(kept().map((q) => ({ ...q, sent: false }))); window.dispatchEvent(new StorageEvent('storage', { key: KEY })) })
    await ask()
    type('And one more?')
    await sendIt()
    expect(says()).toContain(`This device keeps ${MOST_KEPT} questions. Remove one on the last slide first.`)
    expect(field().value).toBe('And one more?')
  })
})
