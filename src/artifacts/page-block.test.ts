import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { FRAME_RULES, parsePageFence } from './page-block.js'
import { blocksOf, scanWidgets } from './widgets.js'
import { placesOf } from './deck.js'
import { ArtifactMarkdown } from './render.js'

const URL_ROW = 'url: https://example.com/numbers'
const GOOD = [URL_ROW, "caption: Dana's numbers"]
const fence = (rows: string[]) => ['```page', ...rows, '```', ''].join('\n')
const read = (rows: string[], ownHost?: string) => {
  const r = parsePageFence(rows.join('\n'), 10, ownHost)
  if (!r.ok) throw new Error(r.error)
  return r.block
}
const why = (rows: string[]) => { const r = parsePageFence(rows.join('\n'), 10); return r.ok ? null : r.error }

describe('a page block', () => {
  it('is an address and a caption, and is not live when it does not say so', () => {
    expect(read(GOOD)).toEqual({ url: 'https://example.com/numbers', caption: "Dana's numbers", live: false, picture: null, taken: null })
  })
  // Each is a block that the publisher's own tests expect it to send.
  it('takes every block that the publisher writes', () => {
    const at = 'https://cdn.example.com/dana-s-numbers.webp'
    const block = { url: 'https://example.com/numbers', caption: "Dana's numbers", live: false, picture: null, taken: null }
    expect(read([...GOOD, 'live: yes', `picture: ${at}`, 'taken: 2026-12-28'])).toEqual({ ...block, live: true, picture: at, taken: '2026-12-28' })
    expect(read([...GOOD, 'live: yes', 'picture: U/a.webp', 'taken: 2026-12-28', ''])).toEqual({ ...block, live: true, picture: 'U/a.webp', taken: '2026-12-28' })
    expect(read([...GOOD, 'live: yes', 'picture: private:dana-s-numbers.webp', 'taken: 2026-12-28'])).toEqual({ ...block, live: true, picture: 'private:dana-s-numbers.webp', taken: '2026-12-28' })
    expect(read([...GOOD, 'live: yes'])).toEqual({ ...block, live: true })
    expect(read([...GOOD, 'live: no'])).toEqual(block)
    expect(read(["caption: Dana's numbers", 'live: no', 'picture: a.webp', 'taken: 2026-12-28'])).toEqual({ ...block, url: null, picture: 'a.webp', taken: '2026-12-28' })
    expect(read(['caption: Our wins', 'live: no'])).toEqual({ ...block, url: null, caption: 'Our wins' })
  })
  it('that is only its picture has no address and is never live, whatever else it says', () => {
    for (const rows of [['caption: x', 'saved: only', 'picture: a.webp'], [...GOOD, 'saved: only', 'live: yes', 'picture: a.webp']])
      expect(read(rows)).toMatchObject({ url: null, live: false, picture: 'a.webp' })
  })
  it('of the hub\'s own host is never live', () => {
    const rows = ['url: https://Hub.example.com/abcd2345', 'caption: x', 'live: yes']
    expect(read(rows, 'hub.example.com').live).toBe(false)
    expect(read(['url: https://hub.example.com./abcd2345', 'caption: x', 'live: yes'], 'hub.example.com').live).toBe(false)
    expect(read(rows, 'other.example.com').live).toBe(true)
  })
  it('of this computer or a private network is never live', () => {
    const live = (host: string) => read([`url: https://${host}/x`, 'caption: x', 'live: yes']).live
    for (const host of ['localhost', 'a.localhost', 'printer.local', 'wiki.internal', 'nas.home.arpa', 'intranet', '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.0.1', '192.168.1.1', '169.254.1.1', '100.64.0.1', '0.0.0.0', '2130706433', '[::1]', '[::]', '[fd00::1]', '[fe80::1]', '[::ffff:127.0.0.1]', 'localhost.'])
      expect([host, live(host)]).toEqual([host, false])
    for (const host of ['example.com', '172.32.0.1', '8.8.8.8', '100.63.0.1', '[2606:4700::1111]', 'fd-example.com', '10.example.com']) expect([host, live(host)]).toEqual([host, true])
  })
  it('keeps the address as a browser reads it anywhere', () => {
    expect(read(['url:   HTTPS://Example.com:443/a b/../c', 'caption: x']).url).toBe('https://example.com/c')
  })
  it('refuses what is wrong, naming the line and never repeating a secret', () => {
    for (const [rows, want] of [
      [['url: http://example.com', 'caption: x'], /^line 11: .*https/],
      [['url: not an address', 'caption: x'], /^line 11: .*https/],
      [['url: javascript:alert(1)', 'caption: x'], /^line 11: .*https/],
      // `new URL` reads a host in these, and a browser on an https page reads a page of this hub.
      ...['https:abcd2345', 'https:/abcd2345', '  https:abcd2345', 'https:\\\\abcd2345', 'https:/\\abcd2345', 'https:///abcd2345', 'https://\\abcd2345', 'https://example.com\\abcd2345', '//abcd2345', '\u0001https://example.com'].map((u) => [[`url: ${u}`, 'caption: x', 'live: yes'], /^line 11: .*https/] as [string[], RegExp]),
      [[...GOOD, 'picture: http://example.com/a.webp'], /^line 13: .*picture/],
      [[...GOOD, 'picture: https:a.webp'], /^line 13: .*picture/],
      [['url: https://ana:secret@example.com/', 'caption: x'], /^line 11: .*sign-in/],
      [['url: https://example.com/?r=abc', 'caption: x'], /^line 11: .*one person's own link/],
      [['url: https://example.com/?a=1&r=abc', 'caption: x'], /^line 11: .*one person's own link/],
      [[URL_ROW], /^line 10: .*caption/],
      [[URL_ROW, 'caption:'], /^line 10: .*caption/],
      [['caption: x'], /^line 10: .*url/],
      [['caption: x', 'live: yes'], /^line 10: .*url/],
      [[...GOOD, 'height: 9'], /^line 13: .*height/],
      [[...GOOD, 'just words'], /^line 13: /],
      [[...GOOD, 'caption: again'], /^line 13: .*twice/],
      [[...GOOD, 'live: maybe'], /^line 13: .*yes or no/],
      [[...GOOD, 'saved: yes'], /^line 13: .*saved: only/],
      [[...GOOD, 'picture: javascript:alert(1)'], /^line 13: .*picture/],
      [[...GOOD, 'picture: data:text/html,x'], /^line 13: .*picture/],
      [[...GOOD, 'picture: two words.webp'], /^line 13: .*picture/],
      [[...GOOD, 'taken: today'], /^line 13: .*YYYY-MM-DD/],
      [[...GOOD, 'taken: 2026-13-41'], /^line 13: .*YYYY-MM-DD/],
      [[...GOOD, '', 'taken: 2026-02-30'], /^line 14: .*YYYY-MM-DD/],
    ] as [string[], RegExp][]) {
      expect(why(rows), rows.join()).toMatch(want)
      expect(why(rows)).not.toContain('secret')
    }
  })
  it('gives the frame no power over the page around it', () => {
    expect(FRAME_RULES).toEqual({
      sandbox: 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation',
      referrerPolicy: 'strict-origin',
      allow: 'fullscreen; encrypted-media; picture-in-picture',
    })
  })
})

describe('a page block in a page', () => {
  const draw = (markdown: string, ownHost?: string) => renderToStaticMarkup(createElement(ArtifactMarkdown, { markdown, ownHost }))
  const PICTURED = [...GOOD, 'live: yes', 'picture: https://cdn.example.com/a.webp', 'taken: 2026-12-28']
  it('is checked at publish, inside a claim too, and takes no comment anchor', () => {
    expect(scanWidgets(fence(PICTURED), 5)).toMatchObject({ ok: true })
    expect(scanWidgets('Words.\n\n' + fence([...GOOD, 'oops']), 5, { format: 'deck' })).toEqual({ ok: false, error: expect.stringMatching(/^line 11: /) })
    expect(scanWidgets('It [is][^so].\n\n[^so]:\n    ```page\n    url: http://example.com\n    ```\n', 0, { format: 'deck' })).toEqual({ ok: false, error: expect.stringMatching(/^line 5: /) })
    expect(blocksOf(fence(GOOD)).size).toBe(0)
  })
  it('is found by its caption, and never by its address', () => {
    expect(placesOf('## A {#a}\n\n' + fence(GOOD), { title: 'T' })[1].text).toBe("Dana's numbers")
  })
  it('hides a comment written on one of its lines', () => {
    const html = draw(fence([`${URL_ROW} <!-- mine -->`, 'caption: x']))
    expect(html).toContain('href="https://example.com/numbers"')
    expect(html).not.toContain('mine')
  })
  it('is sent with its picture and no frame, and its address is said as its host alone', () => {
    const html = draw(fence(PICTURED))
    const d = new DOMParser().parseFromString(html, 'text/html')
    d.querySelectorAll('style').forEach((s) => s.remove())
    expect(html).not.toContain('<iframe')
    expect(d.querySelector('figure img')!.getAttribute('src')).toBe('https://cdn.example.com/a.webp')
    expect(d.body.textContent).toContain("Dana's numbers")
    expect(d.body.textContent).toContain('example.com')
    expect(d.body.textContent).not.toMatch(/https:|\/numbers|live: |taken/)
  })
  it('on a host that signs no private file has no picture', () => {
    for (const at of ['#', 'private:a.webp']) expect(draw(fence([...GOOD, `picture: ${at}`]))).not.toContain('<img')
  })
  it('has its look wherever its fence opens', () => {
    for (const lead of ['- ', '1. ', '> ', '> - ', '* - ', 'It [is][^a].\n\n[^a]: ']) {
      const html = draw(lead + ['```page', ...GOOD, '```'].join('\n    ') + '\n')
      if (html.includes('data-web-page=')) expect([lead, html.includes('[data-web-page]{')]).toEqual([lead, true])
      else expect(lead).toMatch(/>/)
    }
    expect(draw('- ' + ['```page', ...GOOD, '```'].join('\n  ') + '\n')).toContain('data-web-page=')
    expect(draw('Words about a page.\n')).not.toContain('[data-web-page]')
  })
  it('that holds something else stays the code it was', () => {
    expect(draw(fence(['size = A4']))).toMatch(/<pre[^>]*data-artifact-code[\s\S]*size = A4/)
    expect(blocksOf(fence(['size = A4'])).size).toBe(1)
  })
})
