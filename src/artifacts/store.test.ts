import { describe, it, expect, vi, beforeEach } from 'vitest'

const docs = new Map<string, Record<string, unknown>>()
// A subcollection lists the docs stored under `<id>/<name>/`, like Firestore's; `select` narrows
// the fields, which is how a history listing avoids loading every past body.
const listing = (prefix: string, fields?: string[]) => ({
  get: vi.fn(async () => ({
    docs: [...docs.entries()]
      .filter(([k]) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'))
      .map(([k, d]) => ({ id: k.slice(prefix.length), data: () => (fields ? Object.fromEntries(fields.filter((f) => f in d).map((f) => [f, d[f]])) : d) })),
  })),
})
const fakeDoc = (id: string): Record<string, unknown> => ({
  collection: (name: string) => ({
    doc: (vid: string) => fakeDoc(`${id}/${name}/${vid}`),
    select: (...fields: string[]) => listing(`${id}/${name}/`, fields),
    ...listing(`${id}/${name}/`),
  }),
  get: vi.fn(async () => ({ exists: docs.has(id), data: () => docs.get(id), id })),
  set: vi.fn(async (d: Record<string, unknown>) => {
    docs.set(id, d)
  }),
  update: vi.fn(async (d: Record<string, unknown>) => {
    docs.set(id, { ...docs.get(id), ...d })
  }),
  delete: vi.fn(async () => {
    docs.delete(id)
  }),
})
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { increment: (n: number) => ({ __inc: n }), delete: () => undefined } }))

import { newArtifactId, createArtifactStore } from './store.js'

const db = { collection: () => ({ doc: (id: string) => fakeDoc(id) }) } as unknown as import('firebase-admin/firestore').Firestore
const store = createArtifactStore(db)
const saveArtifact = store.save
const getArtifact = store.get
const deleteArtifact = store.delete

const meta = { title: 'T', summary: 'S', template: 'document' as const }

describe('artifact store', () => {
  beforeEach(() => docs.clear())
  it('links and private media are sticky: a re-publish without the lines keeps the page per-reader', async () => {
    const r = await saveArtifact({ meta: { ...meta, links: 'per-reader', privateMedia: true }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    await saveArtifact({ id: r.id, meta, markdown: 'b2' })
    const got = await getArtifact(r.id)
    expect(got?.links).toBe('per-reader')
    expect(got?.privateMedia).toBe(true)
  })
  it('links: tracked replaces per-reader, and links: open clears the setting (0.70.0)', async () => {
    const r = await saveArtifact({ meta: { ...meta, links: 'per-reader' }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    await saveArtifact({ id: r.id, meta: { ...meta, links: 'tracked' }, markdown: 'b2' })
    expect((await getArtifact(r.id))?.links).toBe('tracked')
    await saveArtifact({ id: r.id, meta, markdown: 'b3' })
    expect((await getArtifact(r.id))?.links).toBe('tracked')
    await saveArtifact({ id: r.id, meta: { ...meta, links: 'open' }, markdown: 'b4' })
    expect((await getArtifact(r.id))?.links).toBeUndefined()
    const fresh = await saveArtifact({ meta: { ...meta, links: 'open' }, markdown: 'c' })
    if ('notFound' in fresh) throw new Error('unexpected')
    expect((await getArtifact(fresh.id))?.links).toBeUndefined()
  })
  it('a password rides through, and a re-publish without one takes the door down', async () => {
    const r = await saveArtifact({ meta: { ...meta, password: 'day ones' }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    expect((await getArtifact(r.id))?.password).toBe('day ones')
    await saveArtifact({ id: r.id, meta, markdown: 'b2' })
    expect((await getArtifact(r.id))?.password).toBeUndefined()
  })
  it('access is sticky: a re-publish without the line keeps the page shut; only `public` opens it', async () => {
    const r = await saveArtifact({ meta: { ...meta, access: 'freedom' }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    expect((await getArtifact(r.id))?.access).toBe('freedom')
    await saveArtifact({ id: r.id, meta, markdown: 'b2' })
    expect((await getArtifact(r.id))?.access).toBe('freedom')
    await saveArtifact({ id: r.id, meta: { ...meta, access: 'public' }, markdown: 'b3' })
    expect((await getArtifact(r.id))?.access).toBeUndefined()
    expect(await store.setAccess!(r.id, 'invite')).toBe(true)
    expect((await getArtifact(r.id))?.access).toBe('invite')
    expect(await store.setAccess!('nosuchid', 'invite')).toBe(false)
  })
  it('ids are 8 chars from the safe alphabet', () => {
    for (let i = 0; i < 50; i++) expect(newArtifactId()).toMatch(/^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/)
  })
  it('creates on first save with version 1 and no history', async () => {
    const r = await saveArtifact({ meta, markdown: '# a' })
    expect('id' in r && r.version).toBe(1)
    const rec = await getArtifact((r as { id: string }).id)
    expect(rec?.markdown).toBe('# a')
    expect(rec?.version).toBe(1)
    expect(rec?.versions).toBeUndefined()
    expect(rec?.views).toBe(0)
  })
  it('updates in place, appending exactly one version', async () => {
    const first = (await saveArtifact({ meta, markdown: '# a' })) as { id: string }
    const second = await saveArtifact({ id: first.id, meta, markdown: '# b' })
    expect('version' in second && second.version).toBe(2)
    const rec = await getArtifact(first.id)
    expect(rec?.markdown).toBe('# b')
    expect(rec?.version).toBe(2)
    expect(docs.get(`${first.id}/versions/000001`)?.markdown).toBe('# a')
  })
  it('history lives outside the page document, so it never grows with republishes', async () => {
    const first = (await saveArtifact({ meta, markdown: 'x'.repeat(1000) })) as { id: string }
    for (let i = 0; i < 30; i++) await saveArtifact({ id: first.id, meta, markdown: 'x'.repeat(1000) + i })
    const rec = docs.get(first.id)!
    expect(rec.version).toBe(31)
    expect(JSON.stringify(rec).length).toBeLessThan(2000)
    expect(docs.get(`${first.id}/versions/000030`)?.version).toBe(30)
  })
  it('a page still carrying the legacy array has it moved out on the next save', async () => {
    docs.set('legacy01', { id: 'legacy01', title: 'T', summary: 'S', template: 'document', markdown: 'v3',
      createdAt: 'a', updatedAt: 'c', views: 0, versions: [{ markdown: 'v1', at: 'a' }, { markdown: 'v2', at: 'b' }] })
    const r = await saveArtifact({ id: 'legacy01', meta, markdown: 'v4' })
    expect('version' in r && r.version).toBe(4)
    expect(docs.get('legacy01')?.versions).toBeUndefined()
    expect(['000001', '000002', '000003'].map((v) => docs.get(`legacy01/versions/${v}`)?.markdown)).toEqual(['v1', 'v2', 'v3'])
  })
  it('reports notFound when updating an unknown id', async () => {
    expect(await saveArtifact({ id: 'zzzzzzzz', meta, markdown: 'x' })).toEqual({ notFound: true })
  })
  it('deleting a page deletes every prior body too', async () => {
    const r = (await saveArtifact({ meta, markdown: 'v1' })) as { id: string }
    await saveArtifact({ id: r.id, meta, markdown: 'v2' })
    await saveArtifact({ id: r.id, meta, markdown: 'v3' })
    expect([...docs.keys()].some((k) => k.startsWith(`${r.id}/versions/`))).toBe(true)
    expect(await deleteArtifact(r.id)).toBe(true)
    expect([...docs.keys()].filter((k) => k.startsWith(`${r.id}`))).toEqual([])
  })
  it('deletes', async () => {
    const r = (await saveArtifact({ meta, markdown: 'x' })) as { id: string }
    expect(await deleteArtifact(r.id)).toBe(true)
    expect(await getArtifact(r.id)).toBeNull()
    expect(await deleteArtifact(r.id)).toBe(false)
  })
  it('audio is kept across a republish that does not mention it, and `voice: none` removes it', async () => {
    const audio = { voice: 'freedom', narration: 'https://cdn.example.com/n.mp3', timings: 'https://cdn.example.com/n.json', narrationHash: 'h' }
    const r = await saveArtifact({ meta: { ...meta, ...audio }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    await saveArtifact({ id: r.id, meta, markdown: 'b2' })
    expect((await getArtifact(r.id))?.narration).toBe(audio.narration)
    await saveArtifact({ id: r.id, meta: { ...meta, voice: 'none' }, markdown: 'b3' })
    const off = await getArtifact(r.id)
    expect([off?.voice, off?.narration, off?.timings, off?.narrationHash]).toEqual([undefined, undefined, undefined, undefined])
  })
  it('a new page with `voice: none` stores no voice', async () => {
    const r = await saveArtifact({ meta: { ...meta, voice: 'none' }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    expect((await getArtifact(r.id))?.voice).toBeUndefined()
  })
  it('a state config rides through, and a re-publish without one clears it', async () => {
    const state = { writers: 'anyone' as const, visibility: 'private' as const, slots: { vote: { shape: 'one' as const } } }
    const r = await saveArtifact({ meta: { ...meta, state }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    expect((await getArtifact(r.id))?.state).toEqual(state)
    await saveArtifact({ id: r.id, meta, markdown: 'b2' })
    expect((await getArtifact(r.id))?.state).toBeUndefined()
  })
  it('a theme and a toc ride through, including toc: false, and a re-publish without them clears both', async () => {
    const r = await saveArtifact({ meta: { ...meta, theme: 'light', toc: false }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    const got = await getArtifact(r.id)
    expect(got?.theme).toBe('light')
    expect(got?.toc).toBe(false)
    await saveArtifact({ id: r.id, meta, markdown: 'b2' })
    const after = await getArtifact(r.id)
    expect(after?.theme).toBeUndefined()
    expect(after?.toc).toBeUndefined()
  })
  it('a page history setting rides through, and a re-publish without the line goes back to the host default', async () => {
    const r = await saveArtifact({ meta: { ...meta, history: 'everyone' }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    expect((await getArtifact(r.id))?.history).toBe('everyone')
    await saveArtifact({ id: r.id, meta, markdown: 'b2' })
    expect((await getArtifact(r.id))?.history).toBeUndefined()
  })
  it('a page goal rides through, a click goal keeps its CTA, and a re-publish without the line goes back to read', async () => {
    const r = await saveArtifact({ meta: { ...meta, goal: { click: 'book-call' } }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    expect((await getArtifact(r.id))?.goal).toEqual({ click: 'book-call' })
    await saveArtifact({ id: r.id, meta: { ...meta, goal: 'respond' }, markdown: 'b2' })
    expect((await getArtifact(r.id))?.goal).toBe('respond')
    await saveArtifact({ id: r.id, meta, markdown: 'b3' })
    expect((await getArtifact(r.id))?.goal).toBeUndefined()
  })
  it('comment_name rides through, and a re-publish without it clears it', async () => {
    const r = await saveArtifact({ meta: { ...meta, links: 'per-reader', commentName: 'required' }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    const got = await getArtifact(r.id)
    expect(got?.commentName).toBe('required')
    await saveArtifact({ id: r.id, meta: { ...meta, links: 'per-reader' }, markdown: 'b2' })
    const after = await getArtifact(r.id)
    expect(after?.commentName).toBeUndefined()
  })
  it('a pack name rides through, and a re-publish without it goes back to the default', async () => {
    const r = await saveArtifact({ meta: { ...meta, pack: 'other-look' }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    expect((await getArtifact(r.id))?.pack).toBe('other-look')
    await saveArtifact({ id: r.id, meta, markdown: 'b2' })
    expect((await getArtifact(r.id))?.pack).toBeUndefined()
  })
  it('definitions ride through, and a re-publish without them clears them', async () => {
    const definitions = [{ term: 'Toil', text: 'Work a machine could do.', href: 'https://example.com/toil' }]
    const r = await saveArtifact({ meta: { ...meta, definitions }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    expect((await getArtifact(r.id))?.definitions).toEqual(definitions)
    await saveArtifact({ id: r.id, meta, markdown: 'b2' })
    expect((await getArtifact(r.id))?.definitions).toBeUndefined()
  })

})

describe('version history', () => {
  beforeEach(() => docs.clear())
  const pub = async (markdown: string, extra: { id?: string; note?: string; amend?: boolean } = {}) => {
    const r = await saveArtifact({ meta, markdown, ...extra })
    if ('notFound' in r) throw new Error('unexpected')
    return r
  }
  it('a change note rides with its version and moves into history when superseded', async () => {
    const { id } = await pub('v1', { note: 'First draft' })
    expect((await getArtifact(id))?.note).toBe('First draft')
    await pub('v2', { id, note: 'Tightened the opening' })
    expect((await getArtifact(id))?.note).toBe('Tightened the opening')
    expect(docs.get(`${id}/versions/000001`)?.note).toBe('First draft')
  })
  it('a publish with no note records the version with no note, never an invented one', async () => {
    const { id } = await pub('v1', { note: 'First draft' })
    await pub('v2', { id })
    const rec = await getArtifact(id)
    expect(rec?.version).toBe(2)
    expect(rec?.note).toBeUndefined()
  })
  it('a note repeated from the version it replaces is a stale line left in the file, and is dropped', async () => {
    const { id } = await pub('v1', { note: 'Added the pricing section' })
    await pub('v2', { id, note: 'Added the pricing section' })
    expect((await getArtifact(id))?.note).toBeUndefined()
  })
  it('the same body again with no note is not a new version', async () => {
    const { id } = await pub('same')
    const r = await pub('same', { id })
    expect(r.version).toBe(1)
    expect(docs.get(`${id}/versions/000001`)).toBeUndefined()
  })
  it('an amend finishes the same publish: the body changes, the version and its note do not', async () => {
    const { id } = await pub('![a](./local.png)', { note: 'New chart' })
    const r = await pub('![a](https://cdn.example.com/a.png)', { id, amend: true })
    expect(r.version).toBe(1)
    const rec = await getArtifact(id)
    expect(rec?.markdown).toBe('![a](https://cdn.example.com/a.png)')
    expect(rec?.note).toBe('New chart')
    expect(docs.get(`${id}/versions/000001`)).toBeUndefined()
  })
  it('history lists every version newest first, current included, without any body', async () => {
    const { id } = await pub('v1', { note: 'one' })
    await pub('v2', { id })
    await pub('v3', { id, note: 'three' })
    const h = await store.history!(id)
    expect(h?.map((v) => [v.version, v.note ?? null, v.current ?? false])).toEqual([[3, 'three', true], [2, null, false], [1, 'one', false]])
    for (const v of h!) expect(v).not.toHaveProperty('markdown')
    expect(h!.every((v) => typeof v.at === 'string' && v.at.length > 0)).toBe(true)
    expect(await store.history!('nosuchid')).toBeNull()
  })
  it('one version by number: a past one from history, the current one from the page, a missing one is null', async () => {
    const { id } = await pub('v1', { note: 'one' })
    await pub('v2', { id })
    expect(await store.version!(id, 1)).toMatchObject({ version: 1, markdown: 'v1', note: 'one', title: 'T' })
    expect(await store.version!(id, 2)).toMatchObject({ version: 2, markdown: 'v2', current: true })
    expect(await store.version!(id, 3)).toBeNull()
    expect(await store.version!(id, 0)).toBeNull()
    expect(await store.version!('nosuchid', 1)).toBeNull()
  })
  it('a page still carrying the legacy array lists and serves its history from it', async () => {
    docs.set('legacy02', { id: 'legacy02', title: 'T', summary: 'S', template: 'document', markdown: 'v3',
      createdAt: 'a', updatedAt: 'c', views: 0, versions: [{ markdown: 'v1', at: 'a' }, { markdown: 'v2', at: 'b' }] })
    expect((await store.history!('legacy02'))?.map((v) => v.version)).toEqual([3, 2, 1])
    expect(await store.version!('legacy02', 2)).toMatchObject({ version: 2, markdown: 'v2', at: 'b' })
  })
  it('a note can be written onto any version after the fact, and cleared', async () => {
    const { id } = await pub('v1')
    await pub('v2', { id })
    expect(await store.setNote!(id, 1, 'Backfilled')).toBe(true)
    expect(docs.get(`${id}/versions/000001`)?.note).toBe('Backfilled')
    expect(await store.setNote!(id, 2, 'Current')).toBe(true)
    expect((await getArtifact(id))?.note).toBe('Current')
    expect(await store.setNote!(id, 2, null)).toBe(true)
    expect((await getArtifact(id))?.note).toBeUndefined()
    expect(await store.setNote!(id, 9, 'x')).toBe(false)
    expect(await store.setNote!('nosuchid', 1, 'x')).toBe(false)
  })

  it('comments and their visibility ride through, and a re-publish without them goes back to off and owner', async () => {
    const r = await saveArtifact({ meta: { ...meta, comments: 'anyone', commentsVisible: 'readers' }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    const got = await getArtifact(r.id)
    expect(got?.comments).toBe('anyone')
    expect(got?.commentsVisible).toBe('readers')
    await saveArtifact({ id: r.id, meta, markdown: 'b2' })
    const after = await getArtifact(r.id)
    expect(after?.comments).toBeUndefined()
    expect(after?.commentsVisible).toBeUndefined()
  })
  it('to rides through, is kept with its version, and a re-publish without it clears it', async () => {
    const r = await saveArtifact({ meta: { ...meta, to: 'Marisol' }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    expect((await getArtifact(r.id))?.to).toBe('Marisol')
    expect(await store.version!(r.id, 1)).toMatchObject({ to: 'Marisol', current: true })
    await saveArtifact({ id: r.id, meta, markdown: 'b2' })
    expect((await getArtifact(r.id))?.to).toBeUndefined()
    expect(await store.version!(r.id, 1)).toMatchObject({ version: 1, to: 'Marisol' })
    expect(await store.version!(r.id, 2)).not.toHaveProperty('to')
  })
})

describe('settings changed on the page (0.31.0)', () => {
  beforeEach(() => docs.clear())
  const parse = async (text: string) => {
    const { parseArtifactSource } = await import('./front-matter.js')
    const r = parseArtifactSource(text)
    if (!r.ok) throw new Error(r.error)
    return r
  }
  const file = (lines: string) => `---\ntitle: T\nsummary: S\n${lines}---\n\nBody`
  it('setSettings changes access, password and comments in place, with no new version', async () => {
    const p = await parse(file('comments: anyone\n'))
    const r = (await saveArtifact({ meta: p.meta, markdown: p.body })) as { id: string }
    const after = await store.setSettings!(r.id, { access: 'invite', password: 'k9', comments: 'signed-in', commentsVisible: 'readers' })
    expect(after).toMatchObject({ access: 'invite', password: 'k9', comments: 'signed-in', commentsVisible: 'readers', version: 1 })
    expect(after?.state?.slots.comments).toEqual({ shape: 'many', visibility: 'shared', writers: 'signed-in' })
    const off = await store.setSettings!(r.id, { access: 'public', password: null, comments: 'off' })
    expect(off?.access).toBeUndefined()
    expect(off?.password).toBeUndefined()
    expect(off?.comments).toBeUndefined()
    expect(off?.state).toBeUndefined()
    expect(await store.setSettings!('nosuchid', { access: 'invite' })).toBeNull()
  })
  it('settings changed on the page win over a republish of the same file', async () => {
    const p = await parse(file('access: invite\npassword: k1\ncomments: anyone\n'))
    const r = (await saveArtifact({ meta: p.meta, markdown: p.body })) as { id: string }
    await store.setSettings!(r.id, { access: 'public', password: null, comments: 'off' })
    const again = await parse(file('access: invite\npassword: k1\ncomments: anyone\nchange: a new paragraph\n').replace('Body', 'Body two'))
    await saveArtifact({ id: r.id, meta: again.meta, markdown: again.body })
    const got = await getArtifact(r.id)
    expect(got?.markdown).toContain('Body two')
    expect(got?.access).toBeUndefined()
    expect(got?.password).toBeUndefined()
    expect(got?.comments).toBeUndefined()
    expect(got?.state).toBeUndefined()
  })
  it('a later publish whose line changed applies it', async () => {
    const p = await parse(file('access: invite\ncomments: anyone\n'))
    const r = (await saveArtifact({ meta: p.meta, markdown: p.body })) as { id: string }
    await store.setSettings!(r.id, { access: 'public', comments: 'off' })
    const next = await parse(file('access: freedom\ncomments: signed-in\n'))
    await saveArtifact({ id: r.id, meta: next.meta, markdown: next.body })
    const got = await getArtifact(r.id)
    expect(got?.access).toBe('freedom')
    expect(got?.comments).toBe('signed-in')
    expect(got?.state?.slots.comments).toMatchObject({ writers: 'signed-in' })
  })
  it('a page published before 0.31.0 (no declared) takes its file on the next publish, then remembers it', async () => {
    const p = await parse(file('comments: anyone\n'))
    const r = (await saveArtifact({ meta: p.meta, markdown: p.body })) as { id: string }
    docs.set(r.id, { ...docs.get(r.id), declared: undefined, comments: undefined, state: undefined })
    await saveArtifact({ id: r.id, meta: p.meta, markdown: 'b2' })
    expect((await getArtifact(r.id))?.comments).toBe('anyone')
    expect((await getArtifact(r.id))?.declared).toMatchObject({ comments: 'anyone' })
  })
})

describe('listing one kind (0.37.0)', () => {
  beforeEach(() => docs.clear())
  it('lists broadcasts and documents apart, newest first, with no body; a page saved before kinds is a document', async () => {
    const listed = { collection: () => ({ doc: (id: string) => fakeDoc(id), select: (...fields: string[]) => listing('', fields) }) } as unknown as import('firebase-admin/firestore').Firestore
    const s = createArtifactStore(listed)
    docs.set('dcma2345', { title: 'Doc A', summary: 'S', template: 'document', markdown: 'long body', createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z', views: 3 })
    docs.set('dcmb2345', { title: 'Doc B', summary: 'S', markdown: 'old', createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-10-05T00:00:00Z', views: 0 })
    docs.set('bcsa2345', { title: 'Lake', summary: 'S', template: 'broadcast', markdown: 'x', createdAt: '2026-10-02T00:00:00Z', updatedAt: '2026-10-02T00:00:00Z', views: 0 })
    const b = await s.list!('broadcast')
    expect(b.map((p) => p.id)).toEqual(['bcsa2345'])
    const d = await s.list!('document')
    expect(d.map((p) => p.id)).toEqual(['dcmb2345', 'dcma2345'])
    expect(d[1]).toEqual({ id: 'dcma2345', title: 'Doc A', summary: 'S', template: 'document', createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z', views: 3 })
    expect(JSON.stringify(d)).not.toContain('long body')
  })
})

describe('a dropped cover (0.67.1, #14)', () => {
  beforeEach(() => docs.clear())
  it('a republish without `cover:` clears the cover, so the body and og:image fall back to the share card', async () => {
    const r = await saveArtifact({ meta: { ...meta, cover: '/media/x/cover.png' }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    expect((await getArtifact(r.id))?.cover).toBe('/media/x/cover.png')
    await saveArtifact({ id: r.id, meta, markdown: 'b2' })
    expect((await getArtifact(r.id))?.cover).toBeUndefined()
  })
  it('a republish that keeps `cover:` keeps it', async () => {
    const r = await saveArtifact({ meta: { ...meta, cover: '/media/x/cover.png' }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    await saveArtifact({ id: r.id, meta: { ...meta, cover: '/media/x/cover2.png' }, markdown: 'b2' })
    expect((await getArtifact(r.id))?.cover).toBe('/media/x/cover2.png')
  })
})

describe('format: deck', () => {
  beforeEach(() => docs.clear())
  it('is kept, and a republish without the line clears it', async () => {
    const r = await saveArtifact({ meta: { ...meta, format: 'deck' }, markdown: 'b' })
    if ('notFound' in r) throw new Error('unexpected')
    expect((await getArtifact(r.id))?.format).toBe('deck')
    await saveArtifact({ id: r.id, meta: { ...meta, format: 'deck' }, markdown: 'b2' })
    expect((await getArtifact(r.id))?.format).toBe('deck')
    await saveArtifact({ id: r.id, meta, markdown: 'b3' })
    expect((await getArtifact(r.id))?.format).toBeUndefined()
  })
})
