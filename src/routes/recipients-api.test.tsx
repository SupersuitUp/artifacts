import { describe, it, expect, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { createRecipientsRoutes } from './recipients-routes.js'
import { memoryRecipientsStore } from '../artifacts/recipients-store.js'
import { memoryArtifactStore } from './test-config.js'
import { parseRidParam, verifyRid } from '../artifacts/recipients.js'

const S = 's'.repeat(40)
function setup(page: Record<string, unknown> = { id: 'abcd2345', links: 'per-reader' }, secret = S) {
  const recipients = memoryRecipientsStore()
  const comments: { slot: string; readerKey: string; at: string; value: unknown }[] = [{ slot: 'comments', readerKey: 'r:', at: '', value: {} }]
  const r = createRecipientsRoutes({ store: memoryArtifactStore([page]), recipients, recipientSecret: () => secret, publishKey: () => 'k', pageUrl: (id) => `https://artifacts.example.com/${id}`,
    authed: (req) => req.headers.get('authorization') === 'Bearer k', state: { entries: async () => comments } as never })
  const call = (method: string, path: 'RECIPIENTS' | 'VIEWS', body?: unknown, key = 'k') => (r as unknown as Record<string, (q: NextRequest, c: unknown) => Promise<Response>>)[path](
    new NextRequest(`https://artifacts.example.com/api/artifacts/abcd2345/${path.toLowerCase()}`, { method, ...(body ? { body: JSON.stringify(body) } : {}), headers: { authorization: `Bearer ${key}` } }), { params: Promise.resolve({ id: 'abcd2345' }) })
  return { recipients, comments, call }
}

describe('recipients API', () => {
  it('a secret under 32 characters is treated as unset: the routes keep no per-reader links', async () => {
    const { call } = setup(undefined, 'too short')
    expect((await call('GET', 'RECIPIENTS')).status).toBe(501)
    expect((await call('POST', 'RECIPIENTS', { add: [{ label: 'A' }] })).status).toBe(501)
  })
  it('needs the publish key', async () => {
    const { call } = setup()
    expect((await call('GET', 'RECIPIENTS', undefined, 'wrong')).status).toBe(401)
    expect((await call('GET', 'VIEWS', undefined, 'wrong')).status).toBe(401)
  })
  it('adds readers and answers each one its own working link', async () => {
    const { call } = setup()
    const res = await (await call('POST', 'RECIPIENTS', { add: [{ label: 'Reader A', note: 'Yours.' }, { label: 'Example Group', group: true }] })).json()
    expect(res.added).toHaveLength(2)
    const p = parseRidParam(new URL(res.added[0].url).searchParams.get('r'))!
    expect(verifyRid(S, 'abcd2345', p.rid, p.sig)).toBe(true)
    expect(res.recipients.find((x: { label: string }) => x.label === 'Example Group').group).toBe(true)
  })
  it('revokes one, then all, and Keep clears the expiry', async () => {
    const { call } = setup()
    const { added } = await (await call('POST', 'RECIPIENTS', { add: [{ label: 'A' }, { label: 'B' }], expires: '2027-01-09T00:00:00.000Z' })).json()
    const one = await (await call('POST', 'RECIPIENTS', { revoke: [added[0].rid] })).json()
    expect(one.revoked).toEqual([added[0].rid])
    expect(one.recipients.filter((x: { revoked: boolean }) => x.revoked)).toHaveLength(1)
    const all = await (await call('POST', 'RECIPIENTS', { revoke: '*' })).json()
    expect(all.recipients.every((x: { revoked: boolean }) => x.revoked)).toBe(true)
    const kept = await (await call('POST', 'RECIPIENTS', { expires: null })).json()
    expect(kept).toMatchObject({ expireAt: null, keep: true })
  })
  it('views: a page with no readers yet answers 200 with none; a missing page or a bad id answers 404', async () => {
    const { call } = setup()
    const res = await call('GET', 'VIEWS')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id: 'abcd2345', recipients: [] })
    const route = createRecipientsRoutes({ store: memoryArtifactStore([]), recipients: memoryRecipientsStore(), recipientSecret: () => S, publishKey: () => 'k', pageUrl: (id) => id, authed: () => true })
    const get = (id: string) => route.VIEWS(new NextRequest('https://a.example/x'), { params: Promise.resolve({ id }) })
    expect((await get('abcd2345')).status).toBe(404)
    expect((await get('../x')).status).toBe(404)
  })
  it('refuses readers on a page that is not per-reader', async () => {
    const { call } = setup({ id: 'abcd2345' })
    expect((await call('POST', 'RECIPIENTS', { add: [{ label: 'A' }] })).status).toBe(409)
  })
  it('views answer one line per reader, with their comments', async () => {
    const { call, recipients, comments } = setup()
    const { added } = await (await call('POST', 'RECIPIENTS', { add: [{ label: 'Reader A' }] })).json()
    await recipients.recordView({ artifactId: 'abcd2345', rid: added[0].rid, session: 's1', device: 'd1', at: '2026-10-11T10:00:00.000Z', addSeconds: 2 })
    comments.splice(0, 1, { slot: 'comments', readerKey: `r:${added[0].rid}`, at: '2026-10-11T10:01:00.000Z', value: { body: 'Beautiful' } })
    const v = await (await call('GET', 'VIEWS')).json()
    expect(v.recipients[0]).toMatchObject({ label: 'Reader A', opened: true, comments: [{ text: 'Beautiful' }] })
  })
  it('marks a link sent, so a render before the send is never counted as the reader opening it', async () => {
    const { call, recipients } = setup()
    const { added } = await (await call('POST', 'RECIPIENTS', { add: [{ label: 'Reader A' }, { label: 'Me', owner: true }] })).json()
    const rid = added[0].rid
    await recipients.recordView({ artifactId: 'abcd2345', rid, session: 'pre', device: 'd1', at: new Date(Date.now() - 60_000).toISOString(), addSeconds: 2 })
    const sentAt = new Date(Date.now() - 1000).toISOString()
    const res = await (await call('POST', 'RECIPIENTS', { sent: { rids: [rid], at: sentAt } })).json()
    expect(res.sent).toEqual([rid])
    expect(res.recipients.find((x: { rid: string }) => x.rid === rid).sentAt).toBe(sentAt)
    const v = await (await call('GET', 'VIEWS')).json()
    expect(v.recipients[0]).toMatchObject({ sentAt, opened: false, beforeSend: { sessions: 1 } })
    // No time means now, on the host's clock.
    const now = await (await call('POST', 'RECIPIENTS', { sent: { rids: '*' } })).json()
    expect(now.sent).toEqual([])
  })
  it('refuses a malformed sent mark, and a send time in the future', async () => {
    const { call } = setup()
    expect((await call('POST', 'RECIPIENTS', { sent: { rids: ['nope'] } })).status).toBe(400)
    expect((await call('POST', 'RECIPIENTS', { sent: { rids: '*', at: 'nonsense' } })).status).toBe(400)
    expect((await call('POST', 'RECIPIENTS', { sent: { rids: '*', at: new Date(Date.now() + 3_600_000).toISOString() } })).status).toBe(400)
  })
  it('refuses an empty label or a null element with 400, and an expiry in the past', async () => {
    const { call } = setup()
    expect((await call('POST', 'RECIPIENTS', { add: [{ label: '  ' }] })).status).toBe(400)
    expect((await call('POST', 'RECIPIENTS', { add: [null] })).status).toBe(400)
    expect((await call('POST', 'RECIPIENTS', { expires: '2020-01-01T00:00:00.000Z' })).status).toBe(400)
    expect((await call('POST', 'RECIPIENTS', { expires: 'nonsense' })).status).toBe(400)
  })
  it('a reader is added with a feedback window, one reader\'s window is moved, and the listing and views carry it', async () => {
    const { call } = setup()
    const soon = new Date(Date.now() + 3 * 86_400_000).toISOString()
    const later = new Date(Date.now() + 7 * 86_400_000).toISOString()
    const made = await (await call('POST', 'RECIPIENTS', { add: [{ label: 'Reader A', closes: soon }, { label: 'Reader B' }] })).json()
    expect(made.recipients.map((x: { closesAt: string | null }) => x.closesAt)).toEqual([soon, null])
    const moved = await (await call('POST', 'RECIPIENTS', { closes: { rids: [made.added[0].rid], at: later } })).json()
    expect(moved.windowed).toEqual([made.added[0].rid])
    expect(moved.recipients[0].closesAt).toBe(later)
    expect(moved.recipients[1].closesAt).toBeNull()
    const v = await (await call('GET', 'VIEWS')).json()
    expect(v.recipients[0].closesAt).toBe(later)
  })
  it('an owner added with a window gets none: their link would offer Share and then be refused', async () => {
    const { call } = setup()
    const past = '2020-01-01T00:00:00.000Z'
    const made = await (await call('POST', 'RECIPIENTS', { add: [{ label: 'Robin', owner: true, closes: past }, { label: 'Reader A', closes: past }] })).json()
    expect(made.recipients.map((x: { owner: boolean; closesAt: string | null }) => [x.owner, x.closesAt])).toEqual([[true, null], [false, past]])
  })
  // SUPERLINKS (2026-10-25): every link records who minted it, on whose authority and when, and
  // may carry the funnel and stage it was sent for, so a funnel move citing the link's opens has
  // provenance. The host keeps it on the reader's row and answers it back in the listing and views.
  it('a reader added with provenance keeps who minted it, on whose authority, when, and its funnel and stage', async () => {
    const { call } = setup()
    const provenance = { actor: "Ada's Pluma", authority: 'approved by Ada on the send card', at: '2026-10-25T20:33:35.000Z', link: 'https://example.com/session/1', funnel: 'hardware-makers', stage: 'first-call' }
    const res = await (await call('POST', 'RECIPIENTS', { add: [{ label: 'Reader A', provenance }, { label: 'Reader B' }] })).json()
    expect(res.added[0].provenance).toEqual(provenance)
    expect(res.recipients.find((x: { label: string }) => x.label === 'Reader A').provenance).toEqual(provenance)
    expect(res.recipients.find((x: { label: string }) => x.label === 'Reader B').provenance).toBeNull()
    const v = await (await call('GET', 'VIEWS')).json()
    expect(v.recipients.find((x: { label: string }) => x.label === 'Reader A').provenance).toEqual(provenance)
  })
  it('provenance with no time is stamped now; one with no actor or authority, a bad time, link, funnel or a stage with no funnel is refused', async () => {
    const { call } = setup()
    const before = Date.now()
    const res = await (await call('POST', 'RECIPIENTS', { add: [{ label: 'A', provenance: { actor: "Ada's Pluma", authority: 'on Ada\'s explicit request' } }] })).json()
    const at = Date.parse(res.recipients[0].provenance.at)
    expect(at).toBeGreaterThanOrEqual(before - 1000)
    for (const provenance of [
      { authority: 'x' }, { actor: 'x' }, { actor: ' ', authority: 'x' }, 'Ada',
      { actor: 'x', authority: 'x', at: 'yesterday' }, { actor: 'x', authority: 'x', link: 'javascript:alert(1)' },
      { actor: 'x', authority: 'x', funnel: 'Not A Slug!' }, { actor: 'x', authority: 'x', stage: 'first-call' },
    ]) {
      const r = await call('POST', 'RECIPIENTS', { add: [{ label: 'B', provenance }] })
      expect(r.status, JSON.stringify(provenance)).toBe(400)
      expect((await r.json()).error).toMatch(/provenance/)
    }
  })
  it('provenance may name the reader by their opaque person id (subject), never by a name', async () => {
    // Superlinks step 6 (2026-10-27): a funnel suggestion needs to know which person a link's opens
    // belong to. The id is the sender's opaque person id (p_ and 8 characters), never a name.
    const { call } = setup()
    const subject = 'p_abcdefgh'
    const ok = await (await call('POST', 'RECIPIENTS', { add: [{ label: 'Reader S', provenance: { actor: "Ada's Pluma", authority: 'approved by Ada on the send card', funnel: 'enterprise', stage: 'scoped', subject } }] })).json()
    expect(ok.added[0].provenance.subject).toBe(subject)
    for (const bad of ['Ada Example', 'p_ABCDEFGH', 'p_abc']) {
      const r = await call('POST', 'RECIPIENTS', { add: [{ label: 'Reader T', provenance: { actor: 'x', authority: 'y', subject: bad } }] })
      expect(r.status, bad).toBe(400)
    }
  })
  it('refuses a window that is not a time, in words', async () => {
    const { call } = setup()
    expect((await call('POST', 'RECIPIENTS', { add: [{ label: 'C', closes: 'friday' }] })).status).toBe(400)
    expect((await call('POST', 'RECIPIENTS', { closes: { rids: '*', at: 'never' } })).status).toBe(400)
    expect((await call('POST', 'RECIPIENTS', { closes: { rids: 'everyone', at: null } })).status).toBe(400)
  })
})

describe('views of a deck', () => {
  const page = { id: 'abcd2345', links: 'per-reader', title: 'The plan', version: 3, markdown: '## Why {#why}\n\nIt [learns][^learns].\n\n[^learns]: Words.\n<!-- For the presenter alone. -->\n' }
  const read = async (more: Record<string, unknown>, key = 'k', sentAt?: string) => {
    const store = memoryArtifactStore([{ ...page, ...more } as never])
    const get = vi.spyOn(store, 'get')
    const version = vi.fn(async (_: string, n: number) => (n === 2 ? { version: 2, at: '', markdown: '## The price {#price}\n\nWords.' } : null))
    Object.assign(store, { version })
    const recipients = memoryRecipientsStore()
    const [ana] = await recipients.add('abcd2345', [{ label: 'Ana' }])
    const beat = (session: string, v: number, places: Record<string, number>) => recipients.recordView({ artifactId: 'abcd2345', rid: ana.rid, session, device: 'd1', at: '2026-12-20T10:00:00.000Z', addSeconds: 9, deck: { report: 1, version: v, places, live: {}, opened: [], at: Object.keys(places)[0] } })
    await beat('s1', 2, { price: 9 })
    await beat('s2', 3, { why: 5 })
    await beat('s3', 1_000_000, { why: 2 })
    if (sentAt) await recipients.setSent!('abcd2345', '*', sentAt)
    const route = createRecipientsRoutes({ store, recipients, recipientSecret: () => S, publishKey: () => 'k', pageUrl: (id) => id, authed: (req) => req.headers.get('authorization') === 'Bearer k' })
    const res = await route.VIEWS(new NextRequest('https://a.example/x', { headers: { authorization: `Bearer ${key}` } }), { params: Promise.resolve({ id: 'abcd2345' }) })
    return { res, get, version }
  }
  it('answers its slides, everyone together and each reader, reading the page once and an older version once', async () => {
    const { res, get, version } = await read({ format: 'deck' })
    const text = await res.text()
    expect(JSON.parse(text)).toMatchObject({
      deck: { slides: [{ id: 'cover', n: 1, title: 'The plan' }, { id: 'why', n: 2, title: 'Why' }], everyone: { opened: 1, reachedEnd: 1, rows: [{ place: 'why', seconds: 7 }, { place: 'price', kind: 'gone', title: 'The price' }] } },
      recipients: [{ label: 'Ana', deck: { reachedEnd: true } }],
    })
    expect(text).not.toContain('presenter')
    expect([get.mock.calls.length, version.mock.calls]).toEqual([1, [['abcd2345', 2]]])
  })
  it('reads no older version for a visit from before the send', async () => {
    const { version } = await read({ format: 'deck' }, 'k', '2026-12-21T10:00:00.000Z')
    expect(version).not.toHaveBeenCalled()
  })
  it('says nothing of slides on another page, and nothing at all without the key', async () => {
    const { res, version } = await read({})
    const body = await res.json()
    expect(['deck' in body, 'deck' in body.recipients[0], version.mock.calls.length]).toEqual([false, false, 0])
    expect((await read({ format: 'deck' }, 'wrong')).res.status).toBe(401)
  })
})
