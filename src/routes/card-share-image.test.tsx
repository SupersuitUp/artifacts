// @vitest-environment node
// A voice eCard unfurls as its own share image (0.79.0), never its raw cover: the cover is a wrap
// whose left half is blank paper, and it unfurled as half an empty page with the art cut off.
import { describe, it, expect, vi, beforeEach } from 'vitest'
// The first render loads the image renderer's wasm, which can take seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000 })
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') }, redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) } }))
const drawn: unknown[] = []
vi.mock('../brand/card-share.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../brand/card-share.js')>()
  return { ...real, renderCardShare: vi.fn(async (pack, input) => { drawn.push(input); return real.renderCardShare(pack, input, (async () => { throw new Error('offline in tests') }) as never) }) }
})
import { NextRequest } from 'next/server'
import { createArtifactRoutes } from './artifacts.js'
import { testConfig, memoryArtifactStore } from './test-config.js'
import { memoryRecipientsStore } from '../artifacts/recipients-store.js'
import type { ArtifactRecord } from '../artifacts/store.js'

const site = 'https://artifacts.example.com'
const card = (over: Partial<ArtifactRecord> = {}): Partial<ArtifactRecord> => ({
  id: 'card2345', template: 'voice-ecard', title: 'Happy Thanksgiving', summary: 'A card for you', to: 'Robin', markdown: 'Dear Robin,\n',
  cover: '/media/wrap.jpg', updatedAt: '2026-11-27T10:00:00.000Z',
  voiceEcard: { from: 'Sam', occasion: 'thanksgiving', envelope: 'gold', inner: 'https://cdn.example.com/inner.png', audio: 'https://cdn.example.com/a.m4a', mark: true },
  ...over,
})
const params = (id: string) => ({ params: Promise.resolve({ id }) })
beforeEach(() => { drawn.length = 0 })

describe('a voice eCard unfurls as its share image', () => {
  it('og:image and twitter:image are the host-drawn share.png, versioned, never the raw wrap', async () => {
    const r = createArtifactRoutes(testConfig({ store: memoryArtifactStore([card()]) }))
    const m = await r.generateMetadata(params('card2345'))
    const og = (m.openGraph?.images as { url: string; width?: number; height?: number; alt?: string }[])[0]
    const share = og.url
    expect(share).toMatch(new RegExp(`^${site}/card2345/share\\.png\\?v=${encodeURIComponent('2026-11-27T10:00:00.000Z')}\\.[0-9a-f]{10}$`))
    expect([og.width, og.height]).toEqual([1200, 630])
    expect(og.alt).toContain('Robin')
    expect(m.twitter?.images).toEqual([share])
    expect(JSON.stringify(m)).not.toContain('wrap.jpg')
  })
  it('the ?v= moves whenever anything the share image draws changes, even when the page version does not (issue #25)', async () => {
    const v = async (over: Partial<ArtifactRecord>) => {
      const r = createArtifactRoutes(testConfig({ store: memoryArtifactStore([card(over)]) }))
      const m = await r.generateMetadata(params('card2345'))
      return new URL((m.openGraph?.images as { url: string }[])[0].url).searchParams.get('v')!
    }
    const base = await v({})
    expect(await v({})).toBe(base)
    const spec = card().voiceEcard!
    const changes: [string, Partial<ArtifactRecord>][] = [
      ['cover', { cover: '/media/wrap.2b7e9f01.jpg' }],
      ['inner', { voiceEcard: { ...spec, inner: 'https://cdn.example.com/inner.9a8b7c6d.png' } }],
      ['background', { voiceEcard: { ...spec, background: 'https://cdn.example.com/bg.png' } }],
      ['envelope', { voiceEcard: { ...spec, envelope: 'red' } }],
      ['to', { to: 'Robin Lee' }],
      ['from', { voiceEcard: { ...spec, from: 'Samuel' } }],
      ['occasion', { voiceEcard: { ...spec, occasion: 'christmas' } }],
      ['audio', { voiceEcard: { ...spec, audio: undefined } }],
      ['lang', { lang: 'es' }],
      ['wordmark', { mark: 'none' }],
    ]
    const seen = new Set([base])
    for (const [what, over] of changes) {
      const got = await v(over)
      expect(got, what).not.toBe(base)
      expect(got.startsWith('2026-11-27T10:00:00.000Z.'), what).toBe(true)
      seen.add(got)
    }
    expect(seen.size).toBe(changes.length + 1)
    // What the image does not draw leaves it alone: the summary, the letter, a reader greeting.
    for (const over of [{ summary: 'Another line' }, { markdown: 'Dear Robin, again\n' }, { voiceEcard: { ...spec, greeting: 'reader' as const } }]) expect(await v(over)).toBe(base)
  })
  it('the plain title card had the same bug: its ?v= moves with the title, to: and language, not the summary', async () => {
    const doc = (over: Partial<ArtifactRecord> = {}) => ({ id: 'dcx23456', title: 'Doc', updatedAt: '2026-11-27T10:00:00.000Z', ...over })
    const v = async (over: Partial<ArtifactRecord>) => {
      const m = await createArtifactRoutes(testConfig({ store: memoryArtifactStore([doc(over)]) })).generateMetadata(params('dcx23456'))
      return new URL((m.openGraph?.images as { url: string }[])[0].url).searchParams.get('v')!
    }
    const base = await v({})
    expect(base).toMatch(/^2026-11-27T10:00:00\.000Z\.[0-9a-f]{10}$/)
    for (const over of [{ title: 'Doc two' }, { to: 'Robin' }, { lang: 'es' }]) expect(await v(over), JSON.stringify(over)).not.toBe(base)
    expect(await v({ summary: 'Another line' })).toBe(base)
  })
  it('a page that is not a card keeps its cover as the unfurl, as before', async () => {
    const r = createArtifactRoutes(testConfig({ store: memoryArtifactStore([{ id: 'dcx23456', title: 'Doc', cover: 'https://cdn.example.com/c.jpg' }]) }))
    const m = await r.generateMetadata(params('dcx23456'))
    expect((m.openGraph?.images as { url: string }[])[0].url).toBe('https://cdn.example.com/c.jpg')
  })
  it('share.png draws the card: cover first as a wrap (made absolute), then the inside art, with the voice cue and the credit', async () => {
    const r = createArtifactRoutes(testConfig({ store: memoryArtifactStore([card()]) }))
    const res = await r.SHARE_IMAGE(new NextRequest(`${site}/card2345/share.png?v=1`), params('card2345'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    const png = Buffer.from(await res.arrayBuffer())
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
    expect(drawn[0]).toMatchObject({
      to: 'Robin', from: 'Sam', occasion: 'thanksgiving', audio: true, wordmark: 'Made with Supersuit',
      art: [{ url: `${site}/media/wrap.jpg`, wrap: true }, { url: 'https://cdn.example.com/inner.png', wrap: false }],
    })
  })
  it('a card with seal: hands its image to the wax, made absolute; a card without one hands none', async () => {
    const r = createArtifactRoutes(testConfig({ store: memoryArtifactStore([card({ voiceEcard: { ...card().voiceEcard!, seal: '/media/mark.png' } })]) }))
    await r.SHARE_IMAGE(new NextRequest(`${site}/card2345/share.png`), params('card2345'))
    expect(drawn[0]).toMatchObject({ seal: { url: `${site}/media/mark.png`, wrap: false } })
  })
  it('no audio, no voice cue', async () => {
    const r = createArtifactRoutes(testConfig({ store: memoryArtifactStore([card({ voiceEcard: { from: 'Sam', occasion: 'other', envelope: 'navy', mark: true } })]) }))
    await r.SHARE_IMAGE(new NextRequest(`${site}/card2345/share.png`), params('card2345'))
    expect(drawn[0]).toMatchObject({ audio: false, art: [{ url: `${site}/media/wrap.jpg`, wrap: true }] })
  })
  it('supersuitCredit: false, or the card\'s own mark off, draws the hub\'s name instead of the Supersuit credit', async () => {
    const brand = { ...testConfig().brand, name: 'Example Hub' }
    const off = createArtifactRoutes(testConfig({ store: memoryArtifactStore([card()]), supersuitCredit: false, brand }))
    await off.SHARE_IMAGE(new NextRequest(`${site}/card2345/share.png`), params('card2345'))
    const unmarked = createArtifactRoutes(testConfig({ store: memoryArtifactStore([card({ mark: 'none' })]), brand }))
    await unmarked.SHARE_IMAGE(new NextRequest(`${site}/card2345/share.png`), params('card2345'))
    for (const d of drawn) {
      expect((d as { wordmark: string }).wordmark).toBe('Example Hub')
      expect(JSON.stringify(d)).not.toContain('Supersuit')
    }
    expect(drawn).toHaveLength(2)
  })
  it('a per-reader card\'s share.png opens with no link at all (an unfurl fetcher has none) and reads no reader', async () => {
    const recipients = memoryRecipientsStore()
    const get = vi.spyOn(recipients, 'get')
    const r = createArtifactRoutes(testConfig({ store: memoryArtifactStore([card({ links: 'per-reader', voiceEcard: { ...card().voiceEcard!, greeting: 'reader' } })]), recipients, recipientSecret: () => 'x'.repeat(32) }))
    const res = await r.SHARE_IMAGE(new NextRequest(`${site}/card2345/share.png`, { headers: { 'user-agent': 'facebookexternalhit/1.1' } }), params('card2345'))
    expect(res.status).toBe(200)
    expect(get).not.toHaveBeenCalled()
    // Only the page's own to: and from: and its art: no reader label, no greeting.
    expect(Object.keys(drawn[0] as object).sort()).toEqual(['art', 'audio', 'from', 'ground', 'lang', 'occasion', 'to', 'wordmark'])
    expect(drawn[0]).toMatchObject({ to: 'Robin', from: 'Sam' })
  })
  it('a host whose pack draws no title card still draws a card\'s share image, with the bundled font', async () => {
    const r = createArtifactRoutes(testConfig({ store: memoryArtifactStore([card()]), brand: { ...testConfig().brand, share: undefined } }))
    const res = await r.SHARE_IMAGE(new NextRequest(`${site}/card2345/share.png`), params('card2345'))
    expect(res.status).toBe(200)
  })
})
