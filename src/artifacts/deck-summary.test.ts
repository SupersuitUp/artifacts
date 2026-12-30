import { describe, expect, it, vi } from 'vitest'
import { deckNumbersOf, deckVersions, readOfDeck, readOfEveryone } from './deck-summary.js'
import { placesOf } from './deck.js'
import { memoryRecipientsStore, summarizeViews, type ViewDoc } from './recipients-store.js'

/** A deck of these slides after its cover. `why` holds one claim, and `next` another. */
const deckOf = (...ids: string[]) => ids.map((id) => {
  const words = id === 'why' ? 'It [learns from you][^learns].' : id === 'next' ? 'We [answer in a day][^day].' : 'Words.'
  return `## Slide ${id} {#${id}}\n\n${words}\n`
}).join('\n') + (ids.includes('why') ? '\n[^learns]:\n    ### How it learns\n\n    From your calls.\n' : '') + (ids.includes('next') ? '\n[^day]: Every time.\n' : '')
const ELEVEN = ['what', 'why', 'how', 's5', 's6', 's7', 's8', 's9', 's10', 'next']
const page = { title: 'The plan' }
const places = (md: string) => placesOf(md, page)
const now = places(deckOf(...ELEVEN))
const only = new Map([[4, now]])
let n = 0
const visit = (over: Partial<ViewDoc>): ViewDoc => ({ artifactId: 'abcd2345', rid: 'ana', session: `s${++n}`, device: 'd1', firstAt: '2026-12-20T10:00:00Z', lastAt: '2026-12-20T10:05:00Z', activeSeconds: 60, plays: {}, version: 4, ...over })
const row = (r: { rows: { place: string }[] }, place: string) => r.rows.find((x) => x.place === place)
const NOTHING = { rows: [], furthest: 0, of: 11, last: null, reachedEnd: false }

describe('one reader of a deck', () => {
  it('counts the slides that were on the screen, and not the ones that were skipped', () => {
    const r = readOfDeck([visit({ places: { cover: 4, what: 20, s9: 30 }, last: 'what' })], only, 4)
    expect(r.rows.map((x) => [x.place, x.slide, x.seconds, x.readers])).toEqual([['cover', 1, 4, 1], ['what', 2, 20, 1], ['s9', 9, 30, 1]])
    expect(r).toMatchObject({ furthest: 9, of: 11, reachedEnd: false, last: { place: 'what', slide: 2, title: 'Slide what' } })
  })
  it('counts a claim opened from its slide, by a tap or its number, apart from one opened from Contents or a link', () => {
    const place = 'why/learns'
    const read = (...hows: string[]) => row(readOfDeck([visit({ places: { why: 9, [place]: 41 }, live: { [place]: 12 }, opened: hows.map((how) => ({ at: '', place, how })) })], only, 4), place)
    expect(read('tap', 'search', 'tap')).toEqual({ place, slide: 3, kind: 'claim', title: 'learns from you', seconds: 41, live: 12, tapped: 2, readers: 1 })
    expect(read('key', 'link')).toMatchObject({ tapped: 1 })
  })
  it("keeps a claim's seconds out of its slide's, and has the slide of an open claim as reached", () => {
    const r = readOfDeck([visit({ places: { 'next/day': 8 }, last: 'next/day' })], only, 4)
    expect(row(r, 'next')).toMatchObject({ seconds: 0, readers: 1, kind: 'slide' })
    expect(r).toMatchObject({ furthest: 11, reachedEnd: true, last: { place: 'next/day', slide: 11, title: 'answer in a day' } })
  })
  it('says where they were last, and still that the last slide was on their screen', () => {
    const r = readOfDeck([visit({ places: { cover: 1, next: 0, s9: 5 }, last: 's9' })], only, 4)
    expect(r).toMatchObject({ reachedEnd: true, furthest: 11, of: 11, last: { place: 's9', slide: 9 } })
    expect(row(r, 'next')).toMatchObject({ seconds: 0, readers: 1 })
  })
  it('adds the visits of one reader, and takes the last place from the latest that has one', () => {
    const r = readOfDeck([
      visit({ places: { what: 5 }, last: 'what', lastAt: '2026-12-22T10:00:00Z' }), visit({ places: { what: 7, how: 2 }, last: 'how', lastAt: '2026-12-21T10:00:00Z' }),
      visit({ lastAt: '2026-12-23T10:00:00Z' }),
    ], only, 4)
    expect(row(r, 'what')).toMatchObject({ seconds: 12, readers: 1 })
    expect(r.last?.place).toBe('what')
  })
  it('a visit that says no slide has nothing to show, and is never on slide 0', () => {
    expect(readOfDeck([visit({ version: undefined })], only, 4)).toEqual(NOTHING)
  })
})

describe('a deck that has changed since it was read', () => {
  const v3 = places(deckOf('what', 'old', 'why', 'how'))
  it('a slide that moved keeps its seconds where it is now', () => {
    const moved = places(deckOf('what', 's3', 'a', 'b', 'c', 'how'))
    const before = places(deckOf('what', 's3', 'how'))
    expect(row(readOfDeck([visit({ version: 3, places: { how: 33 } })], new Map([[3, before], [4, moved]]), 4), 'how')).toMatchObject({ slide: 7, seconds: 33 })
  })
  it('a slide that is gone is last, with the title it had and no number', () => {
    const r = readOfDeck([visit({ version: 3, places: { old: 12, what: 3 }, last: 'old' })], new Map([[3, v3], [4, now]]), 4)
    expect(r.rows.at(-1)).toEqual({ place: 'old', slide: null, kind: 'gone', title: 'Slide old', seconds: 12, live: 0, tapped: 0, readers: 1 })
    expect(r.last).toEqual({ place: 'old', slide: null, title: 'Slide old' })
  })
  it('how far they got is counted in the version they read, shorter or longer', () => {
    expect(readOfDeck([visit({ version: 3, places: { how: 2 }, last: 'how' })], new Map([[3, v3], [4, now]]), 4)).toMatchObject({ furthest: 5, of: 5, reachedEnd: true, last: { slide: 4 } })
    expect(readOfDeck([visit({ version: 3, places: { how: 2 } })], new Map([[3, now], [4, v3]]), 4)).toMatchObject({ furthest: 4, of: 11, reachedEnd: false })
  })
  it('of two versions, the one they got furthest in counts', () => {
    const r = readOfDeck([visit({ version: 4, places: { what: 2 } }), visit({ version: 3, places: { how: 2 } })], new Map([[3, v3], [4, now]]), 4)
    expect(r).toMatchObject({ furthest: 5, of: 5, reachedEnd: true })
  })
})

it('leaves out a name that no version had, everywhere', () => {
  const made = ['nowhere', 'why/nothing', 'constructor', 'nowhere/learns']
  const v = visit({ places: Object.fromEntries(made.map((m) => [m, 20])), live: { 'why/nothing': 5 }, opened: made.map((place) => ({ at: '', place, how: 'tap' })), last: 'nowhere' })
  const r = readOfDeck([v], only, 4)
  expect(r).toEqual(NOTHING)
  expect(readOfEveryone([r], now)).toEqual({ rows: [], reachedEnd: 0, opened: 1 })
})

it('puts every reader together, in the order of the deck, with who was last seen where', () => {
  const versions = new Map([[3, places(deckOf('what', 'old'))], [4, now]])
  const ana = readOfDeck([visit({ places: { cover: 2, why: 10, 'why/learns': 5 }, last: 'why/learns' })], versions, 4)
  const ben = readOfDeck([visit({ version: 3, places: { cover: 3, old: 7 }, last: 'old' })], versions, 4)
  const dana = readOfDeck([visit({ places: { cover: 1, why: 20, next: 4 }, last: 'why' })], versions, 4)
  const all = readOfEveryone([ben, ana, dana], now)
  // Ben was on the last slide of an older deck. The one that is last now was on Dana's screen alone.
  expect(ben.reachedEnd).toBe(true)
  expect(all).toMatchObject({ opened: 3, reachedEnd: 1 })
  expect(all.rows.map((r) => [r.place, r.seconds, r.readers, r.lastSeenHere])).toEqual([
    ['cover', 6, 3, 0], ['why', 30, 2, 1], ['why/learns', 5, 1, 1], ['next', 4, 1, 0], ['old', 7, 1, 1],
  ])
})

describe('which versions are read', () => {
  const doc = { title: 'The plan', markdown: deckOf(...ELEVEN), version: 10 }
  const reader = () => vi.fn(async (v: number) => ({ markdown: v === 6 ? deckOf('what', 'old') : deckOf('what'), title: `Title ${v}` }))
  const asked = (f: { mock: { calls: number[][] } }) => f.mock.calls.map(([v]) => v).sort((a, b) => a - b)
  it('none, when every visit was to the deck as it is now', async () => {
    const read = reader()
    const { versions, current } = await deckVersions(doc, [visit({ version: 10, places: { what: 1 } }), visit({ version: undefined })], read)
    expect([current, [...versions.keys()], asked(read)]).toEqual([10, [10], []])
  })
  it('each version that was read, once, with its own title for the cover', async () => {
    const read = reader()
    const { versions } = await deckVersions(doc, [7, 7, 8].map((version) => visit({ version, places: { what: 1 } })), read)
    expect(asked(read)).toEqual([7, 8])
    expect(versions.get(7)![0].title).toBe('Title 7')
  })
  it('the five before it too, once, when a visit that went on through a republish names a slide from there', async () => {
    const read = reader()
    const views = [visit({ version: 9, places: { what: 1, old: 9 } })]
    const { versions } = await deckVersions(doc, views, read)
    expect(asked(read)).toEqual([4, 5, 6, 7, 8, 9])
    expect(row(readOfDeck(views, versions, 10), 'old')).toMatchObject({ kind: 'gone', seconds: 9 })
  })
  it('never one that cannot exist, and one that does not exist once: such a visit is read as the deck is now', async () => {
    const forged = [1_000_000, 11, 0, -3, 2.5].map((version) => visit({ version, places: { next: 3 }, last: 'next' }))
    const read = reader()
    const given = await deckVersions(doc, forged, read)
    expect(asked(read)).toEqual([])
    expect(readOfDeck(forged, given.versions, 10)).toMatchObject({ furthest: 11, of: 11, reachedEnd: true, last: { slide: 11 } })

    const lost = vi.fn(async (_: number) => null)
    const views = [visit({ version: 7, places: { next: 1, 'made-up': 5 } }), visit({ version: 7, places: { next: 1 } })]
    const without = await deckVersions(doc, views, lost)
    expect(asked(lost)).toEqual([2, 3, 4, 5, 6, 7])
    expect(readOfDeck(views, without.versions, 10)).toMatchObject({ furthest: 11, of: 11 })
    expect((await deckVersions(doc, views)).versions.size).toBe(1)
  })
  it('any number of forged visits ask for no more than the five before the deck as it is', async () => {
    const read = reader()
    await deckVersions(doc, Array.from({ length: 2000 }, (_, i) => visit({ version: 1_000_000 - i, places: { [`made-up-${i}`]: 1 } })), read)
    expect(asked(read)).toEqual([5, 6, 7, 8, 9])
  })
})

it('the readers list has a deck for whoever opened one, without what came before the link was sent', async () => {
  const store = memoryRecipientsStore()
  const [ana] = await store.add('abcd2345', [{ label: 'Ana' }, { label: 'Ben' }])
  const beat = (at: string, session: string, device: string, seen: Record<string, number>) => store.recordView({ artifactId: 'abcd2345', rid: ana.rid, session, device, at, addSeconds: 9, deck: { report: 1, version: 4, places: seen, live: {}, opened: [], at: Object.keys(seen).at(-1) } })
  await beat('2026-12-20T09:00:00Z', 's1', 'ours', { next: 50 })
  await store.setSent!('abcd2345', '*', '2026-12-20T10:00:00Z')
  await beat('2026-12-20T11:00:00Z', 's2', 'theirs', { cover: 3, what: 6 })
  const rec = (await store.get('abcd2345'))!, views = await store.views('abcd2345')
  const list = summarizeViews(rec, views, [], { deck: { versions: only, current: 4 } })
  expect(list.map((s) => [s.label, s.deck?.furthest])).toEqual([['Ana', 2], ['Ben', undefined]])
  expect(deckNumbersOf({ versions: only, current: 4 }, list)).toMatchObject({ slides: now.map(({ id, n, title }) => ({ id, n, title })), everyone: { opened: 1, reachedEnd: 0 } })
  // An ordinary page's lines have no such field at all.
  expect(summarizeViews(rec, views, []).some((s) => 'deck' in s)).toBe(false)
})

describe('a shared link is not one person', () => {
  const read = (over: Partial<ViewDoc>) => readOfDeck([visit(over)], only, 4)
  const ana = read({ places: { cover: 2, what: 10 }, last: 'what' })
  const link = read({ places: { cover: 50, what: 400, next: 30 }, last: 'next' })
  const deck = { versions: only, current: 4 }
  it('beside people it is counted on its own, and not with them', () => {
    const { everyone, shared } = deckNumbersOf(deck, [{ group: false, deck: ana }, { group: true, deck: link }, { group: true }])
    expect(everyone).toEqual(readOfEveryone([ana], now))
    expect(shared).toEqual(readOfEveryone([link], now))
  })
  it('alone it leaves the numbers of people empty', () => {
    expect(deckNumbersOf(deck, [{ group: true, deck: link }]).everyone).toEqual({ rows: [], reachedEnd: 0, opened: 0 })
  })
  it('a deck with none says nothing of one', () => {
    expect(deckNumbersOf(deck, [{ group: false, deck: ana }])).not.toHaveProperty('shared')
  })
})

it('puts what is gone in the order of the deck it was in, whoever was met first', () => {
  const versions = new Map([[2, places(deckOf('old1', 'why', 'old2'))], [3, places(deckOf('old3', 'old4'))], [4, places(deckOf('what'))]])
  const read = (version: number, ...seen: string[]) => readOfDeck([visit({ version, places: Object.fromEntries(seen.map((p) => [p, 1])) })], versions, 4)
  const all = deckNumbersOf({ versions, current: 4 }, [{ deck: read(2, 'old2') }, { deck: read(2, 'why/learns', 'old1') }, { deck: read(3, 'old4') }, { deck: read(3, 'old3') }]).everyone
  expect(all.rows.map((r) => r.place)).toEqual(['old3', 'old4', 'old1', 'why', 'why/learns', 'old2'])
})

describe('what is not read of the older versions', () => {
  const doc = { title: 'The plan', markdown: deckOf(...ELEVEN), version: 40 }
  it('no more than the newest 20 that were visited, and it says how many were too old', async () => {
    const read = vi.fn(async (n: number) => ({ markdown: deckOf('what', `old${n}`) }))
    const views = Array.from({ length: 39 }, (_, i) => visit({ version: i + 1, places: { what: 1, [`old${i + 1}`]: 2 } }))
    const given = await deckVersions(doc, views, read)
    expect(read.mock.calls.map(([n]) => n).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 20))
    expect(given.notRead).toEqual({ failed: 0, tooOld: 19 })
    // Such a visit is read as the deck is now: the slide that is still there counts, the other is left out.
    expect(readOfDeck(views.slice(0, 1), given.versions, 40)).toMatchObject({ rows: [{ place: 'what', slide: 2 }], furthest: 2, of: 11 })
    expect(deckNumbersOf(given, []).notRead).toEqual({ failed: 0, tooOld: 19 })
  })
  it('a version that cannot be read is left out, and the rest is counted', async () => {
    const given = await deckVersions(doc, [visit({ version: 38, places: { what: 1 } }), visit({ version: 39, places: { old: 1 } })], async (n) => {
      if (n === 38) throw new Error('the store is away')
      return { markdown: deckOf('what', 'old') }
    })
    expect([[...given.versions.keys()].sort(), given.notRead]).toEqual([[39, 40], { failed: 1, tooOld: 0 }])
  })
  it('says nothing when all was read', async () => {
    const given = await deckVersions(doc, [visit({ version: 39, places: { what: 1 } })], async () => ({ markdown: deckOf('what') }))
    expect('notRead' in given || 'notRead' in deckNumbersOf(given, [])).toBe(false)
  })
})
