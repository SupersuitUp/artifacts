// A film's captions on every kind of page that can hold one, read by the server, and what a deck hands
// its player for a private film.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') }, redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) } }))
const bar = vi.hoisted(() => ({ link: undefined as unknown }))
vi.mock('../reader/deck-bar.js', () => ({ DeckBar: ({ link }: { link?: unknown }) => { bar.link = link; return null } }))
import { renderToStaticMarkup } from 'react-dom/server'
import { createArtifactRoutes, type ArtifactRoutesConfig } from './artifacts.js'
import { memoryArtifactStore, testConfig } from './test-config.js'
import { memoryRecipientsStore } from '../artifacts/recipients-store.js'
import { ridSig } from '../artifacts/recipients.js'
import type { ArtifactRecord } from '../artifacts/store.js'

const S = 's'.repeat(40), ID = 'abcd2345'
const TEXT = 'WEBVTT\n\n00:00.000 --> 00:02.000\nHello\n'
const open = '![sound: A film](https://cdn.example.com/film.mp4 "captions: https://cdn.example.com/film.vtt")'
const shut = '![sound: A film](private:film.0123abcd.mp4 "captions: private:film.0123abcd.vtt")'
let get: ReturnType<typeof vi.fn>
beforeEach(() => { bar.link = undefined; get = vi.fn(async (_url: string) => new Response(TEXT)); vi.stubGlobal('fetch', get) })
afterEach(() => vi.unstubAllGlobals())

const captions = (html: string) => new DOMParser().parseFromString(html, 'text/html').querySelector('video')?.getAttribute('data-captions')
const serve = async (page: Partial<ArtifactRecord>, query: Record<string, string> = {}, config: Partial<ArtifactRoutesConfig> = {}) => {
  const routes = createArtifactRoutes(testConfig({ store: memoryArtifactStore([{ id: ID, ...page }]), decks: true, recipientSecret: () => S, ...config }))
  return renderToStaticMarkup(await routes.Page({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve(query) }))
}
const reader = async () => {
  const recipients = memoryRecipientsStore()
  const [ana] = await recipients.add(ID, [{ label: 'Ana' }])
  return { recipients, rid: ana.rid, sig: ridSig(S, ID, ana.rid), query: { r: `${ana.rid}.${ridSig(S, ID, ana.rid)}` } }
}
const assets = { put: async () => '', privateUrl: async (_id: string, s: string) => `https://signed.example.com/${s}?sig=1&x=2` } as never

describe('the captions of a film', () => {
  it.each<[string, Partial<ArtifactRecord>]>([['a document', {}], ['a deck', { format: 'deck' }]])('are on %s', async (_name, page) => {
    expect(captions(await serve({ markdown: open, ...page }))).toBe(TEXT)
    expect(bar.link).toBeUndefined()
  })
  it.each<[string, Partial<ArtifactRecord>]>([['a document', {}], ['a deck', { format: 'deck' }], ['a broadcast', { template: 'broadcast' }]])('are read at the signed address on %s that keeps its media private', async (_name, page) => {
    const { recipients, query } = await reader()
    const html = await serve({ markdown: shut, links: 'per-reader', privateMedia: true, ...page }, query, { recipients, assets })
    expect(captions(html)).toBe(TEXT)
    expect(get.mock.calls.map((c) => c[0])).toEqual(['https://signed.example.com/film.0123abcd.vtt?sig=1&x=2'])
  })
  it('are never asked for by a preview\'s fetcher', async () => {
    const { recipients, query } = await reader()
    await serve({ markdown: shut, links: 'per-reader', privateMedia: true, format: 'deck' }, query, { recipients, assets, readHeader: async () => 'WhatsApp/2.23' })
    expect(get).not.toHaveBeenCalled()
    expect(bar.link).toBeUndefined()
  })
  it('do not keep the page from being drawn when they cannot be read', async () => {
    get.mockRejectedValue(new Error('down'))
    const html = await serve({ markdown: open, format: 'deck' })
    expect(html).toContain('film.mp4')
    expect(captions(html)).toBeNull()
  })
})

describe('the player of a deck', () => {
  it('gets the reader\'s own link where the films are private, and none where they are open', async () => {
    const { recipients, rid, sig, query } = await reader()
    await serve({ markdown: shut, links: 'per-reader', privateMedia: true, format: 'deck' }, query, { recipients, assets })
    expect(bar.link).toEqual({ rid, sig })
    await serve({ markdown: open, links: 'per-reader', format: 'deck' }, query, { recipients, assets })
    expect(bar.link).toBeUndefined()
  })
})
