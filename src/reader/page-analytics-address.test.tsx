// @vitest-environment jsdom
// A deck writes the slide and the claim a reader is at into the address, after the #, and both are named from
// the words of the page. So is a section's id on any page. This runs the real posthog-js, with a stand-in for the
// network, and reads what would have left the browser.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PostHog } from 'posthog-js'
import { DeckView } from '../artifacts/deck-view.js'
import { placesOf } from '../artifacts/deck.js'
import { ArtifactMarkdown } from '../artifacts/render.js'
import { freedomDefault } from '../brand/pack.js'
import { themedPack } from '../brand/theme.js'
import { posthogInitOptions } from './page-analytics.js'
import type { PageKind } from './analytics-plan.js'

const host = 'https://ingest.example.com'
/** Each word here is in a name that the address, an id or a label can hold. */
const SECRET = /merger|layoffs|zebra/i
const page = (kind: PageKind, deck = false) => ({ host, kind, ...(deck ? { deck: true as const } : {}) })
const HIDDEN = [page('password'), page('gated'), page('per-reader'), page('password', true), page('public', true)]

let ph: PostHog | null = null
let n = 0
let sent: string[] = []
beforeEach(() => {
  sent = []
  for (const c of document.cookie.split('; ')) document.cookie = `${c.split('=')[0]}=; Max-Age=0; path=/`
  history.replaceState({}, '', '/abcd2345#the-merger/layoffs')
  document.body.innerHTML = '<section id="the-merger" class="s"><h2 aria-label="The merger">The merger</h2><p><a id="go" href="#the-merger/layoffs" title="Layoffs">layoffs</a> <a id="out" href="https://other.example.com/zebra-free#layoffs">out</a></p></section>'
  const net = vi.fn(async (_: string, init?: RequestInit) => { if (init?.body) sent.push(typeof init.body === 'string' ? init.body : await new Response(init.body as Blob).text()); return new Response('{}', { status: 200 }) })
  vi.stubGlobal('fetch', net)
  window.fetch = net as never
})
afterEach(() => { ph?.opt_out_capturing(); ph = null; vi.unstubAllGlobals() })

async function start(plan: Parameters<typeof posthogInitOptions>[0]) {
  // One of its own for each test, with its own key, so that none hears another.
  ph = (await import('posthog-js')).default.init(`phc_test${++n}`, {
    ...posthogInitOptions(plan),
    // For the test alone: nothing is fetched, and each event leaves at once and can be read.
    advanced_disable_flags: true, disable_external_dependency_loading: true, request_batching: false, disable_compression: true, opt_out_useragent_filter: true,
  }, `test${n}`) as PostHog
  return ph
}
const left = () => sent.join('\n')

describe('what leaves the browser says no name of a slide, a claim or a section', () => {
  for (const plan of HIDDEN) {
    it(`on a ${plan.kind} ${'deck' in plan ? 'deck' : 'page'}`, async () => {
      const p = await start(plan)
      p.capture('$pageview')
      p.capture('section_viewed', { section_index: 1, seconds: 4 })
      document.getElementById('go')!.addEventListener('click', (e) => e.preventDefault())
      document.getElementById('go')!.click()
      p.capture('$pageleave')
      await vi.waitFor(() => expect(left()).toContain('$pageleave'))
      await vi.waitFor(() => expect(left()).toContain('$autocapture'))
      expect(left()).toContain('/abcd2345')
      expect(left()).not.toMatch(SECRET)
    })
  }
  it('and one of a page read before, kept in this browser with its name, does not leave from a page that hides them', async () => {
    const p = await start(page('password'))
    p.capture('$pageview', { $referrer: 'https://hub.example.com/x#the-merger', $prev_pageview_url: '/x#layoffs', $set_once: { $initial_current_url: 'https://hub.example.com/x#layoffs' }, nested: [{ 'https://hub.example.com/x#layoffs': 1 }] })
    await vi.waitFor(() => expect(left()).toContain('$pageview'))
    expect(left()).toContain('https://hub.example.com/x')
    expect(left()).not.toMatch(SECRET)
  })
  it('while a public page that is no deck keeps what it sent', async () => {
    const p = await start(page('public'))
    p.capture('$pageview')
    await vi.waitFor(() => expect(left()).toContain('#the-merger/layoffs'))
  })
})

describe('the options', () => {
  it('drop what follows the # and the attributes of what was clicked, but on a public page that is no deck', () => {
    for (const plan of [...HIDDEN, { host }]) expect(posthogInitOptions(plan)).toMatchObject({ disable_capture_url_hashes: true, mask_all_element_attributes: true, before_send: expect.any(Function), session_recording: { maskAttributeFn: expect.any(Function) } })
    const open = posthogInitOptions(page('public')) as Record<string, unknown>
    for (const k of ['disable_capture_url_hashes', 'mask_all_element_attributes']) expect(open).not.toHaveProperty(k)
    expect((open.session_recording as { maskAttributeFn: (n: string, v: string) => string }).maskAttributeFn('id', 'why')).toBe('why')
  })
  it('a replay of a deck holds no name and no label in its attributes, and keeps what draws it', () => {
    const md = '## The merger {#the-merger}\n\nWe plan [layoffs in May][^layoffs].\n\n![Zebra](https://hub.example.com/p.png)\n\n[^layoffs]:\n    ### The layoffs\n\n    Words.\n'
    const about = { id: 'abcd2345', title: 'The zebra plan', summary: '' }
    const places = placesOf(md, about)
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(
      <DeckView page={about as never} places={places} brand={themedPack(freedomDefault)} player={null}>
        <ArtifactMarkdown markdown={md} format="deck" places={places} deck={about as never} lang="en" />
      </DeckView>), 'text/html')
    // A film's caption text, a line of the contents, the words the owner shares the page with.
    doc.body.insertAdjacentHTML('beforeend', '<video data-captions="WEBVTT the merger"></video><a data-toc-slug="layoffs" download="layoffs.pdf"></a><i data-page-menu-forward="The merger, for you" data-checklist-item="layoffs" label="Zebra"></i>')
    doc.documentElement.setAttribute('data-deck-on', 'the-merger/layoffs')
    const mask = (posthogInitOptions(page('password', true)).session_recording as { maskAttributeFn: (n: string, v: string, e: Element) => string }).maskAttributeFn
    const before: string[] = [], after: string[] = []
    for (const el of doc.querySelectorAll('*')) for (const { name, value } of el.attributes) if (value) { before.push(`${name}=${value}`); after.push(`${name}=${mask(name, value, el)}`) }
    expect(before.join('\n')).toMatch(SECRET)
    expect(after.filter((a) => SECRET.test(a))).toEqual([])
    expect(after).toContain('id=stage')
    expect(after.some((a) => a.startsWith('class='))).toBe(true)
    expect(after).toContain('src=https://hub.example.com/p.png')
  })
})
