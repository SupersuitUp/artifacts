import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { captionRefsOf, CAPTIONS_MAX_BYTES, filmTitleOf } from './captions.js'

const SITE = 'https://artifacts.example.com'
const VTT = 'https://cdn.example.com/film.vtt'
const TEXT = 'WEBVTT\n\n00:00.000 --> 00:02.000\nHello\n'
const film = (vtt = VTT) => `![sound: A film](film.mp4 "captions: ${vtt}")`
/** Answers each address with what is given for it, and 404 for the rest. */
const serve = (files: Record<string, BodyInit | (() => Promise<Response>)>) => {
  const get = vi.fn(async (url: string, _init?: RequestInit) => {
    const f = files[url]
    return typeof f === 'function' ? f() : f === undefined ? new Response('no', { status: 404 }) : new Response(f)
  })
  vi.stubGlobal('fetch', get)
  return get
}
afterEach(() => vi.unstubAllGlobals())

describe('filmTitleOf', () => {
  it('reads the poster and the captions, in either order, each alone too', () => {
    expect(filmTitleOf('poster: a.jpg captions: a.vtt')).toEqual({ poster: 'a.jpg', captions: 'a.vtt' })
    expect(filmTitleOf('captions:/m/a.vtt  poster:/m/a.jpg')).toEqual({ poster: '/m/a.jpg', captions: '/m/a.vtt' })
    expect(filmTitleOf('Captions: a.vtt')).toEqual({ poster: null, captions: 'a.vtt' })
    expect(filmTitleOf('poster: a.jpg ')).toEqual({ poster: 'a.jpg', captions: null })
  })
  it('reads nothing in any other title', () => {
    for (const t of [null, undefined, '', 'A film', 'poster: a.jpg by Ana', 'The poster: a.jpg', 'poster: a.jpg poster: b.jpg', 'captions:'])
      expect(filmTitleOf(t)).toEqual({ poster: null, captions: null })
  })
  it('refuses an address that a page would never follow, and keeps the other', () => {
    expect(filmTitleOf('poster: a.jpg captions: javascript:alert(1)')).toEqual({ poster: 'a.jpg', captions: null })
    expect(filmTitleOf('poster: data:image/png;base64,AA captions: a.vtt')).toEqual({ poster: null, captions: 'a.vtt' })
    expect(filmTitleOf('captions: private:a.vtt').captions).toBeNull()
  })
})

describe('captionRefsOf', () => {
  it('lists the captions of each film once, in a claim too, and of nothing else', () => {
    const md = [
      film('/m/a.vtt'), '', film('/m/a.vtt'), '', 'It [works][^how].', '',
      '![A picture](a.png "captions: /m/no.vtt")', '', '```', film('/m/code.vtt'), '```', '',
      '[^how]:', '    Look.', '', `    ${film('/m/b.vtt?x=1&y=2')}`,
    ].join('\n')
    expect(captionRefsOf(md)).toEqual(['/m/a.vtt', '/m/b.vtt?x=1&y=2'])
    expect(captionRefsOf('![A film](a.mp4 "poster: a.jpg")')).toEqual([])
  })
})

describe('readCaptions', () => {
  // What was read is kept for an hour, so each test starts with nothing kept.
  let readCaptions: typeof import('./captions.js').readCaptions
  beforeEach(async () => { vi.resetModules(); readCaptions = (await import('./captions.js')).readCaptions })
  afterEach(() => vi.useRealTimers())
  const from = { siteUrl: SITE, assetBase: 'https://cdn.example.com/pages/' }
  const at = (n: string) => `https://cdn.example.com/pages/${n}.vtt`
  const FILE = at('film')

  it('gives the text for each address, and asks for each once an hour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const get = serve({ [FILE]: TEXT, [`${SITE}/m/a.vtt`]: `\uFEFF${TEXT}` })
    const md = `${film(FILE)}\n\n${film('/m/a.vtt')}`
    expect(await readCaptions(md, from)).toEqual({ [FILE]: TEXT, '/m/a.vtt': TEXT })
    expect(get.mock.calls.map((c) => c[0])).toEqual([FILE, `${SITE}/m/a.vtt`])
    vi.setSystemTime(Date.now() + 59 * 60_000)
    expect(await readCaptions(md, from)).toEqual({ [FILE]: TEXT, '/m/a.vtt': TEXT })
    expect(get).toHaveBeenCalledTimes(2)
    vi.setSystemTime(Date.now() + 2 * 60_000)
    await readCaptions(md, from)
    expect(get).toHaveBeenCalledTimes(4)
  })
  it('asks once for two views at the same time', async () => {
    const get = serve({ [FILE]: TEXT })
    expect(await Promise.all([readCaptions(film(FILE), from), readCaptions(film(FILE), from)])).toEqual([{ [FILE]: TEXT }, { [FILE]: TEXT }])
    expect(get).toHaveBeenCalledTimes(1)
  })
  it('keeps the response out of the cache of the host\'s framework, and follows no redirect', async () => {
    const get = serve({ [FILE]: TEXT })
    await readCaptions(film(FILE), from)
    expect(get.mock.calls[0][1]).toMatchObject({ cache: 'no-store', redirect: 'error' })
    expect(get.mock.calls[0][1]).not.toHaveProperty('next')
  })
  it('keeps a private file by its stored name, and never by the address signed for one view', async () => {
    const [one, two] = ['1', '2'].map((sig) => `https://signed.example.com/film.0123abcd.vtt?sig=${sig}&x=2`)
    const get = serve({ [one]: TEXT, [two]: TEXT })
    const signed = (url: string, id = 'abcd2345') => ({ ...from, signed: new Map([[url, `${id}/film.0123abcd.vtt`]]) })
    expect(await readCaptions(film(one), signed(one))).toEqual({ [one]: TEXT })
    expect(await readCaptions(film(two), signed(two))).toEqual({ [two]: TEXT })
    expect(get).toHaveBeenCalledTimes(1)
    // The same name on another page is another file.
    await readCaptions(film(two), signed(two, 'wxyz2345'))
    expect(get).toHaveBeenCalledTimes(2)
    // Nobody signed it here, so it is a stranger's address.
    expect(await readCaptions(film(one), from)).toEqual({})
  })
  it('gives plain line ends, so the page says the same on the server and in the browser', async () => {
    serve({ [FILE]: TEXT.replaceAll('\n', '\r\n') })
    expect(await readCaptions(film(FILE), from)).toEqual({ [FILE]: TEXT })
  })
  it('asks nothing on a page with no captions', async () => {
    const get = serve({})
    expect(await readCaptions('![A film](a.mp4 "poster: a.jpg")', from)).toBeUndefined()
    expect(get).not.toHaveBeenCalled()
  })
  it('leaves out a file that is missing, broken, no captions, sent elsewhere or cannot be reached, and keeps the others', async () => {
    serve({ [at('html')]: '<!doctype html><script>alert(1)</script>', [at('down')]: async () => { throw new Error('down') }, [at('near')]: 'WEBVTTS\n', [FILE]: TEXT })
    expect(await readCaptions([at('gone'), at('html'), at('down'), at('near'), FILE].map(film).join('\n\n'), from)).toEqual({ [FILE]: TEXT })
  })
  it('asks again for a file that failed only after a minute', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const get = serve({})
    expect(await readCaptions(film(FILE), from)).toEqual({})
    vi.setSystemTime(Date.now() + 50_000)
    await readCaptions(film(FILE), from)
    expect(get).toHaveBeenCalledTimes(1)
    const again = serve({ [FILE]: TEXT })
    vi.setSystemTime(Date.now() + 11_000)
    expect(await readCaptions(film(FILE), from)).toEqual({ [FILE]: TEXT })
    expect(again).toHaveBeenCalledTimes(1)
  })

  describe('reads the host\'s own store, and no other address', () => {
    it.each([
      ['another host', 'https://elsewhere.example.com/film.vtt'],
      ['another host written as a path', '//elsewhere.example.com/film.vtt'],
      ['another folder of the store', 'https://cdn.example.com/other/film.vtt'],
      ['a way out of the folder', 'https://cdn.example.com/pages/../other/film.vtt'],
      ['a host whose name begins the same', 'https://artifacts.example.com.evil.example/film.vtt'],
      ['this computer', 'http://127.0.0.1/film.vtt'],
      ['the store, with no lock', 'http://cdn.example.com/pages/film.vtt'],
      ['the site, with no lock', 'http://artifacts.example.com/film.vtt'],
      ['a page of the site, which could ask for itself', '/abcd2345'],
      ['a page of the site with the ending after it', `${SITE}/abcd2345?a.vtt`],
      ['a name alone', 'film.vtt'],
    ])('%s', async (_name, url) => {
      const get = serve({})
      expect(await readCaptions(film(url), from)).toEqual({})
      expect(get).not.toHaveBeenCalled()
    })
    it('one signed here is not read without a lock either', async () => {
      const url = 'http://signed.example.com/film.vtt'
      const get = serve({ [url]: TEXT })
      expect(await readCaptions(film(url), { ...from, signed: new Map([[url, 'abcd2345/film.vtt']]) })).toEqual({})
      expect(get).not.toHaveBeenCalled()
    })
    it('a site on this computer is read without a lock, for the person who works on it', async () => {
      serve({ 'http://localhost:3000/film.vtt': TEXT })
      expect(await readCaptions(film('/film.vtt'), { siteUrl: 'http://localhost:3000' })).toEqual({ '/film.vtt': TEXT })
      const get = serve({})
      expect(await readCaptions(`${film('http://localhost:4000/film.vtt')}\n\n${film('/b.vtt')}`, { siteUrl: 'http://hub.example.com' })).toEqual({})
      expect(get).not.toHaveBeenCalled()
    })
    it('a redirect ends there', async () => {
      // As a browser and Node do: told to refuse a redirect, the request fails.
      const get = vi.fn(async (_url: string, init?: RequestInit) => { if (init?.redirect === 'error') throw new TypeError('redirect'); return new Response(TEXT) })
      vi.stubGlobal('fetch', get)
      expect(await readCaptions(film(FILE), from)).toEqual({})
    })
  })

  const letters = (n: number) => TEXT + 'a'.repeat(n - TEXT.length)
  it('takes a file up to the limit, and none over it', async () => {
    const full = letters(CAPTIONS_MAX_BYTES)
    serve({ [at('full')]: full, [at('over')]: `${full}a` })
    expect(await readCaptions(`${film(at('full'))}\n\n${film(at('over'))}`, from)).toEqual({ [at('full')]: full })
  })
  it('stops an endless file at the limit, though somebody else reads a copy of it', async () => {
    let sent = 0
    let stopped = false
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const body = new ReadableStream({
        start(c) { init.signal!.addEventListener('abort', () => { stopped = true; c.error(new Error('stopped')) }) },
        async pull(c) { sent++; await new Promise((r) => setTimeout(r, 1)); if (!stopped) c.enqueue(new TextEncoder().encode(letters(64 * 1024))) },
      })
      // A framework keeps a copy: it reads the other half whole, and `cancel` on one half waits for both.
      const [ours, theirs] = body.tee()
      void new Response(theirs).arrayBuffer().catch(() => {})
      return new Response(ours)
    }))
    const began = performance.now()
    expect(await readCaptions(film(FILE), from)).toEqual({})
    expect(performance.now() - began).toBeLessThan(1000)
    await new Promise((r) => setTimeout(r, 50))
    expect(stopped).toBe(true)
    expect(sent).toBeLessThan(12)
  })
  it('waits a second and a half for a slow file, one that does not listen too, and then not again for a minute', async () => {
    const get = vi.fn(() => new Promise<Response>(() => {}))
    vi.stubGlobal('fetch', get)
    let began = performance.now()
    expect(await readCaptions(film(FILE), from)).toEqual({})
    expect(performance.now() - began).toBeLessThan(3000)
    began = performance.now()
    expect(await readCaptions(film(FILE), from)).toEqual({})
    expect(performance.now() - began).toBeLessThan(1000)
    expect(get).toHaveBeenCalledTimes(1)
  })
  it('puts at most a megabyte on one page', async () => {
    const full = letters(CAPTIONS_MAX_BYTES)
    const all = Array.from({ length: 7 }, (_, i) => at(`n${i}`))
    serve(Object.fromEntries(all.map((u) => [u, full])))
    expect(Object.keys((await readCaptions(all.map(film).join('\n\n'), from))!)).toEqual(all.slice(0, 5))
  })
})
