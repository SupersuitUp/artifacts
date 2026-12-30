// A deck as a host serves it: one slide for each place, an ordinary page when asked or when decks are off.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) },
}))
import { renderToStaticMarkup } from 'react-dom/server'
import { createArtifactRoutes, type ArtifactRoutesConfig } from './artifacts.js'
import { memoryArtifactStore, testConfig } from './test-config.js'
import { freedomDefault } from '../brand/pack.js'
import { placesOf } from '../artifacts/deck.js'
import { mergeCommentsState } from '../artifacts/comments.js'
import type { DeckAsk } from '../reader/deck-questions.js'
import { memoryRecipientsStore } from '../artifacts/recipients-store.js'
import { ridCookieName, ridSig } from '../artifacts/recipients.js'
import { createMemoryStateStore } from '../artifacts/state-store.js'
import { NextRequest } from 'next/server'
import { askerOf } from './per-reader.js'
import { createStateRoutes } from './state-routes.js'
import { GRANT_COOKIE, mintGrant, type Reader } from '../artifacts/reader.js'
import type { ReadersStore } from '../artifacts/readers-store.js'
import type { ArtifactRecord, ArtifactStore, SaveInput } from '../artifacts/store.js'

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
  it('has its player, with the way to ask', async () => {
    const d = parse(await serve())
    const bar = d.querySelector('[data-deck]>footer')!
    expect(bar.querySelector('#no')!.textContent).toBe('1 / 3')
    expect([...bar.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Back', 'Next', 'Contents', 'Ask a question'])
    expect(d.querySelector('[data-deck]>script')!.textContent).toContain('data-deck-on')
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
  it('never offers a page of this host live, in a frame it could reach out of', async () => {
    const own = new URL(testConfig().siteUrl)
    const web = (url: string) => ['```page', `url: ${url}`, 'caption: Numbers', 'live: yes', '```', ''].join('\n')
    for (const query of [{}, { view: 'page' }] as Query[]) for (const ours of [`https://${own.hostname}/abcd2345`, `https://${own.hostname.toUpperCase()}./x`]) {
      expect(await serve({ markdown: web('https://example.com/numbers') }, query)).toContain('See the live page')
      const html = await serve({ markdown: web(ours) }, query)
      expect(html).toContain('Open the page')
      expect(html).not.toMatch(/See the live page|<iframe/)
    }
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
  it('has on its cover whom it is for, the pack\'s mark, and how long feedback is open', async () => {
    const brand = { ...freedomDefault, Mark: ({ className }: { className?: string }) => <img data-test-mark src="/mark.svg" alt="" className={className} /> }
    const cover = async (over: Partial<ArtifactRecord> = {}) => parse(await serve(over, {}, { brand })).querySelector('#cover > .in')!
    const both = await cover({ to: 'Ana' })
    expect(both.firstElementChild!.matches('a[data-page-mark]')).toBe(true)
    expect(both.querySelector('[data-to]')!.textContent).toBe('For Ana')
    expect(both.querySelector('[data-to]')!.nextElementSibling!.tagName).toBe('H1')
    expect(parse(await serve({ to: 'Ana', lang: 'es' }, {}, { brand })).querySelector('[data-to]')!.textContent).toBe('Para Ana')
    const none = await cover({ mark: 'none' })
    expect(none.firstElementChild!.tagName).toBe('H1')
    expect(none.querySelector('[data-page-mark],[data-to],[data-feedback-left]')).toBeNull()

    const recipients = memoryRecipientsStore()
    const [ana, dana] = await recipients.add(ID, [{ label: 'Ana', note: 'Read it twice.', closesAt: new Date(Date.now() + 3 * 86_400_000).toISOString() }, { label: 'Dana', owner: true }])
    const secret = 's'.repeat(40)
    const opened = async (rid: string, over: Partial<ArtifactRecord> = {}) => parse(await serve({ links: 'per-reader', ...over }, { r: `${rid}.${ridSig(secret, ID, rid)}` }, { recipients, recipientSecret: () => secret, readHeader: async () => 'a browser' })).querySelector('#cover')!
    expect((await opened(ana.rid)).querySelector('[data-feedback-left]')!.textContent).toBe('Feedback is open: 3 days left.')
    expect((await opened(ana.rid)).querySelector('[data-for-reader]')!.textContent).toBe('For Ana: Read it twice.')
    expect((await opened(dana.rid)).querySelector('[data-feedback-left]')).toBeNull()
    // The note says whom it is for, so the line over the title does not say the same name again.
    expect((await opened(ana.rid, { to: 'Ana' })).querySelector('[data-to]')).toBeNull()
    expect((await opened(ana.rid, { to: 'The team' })).querySelector('[data-to]')!.textContent).toBe('For The team')
    const [ben] = await recipients.add(ID, [{ label: 'Ben' }])
    expect((await opened(ben.rid, { to: 'Ben' })).querySelector('[data-to]')!.textContent).toBe('For Ben')
  })
  const as = (who: Reader): Partial<ArtifactRoutesConfig> => ({
    readerSecret: () => 'rs', ownerEmail: 'dana@example.com', owner: 'Dana', readCookie: async (n: string) => (n === GRANT_COOKIE ? mintGrant('rs', who) : undefined),
    readers: { allowList: async () => [{ email: 'ana@example.com', name: 'Ana', reason: 'Dana shared it with you' }], acknowledged: async () => true, flag: async () => {}, touchSession: async () => {} } as unknown as ReadersStore,
  })
  const ana: Reader = { uid: 'u1', email: 'ana@example.com', name: 'Ana Ruiz', member: false }
  const dana: Reader = { uid: 'u2', email: 'dana@example.com', name: 'Dana', member: true }
  it('says a confidential one is, inside the deck, once, with everything the banner says', async () => {
    const html = await serve({ access: 'freedom' }, {}, as(ana))
    const d = parse(html)
    const line = d.querySelector('[data-deck] > [data-deck-notice]')!
    expect(line.querySelector('summary')!.textContent).toBe('Ana, this is confidential.')
    expect(line.textContent).toMatch(/You are reading it because Dana shared it with you\..*Do not share.*recorded under ana@example\.com/)
    expect(line.querySelector('a')!.textContent).toBe('Use a different account')
    expect(words(html).match(/is confidential/g)).toHaveLength(1)
    // As one page it has the banner every page has.
    const one = parse(await serve({ access: 'freedom' }, { view: 'page' }, as(ana)))
    expect(one.querySelector('[data-deck-notice]')).toBeNull()
    expect(one.querySelector('aside')!.textContent).toContain('Ana, this is confidential.')
  })
  it('tells its owner they are viewing it as a reader, inside the deck, once', async () => {
    for (const over of [{}, { links: 'per-reader' as const }]) {
      const d = parse(await serve(over, { as: 'reader' }, as(dana)))
      expect(d.querySelectorAll('[data-viewing-as-reader]')).toHaveLength(1)
      const line = d.querySelector('[data-deck] > [data-deck-notice][data-viewing-as-reader]')!
      expect(line.textContent).toBe('Viewing as a reader · Back to your view')
      expect(line.className).not.toContain('fixed')
      expect(line.querySelector('a')!.getAttribute('href')).toBe(`/${ID}`)
      expect(parse(await serve(over, {}, as(dana))).querySelector('[data-deck-notice]')).toBeNull()
    }
  })
  it('asks its questions through the doors of the page\'s comments', async () => {
    const recipients = memoryRecipientsStore()
    const secret = 's'.repeat(40)
    const later = new Date(Date.now() + 86_400_000).toISOString()
    const [named, thread, own, passed] = await recipients.add(ID, [{ label: 'Ana', closesAt: later }, { label: 'The board', group: true }, { label: 'Dana', owner: true }, { label: 'From Ana', group: true }])
    const asked = async (comments: 'anyone' | 'signed-in' | 'off', over: Partial<ArtifactRecord> = {}, { who, rid, visible = 'owner' as const, query = {} }: { who?: Reader; rid?: string; visible?: 'owner' | 'readers'; query?: Query } = {}) => {
      const merged = mergeCommentsState(undefined, comments, visible) as { state?: never }
      const routes = createArtifactRoutes(testConfig({
        store: memoryArtifactStore([{ ...rec, version: 4, comments, commentsVisible: visible, state: merged.state, ...over }]), decks: true, state: {} as never, signInOrigin: 'https://accounts.example.com',
        recipients, recipientSecret: () => secret, readHeader: async () => 'a browser', ...as(who ?? ana), ...(who ? {} : { readCookie: async () => undefined }),
      }))
      const tree = await routes.Page({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve({ ...(rid ? { r: `${rid}.${ridSig(secret, ID, rid)}` } : {}), ...query } as Query) })
      const find = (n: unknown): DeckAsk | null => {
        if (Array.isArray(n)) return n.map(find).find(Boolean) ?? null
        const props = (n as { props?: { children?: unknown; player?: { props: { ask: DeckAsk } } } } | null)?.props
        return props ? props.player?.props.ask ?? find(props.children) : null
      }
      return find(tree)!
    }
    const PER = { links: 'per-reader' as const }
    expect(await asked('anyone')).toEqual({ who: { name: '', is: 'unsigned' }, ownerName: 'Dana', version: 4, comments: 'anyone', canSend: true, known: false, requireName: false, own: false, everyoneSees: false, signIn: expect.stringContaining('accounts.example.com'), closesAt: null })
    expect(await asked('off')).toMatchObject({ comments: 'off', canSend: false })
    expect(await asked('signed-in')).toMatchObject({ canSend: false, known: false })
    expect(await asked('signed-in', {}, { who: ana, visible: 'readers' })).toMatchObject({ canSend: true, known: true, own: false, everyoneSees: true })
    expect(await asked('signed-in', {}, { who: dana })).toMatchObject({ canSend: true, known: true, own: true })
    expect(await asked('anyone', { access: 'freedom' }, { who: ana })).toMatchObject({ canSend: true, known: true })
    expect(await asked('anyone', PER, { rid: named.rid, visible: 'readers' })).toMatchObject({ canSend: true, known: true, own: false, everyoneSees: false, closesAt: later })
    expect(await asked('anyone', PER, { rid: own.rid })).toMatchObject({ canSend: true, known: true, own: true, closesAt: null })
    expect(await asked('anyone', { ...PER, commentName: 'required' }, { rid: thread.rid })).toMatchObject({ canSend: true, known: false, requireName: true })
    expect(await asked('anyone', { ...PER, forward: 'on' as never }, { rid: passed.rid })).toMatchObject({ canSend: false, known: false })
    // On a tracked page the state route does not know the link, so the name is asked for.
    expect(await asked('anyone', { links: 'tracked' }, { rid: named.rid })).toMatchObject({ canSend: true, known: false })

    // Whose a question is, as the state route has it, in a name that says nothing.
    const one = (o: Parameters<typeof askerOf>[1]) => askerOf(ID, o)
    const whose = async (...a: Parameters<typeof asked>) => (await asked(...a)).who
    expect(await whose('signed-in', {}, { who: ana })).toEqual({ name: one({ uid: 'u1' }), is: 'account' })
    expect(await whose('anyone', PER, { rid: named.rid })).toEqual({ name: one({ rid: named.rid }), is: 'link' })
    expect(await whose('anyone', PER, { rid: named.rid, who: ana })).toEqual({ name: one({ rid: named.rid }), is: 'link' })
    expect(await whose('anyone', PER, { rid: named.rid, who: dana })).toEqual({ name: one({ uid: 'u2' }), is: 'account' })
    expect(await whose('anyone', PER, { who: dana, query: { as: 'reader' } })).toEqual({ name: one({ uid: 'u2' }), is: 'account' })
    expect(await whose('anyone', {}, { who: dana, query: { as: 'reader' } })).toEqual({ name: one({ uid: 'u2' }), is: 'account' })
    const FORWARD = { ...PER, forward: 'on' as never }
    expect(await whose('anyone', FORWARD, { rid: passed.rid })).toEqual({ name: one({ rid: passed.rid }), is: 'unsigned' })
    expect(await asked('anyone', FORWARD, { rid: passed.rid, who: ana })).toMatchObject({ canSend: true, known: true, who: { name: one({ rid: passed.rid, uid: 'u1' }), is: 'account' } })
    expect(await whose('anyone', { links: 'tracked' }, { rid: named.rid })).toEqual({ name: '', is: 'unsigned' })
    expect(await asked('anyone', { links: 'tracked' }, { rid: named.rid, who: ana })).toMatchObject({ known: true, who: { name: one({ uid: 'u1' }), is: 'account' } })
    for (const o of [{ uid: 'u1' }, { rid: named.rid }]) { expect(one(o)).toMatch(/^[0-9a-f]{16}$/); expect(askerOf('dckc2346', o)).not.toBe(one(o)) }
  })
  it('says it can take a question exactly where the state route takes it, and under the same name', async () => {
    const secret = 's'.repeat(40)
    const recipients = memoryRecipientsStore()
    const [named, group, passed, own] = await recipients.add(ID, [{ label: 'Ana' }, { label: 'The board', group: true }, { label: 'From Ana', group: true }, { label: 'Dana', owner: true }])
    let seen = 0
    for (const comments of ['anyone', 'signed-in'] as const)
      for (const over of [{}, { links: 'tracked' as const }, { links: 'per-reader' as const }, { links: 'per-reader' as const, forward: 'on' as never }, { links: 'per-reader' as const, commentName: 'required' as const }])
        for (const link of over.links ? [named, group, passed, own] : [null])
          for (const who of [null, ana, dana]) {
            const page = { ...rec, version: 4, comments, state: (mergeCommentsState(undefined, comments, 'owner') as { state?: never }).state, ...over } as Partial<ArtifactRecord>
            const signed = as(who ?? ana)
            const r = link && `${link.rid}.${ridSig(secret, ID, link.rid)}`
            const config = { recipients, recipientSecret: () => secret, signInOrigin: 'https://accounts.example.com' }
            const routes = createArtifactRoutes(testConfig({ store: memoryArtifactStore([page]), decks: true, state: {} as never, readHeader: async () => 'a browser', ...config, ...signed, ...(who ? {} : { readCookie: async () => undefined }) }))
            const find = (n: unknown): DeckAsk | null => {
              if (Array.isArray(n)) return n.map(find).find(Boolean) ?? null
              const props = (n as { props?: { children?: unknown; player?: { props: { ask: DeckAsk } } } } | null)?.props
              return props ? props.player?.props.ask ?? find(props.children) : null
            }
            const says = find(await routes.Page({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve((r ? { r } : {}) as Query) }))!
            const state = createStateRoutes({ store: memoryArtifactStore([page]), state: createMemoryStateStore(), readerSecret: () => 'rs', publishKey: () => 'k', ownerEmail: 'dana@example.com', readers: signed.readers, pageUrl: (id) => `https://artifacts.example.com/${id}`, siteUrl: 'https://artifacts.example.com', ...config } as never)
            const cookie = [r && `${ridCookieName(ID)}=${r}`, who && `${GRANT_COOKIE}=${mintGrant('rs', who)}`].filter(Boolean).join('; ')
            const value = { anchor: { kind: 'text', quote: 'What it is', prefix: '', suffix: '', heading: 'what' }, body: 'Why?', version: 4, ...(says.requireName && !says.known ? { by: 'Ana' } : {}) }
            const send = (asker: string) => state.STATE_POST(new NextRequest(`https://artifacts.example.com/api/artifacts/${ID}/state`, { method: 'POST', body: JSON.stringify({ slot: 'comments', op: 'append', value, who: asker }), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } }), { params: Promise.resolve({ id: ID }) })
            const which = JSON.stringify([comments, over, link?.label, who?.name])
            expect([which, (await send(says.who.name)).status]).toEqual([which, says.canSend ? 200 : 401])
            // Somebody else's page is refused, and where a sign-in is what is missing, that is what it says.
            const other = await send('somebody else')
            expect([which, other.status, 'signIn' in await other.json()]).toEqual([which, says.canSend ? 403 : 401, !says.canSend])
            seen++
          }
    expect(seen).toBe(102)
  }, 30_000)
  it('a past version of it is an ordinary page', async () => {
    const store = { ...memoryArtifactStore([{ ...rec, version: 2 }]), version: async () => ({ version: 1, at: '2026-10-11T00:00:00.000Z', markdown }) }
    const routes = createArtifactRoutes(testConfig({ store, decks: true, history: 'everyone' }))
    const html = renderToStaticMarkup(await routes.VersionPage({ params: Promise.resolve({ id: ID, n: '1' }) }))
    expect(html).toContain('data-version-banner')
    expect(html).not.toMatch(/data-deck|class="s"/)
  })
})

const NEW = 'dcke2345'
/** What a host keeps of a publish, as far as a page needs it. */
const saving = () => {
  const base = memoryArtifactStore()
  const save: ArtifactStore['save'] = async (input: SaveInput) => {
    const created = !input.id
    const now = new Date().toISOString()
    base.pages.set(input.id ?? NEW, { template: 'document', createdAt: now, updatedAt: now, ...base.pages.get(input.id ?? NEW), ...input.meta, id: input.id ?? NEW, markdown: input.markdown } as ArtifactRecord)
    return { id: input.id ?? NEW, version: created ? 1 : 2, created }
  }
  return Object.assign(base, { save })
}
const req = (path: string, method: string, body: string | Uint8Array) => new NextRequest(`https://artifacts.example.com/api/artifacts${path}`, { method, body: body as string, headers: { authorization: 'Bearer test-key', 'content-type': 'application/json' } })
const shown = async (routes: ReturnType<typeof createArtifactRoutes>, query: Query = {}) => parse(renderToStaticMarkup(await routes.Page({ params: Promise.resolve({ id: NEW }), searchParams: Promise.resolve(query) })))

describe("the README's first deck", () => {
  const readme = readFileSync(join(import.meta.dirname, '../../README.md'), 'utf8')
  const source = /### Write your first one\n[\s\S]*?````markdown\n([\s\S]*?)\n````/.exec(readme)![1]
  const slides = (d: Document) => [...d.querySelectorAll('section.s')].map((s) => s.id)

  it('is published and opens on a host with nothing but decks, and each step after it works as it is told', async () => {
    const store = saving()
    const plain = createArtifactRoutes(testConfig({ store, decks: true }))
    const answer = await plain.POST(req('', 'POST', source))
    const said = await answer.json()
    expect([answer.status, said]).toEqual([201, { id: NEW, url: `https://artifacts.example.com/${NEW}`, version: 1 }])
    const deck = await shown(plain)
    expect(slides(deck)).toEqual(['cover', 'what', 'sees'])
    expect([...deck.querySelectorAll('[data-claim-page]')].map((c) => c.getAttribute('data-claim-page'))).toEqual(['knows', 'asks', 'numbers'])
    // Nothing in it is a file that the reader would have to have.
    const addresses = [...deck.querySelectorAll('main [src], [data-deck] [src], [data-deck] [poster]')].flatMap((el) => [el.getAttribute('src'), el.getAttribute('poster')]).filter((x) => x && !/^(?:https:|data:|\/)/.test(x))
    expect(addresses).toEqual([])

    // A link for one reader, and then the film that only a link can play.
    const recipients = memoryRecipientsStore()
    const assets = { putPrivate: async (_id: string, name: string) => `private:${name.replace('.', '-0a1b2c.')}`, privateUrl: async (_id: string, stored: string) => `https://media.example.com/${stored}?sig=x` } as unknown as ArtifactRoutesConfig['assets']
    const routes = createArtifactRoutes(testConfig({ store, decks: true, recipients, recipientSecret: () => 's'.repeat(40), assets }))
    const params = { params: Promise.resolve({ id: NEW }) }
    const withLines = (lines: string, md = source) => md.replace('format: deck\n', `format: deck\n${lines}`)
    expect((await routes.POST(req('', 'POST', withLines(`links: per-reader\nid: ${NEW}\n`)))).status).toBe(200)
    const made = await (await routes.RECIPIENTS(req(`/${NEW}/recipients`, 'POST', /-d '(\{"add".*?\})'/.exec(readme)![1]), params)).json()
    const link = new URL(made.added[0].url)
    expect(slides(await shown(routes, { r: link.searchParams.get('r')! }))).toEqual(['cover', 'what', 'sees'])
    expect(slides(await shown(routes))).toEqual([])
    const kept = await (await routes.PUT_ASSET(req(`/${NEW}/assets/morning.mp4?private=1`, 'PUT', new Uint8Array([1])), { params: Promise.resolve({ id: NEW, name: 'morning.mp4' }) })).json()
    expect(kept.url).toMatch(/^private:morning-.+\.mp4$/)
    const film = withLines(`links: per-reader\nmedia: private\nid: ${NEW}\n`).replace('and nothing else.\n', `and nothing else.\n\n    ![sound: One morning at the office](${kept.url})\n`)
    expect((await routes.POST(req('', 'POST', film))).status).toBe(200)
    expect((await shown(routes, { r: link.searchParams.get('r')! })).querySelector('[data-claim-page="knows"] video')?.outerHTML).toContain('https://media.example.com/morning-0a1b2c.mp4')
  })
})

describe('a fence of a name that is ours, which is no block of ours', () => {
  const log = '```chat\n[10:02] ana joined the room\n[10:03] ben: is the build green?\n```'
  const long = '```chat\n' + Array.from({ length: 9 }, (_, i) => `me: line ${i + 1}`).join('\n') + '\n```'
  const odd = '```page\n<html><body>Our old home page</body></html>\n```'
  const head = (deck: boolean) => `---\ntitle: Notes\nsummary: What was said.\n${deck ? 'format: deck\n' : ''}---\n\n`

  it.each([['a chat log', log, 'ana joined the room'], ['a chat of nine lines', long, 'me: line 9'], ['a page of code', odd, 'Our old home page']])('%s is code on an ordinary page, which is published as it always was', async (_, fence, words) => {
    const routes = createArtifactRoutes(testConfig({ store: saving() }))
    const answer = await routes.POST(req('', 'POST', `${head(false)}Before.\n\n${fence}\n`))
    expect([answer.status, await answer.json()]).toEqual([201, { id: NEW, url: `https://artifacts.example.com/${NEW}`, version: 1 }])
    expect((await shown(routes)).querySelector('pre code')?.textContent).toContain(words)
    // And again, for the page that was there already.
    expect((await routes.POST(req('', 'POST', `${head(false).replace('---\n\n', `id: ${NEW}\n---\n\n`)}After.\n\n${fence}\n`))).status).toBe(200)
  })
  it.each([['a chat log', log, /^line 10: /], ['a chat of nine lines', long, /at most 8|8 lines/], ['a page of code', odd, /^line 10: /]])('%s is refused in a deck, in words', async (_, fence, words) => {
    const answer = await createArtifactRoutes(testConfig({ store: saving(), decks: true })).POST(req('', 'POST', `${head(true)}## One {#one}\n\n${fence}\n`))
    expect(answer.status).toBe(400)
    expect((await answer.json()).error).toMatch(words)
  })
})
