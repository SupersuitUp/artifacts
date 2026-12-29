// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://hub.example.com/"}
// The address of a page can hold what opens it: a password (?key=), a reader's own link (?r=). This runs the real
// posthog-js and its real recorder, with a stand-in for the network, and reads all that would have left the browser.
import { gunzipSync } from 'node:zlib'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PostHog } from 'posthog-js'
import { posthogInitOptions } from './page-analytics.js'
import type { PageKind } from './analytics-plan.js'

const host = 'https://ingest.example.com'
const SECRET = /zebra/i
const HUB = 'https://hub.example.com'
const link = (q: string) => `${HUB}/abcd2345${q}`
/** Each page as it is opened: its address, and an address in its markup that opens another. */
const PAGES: [string, PageKind, string][] = [
  ['a password page', 'password', '?key=zebra-1&utm_source=mail'],
  ['a tracked page', 'per-reader', '?r=zebra.1&utm_source=mail'],
  ['a public page that somebody opened with a key', 'public', '?key=zebra-1&utm_source=mail'],
]

let ph: PostHog | null = null
let n = 0
type Sent = { url: string; body: string }
let sent: Sent[] = []
/** Text as it was before the library packed it: a replay's parts are gzip, one character for each byte. */
const unpacked = (v: unknown): unknown => {
  if (typeof v === 'string') return v.startsWith('\x1f\x8b') ? unpacked(JSON.parse(gunzipSync(Buffer.from(v, 'latin1')).toString())) : v
  if (Array.isArray(v)) return v.map(unpacked)
  return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpacked(x)])) : v
}
const readable = (body: string) => { try { return JSON.stringify(unpacked(JSON.parse(body))) } catch { return body } }
/** What the page's own library sent. One from a test before it can still hear a click. */
const own = (at = '') => sent.filter((s) => s.url.includes(at) && [s.url, s.body].some((x) => x.includes(`phc_secret${n}"`) || x.includes(`phc_secret${n}&`)))
const left = (at = '') => own(at).map((s) => `${s.url} ${readable(s.body)}`).join('\n')

/** A browser's storage, empty. */
function store() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)) }, removeItem: (k: string) => { m.delete(k) }, clear: () => m.clear(), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size } }
}

beforeAll(async () => { await import('posthog-js/dist/lazy-recorder.js' as string) })
beforeEach(() => {
  sent = []
  for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { configurable: true, value: store() })
  for (const c of document.cookie.split('; ')) document.cookie = `${c.split('=')[0]}=; Max-Age=0; path=/`
  const net = async (url: unknown, init?: RequestInit) => {
    sent.push({ url: String(url), body: init?.body ? (typeof init.body === 'string' ? init.body : await new Response(init.body as Blob).text()) : '' })
    return new Response('{"featureFlags":{}}', { status: 200 })
  }
  vi.stubGlobal('fetch', net)
  window.fetch = net as never
})
afterEach(() => { ph?.stopSessionRecording(); ph?.opt_out_capturing(); ph = null; vi.unstubAllGlobals() })

async function open(kind: PageKind, query: string, more: Record<string, unknown> = {}) {
  history.replaceState({}, '', `/abcd2345${query}`)
  document.head.innerHTML = `<meta property="og:url" content="${link(query)}">`
  document.body.innerHTML = `<p><a id="go" href="${link('?key=zebra-2&b=1')}">a</a> <a id="in" href="${HUB}/artifact/sign-in?to=${encodeURIComponent(link('?r=zebra.3'))}">in</a><img src="${HUB}/p.png?r=zebra.4&w=2" alt=""></p>`
  const token = `phc_secret${++n}`
  // The project's own settings, as its script would have set them.
  ;(window as unknown as Record<string, unknown>)._POSTHOG_REMOTE_CONFIG = { [token]: { config: {
    sessionRecording: { endpoint: '/s/', networkPayloadCapture: { recordBody: true, recordHeaders: true, capturePerformance: true }, consoleLogRecordingEnabled: true },
    autocapture_opt_out: false, heatmaps: true, hasFeatureFlags: true, supportedCompression: [],
  }, siteApps: [] } }
  ph = (await import('posthog-js')).default.init(token, {
    ...posthogInitOptions({ host, kind, address: location.href }),
    disable_external_dependency_loading: true, request_batching: false, disable_compression: true, opt_out_useragent_filter: true, ...more,
  }, `secret${n}`) as PostHog
  return ph
}
const click = (id: string) => { const a = document.getElementById(id)!; a.addEventListener('click', (e) => e.preventDefault()); a.click() }

describe('what opens a page does not leave it', () => {
  it.each(PAGES)('in an event, on %s', async (_, kind, query) => {
    const p = await open(kind, query)
    p.capture('$pageview')
    p.capture('section_viewed', { section_index: 1, seconds: 4 })
    click('go'); click('in')
    // As the library makes them: a heatmap keyed by the address, and a measure with the browser's own entry in it.
    p.capture('$$heatmap', { $heatmap_data: { [link(query)]: [{ x: 1 }], [link('?utm_source=mail&key=zebra-9')]: [{ x: 2 }] } })
    class Entry { get name() { return link(query) } toJSON() { return { name: this.name } } }
    p.capture('$web_vitals', { $web_vitals_LCP_event: { $current_url: link(query), attribution: { navigationEntry: new Entry() } } })
    p.capture('$pageleave')
    for (const e of ['$pageview', '$autocapture', '$$heatmap', '$web_vitals', '$pageleave']) await vi.waitFor(() => expect(left('/e/')).toContain(`"event":"${e}"`))
    expect(left()).not.toMatch(SECRET)
    expect(left('/e/')).toContain(`"$current_url":"${link('?utm_source=mail')}"`)
    expect(left('/e/')).toContain(`"$session_entry_url":"${link('?utm_source=mail')}"`)
    expect(left('/e/')).toContain(`{"${link('?utm_source=mail')}":[{"x":1},{"x":2}]}`)
  })
  it.each(PAGES)('where the library asks for its flags, which no hook of its own covers, on %s', async (_, kind, query) => {
    const p = await open(kind, query)
    p.capture('$pageview')
    p.reloadFeatureFlags()
    await vi.waitFor(() => expect(left('/flags')).toContain('$initial_current_url'))
    expect(left('/flags')).not.toMatch(SECRET)
  })
  it.each(PAGES)('in a replay, on %s', async (_, kind, query) => {
    const p = await open(kind, query)
    p.capture('$pageview')
    p.startSessionRecording()
    await vi.waitFor(() => expect(p.sessionRecordingStarted()).toBe(true))
    await new Promise((r) => setTimeout(r, 50))
    click('go')
    const more = document.createElement('a')
    more.href = link('?key=zebra-5&c=1')
    document.body.append(more)
    document.getElementById('go')!.setAttribute('href', link('?r=zebra.6&d=1'))
    await vi.waitFor(() => { p.capture('nothing'); expect(left('/s/')).toContain('d=1') }, { timeout: 15_000, interval: 500 })
    const replay = left('/s/')
    // The page as it began (type 2 and 4), and what changed on it since (type 3).
    expect(replay).toMatch(/"type":4,"data":\{"href":"https:\/\/hub\.example\.com\/abcd2345\?utm_source=mail"/)
    expect(replay).toContain('$snapshot')
    expect(replay).toContain('b=1')
    expect(replay).toContain('c=1')
    expect(replay).not.toMatch(SECRET)
  }, 30_000)
  it('in a link typed with a space or a quote in it, which a browser takes as part of the link', async () => {
    const { session_recording: r } = posthogInitOptions({ host, kind: 'public' })
    for (const name of ['href', 'src', 'content', 'action']) expect(r.maskAttributeFn(name, link('?key=ab zebra "x"&a=1'))).toBe(link('?a=1'))
    await open('public', '', { advanced_disable_flags: true })
    document.getElementById('go')!.setAttribute('href', link('?key=ab zebra "x"&a=1'))
    click('go')
    await vi.waitFor(() => expect(left('/e/')).toContain('"$autocapture"'))
    expect(left('/e/')).toContain('?a=1')
    expect(left()).not.toMatch(SECRET)
  })
  it('in the flags request where the one door is gone: then no flags are asked for', async () => {
    const { loaded } = posthogInitOptions({ host, kind: 'password' })
    // The library, as it would be without the method that the gate goes round.
    const p = await open('password', '?key=zebra-1', { loaded: (real: PostHog) => loaded({ set_config: real.set_config.bind(real) }) })
    p.capture('$pageview')
    p.reloadFeatureFlags()
    await vi.waitFor(() => expect(left('/e/')).toContain('"$pageview"'))
    await new Promise((r) => setTimeout(r, 300))
    expect(left('/flags')).toBe('')
  })
  it('in what an earlier page left in this browser', async () => {
    const first = await open('public', '')
    first.register({ $referrer: link('?key=zebra-7'), kept: link('?r=zebra.8&a=1') })
    first.capture('$pageview', { $set_once: { $initial_referrer: link('?key=zebra-7') } })
    await vi.waitFor(() => expect(left('/e/')).toContain(link('?a=1')))
    expect(left()).not.toMatch(SECRET)
  })
  it('in the network part of a replay, whose bodies and headers are off', () => {
    for (const kind of ['public', 'password', 'gated', 'per-reader'] as const) {
      const r = posthogInitOptions({ host, kind }).session_recording
      expect(r.maskCapturedNetworkRequestFn({ name: link('?key=zebra&a=1'), duration: 3 })).toEqual({ name: link('?a=1'), duration: 3 })
      expect(r).toMatchObject({ recordBody: false, recordHeaders: false })
    }
  })
  it('in the console part of a replay, which is off where the address opens the page', () => {
    expect(posthogInitOptions({ host, kind: 'per-reader', address: link('?r=q') })).toHaveProperty('enable_recording_console_log', false)
    expect(posthogInitOptions({ host, kind: 'public', address: link('?a=1#b') })).not.toHaveProperty('enable_recording_console_log')
  })
})

describe('an ordinary public page', () => {
  it('sends what it sent, its section and its other parameters included', async () => {
    const q = '?utm_source=mail&gclid=7&t=90#why'
    /** What one page sends, with these options in place of ours. */
    const events = async (more: Record<string, unknown>) => {
      sent = []
      const p = await open('public', q, { advanced_disable_flags: true, ...more })
      document.body.innerHTML = `<p><a id="go" title="A plan" href="${link('?b=1#why')}">a</a></p>`
      p.capture('$pageview')
      click('go')
      await vi.waitFor(() => expect(left('/e/')).toContain('"$autocapture"'))
      // A link to another site. A `key` is cut there as well, on purpose: from here nobody can tell whose key it is.
      document.body.innerHTML = '<p><a id="far" href="https://other.example.com/x?utm_source=deck&key=zebra&utm_medium=page">b</a></p>'
      click('far')
      await vi.waitFor(() => expect(left('/e/')).toContain('utm_medium=page'))
      return own('/e/').flatMap((s) => { const b = JSON.parse(s.body); return (b.batch ?? [b].flat()) as { event: string; properties: Record<string, unknown> }[] })
        .map((e) => ({ event: e.event, properties: Object.fromEntries(Object.entries(e.properties).filter(([k]) => !/id$|time|token|debug|duration/i.test(k))) }))
    }
    const ours = await events({})
    ph!.opt_out_capturing()
    const before = await events({ before_send: undefined, loaded: () => {}, session_recording: { maskAllInputs: true, maskTextSelector: '*' } })
    // The key is the only thing that differs.
    expect(JSON.stringify(before)).toContain('?utm_source=deck&key=zebra&utm_medium=page')
    expect(ours).toEqual(JSON.parse(JSON.stringify(before).replaceAll('&key=zebra', '')))
    expect(JSON.stringify(ours)).toContain(`${HUB}/abcd2345${q}`)
  })
})
