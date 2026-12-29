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
import { memoryRecipientsStore, type RecipientsStore } from '../artifacts/recipients-store.js'
import { ridCookieName, ridSig } from '../artifacts/recipients.js'
import { askerOf } from '../routes/per-reader.js'
import { createStateRoutes } from '../routes/state-routes.js'
import { memoryArtifactStore } from '../routes/test-config.js'
import { DeckBar } from './deck-bar.js'
import { DeckNotes } from './deck-notes.js'
import type { DeckAsk } from './deck-questions.js'
import { MOST_CHARS, MOST_KEPT, questionBook, questionsIn, type Question } from './question-book.js'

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
const uidOf = (name: string) => ({ Ana: 'u1', Ben: 'u2' })[name]!
const signedIn = (name: string) => `${GRANT_COOKIE}=${mintGrant('rs', { uid: uidOf(name), email: `${name.toLowerCase()}@example.com`, name, member: false })}`
const account = (name: string): DeckAsk['who'] => ({ name: askerOf(page.id, { uid: uidOf(name) }), is: 'account' })
const NOBODY: DeckAsk['who'] = { name: '', is: 'unsigned' }
const ASK: DeckAsk = { who: account('Ana'), ownerName: 'Dana', version: 3, comments: 'anyone', canSend: true, known: true, requireName: false, own: false, everyoneSees: false, signIn: 'https://accounts.example.com/sign-in?to=x', closesAt: null }

// ---- the page's own route, and what can go wrong on the way to it ----
let state: ReturnType<typeof createMemoryStateStore>
let routes: ReturnType<typeof createStateRoutes>
let jar: string
/** Each request that left, and what was kept in this browser as it did. */
let left: { method: string; kept: Question[] }[]
/** What becomes of the next requests, in order. `lost`: it arrives, and its answer does not. */
let fate: ('offline' | 'lost' | 'broken')[]
let offline: boolean
const SECRET = 's'.repeat(40)
const serve = (comments: CommentsMode, recipients?: RecipientsStore) => {
  const merged = mergeCommentsState(undefined, comments, 'owner') as { state?: never }
  routes = createStateRoutes({
    store: memoryArtifactStore([{ id: page.id, comments, state: merged.state, ...(recipients ? { links: 'per-reader' } : {}) }]), state, recipients, recipientSecret: () => SECRET, readerSecret: () => 'rs', publishKey: () => 'k',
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
const questionsOf = (raw: string | null) => questionsIn(raw).map((q) => [q.text, q.sent])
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
/** After the step back that a closed box takes, which would land in the next deck. */
const leave = async () => { await settle(30); await act(async () => root?.unmount()); root = null; document.body.innerHTML = '' }

/** What this browser keeps, over a reload too. */
const disk = new Map<string, string>()
/** What this tab keeps, over a sign-in too. */
const tab = new Map<string, string>()
const storing = (all: Map<string, string>) => ({ getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => { all.set(k, String(v)) }, removeItem: (k: string) => { all.delete(k) } })

beforeEach(() => {
  disk.clear()
  tab.clear()
  vi.stubGlobal('localStorage', storing(disk))
  vi.stubGlobal('sessionStorage', storing(tab))
  state = createMemoryStateStore()
  jar = signedIn('Ana')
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
    expect((await comments())[0].anchor).toEqual({ kind: 'text', quote: 'knows your work', prefix: '', suffix: '', heading: 'what' })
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
    ['readers who are signed in', { comments: 'signed-in', canSend: false, known: false }, 'It goes to Dana if you sign in now, from this tab. Until then it is kept on this device.'],
    ['nobody any more', { closesAt: '2020-01-01T00:00:00Z' }, 'Feedback on this draft is closed. Your question is kept on this device, and you can copy it from the last slide.'],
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
    expect(await comments()).toEqual([{ anchor: { kind: 'text', quote: 'An AI that knows your work', prefix: '', suffix: '', heading: 'what' }, body: 'Does it break?', version: 3 }])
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
  /** Ana's question arrived and its answer did not. Then the page refuses another try of it. */
  const refusedLater = async (now: string, says: string) => {
    fate = ['lost']
    await open('#what', { comments: 'signed-in' })
    await asks('Does it break?')
    jar = now
    act(() => { window.dispatchEvent(new Event('online')) })
    await settle(20)
    expect($('[data-deck-asked]').textContent).toContain(says)
    expect(kept()[0]).toMatchObject({ sent: false, tried: true })
    await leave()
  }
  const oneOfAnas = async () => {
    jar = signedIn('Ana')
    await open('#end', { comments: 'signed-in' })
    await settle(20)
    expect(listed()).toEqual(['Does it break?Slide 2, An AI that knows your work. Sent'])
    expect(await comments()).toHaveLength(1)
  }
  it('that arrived, and was refused later because somebody else came into this browser, is not sent again', async () => {
    await refusedLater(signedIn('Ben'), 'Load this page again to send it.')
    await oneOfAnas()
  })
  it('that arrived, and was refused later because the sign-in ended, says so, and is not sent again', async () => {
    serve('signed-in')
    await refusedLater('', 'Kept on this device. Sign in to send it. Sign in')
    await oneOfAnas()
  })
  it('that did not arrive, and was refused later, is sent once', async () => {
    offline = true
    await open('#what', { comments: 'signed-in' })
    await asks('Does it break?')
    offline = false
    jar = signedIn('Ben')
    act(() => { window.dispatchEvent(new Event('online')) })
    await settle(20)
    expect(await comments()).toHaveLength(0)
    await leave()
    await oneOfAnas()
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
    const [one, two] = [questionBook(page.id, { who: ASK.who }), questionBook(page.id, { who: ASK.who })]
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
    jar = ''
    await open('#what', { who: NOBODY, comments: 'signed-in', canSend: false, known: false })
    await ask()
    type('Does it break?')
    await sendIt()
    expect(kept()[0]).toMatchObject({ text: 'Does it break?', sent: false })
    expect(says()).toBe('Kept on this device. Sign in now, from this tab, to send it. Sign in')
    expect(new URL($<HTMLAnchorElement>('[data-ask-send] a').href).searchParams.get('to')).toBe(location.href)
    expect(await comments()).toHaveLength(0)
    await leave()
    jar = signedIn('Ana')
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
    await open('#what', { who: NOBODY, known: false, requireName: true })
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
    expect(disk.has(DRAFT)).toBe(false)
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

describe('whose a question is', () => {
  const PLACE = { place: 'what', slide: 2, title: 'An AI that knows your work' }
  const NEEDS: Partial<DeckAsk> = { who: NOBODY, comments: 'signed-in', canSend: false, known: false }
  const nothingOfAnas = async () => {
    expect($('[data-deck-asked]')).toBeNull()
    await ask()
    expect(field().value).toBe('')
    expect($('[data-ask-about]').textContent).toBe('Slide 3, The end')
    await close()
  }
  it('one account\'s question and draft wait for that account, whoever opens the deck in between', async () => {
    offline = true
    await open()
    await asks('Does it break?')
    await ask()
    type('And if')
    await leave()
    offline = false
    left = []
    jar = signedIn('Ben')
    await open('#end', { who: account('Ben') })
    await nothingOfAnas()
    expect(left).toEqual([])
    await asks('From Ben?')
    expect(listed()).toEqual(['From Ben?Slide 3, The end. Sent'])
    await leave()
    jar = signedIn('Ana')
    await open('#end')
    expect(listed()).toEqual(['Does it break?Slide 2, An AI that knows your work. Sent'])
    await ask()
    expect(field().value).toBe('And if')
    expect((await state.entries(page.id)).map((e) => [e.writer.name, (e.value as CommentValue).body])).toEqual([['Ben', 'From Ben?'], ['Ana', 'Does it break?']])
  })
  it('one link\'s question waits for that link, and neither the link nor an email is in the browser', async () => {
    const recipients = memoryRecipientsStore()
    const [ana, ben] = await recipients.add(page.id, [{ label: 'Ana' }, { label: 'Ben' }])
    const by = (r: { rid: string }) => { jar = `${ridCookieName(page.id)}=${r.rid}.${ridSig(SECRET, page.id, r.rid)}`; return { who: { name: askerOf(page.id, { rid: r.rid }), is: 'link' as const } } }
    serve('anyone', recipients)
    offline = true
    await open('#what', by(ana))
    await asks('Does it break?')
    await ask()
    type('And if')
    await leave()
    const stored = JSON.stringify([...disk, ...tab])
    for (const secret of [ana.rid, ridSig(SECRET, page.id, ana.rid), '@']) expect(stored).not.toContain(secret)
    offline = false
    await open('#end', by(ben))
    await nothingOfAnas()
    expect(await comments()).toEqual([])
    await leave()
    await open('#end', by(ana))
    expect(listed()).toHaveLength(1)
    expect((await state.entries(page.id)).map((e) => e.writer.name)).toEqual(['Ana'])
  })
  it('is refused by the page when somebody else came into this browser since the deck was opened', async () => {
    await open()
    jar = signedIn('Ben')
    await ask()
    type('Does it break?')
    await sendIt()
    expect(await comments()).toEqual([])
    expect(says()).toContain('Kept on this device. Load this page again to send it.')
    await leave()
    jar = signedIn('Ana')
    await open()
    expect(await comments()).toHaveLength(1)
  })
  it('written before a sign-in goes with the draft to whom signs in on that visit, and to nobody who comes later', async () => {
    serve('signed-in')
    const before = async () => {
      jar = ''
      await open('#what', NEEDS)
      await asks('Does it break?')
      await ask()
      type('And if')
      await leave()
      jar = signedIn('Ben')
    }
    const signIn = () => open('#end', { who: account('Ben'), comments: 'signed-in' })
    await before()
    tab.clear()
    await signIn()
    await nothingOfAnas()
    expect(await comments()).toEqual([])
    await leave()
    disk.clear()
    await before()
    await signIn()
    expect(listed()).toEqual(['Does it break?Slide 2, An AI that knows your work. Sent'])
    await ask()
    expect(field().value).toBe('And if')
  })
  const WAITS = 'A question written here was not sent, because its writer is not signed in. If it is yours, sign in or ask it again.'
  /** All that the box and the last slide say to who opens the deck now. */
  const told = async () => {
    await open('#end', NEEDS)
    const slide = $('[data-deck-asked]')?.textContent ?? null
    await ask()
    const inBox = $('[data-ask-other]')?.textContent ?? null
    expect(field().value).toBe('')
    const all = document.body.innerHTML
    await leave()
    return { slide, inBox, all }
  }
  it('written before a sign-in that never came, or after one that ended, says one line to who is not signed in, and nothing of whose or what', async () => {
    serve('signed-in')
    const written: [string, Partial<DeckAsk>][] = [['', NEEDS], [signedIn('Ana'), { comments: 'signed-in' }]]
    const said = []
    for (const [who, over] of written) {
      disk.clear()
      jar = who
      offline = true
      await open('#what', over)
      await asks('Does it break?')
      await leave()
      tab.clear()
      offline = false
      jar = ''
      const { slide, inBox, all } = await told()
      expect(all).not.toContain('Does it break?')
      for (const name of ['Ana', kept()[0].whose!]) expect(all).not.toContain(name)
      said.push([slide, inBox])
    }
    // The same for both, so that nobody learns which of them it was.
    expect(said).toEqual([[`${WAITS} Sign in`, WAITS], [`${WAITS} Sign in`, WAITS]])
    expect(await comments()).toEqual([])
    // Nor does somebody who is signed in, or who has a link of their own.
    for (const who of [account('Ben'), { name: askerOf(page.id, { rid: 'other' }), is: 'link' as const }]) {
      await open('#end', { who, comments: 'signed-in' })
      expect($('[data-deck-asked]')).toBeNull()
      await ask()
      expect($('[data-ask-other]')).toBeNull()
      await leave()
    }
  })
  it('that line is not there for one with a link of its writer\'s own, one that was sent, or where a sign-in would not send it', async () => {
    const q = { at: '', ...PLACE, text: 'Why?', version: 3, id: 'a', whose: account('Ana').name }
    for (const [one, over] of [[{ ...q, sent: false }, NEEDS], [{ ...q, sent: true, signs: true }, NEEDS], [{ ...q, sent: false, signs: true }, { ...NEEDS, comments: 'off' }], [{ ...q, sent: false, signs: true }, { ...NEEDS, closesAt: '2020-01-01T00:00:00Z' }]] as [object, Partial<DeckAsk>][]) {
      localStorage.setItem(KEY, JSON.stringify([one]))
      await open('#end', over)
      expect($('[data-deck-asked]')).toBeNull()
      await leave()
    }
  })
  it('a tab that was left for half an hour is another visit', async () => {
    serve('signed-in')
    jar = ''
    await open('#what', NEEDS)
    await asks('Does it break?')
    await leave()
    const later = Date.now() + 31 * 60_000
    vi.spyOn(Date, 'now').mockImplementation(() => later)
    jar = signedIn('Ben')
    await open('#end', { who: account('Ben'), comments: 'signed-in' })
    expect($('[data-deck-asked]')).toBeNull()
    expect(kept()).toHaveLength(1)
  })
  it('a draft from before the sign-in does not take the place of one this account had', () => {
    const mine = questionBook(page.id, { who: account('Ana') })
    mine.write({ ...PLACE, text: 'The old one' })
    questionBook(page.id, { who: NOBODY, signsInFirst: true }).write({ ...PLACE, place: 'end', text: 'The new one' })
    const now = questionBook(page.id, { who: account('Ana') })
    now.signedIn()
    expect(now.draftOf(now.draft())).toMatchObject({ place: 'end', text: 'The old one\n\nThe new one' })
  })
  it('on a page that takes comments from anybody, somebody not signed in finds their own after a reload', async () => {
    jar = ''
    offline = true
    await open('#what', { who: NOBODY, known: false })
    await asks('Does it break?')
    await leave()
    tab.clear()
    offline = false
    await open('#end', { who: NOBODY, known: false })
    expect(listed()).toEqual(['Does it break?Slide 2, An AI that knows your work. Sent'])
  })
  it('with nobody\'s name on it is not sent or shown to a reader, stays, and is in the presenter\'s notes with all the others', async () => {
    const q = { at: '', ...PLACE, sent: false, version: 3 }
    const all = [{ ...q, id: 'a', text: 'Whose?' }, { ...q, id: 'b', text: 'From Ben?', whose: account('Ben').name }]
    localStorage.setItem(KEY, JSON.stringify(all))
    for (const who of [ASK.who, NOBODY]) {
      await open('#end', { who })
      expect($('[data-deck-asked]')).toBeNull()
      await leave()
    }
    expect(left).toEqual([])
    expect(kept()).toEqual(all)
    root = createRoot(document.body.appendChild(document.createElement('div')))
    await act(async () => root!.render(<DeckNotes pageId={page.id} places={places} />))
    expect([...document.querySelectorAll('[data-notes-questions] li')].map((li) => li.firstChild!.textContent)).toEqual(['Whose?', 'From Ben?'])
  })
  it('the number that is kept is each reader\'s own', () => {
    const [ana, ben] = ['Ana', 'Ben'].map((n) => questionBook(page.id, { who: account(n) }))
    const fill = (b: typeof ana) => { b.write({ ...PLACE, text: 'Why?' }); return b.keep(3) }
    for (let i = 0; i < MOST_KEPT; i++) expect(fill(ana)).not.toBeNull()
    expect(fill(ana)).toBeNull()
    expect(fill(ben)).not.toBeNull()
    expect(kept()).toHaveLength(MOST_KEPT + 1)
  })
})

describe('what the page would refuse, and a browser that stores little', () => {
  const full = (refuses: (key: string) => boolean) => vi.stubGlobal('localStorage', { ...storing(disk), setItem: (k: string, v: string) => { if (refuses(k)) throw new DOMException('full', 'QuotaExceededError'); disk.set(k, v) } })
  it('nothing leaves while the box says that it waits for a sign-in, though the page would take it', async () => {
    await open('#what', { canSend: false })
    await asks('Private?')
    act(() => { window.dispatchEvent(new Event('online')) })
    await settle(20)
    expect(left).toEqual([])
    expect(says()).toContain('Kept on this device. Sign in to send it.')
  })
  it('a question that waits does not leave once feedback is closed', async () => {
    offline = true
    await open()
    await asks('Too late?')
    await leave()
    offline = false
    left = []
    await open('#end', { closesAt: '2020-01-01T00:00:00Z' })
    expect(left).toEqual([])
    expect($('[data-deck-asked]').textContent).toContain('Feedback on this draft is closed, so it was not sent.')
  })
  it('a full browser does not send the same question at each open', async () => {
    offline = true
    await open()
    await asks('Does it break?')
    await leave()
    disk.set(KEY, JSON.stringify(kept().map((q) => ({ ...q, tried: undefined }))))
    offline = false
    full(() => true)
    for (let i = 0; i < 3; i++) { await open('#end'); await settle(20); expect(await comments()).toHaveLength(1); await leave() }
  })
  it('the words stay on the disk when the question does not fit there, and go once it was sent', async () => {
    offline = true
    await open()
    await ask()
    type('Long words')
    full((k) => k === KEY)
    await sendIt()
    expect(field().value).toBe('')
    expect(says()).toContain('Kept until you close this page.')
    expect(disk.get(DRAFT)).toContain('Long words')
    offline = false
    act(() => { window.dispatchEvent(new Event('online')) })
    await settle(20)
    expect(await comments()).toHaveLength(1)
    expect(disk.has(DRAFT)).toBe(false)
  })
  it('a tab that held its list while the disk was full takes nothing from the other tabs once there is room', () => {
    const PLACE = { place: 'what', slide: 2, title: 'An AI that knows your work' }
    const tabs = [questionBook(page.id, { who: account('Ana') }), questionBook(page.id, { who: account('Ben') })]
    const asksIn = (b: (typeof tabs)[0], text: string) => { b.write({ ...PLACE, text }); return b.keep(3)! }
    const [one, two] = tabs
    const old = asksIn(two, 'An old one')
    const gone = asksIn(one, 'One that goes')
    const off = asksIn(one, 'Taken off in the full tab')
    full((k) => k === KEY)
    asksIn(one, 'Held')
    one.sign(gone, 'Ana')
    one.remove(off)
    expect(one.stays()).toBe(false)
    expect(one.mine(one.kept()).map((q) => q.text)).toEqual(['One that goes', 'Held'])
    vi.stubGlobal('localStorage', storing(disk))
    asksIn(two, 'From the other tab')
    two.remove(gone)
    two.write({ ...PLACE, text: 'Half a thought' })
    // Another tab of it sent one meanwhile, and the full tab sees that too.
    localStorage.setItem(KEY, JSON.stringify(kept().map((q) => (q.id === old ? { ...q, sent: true } : q))))
    expect(questionsOf(one.kept())).toEqual([['An old one', true], ['From the other tab', false], ['Held', false]])
    asksIn(one, 'With room again')
    expect(one.stays()).toBe(true)
    expect(questionsOf(JSON.stringify(kept()))).toEqual([['An old one', true], ['From the other tab', false], ['Held', false], ['With room again', false]])
    expect(two.draftOf(two.draft())?.text).toBe('Half a thought')
  })
  it('a question that another tab sent is not sent again by one that held it as waiting', async () => {
    offline = true
    await open()
    await asks('Does it break?')
    full((k) => k === KEY)
    const id = kept()[0].id
    const held = questionBook(page.id, { who: ASK.who })
    held.sign(id, 'Ana')
    vi.stubGlobal('localStorage', storing(disk))
    offline = false
    await questionBook(page.id, { who: ASK.who }).send()
    expect(await comments()).toHaveLength(1)
    left = []
    await held.send()
    expect(left).toEqual([])
  })
  it('the box does not say "on this device" where nothing is stored', async () => {
    full(() => true)
    for (const over of [{ comments: 'off', canSend: false }, { canSend: false, known: false, who: NOBODY }, { closesAt: '2020-01-01T00:00:00Z' }] as Partial<DeckAsk>[]) {
      await open('#end', over)
      await ask()
      expect($('[data-ask-who]').textContent).toContain('kept until you close this page')
      type('Why?')
      await sendIt()
      await close()
      expect(document.body.textContent).not.toMatch(/on this device/i)
      await leave()
    }
  })
  it('says who reads it beside the button too, for a short phone', async () => {
    await open('#what', { everyoneSees: true, canSend: false, known: false, who: NOBODY })
    await ask()
    expect($('[data-ask-send] [data-ask-short]').textContent).toBe('Goes to Dana if you sign in now, from this tab. Everyone who can open this deck can read it.')
  })
})

describe('the name on a question', () => {
  const OPEN: Partial<DeckAsk> = { who: NOBODY, known: false }
  const named = () => box().querySelector('input')!
  beforeEach(() => { jar = '' })
  it('is the one it was asked with: none stays none, whoever gives a name later', async () => {
    offline = true
    await open('#what', OPEN)
    await asks('From nobody')
    offline = false
    await ask()
    type('Ben', named())
    type('From Ben')
    await sendIt()
    expect((await comments()).map((c) => [c.by, c.body])).toEqual([[undefined, 'From nobody'], ['Ben', 'From Ben']])
  })
  it('is asked for on that question, where the page needs one and it has none', async () => {
    offline = true
    await open('#what', OPEN)
    await asks('From nobody')
    await leave()
    offline = false
    left = []
    await open('#end', { ...OPEN, requireName: true })
    expect(left).toEqual([])
    const field = $<HTMLInputElement>('[data-deck-asked] li input')
    type('Ana', field)
    await click(button('Send it', $('[data-deck-asked]')))
    await settle(20)
    expect((await comments()).map((c) => [c.by, c.body])).toEqual([['Ana', 'From nobody']])
    expect($('[data-deck-asked] li input')).toBeNull()
  })
  it('is not needed from somebody the page knows', async () => {
    jar = signedIn('Ana')
    await open('#what', { requireName: true })
    await asks('Mine?')
    expect(await comments()).toHaveLength(1)
  })
  it('is kept for the next time when the question is, not at each key', async () => {
    await open('#what', OPEN)
    await ask()
    type('Be', named())
    type('Why?')
    expect([...disk.values()].join()).not.toContain('Be')
    type('Ben', named())
    await sendIt()
    await leave()
    await open('#what', OPEN)
    await ask()
    expect(named().value).toBe('Ben')
  })
})

describe('the back button', () => {
  const back = async () => { act(() => { history.back() }); await settle(60) }
  const claim = () => $('[data-claim-page][data-open]')
  it('closes the box and nothing under it, then the claim', async () => {
    await open('#what')
    await click($('#what a.artifact-claim'))
    await ask()
    type('And if')
    await back()
    expect(box().open).toBe(false)
    expect(claim()).not.toBeNull()
    expect(location.hash).toBe('#what/knows')
    await ask()
    expect(field().value).toBe('And if')
    await back()
    await back()
    expect(claim()).toBeNull()
    expect(location.hash).toBe('#what')
    expect($('section.s.on').id).toBe('what')
  })
  it('closes the claim at once after the box was closed by hand', async () => {
    await open('#what')
    await click($('#what a.artifact-claim'))
    await ask()
    await close()
    await settle(60)
    expect(location.hash).toBe('#what/knows')
    await back()
    expect(claim()).toBeNull()
    expect(location.hash).toBe('#what')
  })
  it('on a slide it leaves the slide where it is', async () => {
    await open('#end')
    await ask()
    await back()
    expect(box().open).toBe(false)
    expect(location.hash).toBe('#end')
    expect($('section.s.on').id).toBe('end')
  })
})

describe('the list on the last slide', () => {
  const old = (n: number, over: Partial<Question> = {}): Question => ({ id: `q${n}`, at: '2026-12-01T00:00:00Z', place: 'what', slide: 2, title: 'An AI that knows your work', text: `Question ${n}`, sent: true, version: 3, whose: ASK.who.name, ...over })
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
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove: Question 2')
    await click(button('Remove: Question 2'))
    await click(button('Remove from this device?'))
    expect(document.activeElement).toBe($('[data-deck-ask]'))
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
