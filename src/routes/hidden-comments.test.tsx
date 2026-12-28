// A hidden comment (`<!-- ... -->`) is the writer's: no page a reader opens prints it or carries it in
// what it hands the browser, and whoever writes the page still gets it back as written.
import { describe, it, expect, vi } from 'vitest'
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) },
}))
import { isValidElement, type ComponentType, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextRequest } from 'next/server'
import { createArtifactRoutes } from './artifacts.js'
import { memoryArtifactStore, testConfig } from './test-config.js'
import { memoryRecipientsStore } from '../artifacts/recipients-store.js'
import { createMemoryStateStore } from '../artifacts/state-store.js'
import { ridSig } from '../artifacts/recipients.js'
import { GRANT_COOKIE, mintGrant } from '../artifacts/reader.js'
import { freedomDefault, type CoverProps } from '../brand/pack.js'
import { PageMenu, type PageMenuProps } from '../reader/page-menu.js'
import { VoiceEcard, type VoiceEcardProps } from '../reader/voice-ecard.js'
import { ArtifactMarkdown, readerMarkdown } from '../artifacts/index.js'
import type { ArtifactRecord } from '../artifacts/store.js'
import type { ArtifactRoutesConfig } from './artifacts.js'

const S = 's'.repeat(40)
const ID = 'abcd2345'
const MD = 'Hi.\n\n<!-- PRIVATENOTE -->\n\nBye.'
const params = { params: Promise.resolve({ id: ID }) }

function routes(page: Partial<ArtifactRecord> = {}, over: Partial<ArtifactRoutesConfig> = {}) {
  return createArtifactRoutes(testConfig({ store: memoryArtifactStore([{ id: ID, markdown: MD, ...page }]), ...over }))
}
/** What a page hands one of its client components: exactly what is sent to the browser for it. */
function handed<P>(node: ReactNode, to: ComponentType<P>): P | null {
  if (Array.isArray(node)) {
    for (const n of node) { const r = handed(n, to); if (r) return r }
    return null
  }
  if (!isValidElement(node)) return null
  if (node.type === to) return node.props as P
  if (typeof node.type === 'function' && node.type.name === 'Menu') return handed((node.type as (p: unknown) => ReactNode)(node.props), to)
  return handed((node.props as { children?: ReactNode }).children, to)
}
function expectOnlyTheWords(html: string) {
  expect(html).toContain('Hi.')
  expect(html).toContain('Bye.')
  expect(html).not.toMatch(/PRIVATENOTE|&lt;!--|--&gt;/)
}

describe('no reader is shown a hidden comment', () => {
  it('on an open page', async () => {
    expectOnlyTheWords(renderToStaticMarkup(await routes().Page(params)))
  })
  it.each(['document', 'broadcast'] as const)('on a %s opened by a reader\'s own link', async (template) => {
    const recipients = memoryRecipientsStore()
    const [ana] = await recipients.add(ID, [{ label: 'Ana' }])
    const r = routes({ template, links: 'per-reader' }, { recipients, recipientSecret: () => S })
    const html = renderToStaticMarkup(await r.Page({ ...params, searchParams: Promise.resolve({ r: `${ana.rid}.${ridSig(S, ID, ana.rid)}` }) }))
    expect(html.includes('data-broadcast-card')).toBe(template === 'broadcast')
    expectOnlyTheWords(html)
  })
  it.each([
    ['a bullet', '- point\n  <!-- say this\nPRIVATENOTE slowly -->', '<li'],
    ['a table cell', '| a | b |\n|---|---|\n| x <!-- one | PRIVATENOTE --> | y |', '<table'],
    ['an audio description', '![Clip <!-- PRIVATENOTE -->](/a.mp3)', 'aria-label="Clip'],
    ['an image description', '![Still <!-- PRIVATENOTE -->](/a.png)', 'alt="Still'],
    ['a video description', '![Film <!-- PRIVATENOTE -->](/a.mp4)', 'aria-label="Film'],
    ['a reference-style image', '![Still <!-- PRIVATENOTE -->][s]\n\n[s]: /a.png', 'alt="Still'],
    ['the line that opens a code fence', '```html<!--PRIVATENOTE-->\nwords\n```', '<pre'],
    ['a sentence with a stray backtick', 'Use the ` key. <!-- the ` key PRIVATENOTE -->', 'Use the ` key.'],
    ['a checklist', '```checklist\n- Bring a pen {#pen} <!-- PRIVATENOTE -->\n```', 'data-checklist-item="pen"'],
    ['link cards', '```links\nhttps://example.com | A card <!-- PRIVATENOTE -->\n```', 'data-artifact-links'],
  ])('inside %s', async (_, block, drawn) => {
    const html = renderToStaticMarkup(await routes({ markdown: `Hi.\n\n${block}\n\nBye.` }).Page(params))
    expectOnlyTheWords(html)
    expect(html).toContain(drawn)
  })
  it('in the copy a link preview is given, which leaves the media out', async () => {
    const recipients = memoryRecipientsStore()
    const [ana] = await recipients.add(ID, [{ label: 'Ana' }])
    const markdown = 'Hi.\n\n![Clip <!-- see [the page](https://example.com) PRIVATENOTE -->](/a.mp3)\n\nBye.'
    const r = routes({ markdown, links: 'per-reader' }, { recipients, recipientSecret: () => S, readHeader: async (n) => (n === 'user-agent' ? 'facebookexternalhit/1.1' : undefined) })
    const html = renderToStaticMarkup(await r.Page({ ...params, searchParams: Promise.resolve({ r: `${ana.rid}.${ridSig(S, ID, ana.rid)}` }) }))
    expectOnlyTheWords(html)
    expect(html).not.toContain('a.mp3')
  })
  it('on a stored page whose comment never ends: the rest of the body stays hidden', async () => {
    const html = renderToStaticMarkup(await routes({ markdown: 'Hi.\n\n<!-- PRIVATENOTE\n\nBye.' }).Page(params))
    expect(html).toContain('Hi.')
    expect(html).not.toMatch(/PRIVATENOTE|Bye\.|&lt;!--/)
  })
  it('on a page a host draws itself, from the body as written', () => {
    expectOnlyTheWords(renderToStaticMarkup(<ArtifactMarkdown markdown={MD} />))
    expect(readerMarkdown(MD)).not.toContain('PRIVATENOTE')
  })
  it('on a past version', async () => {
    const store = Object.assign(memoryArtifactStore([{ id: ID, markdown: 'Now.', version: 2 }]), {
      version: async () => ({ version: 1, at: '2026-10-11T00:00:00.000Z', markdown: MD }),
    })
    const r = createArtifactRoutes(testConfig({ store, history: 'everyone' }))
    expectOnlyTheWords(renderToStaticMarkup(await r.VersionPage({ params: Promise.resolve({ id: ID, n: '1' }) })))
  })
  it('in the body a pack\'s cover is handed, on the page and on a past version', async () => {
    const Cover = ({ markdown }: CoverProps) => <header data-cover={markdown} />
    const store = Object.assign(memoryArtifactStore([{ id: ID, markdown: MD, version: 2 }]), {
      version: async () => ({ version: 1, at: '2026-10-11T00:00:00.000Z', markdown: MD }),
    })
    const r = createArtifactRoutes(testConfig({ store, history: 'everyone', brand: { ...freedomDefault, Cover } }))
    for (const node of [await r.Page(params), await r.VersionPage({ params: Promise.resolve({ id: ID, n: '1' }) })]) {
      const cover = /data-cover="([^"]*)"/.exec(renderToStaticMarkup(node))![1]
      expect(cover).toContain('Hi.')
      expect(cover).not.toContain('PRIVATENOTE')
    }
  })
  it('in the letter a voice eCard is handed, as prose or as verse', async () => {
    const voiceEcard = { from: 'Ben', occasion: 'thanksgiving', envelope: 'gold', layout: 'verse', mark: true } as ArtifactRecord['voiceEcard']
    const given = handed<VoiceEcardProps>(await routes({ template: 'voice-ecard', to: 'Ana', voiceEcard }).Page(params), VoiceEcard as ComponentType<VoiceEcardProps>)!
    expect(given.letter).toBe('Hi.\n\nBye.')
    expect(given.verse).toBe('Hi.\n\nBye.')
  })
})

describe('whoever writes the page still has it', () => {
  it('the publish key reads it back as written, and never in the words to be read aloud', async () => {
    const res = await routes().GET(new NextRequest(`https://artifacts.example.com/api/artifacts/${ID}`, { headers: { authorization: 'Bearer test-key' } }), params)
    const body = await res.json()
    expect(body.markdown).toBe(MD)
    expect(body.text).toBe('T\nS\nHi.\nBye.')
  })
  it('the owner copies it with the page\'s source, and does not see it on the page', async () => {
    const grant = mintGrant(S, { uid: 'u1', email: 'dana@example.com', name: 'Dana', member: true })
    const r = routes({}, { readerSecret: () => S, ownerEmail: 'dana@example.com', readCookie: async (n) => (n === GRANT_COOKIE ? grant : undefined) })
    const node = await r.Page(params)
    expect(handed<PageMenuProps>(node, PageMenu)!.markdown).toContain('<!-- PRIVATENOTE -->')
    expectOnlyTheWords(renderToStaticMarkup(node))
  })
})

describe('the server checks an answer against the page as it is drawn', () => {
  it('a checklist that opens on a comment\'s last line is drawn, and takes only its own items', async () => {
    const markdown = '<!-- for Ana --> ```checklist\nsend: anyone\n- Bring a pen {#pen}\n```\n'
    const r = routes({ markdown, state: { writers: 'anyone', visibility: 'private', slots: { checklist: { shape: 'one' } } } }, { state: createMemoryStateStore() })
    expect(renderToStaticMarkup(await r.Page(params))).toContain('data-checklist-item="pen"')
    const send = (done: string[]) => r.STATE_POST(new NextRequest(`https://artifacts.example.com/api/artifacts/${ID}/state`, {
      method: 'POST', body: JSON.stringify({ slot: 'checklist', op: 'set', value: { done } }), headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.20' },
    }), params)
    expect((await send(['pen'])).status).toBe(200)
    expect((await send(['not-an-item'])).status).toBe(400)
  })
})
