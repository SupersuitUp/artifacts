// A deck as a host serves it: one slide for each place, an ordinary page when asked or when decks are off.
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) },
}))
import { renderToStaticMarkup } from 'react-dom/server'
import { createArtifactRoutes, type ArtifactRoutesConfig } from './artifacts.js'
import { memoryArtifactStore, testConfig } from './test-config.js'
import { placesOf } from '../artifacts/deck.js'
import { memoryRecipientsStore } from '../artifacts/recipients-store.js'
import { ridSig } from '../artifacts/recipients.js'
import type { ArtifactRecord } from '../artifacts/store.js'

const ID = 'dckc2345'
const markdown = [
  'Words on the cover. <!-- say this slowly -->', '',
  '## What it is {#what}', '*So, what is it?*', '', 'It [works][^how] for Ana.', '',
  '## The end', '',
  '[^how]:', '    <!-- source: the handbook, page 4 -->', '    <!-- ask: does it break -->', '    ### How', '', '    So.', '',
].join('\n')
const rec: Partial<ArtifactRecord> = { id: ID, title: 'A deck', summary: 'Three slides.', format: 'deck', markdown }

type Query = Record<string, string>
const serve = async (over: Partial<ArtifactRecord> = {}, query: Query = {}, config: Partial<ArtifactRoutesConfig> = {}) => {
  const store = memoryArtifactStore([{ ...rec, ...over }])
  const routes = createArtifactRoutes(testConfig({ store, decks: true, ...config }))
  return renderToStaticMarkup(await routes.Page({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve(query) }))
}
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')
const words = (html: string) => { const d = parse(html); d.querySelectorAll('script,style').forEach((n) => n.remove()); return d.body.textContent! }

describe('a deck on a host that shows decks', () => {
  it('is served as slides, one for each place, with nothing only the writer should see', async () => {
    const html = await serve()
    const d = parse(html)
    expect(d.querySelector('[data-deck]')!.getAttribute('data-deck')).toBe(ID)
    expect([...d.querySelectorAll('section.s')].map((s) => s.id)).toEqual(placesOf(markdown, { title: 'A deck' }).map((p) => p.id))
    expect(words(html)).not.toMatch(/\[|\{#/)
    expect(html).not.toMatch(/say this slowly|handbook|does it break/)
    expect(d.querySelector('[data-artifact-toc]')).toBeNull()
  })
  it('with the setting off is an ordinary page', async () => {
    const html = await serve({}, {}, { decks: undefined })
    expect(html).not.toMatch(/data-deck|class="s"/)
    expect(html).toContain('What it is')
  })
  it('is an ordinary page at ?view=page, with a way back to the slides', async () => {
    const html = await serve({}, { view: 'page' })
    const d = parse(html)
    expect(html).not.toMatch(/data-deck=|class="s"/)
    const back = [...d.querySelectorAll('a')].find((a) => a.textContent === 'Show as slides')!
    expect(back.getAttribute('href')).toBe(`/${ID}`)
    expect(d.querySelector('[data-claim-back]')).toBeTruthy()
    d.querySelector('[data-as-slides]')!.remove()
    expect(d.body.innerHTML).toBe(parse(await serve({ format: undefined })).body.innerHTML)
  })
  it('keeps the reader\'s own link on the way back', async () => {
    const d = parse(await serve({}, { view: 'page', r: 'abc.def', other: 'x' }))
    expect(d.querySelector('[data-as-slides] a')!.getAttribute('href')).toBe(`/${ID}?r=abc.def`)
  })
  it('an ordinary page has no way to slides', async () => {
    expect(await serve({ format: undefined }, { view: 'page' })).toBe(await serve({ format: undefined }))
  })
  it('has no audio player, though it was read aloud when it was a page', async () => {
    const read = { narration: 'https://example.com/a.mp3', timings: 'https://example.com/a.json' }
    const get = vi.fn(async () => new Response(JSON.stringify({ words: [{ w: 'Words', s: 0, e: 1 }] })))
    vi.stubGlobal('fetch', get)
    try {
      expect(await serve(read)).not.toContain('a.mp3')
      expect(get).not.toHaveBeenCalled()
      expect(await serve(read, { view: 'page' })).toContain('a.mp3')
    } finally { vi.unstubAllGlobals() }
  })
  it('has no comments over it, and its ordinary page does', async () => {
    const talk: Partial<ArtifactRecord> = { comments: 'shared' as never, state: { writers: 'anyone', visibility: 'shared', slots: { comments: { shape: 'many' } } } as never }
    const state = { state: {} as never }
    expect(await serve(talk, {}, state)).not.toContain('data-comment-layer')
    expect(await serve(talk, { view: 'page' }, state)).toContain('data-comment-layer')
  })
  it('keeps the line written for one reader, on the first slide', async () => {
    const recipients = memoryRecipientsStore()
    const [ana] = await recipients.add(ID, [{ label: 'Ana', note: 'Start with the second slide.' }])
    const secret = 's'.repeat(40)
    const html = await serve({ links: 'per-reader' }, { r: `${ana.rid}.${ridSig(secret, ID, ana.rid)}` }, { recipients, recipientSecret: () => secret, readHeader: async () => 'a browser' })
    expect(parse(html).querySelector('#cover [data-for-reader]')!.textContent).toBe('For Ana: Start with the second slide.')
  })
  it('a past version of it is an ordinary page', async () => {
    const store = { ...memoryArtifactStore([{ ...rec, version: 2 }]), version: async () => ({ version: 1, at: '2026-10-11T00:00:00.000Z', markdown }) }
    const routes = createArtifactRoutes(testConfig({ store, decks: true, history: 'everyone' }))
    const html = renderToStaticMarkup(await routes.VersionPage({ params: Promise.resolve({ id: ID, n: '1' }) }))
    expect(html).toContain('data-version-banner')
    expect(html).not.toMatch(/data-deck|class="s"/)
  })
})
