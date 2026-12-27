// A voice eCard served by the routes (0.74.0): the scene in place of the document reader, the
// envelope paper and gold by default and the page's brand on `envelope: brand`, the letter's
// timed words, the brand seal, the comment layer kept for a reply, and the kind staying put.
import { describe, it, expect, vi } from 'vitest'
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) },
}))
import { renderToStaticMarkup } from 'react-dom/server'
import { NextRequest } from 'next/server'
import { createArtifactRoutes } from './artifacts.js'
import { testConfig, memoryArtifactStore } from './test-config.js'
import { createMemoryStateStore } from '../artifacts/state-store.js'
import { freedomDefault } from '../brand/pack.js'
import type { ArtifactRecord, ArtifactStore, SaveInput } from '../artifacts/store.js'
import { ENVELOPE_PAPER, IVORY_SEAL, LINER_PAPER } from '../artifacts/voice-ecard-assets.js'
import { PLAIN_INK, voiceEcardLook, GILDED, recordingName, letterText, verseText } from '../artifacts/voice-ecard-page.js'
import { memoryRecipientsStore, summarizeViews } from '../artifacts/recipients-store.js'
import { VoiceEcard, type VoiceEcardProps } from '../reader/voice-ecard.js'
import { ridSig } from '../artifacts/recipients.js'
import { mergeCommentsState } from '../artifacts/comments.js'

const site = 'https://artifacts.example.com'
const WORDS = [{ w: 'Dear', s: 4, e: 4.3 }, { w: 'Robin,', s: 4.35, e: 4.9, br: 1 }, { w: 'Thank', s: 5.6, e: 5.9 }, { w: 'you.', s: 5.95, e: 6.4 }]
const card = (over: Partial<ArtifactRecord> = {}): Partial<ArtifactRecord> => ({
  id: 'card2345', template: 'voice-ecard', title: 'Happy Thanksgiving', summary: 'A card for you', to: 'Robin', markdown: 'Dear Robin,\n\nThank you.\n',
  cover: 'https://cdn.example.com/wrap.webp', comments: 'anyone', state: { slots: { comments: { kind: 'list', writers: 'anyone', max: 200 } } } as never,
  voiceEcard: { from: 'Sam', occasion: 'thanksgiving', envelope: 'gold', audio: 'https://cdn.example.com/a/card%20mix.m4a', words: WORDS, mark: true },
  ...over,
})
async function page(rec: Partial<ArtifactRecord>, over = {}) {
  const r = createArtifactRoutes(testConfig({ store: memoryArtifactStore([rec]), state: createMemoryStateStore(), ...over }))
  return renderToStaticMarkup(await r.Page({ params: Promise.resolve({ id: rec.id! }) } as never))
}

/** The props a page hands the scene: the server draws the envelope closed, so the letter is not in its HTML. */
const sceneIn = (n: any): VoiceEcardProps | undefined => Array.isArray(n) ? n.map(sceneIn).find(Boolean) : !n || typeof n !== 'object' ? undefined : n.type === VoiceEcard ? n.props : sceneIn(n.props?.children)
async function scene(rec: Partial<ArtifactRecord>) {
  const r = createArtifactRoutes(testConfig({ store: memoryArtifactStore([rec]), state: createMemoryStateStore() }))
  return sceneIn(await r.Page({ params: Promise.resolve({ id: rec.id! }) } as never))
}

describe('the page a voice eCard is', () => {
  it('draws the envelope scene, not the document reader, in BlessOut\'s gold paper and gold foil', async () => {
    const html = await page(card())
    expect(html).toContain('data-voice-ecard')
    expect(html).toContain(ENVELOPE_PAPER.gold.slice(0, 80))
    expect(html).toContain(`--ve-foil:${GILDED.foil}`)
    expect(html).toContain('A card for Robin from Sam. Open it.')
    expect(html).toContain('ve-letter-front')
    expect(html).toContain('Made with Supersuit')
    expect(html).toContain('Hover over me')
    expect(html).not.toContain('artifact-narration-root')
  })
  it('envelope: chinese-red draws its cinnabar paper and its gold lattice liner, not the occasion\'s', async () => {
    const html = await page(card({ voiceEcard: { ...card().voiceEcard!, envelope: 'chinese-red' } }))
    expect(html).toContain(ENVELOPE_PAPER['chinese-red'].slice(0, 80))
    expect(html).toContain(LINER_PAPER.lattice.slice(0, 80))
    expect(html).not.toContain(LINER_PAPER['light-leaves'].slice(0, 80))
    expect(html).not.toContain(ENVELOPE_PAPER.gold.slice(0, 80))
  })
  it('envelope: royal-red draws its paper, its damask and its wax, and seal: beats the pack\'s mark; no other envelope carries any of it', async () => {
    const Mark = () => <svg data-pack-mark />
    const html = await page(card({ voiceEcard: { ...card().voiceEcard!, envelope: 'royal-red', seal: '/media/mark.png' } }), { brand: { ...freedomDefault, Mark } })
    expect(html).toContain(ENVELOPE_PAPER['royal-red'].slice(0, 200))
    expect(html).toContain(LINER_PAPER.damask.slice(0, 200))
    expect(html).toContain('ve-wax-body')
    expect(html).toContain('src="/media/mark.png"')
    expect(html).not.toContain('data-pack-mark')
    const plain = await page(card())
    expect(plain).not.toContain('ve-stationery')
    expect(plain).not.toContain('ve-wax')
  })
  it('envelope_paper: and liner: replace the named paper and its liner, in quotes, and close with wax', async () => {
    const look = voiceEcardLook({ ...card().voiceEcard!, envelope: 'matte-red', envelope_paper: 'https://x.test/p.webp', liner: 'https://x.test/l").webp' }, freedomDefault.type)
    expect(look.envelope).toBe('url("https://x.test/p.webp")')
    expect(look.liner).toBe('url("https://x.test/l\\").webp")')
    expect(look.wax).toMatch(/^data:image/)
    expect(look.matte).toBeUndefined()
    const html = await page(card({ cover: '/c.webp', voiceEcard: { ...card().voiceEcard!, foil: '/f.webp' } }))
    expect(html).toContain('ve-sheen')
    expect(await page(card())).not.toContain('ve-sheen')
  })
  it('envelope: matte-red is plain paper closed by the ivory wax seal with the sender\'s mark, font: geometric brings its own face, and no other card carries either', async () => {
    const html = await page(card({ voiceEcard: { ...card().voiceEcard!, envelope: 'matte-red', font: 'geometric', paper: 'plain', seal: '/media/mark.png' } }))
    expect(html).toContain('ve-matte')
    expect(html).toContain('src="/media/mark.png"')
    expect(html).toContain('ve-wax-body')
    expect(html).toContain(IVORY_SEAL.slice(0, 200))
    expect(html).not.toContain('class="ve-root ve-stationery')
    expect(html).not.toContain('ve-flap-foil')
    expect(html).toContain('ve-plain .ve-frame')
    const look = voiceEcardLook({ ...card().voiceEcard!, envelope: 'matte-red', font: 'geometric' }, freedomDefault.type)
    expect(look.face).toMatch(/^"Ve Jost"/)
    expect(look.title).toBe(look.face)
    expect(look.italic).toBe(false)
    expect(look.fontCss).toMatch(/@font-face\{font-family:"Ve Jost".*data:font\/woff2;base64,/)
    const other = await page(card())
    for (const only of ['ve-matte', 've-plain', 'Ve Jost']) expect(other).not.toContain(only)
  })
  it('on envelope: brand, the foil is the page\'s accent and the face its display face', () => {
    const look = voiceEcardLook({ from: 'Sam', occasion: 'other', envelope: 'brand', mark: true }, freedomDefault.type)
    expect(look.foil).toBe('var(--a-accent)')
    expect(look.face).toBe(freedomDefault.type.display)
    expect(look.envelope).toContain('var(--a-accent)')
    const gilded = voiceEcardLook({ from: 'Sam', occasion: 'other', envelope: 'navy', mark: true, font: 'script' }, freedomDefault.type)
    expect(gilded.envelope).toContain(ENVELOPE_PAPER.navy.slice(0, 60))
    expect(gilded.italic).toBe(false)
  })
  it('a pack whose reading face is sans (#18): serif draws a serif, display the pack\'s display face, never the body sans', () => {
    const type = { display: 'var(--font-maison-inscription), "DM Serif Display", serif', body: 'var(--font-maison-reading), "DM Sans", sans-serif' }
    const spec = card().voiceEcard!
    const serif = voiceEcardLook(spec, type).face
    expect(serif).toMatch(/serif$/)
    expect(serif).not.toContain('DM Sans')
    expect(voiceEcardLook({ ...spec, font: 'serif' }, type).face).toBe(serif)
    expect(voiceEcardLook({ ...spec, font: 'display' }, type).face).toBe(type.display)
    expect(voiceEcardLook({ ...spec, font: 'sans' }, type).face).toBe(type.body)
  })
  it('paper: plain sets the letter on clean paper, upright, in a neutral ink; without it nothing changes', () => {
    const spec = card().voiceEcard!
    const type = freedomDefault.type
    const aged = voiceEcardLook(spec, type)
    expect(aged.paper).toMatch(/^url\(/)
    expect(aged.italic).toBe(true)
    const plain = voiceEcardLook({ ...spec, paper: 'plain' }, type)
    expect(plain.paper).toBe('none')
    expect(plain.italic).toBe(false)
    expect(plain.navy).toBe(PLAIN_INK)
    expect(plain.envelope).toBe(aged.envelope)
  })
  it('a pack with a mark seals the envelope with it', async () => {
    const Mark = ({ className }: { className?: string }) => <svg data-pack-mark className={className} />
    const html = await page(card(), { brand: { ...freedomDefault, Mark } })
    expect(html).toMatch(/class="ve-seal"[^>]*><svg data-pack-mark/)
  })
  it('mark: none on the page, or mark: false on the voice eCard, drops the Supersuit line', async () => {
    expect(await page(card({ mark: 'none' }))).not.toContain('Made with Supersuit')
    expect(await page(card({ voiceEcard: { ...card().voiceEcard!, mark: false } }))).not.toContain('Made with Supersuit')
  })
  it('a gift rides the stored spec to the page: its stylesheet only on a card with one, the template draws the words', async () => {
    const none = await page(card())
    expect(none).not.toContain('ve-gift')
    const gift = { title: 'Dinner <b>for two</b>', amount: '$200' }
    const html = await page(card({ voiceEcard: { ...card().voiceEcard!, gift } }))
    expect(html).toContain('.ve-gift-pocket')
    expect(html).not.toContain('<b>for two</b>')
  })
  it('layout: verse hands the scene the poem\'s own lines; without it, the letter as paragraphs', async () => {
    const md = 'Roses are red,\nviolets blue,\n\nthank you\nRobin.\n'
    expect(verseText(md)).toBe('Roses are red,\nviolets blue,\n\nthank you\nRobin.')
    expect(verseText('> A *quiet* line  \n**bold** line\\\n')).toBe('A quiet line\nbold line')
    const words = ['Roses', 'are', 'red,', 'violets', 'blue,', 'thank', 'you', 'Robin.'].map((w, i) => ({ w, s: i, e: i + 0.5, ...(i === 4 ? { br: 1 as const } : {}) }))
    // The envelope shows the card's front and none of its words (0.92.0), so what the scene is handed is read off it.
    const verse = async (layout?: 'verse') => (await scene(card({ cover: undefined, markdown: md, voiceEcard: { ...card().voiceEcard!, words, ...(layout ? { layout } : {}) } })))!.verse
    expect(await verse('verse')).toBe(verseText(md))
    expect(await verse()).toBeUndefined()
    expect(await page(card({ cover: undefined, markdown: md }))).not.toContain('Roses are red')
  })
  it('names: off on the card draws the page with no To or From label', async () => {
    const html = await page(card({ voiceEcard: { ...card().voiceEcard!, names: false } }))
    expect(html).toContain('data-voice-ecard')
    expect(html).not.toMatch(/To: |From: /)
  })
  it('a hub with supersuitCredit: false never shows readers "Made with Supersuit"; the default still does', async () => {
    const html = await page(card(), { supersuitCredit: false })
    expect(html).toContain('data-voice-ecard')
    expect(html).not.toMatch(/supersuit/i)
    expect(await page(card())).toContain('Made with Supersuit')
  })
  it('names the recording the way play tracking does, and reads the body as paragraphs', () => {
    expect(recordingName('https://cdn.example.com/a/card%20mix.m4a?v=2')).toBe('card-mix.m4a')
    expect(letterText('Dear Robin,\n\nThank *you*.\n')).toBe('Dear Robin,\n\nThank you.')
  })
})

/** A store that saves what POST parses, enough for the publish route. */
function savingStore() {
  const base = memoryArtifactStore([])
  let n = 0
  const save: ArtifactStore['save'] = async (input: SaveInput) => {
    const now = new Date().toISOString()
    const prev = input.id ? base.pages.get(input.id) : undefined
    if (input.id && !prev) return { notFound: true }
    const id = input.id ?? `vec${'abcdefgh'[n++]}2345`
    base.pages.set(id, { ...(prev ?? { createdAt: now, views: 0 }), id, title: input.meta.title, summary: input.meta.summary, template: input.meta.template, markdown: input.markdown, updatedAt: now,
      ...(input.meta.voiceEcard ? { voiceEcard: input.meta.voiceEcard } : {}), ...(input.meta.to ? { to: input.meta.to } : {}) } as ArtifactRecord)
    return { id, version: 1, created: !prev }
  }
  return Object.assign(base, { save })
}
const publish = (text: string, id?: string) =>
  new NextRequest(`${site}/api/artifacts${id ? `?id=${id}` : ''}`, { method: 'POST', body: text, headers: { authorization: 'Bearer test-key', 'content-type': 'text/markdown' } })

describe('publishing a voice eCard', () => {
  it('stores the spec; a republish that leaves template out stays a voice eCard; saying document is refused', async () => {
    const store = savingStore()
    const r = createArtifactRoutes(testConfig({ store }))
    const res = await r.POST(publish('---\ntitle: Happy Thanksgiving\nsummary: For you\ntemplate: voice-ecard\nto: Robin\nfrom: Sam\noccasion: thanksgiving\n---\nDear Robin.\n'))
    expect(res.status).toBe(201)
    const { id } = (await res.json()) as { id: string }
    expect(store.pages.get(id)?.voiceEcard).toMatchObject({ from: 'Sam', envelope: 'gold' })
    expect((await r.POST(publish('---\ntitle: Happy Thanksgiving\nsummary: For you\nto: Robin\nfrom: Sam\nenvelope: red\n---\nDear Robin, again.\n', id))).status).toBe(200)
    expect(store.pages.get(id)?.template).toBe('voice-ecard')
    expect(store.pages.get(id)?.voiceEcard?.envelope).toBe('red')
    const doc = await r.POST(publish('---\ntitle: T\nsummary: S\ntemplate: document\n---\nNow a doc.\n', id))
    expect(doc.status).toBe(409)
    expect((await doc.json()).error).toContain('voice eCard')
  })
})

// the operator, 2026-11-25: "Remove comment feature methinks ya?" A voice eCard has no comment layer at all;
// "Reply with your voice" is the one way to answer, and its reply is the same comments-slot record.
describe('no comments on a voice eCard, one way to answer', () => {
  const RS = 'r'.repeat(40)
  const withComments = (rec: Partial<ArtifactRecord>) => {
    const m = mergeCommentsState(undefined, 'anyone', 'owner')
    if (!m.ok) throw new Error(m.error)
    return { ...rec, comments: 'anyone' as const, state: m.state }
  }
  it('greeting: reader opens the letter with "Dear <first name>," for a named reader\'s link, and nothing for the owner, a group, or a card without the line', async () => {
    const recipients = memoryRecipientsStore()
    const greeted = card({ id: 'card2345', cover: undefined, links: 'per-reader', to: 'Friend', markdown: 'Thank you.\n', voiceEcard: { from: 'Sam', occasion: 'thanksgiving', envelope: 'gold', mark: true, names: false, greeting: 'reader' } })
    const [testy, owner, group, sneaky] = await recipients.add('card2345', [{ label: 'Testy McTest' }, { label: 'Sam', owner: true }, { label: 'Early users', group: true }, { label: '<b>Bold</b> Hacker' }])
    const served = async (rec: Partial<ArtifactRecord>, rid: string) => createArtifactRoutes(testConfig({ store: memoryArtifactStore([rec]), state: createMemoryStateStore(), recipients, recipientSecret: () => RS }))
      .Page({ params: Promise.resolve({ id: 'card2345' }), searchParams: Promise.resolve({ r: `${rid}.${ridSig(RS, 'card2345', rid)}` }) } as never)
    const open = async (rec: Partial<ArtifactRecord>, rid: string) => { const page = await served(rec, rid); return `${sceneIn(page)!.greeting ?? ''} ${renderToStaticMarkup(page)}` }
    const html = await open(greeted, testy.rid)
    expect(html).toContain('Dear Testy,')
    expect(html).not.toContain('McTest')
    for (const rid of [owner.rid, group.rid, sneaky.rid]) {
      const other = await open(greeted, rid)
      expect(other).toContain('data-voice-ecard')
      expect(other).not.toContain('Dear ')
      expect(other).not.toContain('<b>Bold')
    }
    expect(await open({ ...greeted, voiceEcard: { ...greeted.voiceEcard!, greeting: undefined } }, testy.rid)).not.toContain('Dear ')
  })
  it('card_date: is the date under the letter; without it the date is the day the page was made', async () => {
    // The server draws the envelope closed, so the date is read off what the scene is handed.
    const handed = (node: unknown): string | undefined => {
      if (Array.isArray(node)) { for (const n of node) { const f = handed(n); if (f !== undefined) return f } return undefined }
      const props = (node as { props?: Record<string, unknown> } | null)?.props
      if (!props) return undefined
      return typeof props.dateLine === 'string' ? props.dateLine : handed(props.children)
    }
    const dateOn = async (rec: Partial<ArtifactRecord>) => handed(await createArtifactRoutes(testConfig({ store: memoryArtifactStore([rec]) }))
      .Page({ params: Promise.resolve({ id: 'card2345' }), searchParams: Promise.resolve({}) } as never))
    const createdAt = '2026-12-24T18:00:00.000Z'
    expect(await dateOn(card({ createdAt, voiceEcard: { ...card().voiceEcard!, card_date: '2026-12-25' } }))).toBe('December 25, 2026')
    expect(await dateOn(card({ createdAt }))).toBe('December 24, 2026')
  })
  it('the page draws no comment layer, no selection-to-comment, no pins, no comment list', async () => {
    const html = await page(withComments(card()))
    expect(html).not.toContain('data-comment-layer')
    expect(html).not.toContain('data-comment-button')
    expect(html).not.toContain('data-comment-pin')
    expect(html).not.toMatch(/data-boxable/)
  })
  it('a document page still has its comment layer', async () => {
    const doc = withComments({ id: 'dcmt2345', template: 'document', title: 'Plan', summary: 'S', markdown: 'Words.' })
    expect(await page(doc)).toContain('data-comment-layer="anyone"')
  })
  it('the reply, as Reply with your voice sends it, is stored as that reader\'s comment and counts as a response', async () => {
    const recipients = memoryRecipientsStore()
    const rec = withComments(card({ id: 'card2345', links: 'per-reader' }))
    const [ana] = await recipients.add('card2345', [{ label: 'Ana' }])
    const state = createMemoryStateStore()
    const r = createArtifactRoutes(testConfig({ store: memoryArtifactStore([rec]), state, recipients, recipientSecret: () => RS }))
    const value = { anchor: { kind: 'time', block: 'b-card-0123abcd', at: 7 }, body: '', version: 1, audio: 'comments/abcdefghijklmnop1234.webm' }
    const res = await r.STATE_POST(new NextRequest(`${site}/api/artifacts/card2345/state`, { method: 'POST', body: JSON.stringify({ slot: 'comments', op: 'append', value }),
      headers: { 'content-type': 'application/json', cookie: `artifact_r_card2345=${ana.rid}.${ridSig(RS, 'card2345', ana.rid)}` } }), { params: Promise.resolve({ id: 'card2345' }) })
    expect(res.status).toBe(200)
    const entries = (await state.entries('card2345')).filter((e) => e.slot === 'comments')
    expect(entries.map((e) => [e.readerKey, (e.value as { audio?: string }).audio])).toEqual([[`r:${ana.rid}`, 'comments/abcdefghijklmnop1234.webm']])
    const comments = entries.map((e) => ({ readerKey: e.readerKey, at: e.at, text: '' }))
    const [line] = summarizeViews((await recipients.get('card2345'))!, await recipients.views('card2345'), comments, { goal: 'respond' })
    expect(line).toMatchObject({ outcome: 'acted', succeeded: true })
  })
})
