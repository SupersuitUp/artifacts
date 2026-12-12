// @vitest-environment node
// A voice eCard's share image (0.79.0): the FRONT of the card (the right half of a wrap), the
// reader's name, the sender, a voice cue only with audio, on the envelope's ground, and a card that
// still draws when the art cannot be fetched or decoded. Node environment: the PNG encode refuses a
// typed array from jsdom's realm.
import { describe, it, expect, vi } from 'vitest'
// The first render loads the image renderer's wasm, which can take seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000 })
import { deflateSync, inflateSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { freedomDefault } from './pack.js'
import { CardShare, cardGround, coverBox, frontOf, imageSize, loadCardArt, renderCardShare, alpha, MAX_ART_SIDE, MAX_WEBP_PIXELS, type CardArt } from './card-share.js'

/** A real PNG, w x h, left half red and right half blue: the shape of a wrap (back | front). */
function wrapPng(w: number, h: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td))
    return Buffer.concat([len, td, c])
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * (w * 3 + 1) + 1 + x * 3
    if (x < w / 2) raw[o] = 255; else raw[o + 2] = 255
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const JPEG_HEAD = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x06, 0x00, 0x09, 0x00, 0x03, 0, 0, 0, 0, 0, 0])
const WEBP_HEAD = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1')
// Real WebP files made with cwebp from fixture/webp/art.png (120x160, a red square on blue): lossy
// (a VP8 chunk), lossless (VP8L), lossy with alpha (VP8X), and a 3200x1800 lossless wrap.
const FIX = join(__dirname, '..', '..', 'test', 'fixture', 'webp')
const fixture = (f: string) => readFileSync(join(FIX, f))
/** A WebP header (VP8X) that claims a canvas of w x h and carries no image. */
function webpClaiming(w: number, h: number): Buffer {
  const b = Buffer.alloc(30)
  b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(22, 4); b.write('WEBPVP8X', 8, 'latin1'); b.writeUInt32LE(10, 16)
  b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3)
  return b
}
/** The pixels of a PNG this module wrote (8-bit RGB or RGBA, any filter): [r, g, b, a] at x, y. */
function pngPixel(png: Buffer, x: number, y: number): number[] {
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20), ct = png[25]
  const bpp = ct === 6 ? 4 : 3
  let i = 8; const idat: Buffer[] = []
  while (i < png.length) { const n = png.readUInt32BE(i); const t = png.toString('latin1', i + 4, i + 8); if (t === 'IDAT') idat.push(png.subarray(i + 8, i + 8 + n)); i += 12 + n }
  const raw = inflateSync(Buffer.concat(idat)); const stride = w * bpp
  let prev = Buffer.alloc(stride); let line = prev
  for (let r = 0; r <= y && r < h; r++) {
    const f = raw[r * (stride + 1)]; line = Buffer.from(raw.subarray(r * (stride + 1) + 1, (r + 1) * (stride + 1)))
    for (let k = 0; k < stride; k++) {
      const a = k >= bpp ? line[k - bpp] : 0, b = prev[k], c = k >= bpp ? prev[k - bpp] : 0
      const pr = f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (Math.abs(b - c) <= Math.abs(a - c) && Math.abs(b - c) <= Math.abs(a + b - 2 * c) ? a : Math.abs(a - c) <= Math.abs(a + b - 2 * c) ? b : c) : 0
      line[k] = (line[k] + pr) & 255
    }
    prev = line
  }
  const px = [...line.subarray(x * bpp, x * bpp + bpp)]
  return bpp === 3 ? [...px, 255] : px
}
const fromDataUri = (src: string) => Buffer.from(src.slice(src.indexOf(',') + 1), 'base64')
const near = (got: number[], want: number[]) => got.every((v, i) => Math.abs(v - want[i]) <= 6)

const props = (over: Partial<Parameters<typeof CardShare>[0]> = {}) => ({
  to: 'Robin', from: 'Sam', occasion: 'thanksgiving' as const, audio: true, ground: cardGround('gold', freedomDefault),
  art: null as CardArt | null, wordmark: 'Made with Supersuit', fontName: 'F', ...over,
})

describe('the art: the front of the card', () => {
  it('reads a PNG, a JPEG and a WebP size from their bytes (all three WebP forms); a cut-off WebP is nothing', () => {
    expect(imageSize(wrapPng(40, 20))).toEqual({ type: 'png', width: 40, height: 20 })
    expect(imageSize(JPEG_HEAD)).toEqual({ type: 'jpeg', width: 2304, height: 1536 })
    for (const f of ['art-lossy.webp', 'art-lossless.webp', 'art-alpha.webp']) expect(imageSize(fixture(f)), f).toEqual({ type: 'webp', width: 120, height: 160 })
    expect(imageSize(fixture('wrap-wide.webp'))).toEqual({ type: 'webp', width: 3200, height: 1800 })
    expect(imageSize(webpClaiming(20000, 15000))).toEqual({ type: 'webp', width: 20000, height: 15000 })
    expect(imageSize(WEBP_HEAD)).toBeNull()
  })
  it('WebP art is decoded on the server into a PNG Satori can draw (issue #24), in every WebP form', async () => {
    for (const f of ['art-lossy.webp', 'art-lossless.webp', 'art-alpha.webp']) {
      const art = await loadCardArt([{ url: `https://x.example.com/${f}`, wrap: false }], (async () => new Response(fixture(f))) as never)
      expect(art, f).not.toBeNull()
      expect(art!.src.startsWith('data:image/png;base64,'), f).toBe(true)
      expect([art!.width, art!.height]).toEqual([120, 160])
      expect(art!.crop).toEqual({ x: 0, y: 0, w: 120, h: 160 })
      const png = fromDataUri(art!.src)
      expect(near(pngPixel(png, 60, 80), [220, 30, 40, 255]), `${f} centre ${pngPixel(png, 60, 80)}`).toBe(true)
      expect(near(pngPixel(png, 5, 5), [20, 60, 200, f === 'art-alpha.webp' ? 128 : 255]), `${f} corner ${pngPixel(png, 5, 5)}`).toBe(true)
    }
  })
  it('large WebP art is scaled down on the server, its wrap crop scaled with it', async () => {
    const art = await loadCardArt([{ url: 'https://x.example.com/wrap.webp', wrap: true }], (async () => new Response(fixture('wrap-wide.webp'))) as never)
    expect(Math.max(art!.width, art!.height)).toBeLessThanOrEqual(MAX_ART_SIDE)
    expect(art!.width / art!.height).toBeCloseTo(3200 / 1800, 2)
    expect(art!.crop).toEqual(frontOf(art!.width, art!.height, true))
    const png = fromDataUri(art!.src)
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([art!.width, art!.height])
    expect(near(pngPixel(png, 10, 10), [255, 0, 0, 255])).toBe(true)
    expect(near(pngPixel(png, art!.width - 10, 10), [0, 0, 255, 255])).toBe(true)
  })
  it('a WebP that claims more pixels than the cap is never decoded, and the next art is used', async () => {
    expect(MAX_WEBP_PIXELS).toBeLessThan(20000 * 15000)
    const png = wrapPng(40, 20)
    const art = await loadCardArt([{ url: 'https://x.example.com/huge.webp', wrap: true }, { url: 'https://x.example.com/inner.png', wrap: false }],
      (async (u: string) => new Response(u.endsWith('.webp') ? webpClaiming(20000, 15000) : png)) as never)
    expect(art?.width).toBe(40)
  })
  it('a landscape wrap is cropped to its right half; a portrait cover, or art that is not a wrap, is used whole', () => {
    expect(frontOf(2304, 1536, true)).toEqual({ x: 1152, y: 0, w: 1152, h: 1536 })
    expect(frontOf(1152, 1536, true)).toEqual({ x: 0, y: 0, w: 1152, h: 1536 })
    expect(frontOf(2304, 1536, false)).toEqual({ x: 0, y: 0, w: 2304, h: 1536 })
  })
  it('the whole wrap is drawn offset so only the front shows in the card panel', () => {
    const b = coverBox(frontOf(800, 600, true), 800, 600, 300, 400)
    // The front is 400x600; scale 0.75 fills the 300 wide panel. The wrap is drawn 600 wide and
    // shifted left by its whole back half, so the panel shows exactly the front.
    expect(b).toEqual({ width: 600, height: 450, left: -300, top: -25 })
    expect(b.left + b.width).toBe(300)
  })
  it('the cover first; a cover that 404s or will not decode falls to the inside art, then the background', async () => {
    const png = wrapPng(40, 20)
    const f = vi.fn(async (url: string) => (url.endsWith('/inner.png') ? new Response(png) : url.endsWith('/cover.webp') ? new Response(WEBP_HEAD) : new Response('gone', { status: 404 })))
    const art = await loadCardArt([{ url: 'https://x.example.com/cover.webp', wrap: true }, { url: 'https://x.example.com/inner.png', wrap: false }, { url: 'https://x.example.com/bg.png', wrap: false }], f as never)
    expect(art?.src.startsWith('data:image/png;base64,')).toBe(true)
    expect(art?.crop).toEqual({ x: 0, y: 0, w: 40, h: 20 })
    expect(f).toHaveBeenCalledTimes(2)
    expect(await loadCardArt([{ url: 'https://x.example.com/a', wrap: true }], (async () => { throw new Error('offline') }) as never)).toBeNull()
  })
})

describe('the card it draws', () => {
  it('the right half of the wrap fills the card panel: the image sits left of the panel by the back half', async () => {
    const art = await loadCardArt([{ url: 'https://x.example.com/cover.png', wrap: true }], (async () => new Response(wrapPng(800, 600))) as never)
    const html = renderToStaticMarkup(<CardShare {...props({ art })} />)
    const front = html.slice(html.indexOf('data-card-front'))
    const img = /<img data-card-art[^>]*style="([^"]*)"/.exec(front)![1]
    const left = Number(/left:(-?\d+)px/.exec(img)![1]), width = Number(/width:(\d+)px/.exec(img)![1])
    // The panel is 378 wide; the image's right edge reaches it and its left half lies outside.
    expect(left).toBeLessThan(-width / 2 + 40)
    expect(left + width).toBeGreaterThanOrEqual(378)
  })
  it('names the reader large under the occasion line, and who it is from', () => {
    const html = renderToStaticMarkup(<CardShare {...props()} />)
    expect(html).toContain('A Thanksgiving card for')
    expect(html).toMatch(/data-card-to[^>]*>Robin</)
    expect(html).toContain('From Sam')
  })
  it('says a voice waits inside only when the card has audio', () => {
    expect(renderToStaticMarkup(<CardShare {...props({ audio: true })} />)).toContain('Read to you in Sam’s voice')
    const silent = renderToStaticMarkup(<CardShare {...props({ audio: false })} />)
    expect(silent).not.toContain('data-card-voice')
    expect(silent).not.toContain('voice')
  })
  it('follows the page language', () => {
    const html = renderToStaticMarkup(<CardShare {...props({ lang: 'es', occasion: 'christmas' })} />)
    expect(html).toContain('Una tarjeta de Navidad para')
    expect(html).toContain('De Sam')
    expect(html).toContain('Leída con la voz de Sam')
  })
  it('with no art there is no art panel, never an empty image', () => {
    const html = renderToStaticMarkup(<CardShare {...props({ art: null })} />)
    expect(html).not.toContain('<img')
    expect(html).toContain('data-card-seal')
  })
  it('the ground is the envelope colour; brand paints it in the pack', () => {
    expect(cardGround('navy', freedomDefault).deep).toBe('#030a1f')
    // chinese-red: a deep cinnabar ground under the gold-leaf name.
    expect(cardGround('chinese-red', freedomDefault)).toMatchObject({ deep: '#2a0604', mid: '#8e140c', foil: '#e7cb75', leaf: true })
    expect(cardGround('brand', freedomDefault)).toMatchObject({ deep: freedomDefault.ground, foil: freedomDefault.accent, leaf: false })
    expect(alpha('#abc', 0.5)).toBe('#aabbcc80')
    expect(alpha('color-mix(in srgb, red 50%, blue)', 0.5)).toBe('color-mix(in srgb, red 50%, blue)')
  })
})

describe('renderCardShare', () => {
  it('draws a 1200x630 PNG from a wrap', async () => {
    const res = await renderCardShare(freedomDefault, { ...props(), art: [{ url: 'https://x.example.com/cover.png', wrap: true }] }, (async () => new Response(wrapPng(80, 60))) as never)
    expect(res.headers.get('content-type')).toBe('image/png')
    const png = Buffer.from(await res.arrayBuffer())
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
  })
  it('WebP art draws in the share image: a lossless WebP draws exactly as its PNG does, and not as no art', async () => {
    const draw = async (bytes: Buffer | null) => Buffer.from(await (await renderCardShare(freedomDefault, { ...props(), art: bytes ? [{ url: 'https://x.example.com/cover', wrap: false }] : [] },
      (async () => new Response(bytes)) as never)).arrayBuffer())
    const [webp, png, none] = await Promise.all([draw(fixture('art-lossless.webp')), draw(fixture('art.png')), draw(null)])
    expect(webp.equals(png)).toBe(true)
    expect(webp.equals(none)).toBe(false)
  })
  it('an art fetch that fails still draws the card', async () => {
    const res = await renderCardShare(freedomDefault, { ...props(), art: [{ url: 'https://x.example.com/cover.png', wrap: true }] }, (async () => { throw new Error('offline') }) as never)
    expect(res.status).toBe(200)
    const png = Buffer.from(await res.arrayBuffer())
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
  })
})
