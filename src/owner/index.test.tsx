// The owner's view draws the hub as the analytics rules read it, with the app's theme, Back row and address. The data
// is the module's own in-memory stores; Firestore is never touched.
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createMemoryStateStore, memoryRecipientsStore, type ArtifactListItem } from '../artifacts/index.js'
import { fetchSends, type Sends } from '../analytics/index.js'
import { ArtifactsTile, type ArtifactsTileTheme } from './index.js'

const DAY = 86_400_000
const NOW = new Date()
const ago = (d: number) => new Date(NOW.getTime() - d * DAY).toISOString()
const theme: ArtifactsTileTheme = {
  card: '#ffffff', ink: '#111111', muted: '#666666', hairline: '#dddddd', accentSoft: '#99bbff', accentTint: '#eef3ff',
  danger: '#aa2222', primary: '#222244', onPrimary: '#fafafa', heading: { fontFamily: 'Serif Face', fontWeight: 600 },
}

async function data(): Promise<Sends> {
  const recipients = memoryRecipientsStore()
  const state = createMemoryStateStore()
  const [, kim, lee] = await recipients.add('plan', [{ label: 'Me', owner: true }, { label: 'Kim' }, { label: 'Lee' }])
  await recipients.setSent!('plan', [kim.rid, lee.rid], ago(6))
  await recipients.recordView({ artifactId: 'plan', rid: kim.rid, session: 's1', device: 'd1', at: ago(5), addSeconds: 45 })
  await state.append({ artifactId: 'plan', slot: 'comments', writer: { key: `r:${kim.rid}`, name: 'Kim' } as never, value: { body: 'Ship it.' } })
  const page: ArtifactListItem = { id: 'plan', title: 'The plan', summary: '', template: 'document', createdAt: ago(6), updatedAt: ago(6), views: 0 }
  return fetchSends({ site: 'https://hub.example.com', pagePrefix: '/', quietDays: 3 },
    { recipients, state, pages: { list: async (k) => (k === 'document' ? [page] : []), get: async () => page as never } }, NOW)
}
const notFound = (): never => { throw new Error('NOT_FOUND') }
const render = async (query: Record<string, string> = {}, more: Partial<Parameters<typeof ArtifactsTile>[0]> = {}) =>
  new DOMParser().parseFromString(renderToStaticMarkup(ArtifactsTile({
    data: await data(), query, title: 'Artifact analytics', theme, back: (href) => <a data-back href={href}>Back</a>, notFound, ...more,
  })), 'text/html')

// Whether an element shows below Tailwind's lg breakpoint (a phone) and from it up (a desktop), from its own classes
// and its ancestors': the screen has no client script, so the classes are the whole of what decides it.
const classes = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/)
const chain = (el: Element) => { const out: Element[] = []; for (let e: Element | null = el; e; e = e.parentElement) out.push(e); return out }
const onPhone = (el: Element) => chain(el).every((e) => !classes(e).includes('hidden') && !classes(e).includes('max-lg:hidden'))
const onDesktop = (el: Element) => chain(el).every((e) => {
  const c = classes(e)
  return !c.includes('lg:hidden') && (!c.includes('hidden') || c.some((x) => /^lg:(block|flex|grid|inline|inline-block)$/.test(x)))
})
const LISTS = '[data-view="needs"], [data-view="feed"], [data-view="waiting"], [data-view="pages"], [data-view="board"]'
const phoneLists = (d: Document) => [...d.querySelectorAll(LISTS)].filter(onPhone).map((e) => e.getAttribute('data-view'))

/** A hub with one page sent to 25 people six days ago, none of whom opened it: 25 waiting, 25 sends in the feed. */
async function many(): Promise<Sends> {
  const recipients = memoryRecipientsStore()
  const added = await recipients.add('big', Array.from({ length: 25 }, (_, i) => ({ label: `Reader ${String(i + 1).padStart(2, '0')}` })))
  await recipients.setSent!('big', added.map((r) => r.rid), ago(6))
  const page: ArtifactListItem = { id: 'big', title: 'The big send', summary: '', template: 'document', createdAt: ago(6), updatedAt: ago(6), views: 0 }
  return fetchSends({ site: 'https://hub.example.com', pagePrefix: '/', quietDays: 3 },
    { recipients, state: createMemoryStateStore(), pages: { list: async (k) => (k === 'document' ? [page] : []), get: async () => page as never } }, NOW)
}
const renderMany = async (query: Record<string, string> = {}) =>
  new DOMParser().parseFromString(renderToStaticMarkup(ArtifactsTile({
    data: await many(), query, title: 'Artifact analytics', theme, back: () => null, notFound,
  })), 'text/html')

describe('ArtifactsTile on a phone: one list at a time (the operator, 2026-11-09: "It\'s like a giant scroll")', () => {
  it('opens on Needs you: the waiting send and the comment, and no other list', async () => {
    const d = await render()
    expect(phoneLists(d)).toEqual(['needs'])
    const rows = [...d.querySelectorAll('[data-view="needs"] [data-needs]')]
    expect(rows.map((r) => r.getAttribute('data-needs'))).toEqual(['comment', 'waiting'])
    expect(rows[0].textContent).toContain('Ship it.')
    expect(rows[1].textContent).toContain('Lee')
  })
  it('says "Nothing needs you" when nothing is waiting and nobody commented', async () => {
    const d = await render({ waiting: '1', q: 'nobody-matches-this' })
    expect(d.querySelector('[data-view="needs"]')!.textContent).toContain('Nothing needs you')
    expect(d.querySelectorAll('[data-view="needs"] [data-needs]')).toHaveLength(0)
  })
  it('draws only the chosen tab\'s list: Activity, Outcomes', async () => {
    expect(phoneLists(await render({ tab: 'activity' }))).toEqual(['feed'])
    expect(phoneLists(await render({ view: 'outcomes' }))).toEqual(['board'])
    // The old Waiting on tab's address still lands somewhere: Needs you.
    expect(phoneLists(await render({ tab: 'waiting' }))).toEqual(['needs'])
  })
  it('shows the first 10 rows of a list and a Show more that adds the next 10', async () => {
    const d = await renderMany()
    expect([...d.querySelectorAll('[data-view="needs"] [data-needs]')].filter(onPhone)).toHaveLength(10)
    const more = [...d.querySelectorAll('[data-view="needs"] a[data-show-more]')].filter(onPhone)
    expect(more).toHaveLength(1)
    expect(more[0].textContent).toBe('Show more')
    const next = new URL(more[0].getAttribute('href')!, 'https://x.test')
    expect(next.searchParams.get('n')).toBe('20')
    expect(next.searchParams.get('tab')).toBe('needs')
    const d20 = await renderMany({ tab: 'needs', n: '20' })
    expect([...d20.querySelectorAll('[data-view="needs"] [data-needs]')].filter(onPhone)).toHaveLength(20)
    const d30 = await renderMany({ tab: 'needs', n: '30' })
    expect([...d30.querySelectorAll('[data-view="needs"] [data-needs]')].filter(onPhone)).toHaveLength(25)
    expect([...d30.querySelectorAll('[data-view="needs"] a[data-show-more]')]).toHaveLength(0)
    // Activity and the outcome board page the same way.
    const feed = await renderMany({ tab: 'activity' })
    expect([...feed.querySelectorAll('[data-view="feed"] [data-event]')].filter(onPhone)).toHaveLength(10)
    expect(new URL([...feed.querySelectorAll('[data-view="feed"] a[data-show-more]')].filter(onPhone)[0].getAttribute('href')!, 'https://x.test').searchParams.get('tab')).toBe('activity')
    const board = await renderMany({ view: 'outcomes' })
    expect([...board.querySelectorAll('[data-outcome="not-opened"] [data-card]')].filter(onPhone)).toHaveLength(10)
    expect([...board.querySelectorAll('[data-outcome="not-opened"] a[data-show-more]')].filter(onPhone)).toHaveLength(1)
  })
  it('makes the counts links: waiting opens Needs you, opened opens Outcomes', async () => {
    const d = await render()
    const waiting = d.querySelector('a[data-count="waiting"]')!
    expect(new URL(waiting.getAttribute('href')!, 'https://x.test').searchParams.get('tab')).toBe('needs')
    expect(waiting.textContent).toContain('waiting')
    const opened = d.querySelector('a[data-count="opened"]')!
    expect(new URL(opened.getAttribute('href')!, 'https://x.test').searchParams.get('view')).toBe('outcomes')
  })
})

describe('ArtifactsTile on a desktop', () => {
  it('draws the filters as one line over the feed and Waiting on, which stand side by side, every row up to 30, Load more past it', async () => {
    const d = await renderMany()
    const cols = d.querySelector('[data-columns]')!
    expect(classes(cols)).toContain('lg:grid-cols-[minmax(0,1fr)_22rem]')
    for (const v of ['feed', 'waiting']) expect(onDesktop(cols.querySelector(`[data-view="${v}"]`)!)).toBe(true)
    const filters = d.querySelector('[data-view="filters"]')!
    expect(onDesktop(filters)).toBe(true); expect(onPhone(filters)).toBe(false)
    // Over the columns, never beside them: a quarter of the page went to six fields.
    expect(cols.contains(filters)).toBe(false)
    expect(filters.compareDocumentPosition(cols) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(classes(filters.querySelector('form')!)).toContain('flex')
    expect(d.querySelector('[data-view="needs"]') === null || !onDesktop(d.querySelector('[data-view="needs"]')!)).toBe(true)
    expect([...d.querySelectorAll('[data-view="feed"] [data-event]')].filter(onDesktop)).toHaveLength(25)
    expect([...d.querySelectorAll('[data-view="waiting"] [data-waiting]')].filter(onDesktop)).toHaveLength(25)
    expect([...d.querySelectorAll('a[data-show-more]')].filter(onDesktop)).toHaveLength(0)
    const outcomes = await renderMany({ view: 'outcomes' })
    // All six stages are in sight: three and three, then six across where there is room for their words. None is off the edge.
    expect(classes(outcomes.querySelector('[data-view="board"]')!)).toEqual(expect.arrayContaining(['lg:grid', 'lg:grid-cols-3', '2xl:grid-cols-6']))
    expect(outcomes.querySelector('[data-view="board"]')!.className).not.toContain('overflow-x')
    // One column per rung of OUTCOMES: six since `listened` (0.74.0).
    expect([...outcomes.querySelectorAll('[data-outcome]')].filter(onDesktop)).toHaveLength(6)
  })
})

describe('ArtifactsTile', () => {
  it('draws the home: counts, the feed and Waiting on, under the app\'s title and Back row', async () => {
    const d = await render()
    expect(d.querySelector('h1')!.textContent).toBe('Artifact analytics')
    expect(d.querySelector('[data-back]')!.getAttribute('href')).toBe('/')
    expect(d.querySelector('[data-count="opened"]')!.textContent).toMatch(/^1 of 2/)
    expect([...d.querySelectorAll('[data-view="feed"] [data-event]')].map((e) => e.getAttribute('data-event'))).toContain('commented')
    expect([...d.querySelectorAll('[data-waiting]')].map((e) => e.getAttribute('data-waiting'))).toEqual(['Lee@plan'])
  })
  it('draws ONE row of view tabs: Needs you, Activity and Outcomes on a phone, Activity and Outcomes on a desktop', async () => {
    const d = await render()
    const rows = d.querySelectorAll('nav[data-view-switch], nav[data-tabs]')
    expect(rows.length).toBe(1)
    const links = [...rows[0].querySelectorAll('a')]
    const phone = links.filter(onPhone).map((a) => a.textContent)
    expect(phone).toEqual(['Needs you 2', 'Activity', 'Outcomes'])
    expect(phone.filter((l) => l === 'Activity').length).toBe(1)
    expect(links.filter(onDesktop).map((a) => a.textContent)).toEqual(['Activity', 'Outcomes'])
    // Needs you is the phone's default tab; the desktop's Activity is current as it always was.
    expect(links.filter((a) => onPhone(a) && a.getAttribute('aria-current') === 'page').map((a) => a.textContent)).toEqual(['Needs you 2'])
    expect(links.filter((a) => onDesktop(a) && a.getAttribute('aria-current') === 'page').map((a) => a.textContent)).toEqual(['Activity'])
  })
  it('points every link and the filter form at basePath, and draws in the theme', async () => {
    const d = await render({}, { basePath: '/owner', homeHref: '/hub' })
    expect(d.querySelector('[data-back]')!.getAttribute('href')).toBe('/hub')
    expect(d.querySelector('a[href="/owner?p=plan"]')).not.toBeNull()
    expect(d.querySelector('a[href="/owner?who=name%3Akim"]')).not.toBeNull()
    expect(d.querySelector('form')!.getAttribute('action')).toBe('/owner')
    expect((d.querySelector('h1') as HTMLElement).style.fontFamily).toBe('Serif Face')
  })
  it('opens one page\'s readers and one person\'s timeline, and calls notFound for neither', async () => {
    const page = await render({ p: 'plan' })
    expect([...page.querySelectorAll('[data-reader]')].map((e) => e.getAttribute('data-reader'))).toEqual(['Kim', 'Lee'])
    expect(page.querySelector('[data-back]')!.getAttribute('href')).toBe('/artifacts')
    expect((await render({ who: 'name:kim' })).querySelector('[data-timeline="plan"]')).not.toBeNull()
    await expect(render({ p: 'nope' })).rejects.toThrow('NOT_FOUND')
    await expect(render({ who: 'nobody' })).rejects.toThrow('NOT_FOUND')
  })
  it('draws the outcome board with a Draft ready link only where the app says there is one', async () => {
    const d = await render({ view: 'outcomes' }, { draftHref: (s) => (s.label === 'Lee' ? '/drafts/lee' : null) })
    expect(d.querySelector('[data-outcome="not-opened"] [data-card="Lee@plan"] a[data-draft]')!.getAttribute('href')).toBe('/drafts/lee')
    expect(d.querySelectorAll('a[data-draft]')).toHaveLength(1)
  })
})

describe('ArtifactsTile in an app\'s own look', () => {
  const every: Record<string, string>[] = [{}, { tab: 'activity' }, { view: 'outcomes' }, { p: 'plan' }, { who: 'name:kim' }]
  const text = (d: Document) => d.body.textContent ?? ''

  it('draws the app\'s own header in every view when it is given one, and then none of its own', async () => {
    const seen: string[] = []
    const header = (h: { title: string; back: string; note: string }) => { seen.push(`${h.title}|${h.back}|${h.note.slice(0, 17)}`); return <header data-app-header><h1>{h.title}</h1></header> }
    for (const q of every) {
      const d = await render(q, { header })
      expect(d.querySelectorAll('h1')).toHaveLength(1)
      expect(d.querySelector('[data-app-header]')).not.toBeNull()
      expect(d.querySelector('[data-back]')).toBeNull()
    }
    expect(seen).toEqual([
      'Artifact analytics|/|Read from the hub', 'Artifact analytics|/|Read from the hub', 'Artifact analytics|/|Read from the hub',
      'The plan|/artifacts|Read from the hub', 'Kim|/artifacts|Read from the hub',
    ])
  })
  it('puts the app\'s face beside each person it names, once a row, and hides it from a screen reader', async () => {
    const d = await render({ tab: 'activity' }, { face: (name) => <i data-face={name} /> })
    const rows = [...d.querySelectorAll('[data-view="feed"] [data-event]')]
    expect(rows.length).toBeGreaterThan(1)
    for (const r of rows) expect(r.querySelectorAll('[data-face]')).toHaveLength(1)
    expect([...d.querySelectorAll('[data-face]')].every((f) => f.closest('[aria-hidden="true"]'))).toBe(true)
    // Without one nothing is drawn, so a hub with no faces keeps its rows as they are.
    expect((await render()).querySelector('[aria-hidden="true"] [data-face]')).toBeNull()
  })
  it('says a list of facts with commas: no middle dot in any view', async () => {
    for (const q of every) expect(text(await render(q))).not.toContain('·')
  })
  it('takes the app\'s margin, raise and fields from its theme variables, and falls back to the thin line', async () => {
    const html = renderToStaticMarkup(ArtifactsTile({ data: await data(), query: {}, title: 'T', theme, back: () => null, notFound }))
    expect(html).toContain('var(--elev-1, inset 0 0 0 1px #dddddd)')
    expect(html).toContain('px-[var(--ss-gutter,1.25rem)]')
    expect(html).not.toMatch(/\bpx-5\b/)
    expect(html).toContain('var(--field, #ffffff)')
  })
  it('gives each stage a ground of its own: the app\'s well is a shadow, never read as a colour, which drew nothing', async () => {
    const col = (await render({ view: 'outcomes' })).querySelector('[data-outcome]')!.getAttribute('style')!
    expect(col).toContain('box-shadow:var(--well, none)')
    expect(col).toMatch(/background-color:color-mix\(in srgb, #dddddd 33%, transparent\)/)
  })
  it('keeps "Met its goal" inside its card, however narrow the column: the label takes a line of its own', async () => {
    const d = await render({ view: 'outcomes' })
    const goal = [...d.querySelectorAll('[data-view="board"] li span')].find((e) => e.textContent === 'Met its goal')!
    expect(classes(goal.parentElement!)).toContain('flex-wrap')
  })
  it('writes what a person types or picks in plain weight, not in the weight of the label around it', async () => {
    for (const f of (await render()).querySelectorAll('label > select, label > input:not([type="checkbox"])')) expect(classes(f)).toContain('font-normal')
  })
  it('says what is late with its number and its words, never with a red box', async () => {
    const d = await render()
    const waiting = d.querySelector('[data-count="waiting"]') as HTMLElement
    expect(waiting.getAttribute('style')).not.toContain('#aa2222')
    expect(waiting.querySelector('span')!.getAttribute('style')).toMatch(/#aa2222|rgb\(170, 34, 34\)/)
    expect(d.querySelector('[data-waiting]')!.getAttribute('style') ?? '').not.toContain('#aa2222')
  })
  it('folds the phone\'s filters under a line with its own arrow, not the browser\'s triangle', async () => {
    const s = (await render()).querySelector('details > summary')!
    expect(classes(s)).toContain('list-none')
    expect(classes(s)).toContain('[&::-webkit-details-marker]:hidden')
    expect(s.querySelector('svg')).not.toBeNull()
  })
})

// ---- a deck: who read it, by slide and by claim (Ana, Ben and Dana are made up) ----
const DECK = `Words.

## What it is {#what}

It [learns from you][^learns].

${Array.from({ length: 6 }, (_, i) => `## Slide ${i + 3} {#s${i + 3}}\n\nWords.\n`).join('\n')}
## Ask us {#ask}

We [answer in a day][^day].

[^learns]:
    ### The proof page's own heading

    From your calls.
[^day]: Every time.
`
const OLD_DECK = '## What it is {#what}\n\nWords.\n\n## The price {#price}\n\nWords.\n'
type Seen = Partial<{ version: number; places: Record<string, number>; live: Record<string, number>; opened: { place: string; how: 'tap' | 'search' }[]; at: string }>
async function deckHub(seen: Record<string, Seen | null>, { markdown = DECK, isDeck = true, shared = [] as string[], broken = false, sent = 6 } = {}) {
  const recipients = memoryRecipientsStore()
  const names = Object.keys(seen)
  const added = await recipients.add('talk', names.map((label) => ({ label, ...(shared.includes(label) ? { group: true } : {}) })))
  await recipients.setSent!('talk', '*', ago(sent))
  for (const r of added) {
    const s = seen[r.label]
    if (s) await recipients.recordView({ artifactId: 'talk', rid: r.rid, session: 's1', device: r.rid, at: ago(1), addSeconds: 60, ...(Object.keys(s).length ? { deck: { report: 1, version: 2, places: {}, live: {}, opened: [], ...s } } : {}) })
  }
  const page: ArtifactListItem = { id: 'talk', title: 'The talk', summary: '', template: 'document', createdAt: ago(6), updatedAt: ago(6), views: 0 }
  const version = vi.fn(async (n: number) => { if (broken) throw new Error('away'); return (n === 1 ? { version: 1, at: ago(6), markdown: OLD_DECK, title: 'The first talk' } : null) })
  const hub = { recipients, state: createMemoryStateStore(), pages: { list: async (k: string) => (k === 'document' ? [page] : []), get: async () => ({ ...page, ...(isDeck ? { format: 'deck' } : {}), version: 2, markdown }) as never, version: (_: string, n: number) => version(n) } }
  const fetch = (asked?: { page?: string; person?: string }) => fetchSends({ site: 'https://hub.example.com', pagePrefix: '/', quietDays: 3 }, hub, NOW, asked)
  const draw = async (query: Record<string, string> = { p: 'talk' }, asked: { page?: string; person?: string } = { page: query.p, person: query.who }) =>
    new DOMParser().parseFromString(renderToStaticMarkup(ArtifactsTile({ data: await fetch(asked), query, title: 'Artifact analytics', theme, back: () => null, notFound })), 'text/html')
  return { fetch, draw, version }
}
const SEEN: Record<string, Seen | null> = {
  Ana: { places: { cover: 4, what: 20, 'what/learns': 30, s3: 2, ask: 0, s8: 9 }, live: { 'what/learns': 70 }, opened: [{ place: 'what/learns', how: 'tap' }, { place: 'what/learns', how: 'tap' }], at: 's8' },
  Ben: { places: { cover: 6, what: 40, 'ask/day': 5, ask: 1 }, opened: [{ place: 'ask/day', how: 'search' }], at: 'what' },
  Dana: null,
}
const text = (d: Document | Element, s: string) => d.querySelector(s)?.textContent ?? ''

describe('a deck\'s readers, by slide and by claim', () => {
  it('shows each slide with its time, how many got there, and how many were last seen there', async () => {
    const d = await (await deckHub(SEEN)).draw()
    expect([...d.querySelectorAll('[data-all-slides] [data-slide-row]')].map((e) => e.getAttribute('data-slide-row'))).toEqual(['cover', 'what', 's3', 's4', 's5', 's6', 's7', 's8', 'ask'])
    const slide = (id: string) => text(d, `[data-all-slides] [data-slide-row="${id}"]`)
    expect(slide('what')).toContain('What it is')
    expect(slide('what')).toContain('30 s each')
    expect(slide('what')).toContain('2 of 2 got there')
    expect(slide('what')).toContain('1 last seen here')
    expect(slide('s3')).toContain('1 of 2 got there')
    expect(slide('s4')).toContain('Nobody got there')
    expect(text(d, '[data-tile="opened"]')).toContain('2 of 3')
    expect(text(d, '[data-tile="end"]')).toBe('2 of 2reached the last slide')
    expect(text(d, '[data-tile="time"]')).toMatch(/^1 min/)
    // The seconds of a slide leave out those of its claims, and the screen says so.
    expect(d.body.textContent).toContain('Time in an open claim is counted with the claim, and not with its slide.')
  })
  it('shows the claims that were opened by their own words, most taps first, with the time on a live page in words', async () => {
    const d = await (await deckHub(SEEN)).draw()
    const claims = [...d.querySelectorAll('[data-claim-row]')]
    expect(claims.map((e) => e.getAttribute('data-claim-row'))).toEqual(['what/learns', 'ask/day'])
    expect(claims[0].textContent).toContain('learns from you')
    expect(d.body.textContent).not.toContain('own heading')
    expect(claims[0].textContent).toContain('opened from the slide 2 times')
    expect(claims[0].textContent).toContain('had the live page open for 1 min 10 s')
    expect(claims[1].textContent).toContain('opened from Contents or a link')
    expect(d.body.textContent!.split('for about a minute after').length).toBe(2)
  })
  it('gives each person one line with a strip of their own, which says in words what it shows', async () => {
    const d = await (await deckHub(SEEN)).draw()
    expect([...d.querySelectorAll('[data-reader]')].map((e) => e.getAttribute('data-reader')).sort()).toEqual(['Ana', 'Ben', 'Dana'])
    const ana = d.querySelector('[data-reader="Ana"]')!
    expect(text(ana, '[data-deck-line]')).toBe('Reached the end')
    expect(ana.querySelectorAll('[data-strip] > i').length).toBe(9)
    expect(ana.querySelector('[data-strip]')!.getAttribute('aria-label')).toBe('5 of the 9 slides were on their screen')
    expect(text(ana, 'details')).toContain('Last seen on slide 8')
    expect(text(ana, 'details')).toContain('Not on their screen: slides 4 to 7')
    const dana = d.querySelector('[data-reader="Dana"]')!
    expect(dana.textContent).toContain('Not opened')
    expect(dana.querySelector('[data-strip], [data-deck-line]')).toBeNull()
  })
  it('says where a reader was last, in a claim too, and never judges', async () => {
    const d = await (await deckHub({ Ana: { places: { cover: 1, s8: 9 }, at: 's8' }, Ben: { places: { what: 1, 'what/learns': 5 }, at: 'what/learns' } })).draw()
    expect(text(d, '[data-reader="Ana"] [data-deck-line]')).toBe('Last seen on slide 8')
    expect(text(d, '[data-reader="Ben"] [data-deck-line]')).toBe('Last seen on slide 2, in “learns from you”')
    expect(text(d, '[data-claim-row="what/learns"]')).toContain('1 last seen here')
    expect(text(d, '[data-slide-row="what"]')).not.toContain('last seen here')
    expect(d.body.textContent).not.toMatch(/stopped at|\bleft\b|finished|%/i)
  })
  it('has a reader whose slides are not known as having read it, with no strip and no 0', async () => {
    const d = await (await deckHub({ Ana: {}, Ben: { places: { nowhere: 20 }, at: 'nowhere' } })).draw()
    for (const who of ['Ana', 'Ben']) {
      expect(text(d, `[data-reader="${who}"] [data-deck-line]`)).toBe('Read it. Which slides is not known.')
      expect(d.querySelector(`[data-reader="${who}"] [data-strip]`)).toBeNull()
    }
    expect(d.body.textContent).not.toContain('nowhere')
    expect(d.body.textContent).toContain('Which slides they read is not known')
  })
  it('keeps a slide that is gone apart, with its old title, and says that a reader had another version', async () => {
    const d = await (await deckHub({ Ana: { version: 1, places: { cover: 1, what: 3, price: 12 }, at: 'price' } })).draw()
    expect(text(d, '[data-gone]')).toContain('No longer in the deck')
    expect(text(d, '[data-gone] [data-slide-row="price"]')).toContain('The price')
    expect(text(d, '[data-reader="Ana"] [data-deck-line]')).toBe('Reached the end, when it had 3 slides')
    expect(text(d, '[data-reader="Ana"] details')).toContain('Last seen on “The price”, no longer in the deck')
  })
  it('counts the last slide as the deck is now, so the count and the list agree', async () => {
    const d = await (await deckHub({ Ana: { version: 1, places: { cover: 1, price: 12 }, at: 'price' }, Ben: { places: { ask: 3 }, at: 'ask' } })).draw()
    expect(text(d, '[data-tile="end"]')).toContain('1 of 2')
    expect(text(d, '[data-all-slides] [data-slide-row="ask"]')).toContain('1 of 2 got there')
    expect(text(d, '[data-reader="Ana"] [data-deck-line]')).toBe('Reached the end, when it had 3 slides')
  })
  it('says the last slide is not known, and never 0, when nobody\'s slides are', async () => {
    expect(text(await (await deckHub({ Ana: {} })).draw(), '[data-tile="end"]')).toContain('Not known')
    expect(text(await (await deckHub({ Ana: { places: { what: 2 }, at: 'what' } })).draw(), '[data-tile="end"]')).toContain('0 of 1')
  })
  it('leaves a shared link out of what is said of people, and gives it a line of its own', async () => {
    const d = await (await deckHub({ ...SEEN, 'The team': { places: { cover: 10, what: 900, ask: 100 }, at: 'ask' } }, { shared: ['The team'] })).draw()
    expect(text(d, '[data-tile="opened"]')).toContain('2 of 3')
    expect(text(d, '[data-tile="end"]')).toContain('2 of 2')
    expect(text(d, '[data-all-slides] [data-slide-row="what"]')).toContain('30 s each, 2 of 2 got there')
    expect(text(d, '[data-all-slides] [data-slide-row="ask"]')).not.toContain('last seen')
    expect(text(d, '[data-shared-note]')).toBe('1 shared link is left out of these numbers, because more than one person can open it. It has a line of its own below.')
    const team = d.querySelector('[data-reader="The team"]')!
    expect(text(team, '[data-deck-line]')).toBe('Shared link, 1 device, 1 min in total')
    expect(team.textContent).not.toMatch(/Last seen|Reached|their screen|each/)
    expect(text(team, 'details')).toContain('Not opened: slides 3 to 8')
  })
  it('with shared links alone it shows the total time on each slide, and says it is a total', async () => {
    const d = await (await deckHub({ 'The team': { places: { cover: 10, what: 900, 'what/learns': 65 }, opened: [{ place: 'what/learns', how: 'tap' }], at: 'what' } }, { shared: ['The team'] })).draw()
    expect(text(d, '[data-tile="opened"]')).toBe('1 of 1shared link opened')
    expect(text(d, '[data-tile="end"]')).toContain('Not known')
    expect(text(d, '[data-tile="time"]')).toBe('1 minin total, on the shared link')
    expect(text(d, '[data-all-slides] [data-slide-row="what"]')).toContain('15 min in total')
    expect(text(d, '[data-claim-row="what/learns"]')).toContain('1 min 5 s in total')
    expect(text(d, '[data-shared-note]')).toContain('How many people opened it is not known')
    expect(d.body.textContent).not.toMatch(/got there|each,|last seen|average/i)
  })
  it('draws a claim that is gone as a claim, with how it was opened', async () => {
    const d = await (await deckHub({ Ana: { places: { cover: 1, 'what/learns': 4 }, opened: [{ place: 'what/learns', how: 'tap' }], version: 1, at: 'cover' } }, { markdown: OLD_DECK })).draw()
    // The claim is in no version that is read, so it is left out; in the older one below it is there.
    expect(d.querySelector('[data-gone]')).toBeNull()
    const hub = await deckHub({ Ana: { version: 1, places: { 'what/learns': 4, price: 2 }, opened: [{ place: 'what/learns', how: 'tap' }], at: 'cover' } }, { markdown: OLD_DECK })
    hub.version.mockImplementation(async () => ({ version: 1, at: '', markdown: DECK, title: 'The first talk' }))
    const e = await hub.draw()
    const claim = text(e, '[data-gone] [data-claim-row="what/learns"]')
    expect(claim).toContain('learns from you')
    expect(claim).toContain('opened from the slide once')
    expect(claim).not.toContain('null')
    expect(e.querySelector('[data-gone] [data-slide-row="what/learns"]')).toBeNull()
  })
  it('says it when an older version could not be read, and shows the rest', async () => {
    const d = await (await deckHub({ Ana: { version: 1, places: { what: 3, price: 12 }, at: 'price' } }, { broken: true })).draw()
    expect(text(d, '[data-not-read]')).toContain('could not be read')
    expect(text(d, '[data-all-slides] [data-slide-row="what"]')).toContain('1 of 1 got there')
  })
  it('reads no older version for a visit from before the send', async () => {
    const early = await deckHub({ Ana: { version: 1, places: { price: 3 } } }, { sent: 0 })
    await early.fetch({ page: 'talk' })
    expect(early.version).not.toHaveBeenCalled()
  })
  it('stays short with 40 slides and 60 readers: the longest slides and the latest readers first, the rest folded', async () => {
    const forty = Array.from({ length: 39 }, (_, i) => `## Slide ${i + 2} {#s${i + 2}}\n\nWords.\n`).join('\n')
    const seen = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`Reader ${i + 1}`, { places: { cover: 2, [`s${(i % 39) + 2}`]: (i % 39) + 1 }, at: 'cover' }]))
    const d = await (await deckHub(seen, { markdown: forty })).draw()
    const unfolded = (s: string) => [...d.querySelectorAll(s)].filter((e) => !e.parentElement!.closest('details'))
    expect(unfolded('[data-slide-row]').map((e) => e.getAttribute('data-slide-row'))).toEqual(['s40', 's39', 's38', 's37', 's36'])
    expect(unfolded('[data-reader]').length).toBe(10)
    expect(d.querySelectorAll('[data-reader]').length).toBe(60)
    expect(d.querySelectorAll('[data-all-slides] [data-slide-row]').length).toBe(40)
  }, 30_000)
  it('reads the older versions once each, and only when this deck or this person is asked for', async () => {
    const hub = await deckHub({ Ana: { version: 1, places: { price: 3 } }, Ben: { version: 1, places: { price: 3 } } })
    const plain = await hub.fetch()
    expect([plain.decks, plain.sends.some((s) => s.deck)]).toEqual([undefined, false])
    expect((await hub.fetch({ page: 'other', person: 'name:kim' })).decks).toBeUndefined()
    expect(hub.version).not.toHaveBeenCalled()
    expect((await hub.fetch({ page: 'talk' })).sends.map((s) => s.deck?.furthest)).toEqual([3, 3])
    expect(hub.version.mock.calls).toEqual([[1]])
    const d = await hub.draw({ who: 'name:ana' })
    expect(text(d, '[data-timeline="talk"] [data-deck-line]')).toBe('Reached the end, when it had 3 slides')
  })
  it('a page that is no deck has the list it had', async () => {
    const hub = await deckHub(SEEN, { isDeck: false })
    const d = await hub.draw()
    expect(d.querySelector('[data-deck-numbers], [data-strip], [data-deck-line], details')).toBeNull()
    expect((await hub.fetch({ page: 'talk' })).decks).toBeUndefined()
  })
})
