// Many visits to a deck, as one answer by slide and by claim. The visits are what a reader's own link
// recorded (recipients-store.ts, ViewDoc). Pure but for `deckVersions`, which is handed what reads a version.
//
// - A beat is checked for its shape alone, so nothing in it is trusted here. A name that no version of the
//   deck had is left out, with its seconds, its openings and its reader. A version that there is not is read
//   as the deck is now.
// - A slide is counted where it is now, whichever version it was read in. One that is gone keeps the last
//   title it had.
// - How far a reader got is counted in the version they read: its slides are what was on their screen.
import { placesOf, type Place } from './deck.js'
import type { ViewDoc } from './recipients-store.js'

/** `seconds` of a slide are without those of its claims. `live`, the seconds with a live web page open in
 *  the claim, are not in `seconds` either. `tapped`: how often the claim was opened from its slide, by a tap
 *  or by its number, and not from Contents or a link. The `title` of a claim is its own words on the slide.
 *  `slide` is null for a place that is gone. */
export type DeckPlaceRow = { place: string; slide: number | null; kind: 'slide' | 'claim' | 'gone'; title: string; seconds: number; live: number; tapped: number; readers: number }
/** One reader's visits to a deck. `furthest` and `of` are slide numbers, of the version in which they got
 *  furthest; `last` is where they were last, by the numbers there are now. With no `rows` their slides are
 *  not known: they read the deck as one page, or its player never started. */
export type DeckRead = { rows: DeckPlaceRow[]; furthest: number; of: number; last: { place: string; slide: number | null; title: string } | null; reachedEnd: boolean }
/** Every reader together. `lastSeenHere`: how many were there last. `opened`: how many opened the deck. */
export type DeckReads = { rows: (DeckPlaceRow & { lastSeenHere: number })[]; reachedEnd: number; opened: number }
/** What the owner's screen draws, beside each reader's own `deck`. */
export type DeckNumbers = { slides: Pick<Place, 'id' | 'n' | 'title'>[]; everyone: DeckReads }
/** The deck as it is now, under `current`, and the older versions that its visits need. */
export type DeckVersions = { versions: Map<number, Place[]>; current: number }

type Known = Pick<DeckPlaceRow, 'slide' | 'kind' | 'title'>
/** Every place of a deck by its name, in order. */
const placesByName = (deck: Place[]): [string, Known][] => deck.flatMap((p): [string, Known][] => [
  [p.id, { slide: p.n, kind: 'slide', title: p.title }],
  ...p.claims.map((c): [string, Known] => [`${p.id}/${c.id}`, { slide: p.n, kind: 'claim', title: c.words }]),
])
const slideOf = (place: string) => place.split('/')[0]
const namesIn = (v: ViewDoc) => new Set([...Object.keys(v.places ?? {}), ...Object.keys(v.live ?? {}), ...(v.opened ?? []).map((o) => o.place), ...(v.last ? [v.last] : [])])

export function readOfDeck(views: ViewDoc[], versions: Map<number, Place[]>, current: number): DeckRead {
  const deck = versions.get(current) ?? []
  const known = new Map(placesByName(deck))
  const older = [...versions].filter(([n]) => n !== current).sort(([a], [b]) => b - a)
  for (const [place, k] of older.flatMap(([, places]) => placesByName(places)))
    if (!known.has(place)) known.set(place, { slide: null, kind: 'gone', title: k.title })

  const found = new Map<string, DeckPlaceRow>()
  const add = (place: string, more: Partial<Pick<DeckPlaceRow, 'seconds' | 'live' | 'tapped'>> = {}) => {
    const k = known.get(place)
    if (!k) return
    const r = found.get(place) ?? { place, ...k, seconds: 0, live: 0, tapped: 0, readers: 1 }
    found.set(place, { ...r, seconds: r.seconds + (more.seconds ?? 0), live: r.live + (more.live ?? 0), tapped: r.tapped + (more.tapped ?? 0) })
  }
  /** The version that a visit was to, and its places. */
  const versionOf = (v: ViewDoc): [number, Place[]] => {
    const places = v.version === undefined ? undefined : versions.get(v.version)
    return places ? [v.version!, places] : [current, deck]
  }
  let best = { furthest: 0, of: deck.length }
  for (const v of [...views].sort((a, b) => versionOf(a)[0] - versionOf(b)[0])) {
    const [, theirs] = versionOf(v)
    const numbers = new Map(theirs.map((p) => [p.id, p.n]))
    let furthest = 0
    for (const place of namesIn(v)) {
      if (!known.has(place)) continue
      add(place)
      // Whoever was in a claim was at its slide.
      add(slideOf(place))
      furthest = Math.max(furthest, numbers.get(slideOf(place)) ?? 0)
    }
    for (const [place, seconds] of Object.entries(v.places ?? {})) add(place, { seconds })
    for (const [place, live] of Object.entries(v.live ?? {})) add(place, { live })
    for (const { place, how } of v.opened ?? []) if (how === 'tap' || how === 'key') add(place, { tapped: 1 })
    if (furthest && furthest * best.of >= best.furthest * theirs.length) best = { furthest, of: theirs.length }
  }
  const last = [...views].sort((a, b) => b.lastAt.localeCompare(a.lastAt)).find((v) => v.last && known.has(v.last))?.last
  return {
    rows: [...known.keys()].flatMap((place) => found.get(place) ?? []),
    ...best,
    last: last ? { place: last, slide: known.get(last)!.slide, title: known.get(last)!.title } : null,
    reachedEnd: best.furthest > 0 && best.furthest === best.of,
  }
}

/** Every reader together, for the owner's one picture: rows in the deck's order, gone ones last. `reads` has
 *  one for each reader who opened the deck. */
export function readOfEveryone(reads: DeckRead[], current: Place[]): DeckReads {
  const all = new Map<string, DeckReads['rows'][number]>()
  for (const read of reads) {
    for (const r of read.rows) {
      const was = all.get(r.place) ?? { ...r, seconds: 0, live: 0, tapped: 0, readers: 0, lastSeenHere: 0 }
      all.set(r.place, {
        ...was, seconds: was.seconds + r.seconds, live: was.live + r.live, tapped: was.tapped + r.tapped, readers: was.readers + r.readers,
        lastSeenHere: was.lastSeenHere + (read.last?.place === r.place ? 1 : 0),
      })
    }
  }
  const inOrder = placesByName(current).flatMap(([place]) => all.get(place) ?? [])
  return { rows: [...inOrder, ...[...all.values()].filter((r) => r.kind === 'gone')], reachedEnd: reads.filter((r) => r.reachedEnd).length, opened: reads.length }
}

/** The numbers of a whole deck, from each reader's line (`summarizeViews` with `deck`). */
export const deckNumbersOf = (deck: Place[], readers: { deck?: DeckRead }[]): DeckNumbers => ({
  slides: deck.map(({ id, n, title }) => ({ id, n, title })),
  everyone: readOfEveryone(readers.flatMap((r) => r.deck ?? []), deck),
})

/** How many versions before its own a visit may have begun in. */
const BEFORE = 5

/** Reads the older versions that these visits need, each once at most: those that were read, and the few
 *  before one only when a visit to it names a place that none of those has. (A visit keeps the number of its
 *  newest version alone, so one that went on through a republish holds slides of the version before.) A
 *  number that no version can have is never asked for. */
export async function deckVersions(
  page: { title: string; markdown: string; version?: number; versions?: unknown[] }, views: ViewDoc[],
  readVersion?: (n: number) => Promise<{ markdown: string; title?: string } | null>,
): Promise<DeckVersions> {
  const current = page.version ?? (page.versions?.length ?? 0) + 1
  const versions = new Map([[current, placesOf(page.markdown, page)]])
  if (!readVersion) return { versions, current }
  const isOlder = (n: number | undefined): n is number => Number.isInteger(n) && n! >= 1 && n! < current
  const asked = new Set<number>()
  const read = async (wanted: number[]) => {
    const fresh = [...new Set(wanted)].filter((n) => !asked.has(n))
    for (const n of fresh) asked.add(n)
    const found = await Promise.all(fresh.map((n) => readVersion(n)))
    found.forEach((v, i) => { if (v) versions.set(fresh[i], placesOf(v.markdown, { title: v.title ?? page.title })) })
  }
  await read(views.flatMap((v) => (isOlder(v.version) ? [v.version] : [])))
  const names = new Set([...versions.values()].flatMap((deck) => placesByName(deck).map(([place]) => place)))
  const lacking = views.filter((v) => [...namesIn(v)].some((place) => !names.has(place)))
  await read(lacking.flatMap((v) => Array.from({ length: BEFORE }, (_, i) => (isOlder(v.version) ? v.version : current) - 1 - i)).filter((n) => n >= 1))
  return { versions, current }
}
