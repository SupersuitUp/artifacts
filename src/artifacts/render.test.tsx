import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ArtifactMarkdown } from './render.js'
import { narrationTextFromMarkdown, normalizeWord } from './narration.js'
import { wrapWords } from '../reader/artifact-reader.js'

const html = (md: string) => renderToStaticMarkup(<ArtifactMarkdown markdown={md} />)

describe('ArtifactMarkdown', () => {
  it('marks every body image for the full screen viewer, and leaves the page plain without JavaScript', () => {
    const out = html('![A chart](https://example.com/a.png)')
    expect(out).toMatch(/<img data-artifact-image[^>]*src="https:\/\/example.com\/a.png"/)
    expect(out).not.toContain('data-artifact-viewer')
  })

  it('an .mp4 in image syntax plays as a silent looping inline video, which a phone decodes in hardware', () => {
    const out = html('![The stack, animated](https://cdn.example.com/02-the-stack.abc12345.mp4)')
    expect(out).toContain('<video')
    expect(out).toContain('src="https://cdn.example.com/02-the-stack.abc12345.mp4"')
    for (const a of ['muted', 'loop', 'playsinline', 'data-artifact-video']) expect(out).toContain(a)
    // Not autoplay: that makes every video on the page download at once. VideoAutoplay starts
    // each one as it nears the screen.
    expect(out).not.toContain('autoplay')
    expect(out).toContain('preload="metadata"')
    expect(out).toContain('aria-label="The stack, animated"')
    expect(out).not.toContain('<img')
    expect(html('![still](https://cdn.example.com/a.png)')).toContain('<img')
  })
  it('an .mp3 in image syntax is a clip the reader plays: controls, a caption, nothing downloaded on open', () => {
    const out = html('![Sam on skill files, 42:10](https://cdn.example.com/clip-03.abc12345.mp3)')
    expect(out).toContain('<audio')
    expect(out).toContain('src="https://cdn.example.com/clip-03.abc12345.mp3"')
    expect(out).toContain('controls')
    expect(out).toContain('data-artifact-audio')
    // A page of twenty clips must not fetch twenty files before anyone presses play.
    expect(out).toContain('preload="none"')
    expect(out).not.toContain('autoplay')
    // The alt is the clip's caption, shown and read, so a list of clips is not a list of bare players.
    expect(out).toContain('Sam on skill files, 42:10')
    expect(out).not.toContain('<img')
    // A caption with markup in it is text, never markup.
    expect(html('![a <b>x</b> "y"](https://cdn.example.com/c.mp3)')).not.toContain('<b>x</b>')
  })
  it('renders gfm tables and links with the host shown', () => {
    const out = html('| a | b |\n|---|---|\n| 1 | 2 |\n\n[Anthropic](https://www.anthropic.com/news)')
    expect(out).toContain('<table')
    expect(out).toContain('href="https://www.anthropic.com/news"')
    expect(out).toContain('target="_blank"')
    expect(out).toContain('anthropic.com')
  })
  it('unwraps a relative file link to its text, because the file is on the author\'s disk', () => {
    // A workspace link like ../../meeting-transcripts/x.md points at nothing the
    // reader can reach; an anchor to it 404s and reads as a broken page.
    const out = html('See [the transcript](../../meeting-transcripts/2026-09-11-call.md) and [notes](./notes.md).')
    expect(out).not.toContain('meeting-transcripts')
    expect(out).not.toContain('notes.md')
    expect(out).not.toContain('<a')
    expect(out).toContain('the transcript')
    expect(out).toContain('notes')
  })
  it('keeps absolute, mailto, root and fragment links', () => {
    const out = html('[a](https://x.com/p) [b](mailto:hi@x.com) [c](/assets/q.webp) [d](#top)')
    expect(out).toContain('href="https://x.com/p"')
    expect(out).toContain('href="mailto:hi@x.com"')
    expect(out).toContain('href="/assets/q.webp"')
    expect(out).toContain('href="#top"')
  })
  it('escapes raw html', () => {
    const out = html('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>')
    expect(out).not.toContain('<script>')
    expect(out).not.toContain('<img')
    expect(out).toContain('&lt;script&gt;')
    expect(out).toContain('&lt;img src=x onerror=alert(1)&gt;')
  })
  it('renders a links fence as link cards', () => {
    const out = html('```links\nhttps://example.com/a | first\nhttps://example.org/b\n```')
    expect(out).toContain('data-artifact-links')
    expect(out).toContain('href="https://example.com/a"')
    expect(out).toContain('first')
    expect(out).toContain('example.org')
    expect(out).not.toContain('<pre')
  })
  it('renders a note callout', () => {
    const out = html('> [!note]\n> Read this first.')
    expect(out).toContain('data-callout="note"')
    expect(out).toContain('Read this first.')
    expect(out).not.toContain('[!note]')
  })
  it('renders an ordinary blockquote as a blockquote', () => {
    const out = html('> plain quote')
    expect(out).toContain('<blockquote')
    expect(out).not.toContain('data-callout')
  })
  it('gives fenced code a copy affordance', () => {
    // This test named the affordance and only ever checked the hook it hangs on, so the host
    // shipped without a copy button at all until 2026-09-30. CodeCopy is what draws it.
    const out = html('```bash\nls\n```')
    expect(out).toContain('<pre')
    expect(out).toContain('data-artifact-code')
  })
  it('wraps a fence, because most of them hold prose written as one long line per paragraph', () => {
    // Without this a 7 KB paste-in block rendered 9,089px wide with every line clipped.
    const out = html('```\n' + 'word '.repeat(400) + '\n```')
    expect(out).toContain('whitespace-pre-wrap')
  })
  it('mounts the copy behaviour only when the page actually has a fence', () => {
    expect(html('```bash\nls\n```')).toContain('data-artifact-code')
    expect(html('just a paragraph, no fence')).not.toContain('data-artifact-code')
  })

  describe('the notes widget', () => {
    const md = '# Title\n\n## Sales\n\nWords.\n\n## Sales\n\n```notes\nvisibility: shared\n```\n'
    const withNotes = (m: string) => renderToStaticMarkup(<ArtifactMarkdown markdown={m} notes={{ artifactId: 'abc23456', accent: '#c9a96e' }} />)
    it('puts a note control, marked not to be spoken, beside every heading, with the heading\'s slug as its id', () => {
      const out = withNotes(md)
      expect(out).toContain('id="title"')
      expect(out).toContain('id="sales"')
      expect(out).toContain('id="sales-1"')
      for (const slug of ['title', 'sales', 'sales-1']) expect(out).toMatch(new RegExp(`<button[^>]*data-note-toggle="${slug}"[^>]*>`))
      expect(out).toMatch(/<button[^>]*data-nospeak[^>]*data-note-toggle="sales"|<button[^>]*data-note-toggle="sales"[^>]*data-nospeak/)
    })
    it('draws the fence as the notes block, never as code', () => {
      const out = withNotes(md)
      expect(out).toContain('data-artifact-notes')
      expect(out).not.toContain('<pre')
      expect(out).not.toContain('visibility: shared')
    })
    it('without a state store (no notes prop) the fence draws nothing and headings get no control', () => {
      const out = html(md)
      expect(out).not.toContain('data-note-toggle')
      expect(out).not.toContain('<pre')
      expect(out).not.toContain('visibility')
    })
    it('a page with no notes fence gets no controls even when notes are possible', () => {
      expect(withNotes('## Sales\n\nWords.')).not.toContain('data-note-toggle')
    })
  })
})

describe('block ids (data-block), what a region comment is pinned to', () => {
  const ids = (md: string) => [...html(md).matchAll(/data-block="([^"]+)"/g)].map((m) => m[1])
  const PAGE = '# Title\n\nFirst paragraph.\n\nSecond paragraph.\n\nThird paragraph.\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n> quoted\n\n```js\nx()\n```\n\n![A chart](https://cdn.example.com/chart.0a1b2c3d.png)\n'

  it('every top-level block carries one: heading, paragraph, list, table, blockquote, code, image', () => {
    const out = ids(PAGE)
    expect(out).toHaveLength(9)
    for (const kind of ['h', 'p', 'ul', 'table', 'quote', 'code', 'img']) expect(out.some((id) => id.startsWith(`b-${kind}-`))).toBe(true)
    expect(new Set(out).size).toBe(out.length)
    // Nested blocks do not: the list's items and the quote's paragraph have none of their own.
    expect(out.filter((id) => id.startsWith('b-p-'))).toHaveLength(3)
  })

  it('an edit to paragraph 3 leaves paragraph 1 and the image where they were', () => {
    const before = ids(PAGE)
    const after = ids(PAGE.replace('Third paragraph.', 'Third paragraph, rewritten.'))
    expect(after[1]).toBe(before[1])
    expect(after[3]).not.toBe(before[3])
    expect(after.at(-1)).toBe(before.at(-1))
  })

  it('an image is keyed by its asset name, so a re-upload of the same file name keeps its comments', () => {
    const a = ids('![A chart](https://cdn.example.com/chart.0a1b2c3d.png)')
    const b = ids('![A new caption](https://cdn.example.com/chart.ffffeeee.png?v=2)')
    expect(a).toEqual(b)
  })

  it('identical blocks get distinct ids, and inserting a block above does not move either', () => {
    const two = ids('Same.\n\nSame.')
    expect(two[1]).toBe(`${two[0]}-1`)
    expect(ids('New.\n\nSame.\n\nSame.').slice(1)).toEqual(two)
  })
})

describe('the simulator block', () => {
  const md = '```simulator\nscenario: diane-meeting-prep\ncaption: Step into the hour before the meeting.\n```\n'
  it('plays the demo inline when the host names its embed page', () => {
    const out = renderToStaticMarkup(<ArtifactMarkdown markdown={md} simulator={{ embed: 'https://example.com/simulator/embed' }} />)
    expect(out).toContain('<iframe')
    expect(out).toContain('src="https://example.com/simulator/embed?scenario=diane-meeting-prep&amp;timeline=off&amp;fit=content"')
    expect(out).toContain('loading="lazy"')
    expect(out).toContain('Step into the hour before the meeting.')
    expect(out).not.toContain('<pre')
  })
  it('opens at the block\'s height (720px unless the block says), so a page published with height: keeps it', () => {
    const at = (m: string) => renderToStaticMarkup(<ArtifactMarkdown markdown={m} simulator={{ embed: 'https://example.com/simulator/embed' }} />)
    expect(at(md)).toMatch(/<iframe[^>]*style="height:720px/)
    expect(at(md.replace('caption:', 'height: 760px\ncaption:'))).toMatch(/<iframe[^>]*style="height:760px/)
  })
  it('on a wide screen the demo is wider than the reading column, never inside a broadcast card, and the Messages phone stays in the column', () => {
    const out = renderToStaticMarkup(<ArtifactMarkdown markdown={md} simulator={{ embed: 'https://example.com/simulator/embed' }} />)
    expect(out).toContain('@media (min-width:1024px){[data-artifact-embed="simulator"][data-wide]{width:max(100%,min(64rem,calc(100vw - 4rem)))')
    expect(out).toContain('[data-broadcast] [data-artifact-embed="simulator"][data-wide]{width:auto')
    expect(out).not.toMatch(/\[data-artifact-embed="messages"\]\{width/)
    expect(out).not.toMatch(/\[data-artifact-embed\]\{width/)
    expect(out).toMatch(/<figure[^>]*data-wide=""/)
    // No player over it (a host with no demo): the caption stays in the column, with no sheet.
    expect(html(md)).not.toContain('data-wide')
    expect(html(md)).not.toContain('<style')
    const phone = renderToStaticMarkup(<ArtifactMarkdown markdown={'```messages\nchat: fritz\ncaption: In his own words.\n```\n'} messages={{ embed: 'https://example.com/messages/embed' }} />)
    expect(phone).not.toContain('data-wide')
  })
  it('on a host with no demo, shows the caption and never the block as code', () => {
    const out = html(md)
    expect(out).not.toContain('<iframe')
    expect(out).not.toContain('<pre')
    expect(out).toContain('Step into the hour before the meeting.')
  })
})

describe('the messages block', () => {
  const md = '```messages\nchat: fritz\ncaption: Fritz, in his own words.\n```\n'
  it('plays the host\'s Messages phone inline, open on the chat', () => {
    const out = renderToStaticMarkup(<ArtifactMarkdown markdown={md} messages={{ embed: 'https://example.com/messages/embed' }} />)
    expect(out).toContain('src="https://example.com/messages/embed?chat=fritz"')
    expect(out).toContain('Fritz, in his own words.')
    expect(out).not.toContain('<pre')
  })
  it('shows only the caption on a host with no Messages page', () => {
    const out = html(md)
    expect(out).not.toContain('<iframe')
    expect(out).not.toContain('<pre')
  })
})

describe('the figure and helm blocks', () => {
  const figure = '```figure\nfigure: doug-week\ncaption: A week of Doug, before and after.\n```\n'
  const helm = '```helm\nscene: doug-walk\ncaption: A year later, on the reservoir loop.\nautoplay: true\n```\n'
  const embeds = { figure: { embed: 'https://example.com/figures/embed' }, helm: { embed: 'https://example.com/helm/embed' } }
  it('plays a figure inline from the host\'s figure page, lazily, at its default height, with its caption', () => {
    const out = renderToStaticMarkup(<ArtifactMarkdown markdown={figure} embeds={embeds} />)
    expect(out).toContain('src="https://example.com/figures/embed?figure=doug-week&amp;fit=content"')
    expect(out).toContain('loading="lazy"')
    expect(out).toMatch(/<iframe[^>]*title="A week of Doug, before and after."/)
    expect(out).toMatch(/<iframe[^>]*style="height:560px/)
    expect(out).toContain('data-artifact-embed="figure"')
    expect(out).toContain('<figcaption class="mt-2 text-sm opacity-80">A week of Doug, before and after.</figcaption>')
    expect(out).not.toContain('<pre')
    expect(out).not.toContain('data-wide')
  })
  it('plays a Helm scene inline, with autoplay when the block asks, at the block\'s height', () => {
    const out = renderToStaticMarkup(<ArtifactMarkdown markdown={helm.replace('autoplay', 'height: 820px\nautoplay')} embeds={embeds} />)
    expect(out).toContain('src="https://example.com/helm/embed?scene=doug-walk&amp;autoplay=true&amp;fit=content"')
    expect(out).toMatch(/<iframe[^>]*style="height:820px/)
    expect(out).toContain('data-artifact-embed="helm"')
    expect(out).toContain('A year later, on the reservoir loop.')
  })
  it('on a host that names no figure or Helm page, shows the caption and never the block as code', () => {
    for (const md of [figure, helm]) {
      const out = html(md)
      expect(out).not.toContain('<iframe')
      expect(out).not.toContain('<pre')
      expect(out).toMatch(/<figcaption[^>]*>A (week|year)/)
    }
  })
  it('a malformed block draws nothing rather than its source', () => {
    const out = renderToStaticMarkup(<ArtifactMarkdown markdown={'```helm\ncaption: no scene\n```\n'} embeds={embeds} />)
    expect(out).not.toContain('<iframe')
    expect(out).not.toContain('<pre')
    expect(out).not.toContain('no scene')
  })
})


describe('broadcast media', () => {
  it('a sound: video plays with controls and sound, never muted or looping', () => {
    const out = html('![sound: At the river](https://cdn.example.com/x/river.abc12345.mp4?X-Goog-Signature=1)')
    expect(out).toContain('controls')
    expect(out).not.toMatch(/\bmuted\b/)
    expect(out).not.toMatch(/\bloop\b/)
    expect(out).toContain('data-artifact-media="river.abc12345.mp4"')
    expect(out).toContain('aria-label="At the river"')
  })
  it('a sound: video shows its first frame before play, so a phone does not show an empty box (#19)', () => {
    const out = html('![sound: At the river](https://cdn.example.com/x/river.abc12345.mp4?X-Goog-Signature=1)')
    expect(out).toContain('src="https://cdn.example.com/x/river.abc12345.mp4?X-Goog-Signature=1#t=0.001"')
    const own = html('![sound: At the river](https://cdn.example.com/x/river.abc12345.mp4#t=12)')
    expect(own).toContain('river.abc12345.mp4#t=12"')
    expect(own).not.toContain('#t=0.001')
  })
  it('a video titled poster:<url> shows that image before play, in both forms (#19)', () => {
    const sound = html('![sound: A film](https://cdn.example.com/x/film.abc12345.mp4 "poster: https://cdn.example.com/x/film.poster.def67890.jpg")')
    expect(sound).toContain('poster="https://cdn.example.com/x/film.poster.def67890.jpg"')
    expect(sound).toContain('controls')
    expect(sound).toContain('src="https://cdn.example.com/x/film.abc12345.mp4"') // moved off 0, it would draw its frame, not the poster
    const loop = html('![The stack](https://cdn.example.com/x/stack.abc12345.mp4 "poster:/media/stack.poster.webp")')
    expect(loop).toContain('poster="/media/stack.poster.webp"')
    expect(loop).toContain('muted loop')
    expect(html('![sound: A film](film.mp4 "poster: film.poster.jpg")')).toContain('poster="film.poster.jpg"')
    expect(html('![sound: A film](film.mp4 "poster: data:image/png;base64,AAAA")')).not.toContain('poster=')
    // No title, another title, or a url the page would never follow: no poster attribute at all.
    expect(html('![sound: A film](https://cdn.example.com/x/film.abc12345.mp4)')).not.toContain('poster=')
    expect(html('![sound: A film](https://cdn.example.com/x/film.abc12345.mp4 "A caption")')).not.toContain('poster=')
    expect(html('![sound: A film](https://cdn.example.com/x/film.abc12345.mp4 "poster: javascript:alert(1)")')).not.toContain('poster=')
    expect(html('![sound: A film](https://cdn.example.com/x/film.abc12345.mp4 "poster: https://x.example.com/a&quot;b.jpg")')).not.toMatch(/poster="[^"]*"[^ >]/)
  })
  describe('a film with captions', () => {
    const FILM = 'https://cdn.example.com/x/film.abc12345.mp4', VTT = 'https://cdn.example.com/x/film.def67890.vtt'
    const TEXT = 'WEBVTT\n\n00:00.000 --> 00:02.000\n<v Ana>Say "hello" & go</video><img src=x onerror=alert(1)>\n'
    const film = (md: string, captions?: Record<string, string>) => {
      const out = renderToStaticMarkup(<ArtifactMarkdown markdown={md} captions={captions} />)
      return { out, video: new DOMParser().parseFromString(out, 'text/html').querySelector('video')! }
    }
    it.each([`poster: a.jpg captions: ${VTT}`, `captions: ${VTT} poster: a.jpg`])('takes them beside the poster, in either order: %s', (title) => {
      const { video } = film(`![sound: A film](${FILM} "${title}")`, { [VTT]: TEXT })
      expect(video.getAttribute('poster')).toBe('a.jpg')
      expect(video.getAttribute('data-captions')).toBe(TEXT)
      expect(video.getAttribute('src')).toBe(FILM)
    })
    it('takes them without a poster, and still paints the first frame', () => {
      const { video } = film(`![sound: A film](${FILM} "captions: ${VTT}")`, { [VTT]: TEXT })
      expect(video.hasAttribute('poster')).toBe(false)
      expect(video.getAttribute('src')).toBe(`${FILM}#t=0.001`)
      expect(video.getAttribute('data-captions')).toBe(TEXT)
    })
    it('never puts the text in the page as HTML', () => {
      const { out, video } = film(`![sound: A film](${FILM} "captions: ${VTT}")`, { [VTT]: TEXT })
      expect(out).not.toContain('<img src=x')
      expect(new DOMParser().parseFromString(out, 'text/html').querySelector('img')).toBeNull()
      expect(video.children).toHaveLength(0)
    })
    it('draws the film as it was when the text did not come', () => {
      const before = html(`![sound: A film](${FILM} "poster: a.jpg")`)
      for (const captions of [undefined, {}, { other: TEXT }]) expect(film(`![sound: A film](${FILM} "poster: a.jpg captions: ${VTT}")`, captions).out).toBe(before)
    })
  })
  it('a plain mp4 is still the silent loop', () => {
    const out = html('![The stack](https://cdn.example.com/02-the-stack.abc12345.mp4)')
    expect(out).toContain('muted loop')
  })
  it('an m4a voice note plays as audio and is tracked by name', () => {
    const out = html('![Voice note](https://cdn.example.com/x/note.abc12345.m4a)')
    expect(out).toContain('<audio')
    expect(out).toContain('data-artifact-media="note.abc12345.m4a"')
  })
})

// An embed's caption is part of the block, and the narration skips every fenced block, so the
// read-along must skip it too: a caption the highlighter wraps but the voice never says shifts every
// word after it out of step (the lightpaper ran ~60 words ahead once it carried four embeds).
describe('an embed block is not read aloud', () => {
  const keys = { simulator: 'scenario: diane-meeting-prep', messages: 'chat: fritz', figure: 'figure: doug-week', helm: 'scene: doug-walk' }
  for (const kind of ['simulator', 'messages', 'figure', 'helm'] as const) {
    it(`a ${kind} caption is shown but is not a read-along word, with or without the player`, () => {
      const key = keys[kind]
      const md = `Before it.\n\n\`\`\`${kind}\n${key}\ncaption: The caption, in plain words.\n\`\`\`\n\nAfter it.\n`
      const spoken = narrationTextFromMarkdown(md).split(/\s+/).map(normalizeWord).filter(Boolean)
      expect(spoken).toEqual(['before', 'it', 'after', 'it'])
      for (const ctx of [undefined, { embed: 'https://example.com/embed' }]) {
        const out = renderToStaticMarkup(<ArtifactMarkdown markdown={md} embeds={{ [kind]: ctx }} />)
        expect(out).toContain('The caption, in plain words.')
        const root = document.createElement('div')
        root.innerHTML = out
        expect(wrapWords(root).map((w) => normalizeWord(w.textContent ?? '')).filter(Boolean)).toEqual(spoken)
      }
    })
  }
})

describe('a name written on a heading', () => {
  it('is the address of the drawn heading and never shown', () => {
    const out = html('## Why **us** {#why}\n\n### Bold **end** {#end}\n\n> #### Quoted {#q}')
    expect(out).not.toContain('{#')
    expect(out).toMatch(/<h2 id="why"[^>]*>Why <strong>us<\/strong><\/h2>/)
    expect(out).toMatch(/<h3 id="end"/)
    expect(out).toMatch(/<h4 id="q"[^>]*>Quoted<\/h4>/)
  })
  it('a heading in the page a claim opens keeps its address on an ordinary page, and has none in a deck', () => {
    const md = '## A\n\nIt [works][^how].\n\n[^how]:\n    ## How\n'
    expect(html(md)).toMatch(/<h2 id="how"/)
    const deck = renderToStaticMarkup(<ArtifactMarkdown markdown={md} format="deck" />)
    expect(deck).toMatch(/<h2 id="a"/)
    expect(deck).not.toContain('id="how"')
  })
  it('is not read aloud, so the voice stays with the words', () => {
    expect(narrationTextFromMarkdown('## Why us {#why}\n\nHi.')).toBe('Why us\nHi.')
  })
})
