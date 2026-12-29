// Who read a deck, by slide and by claim, for its owner alone. It draws what artifacts/deck-summary.ts counted
// and decides nothing. The page's owner panel and the hub's page view both show it, one 390 wide and one 1200,
// so its parts wrap by their own width and not by the window's. No client script: what is folded is <details>.
//
// It says what happened and never judges a reader. Every bar is said in words beside it or under it.
import type { CSSProperties, ReactNode } from 'react'
import type { Send } from '../analytics/index.js'
import type { DeckNumbers, DeckPlaceRow, DeckRead, DeckReads } from '../artifacts/deck-summary.js'
import { Down } from './down.js'
import type { ArtifactsTileTheme } from './index.js'

type Slides = DeckNumbers['slides']
type T = ArtifactsTileTheme

/** How many of each list stand before the fold. */
const FIRST = { slides: 5, claims: 5, people: 10 }
/** A bar of a person's strip is full at this many seconds, so that two people can be compared. */
const FULL = 90
/** With more slides than this a bar is too thin for words of its own. */
const LABELED = 12

const words = (n: number): string => {
  if (n < 60) return `${n}s`
  const [h, m, s] = [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
  return h ? `${h} h ${m} min` : s ? `${m} min ${s} s` : `${m} min`
}
const short = (n: number) => (n < 100 ? `${n}s` : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`)
const times = (n: number) => (n === 1 ? 'once' : `${n} times`)
const average = (r: DeckPlaceRow) => Math.round(r.seconds / r.readers)
/** The time at a place, for each person who was there. */
const each = (r: DeckPlaceRow) => (average(r) ? words(average(r)) : 'under a second') + (r.readers > 1 ? ' each' : '')
const middle = (all: number[]) => {
  const s = [...all].sort((a, b) => a - b)
  const half = Math.floor(s.length / 2)
  return !s.length ? 0 : s.length % 2 ? s[half] : Math.round((s[half - 1] + s[half]) / 2)
}
/** 4, 5, 6, 9 as "4 to 6, 9". */
const ranges = (ns: number[]) => {
  const out: [number, number][] = []
  for (const n of ns) if (out.at(-1)?.[1] === n - 1) out.at(-1)![1] = n; else out.push([n, n])
  return out.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a} to ${b}`)).join(', ')
}
const isKnown = (r: { rows: unknown[] }) => r.rows.length > 0
const howOpened = (r: DeckPlaceRow) => (r.tapped ? `opened from the slide ${times(r.tapped)}` : 'opened from Contents or a link')
const liveWords = (r: DeckPlaceRow) => (r.live ? `had the live page open for ${words(r.live)}` : '')
const list = (...parts: (string | false)[]) => parts.filter(Boolean).join(', ')

const lastSeen = ({ last }: DeckRead) => !last ? ''
  : last.slide === null ? `Last seen on “${last.title}”, no longer in the deck`
  : last.place.includes('/') ? `Last seen on slide ${last.slide}, in “${last.title}”` : `Last seen on slide ${last.slide}`
/** How far one reader got, in a line. */
function deckLine(read: DeckRead, count: number): string {
  if (!isKnown(read)) return 'Read it. Which slides is not known.'
  if (read.reachedEnd) return read.of === count ? 'Reached the end' : `Reached the end, when it had ${read.of} slide${read.of === 1 ? '' : 's'}`
  return lastSeen(read) || `Got to slide ${read.furthest} of ${read.of}`
}

const small = (t: T): CSSProperties => ({ margin: '2px 0 0', fontSize: 14, lineHeight: 1.45, color: t.muted })
const plain: CSSProperties = { listStyle: 'none', margin: 0, padding: 0 }
const line = (t: T): CSSProperties => ({ borderTop: `1px solid ${t.hairline}` })

function Fold({ title, t, children, name }: { title: string; t: T; children: ReactNode; name?: string }) {
  return (
    <details className="group" data-fold={name} style={line(t)}>
      <summary className="[&::-webkit-details-marker]:hidden" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44, cursor: 'pointer', listStyle: 'none', fontSize: 15, fontWeight: 600, color: t.ink }}>
        {title}
        <Down className="shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div style={{ paddingBottom: 10 }}>{children}</div>
    </details>
  )
}

/** One reader's deck: how far they got, a strip with a bar for each slide, and all of it in words. */
export function DeckStrip({ read, slides, t }: { read: DeckRead; slides: Slides; t: T }) {
  const on = new Map(read.rows.filter((r) => r.kind === 'slide').map((r) => [r.slide, r]))
  const missed = slides.filter((s) => !on.has(s.n)).map((s) => s.n)
  const says = deckLine(read, slides.length)
  const seen = lastSeen(read)
  return (
    <div style={{ margin: '8px 0 0' }}>
      <p data-deck-line style={{ margin: 0, fontSize: 15, fontWeight: 600, color: t.ink }}>{says}</p>
      {isKnown(read) ? (
        <>
          <div data-strip role="img" aria-label={`${on.size} of the ${slides.length} slides were on their screen`}
            style={{ display: 'grid', gridTemplateColumns: `repeat(${slides.length}, minmax(0, 1fr))`, gap: slides.length > 20 ? 2 : 3, alignItems: 'end', height: 30, margin: '8px 0 6px' }}>
            {slides.map((s) => {
              const r = on.get(s.n)
              return <i key={s.id} style={{ display: 'block', borderRadius: r ? 3 : 0, background: r ? t.primary : t.hairline, height: r ? `${Math.max(20, Math.min(100, (r.seconds / FULL) * 100))}%` : 2 }} />
            })}
          </div>
          <Fold title="Slide by slide" t={t}>
            {seen && seen !== says ? <p style={small(t)}>{seen}</p> : null}
            {!read.reachedEnd && read.furthest && read.last?.slide !== read.furthest ? <p style={small(t)}>{`Got to slide ${read.furthest} of ${read.of}`}</p> : null}
            <ul style={{ ...plain, fontSize: 14, lineHeight: 1.5, color: t.ink }}>
              {read.rows.map((r) => (
                <li key={r.place} style={{ padding: r.kind === 'claim' ? '3px 0 3px 28px' : '3px 0', overflowWrap: 'anywhere' }}>
                  {r.kind === 'slide' ? <b style={{ display: 'inline-block', minWidth: 28 }}>{r.slide}</b> : null}
                  {r.kind === 'slide' ? r.title : `“${r.title}”`}
                  <span style={{ color: t.muted }}>{`, ${list(r.kind === 'gone' && 'no longer in the deck', r.seconds || !r.live ? each(r) : '', r.kind === 'claim' && howOpened(r), liveWords(r))}`}</span>
                </li>
              ))}
            </ul>
            {missed.length ? <p style={small(t)}>{`Not on their screen: slide${missed.length === 1 ? '' : 's'} ${ranges(missed)}`}</p> : null}
          </Fold>
        </>
      ) : null}
    </div>
  )
}

type Row = DeckReads['rows'][number]
/** Of `max`, as a bar. The words beside it say the same. */
const Bar = ({ of, max, t }: { of: number; max: number; t: T }) => (
  <span aria-hidden="true" style={{ display: 'block', height: 8, borderRadius: 4, marginTop: 5, background: t.accentTint, overflow: 'hidden' }}>
    <i style={{ display: 'block', height: '100%', borderRadius: 4, background: t.primary, width: `${max ? (of / max) * 100 : 0}%` }} />
  </span>
)
const seenHere = (r: Row) => (r.lastSeenHere ? `${r.lastSeenHere} last seen here` : '')

function SlideRows({ rows, known, longest, t }: { rows: { id: string; n: number | null; title: string; row?: Row }[]; known: number; longest: number; t: T }) {
  return (
    <ul style={plain}>
      {rows.map(({ id, n, title, row }) => (
        <li key={id} data-slide-row={id} style={{ ...line(t), padding: '10px 0', display: 'flex', gap: 12 }}>
          {n === null ? null : <b style={{ flex: 'none', minWidth: 22, fontSize: 15, color: t.ink }}>{n}</b>}
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 15, lineHeight: 1.4, color: t.ink, overflowWrap: 'anywhere' }}>{title}</span>
            <span style={{ ...small(t), display: 'block' }}>{row ? list(each(row), `${row.readers} of ${known} got there`, seenHere(row), liveWords(row)) : 'Nobody got there'}</span>
            {row ? <Bar of={average(row)} max={longest} t={t} /> : null}
          </span>
        </li>
      ))}
    </ul>
  )
}

function ClaimRows({ rows, known, t }: { rows: Row[]; known: number; t: T }) {
  return (
    <ul style={plain}>
      {rows.map((r) => (
        <li key={r.place} data-claim-row={r.place} style={{ ...line(t), padding: '12px 0', display: 'flex', gap: 14, alignItems: 'center' }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 15, lineHeight: 1.4, color: t.ink, overflowWrap: 'anywhere' }}>{r.title}</span>
            <span style={{ ...small(t), display: 'block' }}>{list(`on slide ${r.slide}`, r.seconds || !r.live ? each(r) : '', howOpened(r), liveWords(r), seenHere(r))}</span>
          </span>
          <span style={{ flex: 'none', width: 92, fontSize: 15, fontWeight: 600, color: t.ink }}>{`${r.readers} of ${known}`}<Bar of={r.readers} max={known} t={t} /></span>
        </li>
      ))}
    </ul>
  )
}

/** The whole answer about one deck. `person` draws one reader's line, a <li>, with their DeckStrip in it. */
export function DeckReaders({ deck, sends, t, look, level: H, person }: {
  deck: DeckNumbers; sends: Send[]; t: T
  /** How a card looks on this screen. */
  look: CSSProperties
  /** The level of its headings, under the heading it stands under. */
  level: 'h2' | 'h3'
  person: (s: Send) => ReactNode
}) {
  const { slides, everyone } = deck
  const by = new Map(everyone.rows.map((r) => [r.place, r]))
  const opened = sends.filter((s) => s.opened)
  const known = opened.filter((s) => s.deck && isKnown(s.deck)).length
  const unknown = opened.length - known
  const comments = sends.reduce((n, s) => n + s.comments.length, 0)
  const all = slides.map((s) => ({ ...s, row: by.get(s.id) }))
  const time = (s: { row?: Row }) => (s.row ? average(s.row) : 0)
  const longest = Math.max(1, ...all.map(time))
  const top = [...all].sort((a, b) => time(b) - time(a) || a.n - b.n).filter((s) => s.row).slice(0, FIRST.slides)
  const isLong = slides.length > FIRST.slides + 1
  const claims = everyone.rows.filter((r) => r.kind === 'claim').sort((a, b) => b.tapped - a.tapped || b.readers - a.readers || b.seconds - a.seconds)
  const gone = everyone.rows.filter((r) => r.kind === 'gone')
  // Who opened it last comes first, and who has not opened it comes last.
  const people = [...sends].sort((a, b) => (b.lastOpenAt ?? '').localeCompare(a.lastOpenAt ?? ''))
  const labeled = slides.length <= LABELED

  const card: CSSProperties = { ...look, borderRadius: 16, padding: '16px clamp(14px, 3%, 26px)', marginTop: 12 }
  const head = (words: string, says: string) => <><H style={{ ...t.heading, margin: 0, fontSize: 21, lineHeight: 1.25, color: t.ink }}>{words}</H><p style={{ ...small(t), margin: '4px 0 14px' }}>{says}</p></>
  const tile = (name: string, big: string, says: string) => (
    <p data-tile={name} style={{ ...look, borderRadius: 16, padding: '13px 15px', margin: 0 }}>
      <span style={{ ...t.heading, display: 'block', fontSize: 28, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums', color: t.ink }}>{big}</span>
      <span style={{ ...small(t), display: 'block' }}>{says}</span>
    </p>
  )
  return (
    <div data-deck-numbers style={{ minWidth: 0 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(138px, 1fr))', gap: 12 }}>
        {tile('opened', `${opened.length} of ${sends.length}`, 'opened it')}
        {tile('end', String(everyone.reachedEnd), 'reached the last slide')}
        {tile('time', opened.length ? short(middle(opened.map((s) => s.activeSeconds))) : 'None yet', 'time on it, the middle of all who opened it')}
        {tile('comments', String(comments), comments === 1 ? 'comment for you' : 'comments for you')}
      </div>
      {unknown ? <p style={{ ...small(t), margin: '12px 2px 0' }}>{`Which slides they read is not known for ${unknown} of them: they read it as one page, or the slides did not start.`}</p> : null}

      {known ? (
        <section style={card}>
          {head('Time on each slide', 'One bar for each slide. The time is the average of the people who got there. Time in an open claim is counted with the claim, and not with its slide.')}
          <div data-bars aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: `repeat(${slides.length}, minmax(0, 1fr))`, gap: labeled ? 'clamp(3px, 1%, 12px)' : 2, height: 160, marginBottom: 16 }}>
            {all.map((s) => (
              <span key={s.id} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 4, minWidth: 0, textAlign: 'center', fontSize: 12, lineHeight: 1.2, whiteSpace: 'nowrap', color: t.muted }}>
                {labeled && s.row ? <b style={{ fontWeight: 600, color: t.ink }}>{short(time(s))}</b> : null}
                <i style={{ display: 'block', borderRadius: s.row ? '5px 5px 2px 2px' : 0, background: s.row ? t.primary : t.hairline, height: s.row ? `${Math.max(3, (time(s) / longest) * 74)}%` : 2 }} />
                <span style={{ display: 'flex', justifyContent: 'center', height: 15 }}>{labeled || s.n === 1 || s.n % 5 === 0 ? s.n : ''}</span>
              </span>
            ))}
          </div>
          {isLong ? (
            <>
              <p style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 600, color: t.ink }}>Where the most time was</p>
              <SlideRows rows={top} known={known} longest={longest} t={t} />
              <Fold name="slides" title={`All ${slides.length} slides, in order`} t={t}><div data-all-slides><SlideRows rows={all} known={known} longest={longest} t={t} /></div></Fold>
            </>
          ) : <div data-all-slides><SlideRows rows={all} known={known} longest={longest} t={t} /></div>}
          {gone.length ? (
            <div data-gone>
              <Fold name="gone" title={`No longer in the deck (${gone.length})`} t={t}><SlideRows rows={gone.map((row) => ({ id: row.place, n: null, title: row.title, row }))} known={known} longest={longest} t={t} /></Fold>
            </div>
          ) : null}
        </section>
      ) : null}

      {claims.length ? (
        <section style={card}>
          {head('The claims people opened', 'What they wanted proof of, the one opened most from its slide first.')}
          <ClaimRows rows={claims.slice(0, FIRST.claims)} known={known} t={t} />
          {claims.length > FIRST.claims ? <Fold name="claims" title={`${claims.length - FIRST.claims} more`} t={t}><ClaimRows rows={claims.slice(FIRST.claims)} known={known} t={t} /></Fold> : null}
        </section>
      ) : null}
      {everyone.rows.some((r) => r.live) ? <p style={{ ...small(t), margin: '12px 2px 0' }}>A live page is another site, and what a reader does inside it cannot be seen from here. Its time is counted for about a minute after their last touch outside it, so it can be more than shown.</p> : null}

      <section style={card}>
        {head('Each person', `One bar for each slide, full at ${words(FULL)} or more. A flat line is a slide that was not on their screen.`)}
        <ul style={{ ...plain, ...line(t) }}>{people.slice(0, FIRST.people).map(person)}</ul>
        {people.length > FIRST.people ? <Fold name="people" title={`${people.length - FIRST.people} more`} t={t}><ul style={plain}>{people.slice(FIRST.people).map(person)}</ul></Fold> : null}
      </section>
    </div>
  )
}
