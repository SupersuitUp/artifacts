import { afterEach, describe, expect, it, vi } from 'vitest'
import { captionRefsOf, CAPTIONS_MAX_BYTES, filmTitleOf, readCaptions } from './captions.js'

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
  it('gives the text for each address, asked once an hour', async () => {
    const get = serve({ [VTT]: TEXT, [`${SITE}/m/a.vtt`]: `\uFEFF${TEXT}` })
    expect(await readCaptions(`${film()}\n\n${film('/m/a.vtt')}`, SITE)).toEqual({ [VTT]: TEXT, '/m/a.vtt': TEXT })
    expect(get.mock.calls.map((c) => c[0])).toEqual([VTT, `${SITE}/m/a.vtt`])
    expect(get.mock.calls[0][1]).toMatchObject({ next: { revalidate: 3600 } })
  })
  it('gives plain line ends, so the page says the same on the server and in the browser', async () => {
    serve({ [VTT]: TEXT.replaceAll('\n', '\r\n') })
    expect(await readCaptions(film(), SITE)).toEqual({ [VTT]: TEXT })
  })
  it('asks nothing on a page with no captions', async () => {
    const get = serve({})
    expect(await readCaptions('![A film](a.mp4 "poster: a.jpg")', SITE)).toBeUndefined()
    expect(get).not.toHaveBeenCalled()
  })
  it('leaves out a file that is missing, broken, no captions, or cannot be reached, and keeps the others', async () => {
    const at = (n: string) => `https://cdn.example.com/${n}.vtt`
    serve({ [at('html')]: '<!doctype html><script>alert(1)</script>', [at('down')]: async () => { throw new Error('down') }, [at('near')]: 'WEBVTTS\n', [VTT]: TEXT })
    expect(await readCaptions([at('gone'), at('html'), at('down'), at('near'), VTT].map(film).join('\n\n'), SITE)).toEqual({ [VTT]: TEXT })
  })
  it('stops reading a file that is over the limit', async () => {
    const full = `${TEXT}${'a'.repeat(CAPTIONS_MAX_BYTES - TEXT.length)}`
    serve({ [VTT]: full })
    expect((await readCaptions(film(), SITE))![VTT]).toBe(full)
    serve({ [VTT]: `${full}a` })
    expect(await readCaptions(film(), SITE)).toEqual({})
    let sent = 0
    const endless = () => new ReadableStream({ pull(c) { sent++; c.enqueue(new TextEncoder().encode(TEXT + 'a'.repeat(64 * 1024))) } })
    serve({ [VTT]: async () => new Response(endless()) })
    expect(await readCaptions(film(), SITE)).toEqual({})
    expect(sent).toBeLessThan(10)
  })
  it('never asks for a page of its own host, which could ask for itself', async () => {
    const get = serve({})
    expect(await readCaptions(`${film('/abcd2345')}\n\n${film(`${SITE}/abcd2345?a.vtt`)}\n\n${film('film.vtt')}`, SITE)).toEqual({})
    expect(get).not.toHaveBeenCalled()
  })
})
