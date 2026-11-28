// The host's own words around a page follow the page's `lang:` (a host report, 2026-11-28): a Spanish reader never meets English chrome around
// Spanish text. And a page with `translations:` draws its switch as a pill in the accent colour,
// named in the OTHER language's own words, at the top of the page and in the sticky player bar.
import { describe, it, expect, vi } from 'vitest'
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) },
}))
import { renderToStaticMarkup } from 'react-dom/server'
import { createArtifactRoutes } from './artifacts.js'
import { freedomDefault } from '../brand/pack.js'
import { FRAME_WORDS, frameWords, readInLabel, kickerIn } from '../artifacts/frame-words.js'
import { PlayerBar } from '../reader/player-bar.js'
import type { ArtifactStore, ArtifactRecord } from '../artifacts/store.js'

const ID = 'abc23456'
const EN = 'eng23456'
const ES = 'esp23456'
const BODY = '## Qué cambia\n\nUno.\n\n## Tu semana\n\nDos.\n\n## Tres\n\nTres.\n\n## Cuatro\n\nCuatro.\n\n> [!note] Este texto está en español.\n'
const base: ArtifactRecord = {
  id: ID, title: 'Tu primer mes', summary: 'Resumen.', template: 'document', markdown: BODY, to: 'Ana',
  createdAt: '2026-11-08T00:00:00Z', updatedAt: '2026-11-08T00:00:00Z', views: 0, version: 1,
}
function routesFor(rec: ArtifactRecord) {
  const store: ArtifactStore = {
    get: vi.fn(async (id) => (id === ID ? rec : null)),
    save: vi.fn(async () => ({ id: ID, version: 1, created: true })),
    delete: vi.fn(async () => true),
    bumpViews: vi.fn(async () => {}),
  }
  return createArtifactRoutes({ store, brand: freedomDefault, siteUrl: 'https://pages.example.com', publishKey: () => 'k', readCookie: async () => undefined })
}
const params = { params: Promise.resolve({ id: ID }) }
// The accent, as the pack value or the shell variable that carries it.
const ACCENT_BG = new RegExp(`background:(${freedomDefault.accent}|var\\(--a-accent\\))`)
const text = (html: string) => html.replace(/<[^>]+>/g, '')

async function page(rec: ArtifactRecord, narrated = false) {
  const r = routesFor(narrated ? { ...rec, narration: 'https://cdn.example.com/n.mp3', timings: 'https://cdn.example.com/n.json' } : rec)
  const real = globalThis.fetch
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ words: [{ w: 'hola', s: 0, e: 1 }] }))) as typeof fetch
  try {
    return renderToStaticMarkup(await r.Page(params))
  } finally {
    globalThis.fetch = real
  }
}

describe('the frame words table', () => {
  it('is one entry per language, keyed by the primary subtag, English when unknown', () => {
    expect(Object.keys(FRAME_WORDS)).toEqual(expect.arrayContaining(['en', 'es']))
    expect(frameWords('es').contents).toBe('Contenido')
    expect(frameWords('es-MX').contents).toBe('Contenido')
    expect(frameWords(undefined)).toBe(FRAME_WORDS.en)
    expect(frameWords('xx')).toBe(FRAME_WORDS.en)
  })
  it('English stays exactly as the host drew it before', () => {
    const en = frameWords('en')
    expect(en.contents).toBe('Contents')
    expect(en.callout).toEqual({ note: 'note', warning: 'warning' })
    expect(en.comment).toBe('Comment')
    expect(en.comments(2)).toBe('Comments · 2')
    expect(en.forReader('Ana')).toBe(' · For Ana')
  })
  it('Spanish has every frame word', () => {
    const es = frameWords('es')
    expect(es.callout.note).toBe('Nota')
    expect(es.comment).toBe('Comentar')
    expect(es.forReader('Ana')).toBe(' · Para Ana')
  })
  it('names the link to a language in that language', () => {
    expect(readInLabel('en')).toBe('Read in English')
    expect(readInLabel('es')).toBe('Leer en español')
    expect(readInLabel('fr')).toBe('Français')
  })
  it('turns a pack kicker of the form "A page from X" into the page language, and leaves any other alone', () => {
    expect(kickerIn('A page from Example Co', 'es')).toBe('Una página de Example Co')
    expect(kickerIn('A page from Example Co', 'en')).toBe('A page from Example Co')
    expect(kickerIn('A page from Example Co', undefined)).toBe('A page from Example Co')
    expect(kickerIn('Field notes', 'es')).toBe('Field notes')
  })
})

describe('the language switch is a pill named in the other language', () => {
  it('on a Spanish page: "Read in English", in the accent colour, at the top', async () => {
    const html = await page({ ...base, lang: 'es', translations: { en: EN } })
    const nav = html.match(/<nav [^>]*data-translations[^>]*>.*?<\/nav>/)?.[0] ?? ''
    const pill = nav.match(/<a [^>]*data-lang-pill[^>]*>.*?<\/a>/)?.[0] ?? ''
    expect(pill).toMatch(new RegExp(`href="/${EN}"`))
    expect(pill).toMatch(/hreflang="en" lang="en"/i)
    expect(pill).toMatch(/rounded-full/)
    expect(pill).toMatch(ACCENT_BG)
    expect(text(pill)).toMatch(/^Read in English/)
    // At the top: the switch comes before the kicker and the title.
    expect(html.indexOf('data-translations')).toBeLessThan(html.indexOf('<h1'))
  })
  it('on an English page: "Leer en español"', async () => {
    const html = await page({ ...base, lang: 'en', translations: { es: ES } })
    const nav = html.match(/<nav [^>]*data-translations[^>]*>.*?<\/nav>/)?.[0] ?? ''
    expect(text(nav)).toMatch(/^Leer en español/)
  })
  it('a page without translations draws no switch', async () => {
    expect(await page({ ...base, lang: 'es' })).not.toContain('data-translations')
  })
  it('the sticky player bar carries the same pill', async () => {
    const html = await page({ ...base, lang: 'es', translations: { en: EN } }, true)
    const bar = html.match(/<div data-artifact-player[^>]*>.*?<\/div><\/div>/)?.[0] ?? ''
    const pill = bar.match(/<a [^>]*data-player-translation[^>]*>.*?<\/a>/)?.[0] ?? ''
    expect(pill).toMatch(new RegExp(`href="/${EN}"`))
    expect(pill).toMatch(ACCENT_BG)
    expect(text(pill)).toBe('Read in English')
  })
  it('a bar with no translation is the bar it was', () => {
    const bar = renderToStaticMarkup(<PlayerBar playing={false} onToggle={() => {}} accent="#f80" ground="#000" value={0} max={1} step={0.1} onSeek={() => {}} progress="0:00" rate={1} onRate={() => {}} />)
    expect(bar).not.toContain('data-player-translation')
  })
})

describe('the frame words follow lang:', () => {
  it('Spanish: kicker, for-line, contents, callout label', async () => {
    const html = await page({ ...base, lang: 'es' })
    const kicker = html.match(/<p data-nospeak="true" class="mb-4[^>]*>.*?<\/p>/)?.[0] ?? ''
    expect(text(kicker)).toBe('Una página de Supersuit · Para Ana')
    expect(html).toMatch(/aria-label="Contenido"/)
    expect(html).toMatch(/<summary[^>]*>Contenido<\/summary>/)
    expect(html).not.toMatch(/>Contents</)
    const callout = html.match(/<aside [^>]*data-callout="note"[^>]*>.*?<\/aside>/)?.[0] ?? ''
    expect(callout).toMatch(/<span data-nospeak="true"[^>]*>Nota<\/span>/)
  })
  it('English and no lang: exactly the words drawn before', async () => {
    for (const rec of [{ ...base, lang: 'en' }, base]) {
      const html = await page(rec)
      const kicker = html.match(/<p data-nospeak="true" class="mb-4[^>]*>.*?<\/p>/)?.[0] ?? ''
      expect(text(kicker)).toBe('A page from Supersuit · For Ana')
      expect(html).toMatch(/<summary[^>]*>Contents<\/summary>/)
      const callout = html.match(/<aside [^>]*data-callout="note"[^>]*>.*?<\/aside>/)?.[0] ?? ''
      expect(callout).toMatch(/<span data-nospeak="true"[^>]*>note<\/span>/)
    }
  })
})
