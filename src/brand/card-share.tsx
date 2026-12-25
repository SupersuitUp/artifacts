// A voice eCard's share image: what a card unfurls as in a text thread (0.79.0).
//
// WHY ITS OWN IMAGE. A card's `cover:` is a landscape WRAP (back of card | front of card), and the
// left half is blank paper. Used raw as og:image it unfurled as half empty paper with the art cut
// off, no name and nothing saying a voice waits inside (Thanksgiving 2026). This draws the card the
// way BlessOut's own share image does (app/api/og/card/[id]/route.tsx, read 2026-11-29): the FRONT
// of the card as a card with depth, the reader's name large, who it is from, a wax seal, a voice
// cue when there is audio, on the envelope's colour with a scrim and a foil frame.
//
// Satori (next/og) lays out flex only, inline styles, and draws PNG and JPEG (it throws on WebP).
// So the art is fetched here and its bytes sniffed. PNG and JPEG go to Satori as they are. WebP
// (what most tools and the card-art step save) is decoded on the server with libwebp in
// WebAssembly (webp.ts), scaled down to at most MAX_ART_SIDE, and re-encoded as PNG (issue #24;
// before 0.84.0 a WebP card unfurled with no art). The crop is done in layout: the whole image sits
// inside a clipped box, offset so only the front shows. Anything that fails (a 404, a timeout, a
// WebP that will not decode or claims too many pixels) moves to the next art (cover, then inner,
// then background), and with none the card draws with no art panel rather than a broken image.
import { ImageResponse } from 'next/og'
import { deflateSync } from 'node:zlib'
import type { BrandPack } from './pack.js'
import { newsreader } from './default-share.js'
import { frameWords } from '../artifacts/frame-words.js'
import type { EnvelopeChoice, VoiceEcardOccasion } from '../artifacts/voice-ecard.js'
import { SHARE_W, SHARE_H } from './share-card.js'

/** The envelope's colour as a ground: a deep tone, a lighter one for the glow, and the foil. Taken
 *  from the average colour of each of BlessOut's envelope papers, darkened so ivory reads on it. */
export const ENVELOPE_GROUND: Record<Exclude<EnvelopeChoice, 'brand'>, { deep: string; mid: string }> = {
  gold: { deep: '#24160a', mid: '#7a5424' },
  red: { deep: '#22060a', mid: '#7d1720' },
  green: { deep: '#0c1a1a', mid: '#3d6262' },
  navy: { deep: '#030a1f', mid: '#0d2559' },
  blue: { deep: '#081626', mid: '#285a88' },
  pink: { deep: '#250713', mid: '#8a2244' },
  purple: { deep: '#121019', mid: '#423a58' },
  black: { deep: '#0b0b0b', mid: '#2e2e2e' },
  slate: { deep: '#0c141b', mid: '#34495c' },
  // Cinnabar, deep enough under the scrim that the gold-leaf name stays the brightest thing.
  'chinese-red': { deep: '#2a0604', mid: '#8e140c' },
  // Royal crimson, a cooler red than cinnabar.
  'royal-red': { deep: '#24040a', mid: '#8a1020' },
  'matte-red': { deep: '#2a0806', mid: '#a82520' },
}
const FOIL = '#e7cb75'
const IVORY = 'rgba(255, 246, 222, 0.96)'
const GOLD_LEAF = `linear-gradient(100deg, #c49a3c 0%, ${FOIL} 30%, #fff3cf 50%, ${FOIL} 70%, #c49a3c 100%)`

/** A colour at an alpha. Only a #rgb or #rrggbb can take one; anything else (a color-mix from a
 *  pack) is returned as it is rather than broken. */
export function alpha(color: string, a: number): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1]
  if (!hex) return color
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex
  return `#${full}${Math.round(a * 255).toString(16).padStart(2, '0')}`
}

export type CardGround = { deep: string; mid: string; foil: string; ink: string; leaf: boolean }

/** The ground for an envelope; `brand` paints it in the pack's own colours. */
export function cardGround(envelope: EnvelopeChoice, pack: Pick<BrandPack, 'ground' | 'ink' | 'accent'>): CardGround {
  if (envelope === 'brand') return { deep: pack.ground, mid: pack.ground, foil: pack.accent, ink: pack.ink, leaf: false }
  const g = ENVELOPE_GROUND[envelope] ?? ENVELOPE_GROUND.navy
  return { ...g, foil: FOIL, ink: IVORY, leaf: true }
}

/** A PNG's, a JPEG's or a WebP's size from its bytes, or null for anything else. */
export function imageSize(b: Uint8Array): { type: 'png' | 'jpeg' | 'webp'; width: number; height: number } | null {
  // WebP: RIFF....WEBP, then one of three chunks that carries the size.
  if (b.length >= 30 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') {
    const kind = ascii(b, 12, 16)
    if (kind === 'VP8X') return { type: 'webp', width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) }
    if (kind === 'VP8L' && b[20] === 0x2f) return { type: 'webp', width: 1 + (b[21] | ((b[22] & 0x3f) << 8)), height: 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 0x0f) << 10)) }
    if (kind === 'VP8 ' && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) return { type: 'webp', width: (b[26] | (b[27] << 8)) & 0x3fff, height: (b[28] | (b[29] << 8)) & 0x3fff }
    return null
  }
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
    return { type: 'png', width: v.getUint32(16), height: v.getUint32(20) }
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue }
      const m = b[i + 1]
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i++; continue }
      const len = (b[i + 2] << 8) | b[i + 3]
      // Start-of-frame markers (C0..CF but not C4 DHT, C8 JPG, CC DAC) carry the size.
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { type: 'jpeg', height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] }
      }
      i += 2 + len
    }
  }
  return null
}

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to))

export type Crop = { x: number; y: number; w: number; h: number }

/** The part of an image that is the card's front. A landscape WRAP is back | front, so its right
 *  half; a portrait or square image is already a front, so all of it. */
export function frontOf(width: number, height: number, wrap: boolean): Crop {
  if (wrap && width > height) {
    const half = Math.floor(width / 2)
    return { x: width - half, y: 0, w: half, h: height }
  }
  return { x: 0, y: 0, w: width, h: height }
}

/** Where the whole image sits so `crop` covers a box of boxW x boxH, centred: the size to draw it
 *  at and its offset inside a clipped box. */
export function coverBox(crop: Crop, imgW: number, imgH: number, boxW: number, boxH: number) {
  const scale = Math.max(boxW / crop.w, boxH / crop.h)
  return {
    width: Math.round(imgW * scale),
    height: Math.round(imgH * scale),
    left: Math.round(-crop.x * scale - (crop.w * scale - boxW) / 2),
    top: Math.round(-crop.y * scale - (crop.h * scale - boxH) / 2),
  }
}

export type CardArt = { src: string; width: number; height: number; crop: Crop }
export type ArtSource = { url: string; wrap: boolean }

const MAX_ART_BYTES = 12 * 1024 * 1024
/** WebP art is scaled down to at most this many pixels on its longer side before it is drawn:
 *  the card panel is 378 x 504, and a wrap's front is half its width. */
export const MAX_ART_SIDE = 1600
/** A WebP claiming more pixels than this is never decoded (its RGBA would be 64 MB). */
export const MAX_WEBP_PIXELS = 16 * 1024 * 1024

/** RGBA scaled down by a whole factor, each pixel the average of the k x k block it covers. */
export function shrink(img: { width: number; height: number; data: Uint8Array }, k: number) {
  if (k <= 1) return img
  const width = Math.max(1, Math.floor(img.width / k)), height = Math.max(1, Math.floor(img.height / k))
  const data = new Uint8Array(width * height * 4)
  const n = k * k
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sum = [0, 0, 0, 0]
    for (let dy = 0; dy < k; dy++) {
      let i = ((y * k + dy) * img.width + x * k) * 4
      for (let dx = 0; dx < k; dx++, i += 4) { sum[0] += img.data[i]; sum[1] += img.data[i + 1]; sum[2] += img.data[i + 2]; sum[3] += img.data[i + 3] }
    }
    const o = (y * width + x) * 4
    for (let c = 0; c < 4; c++) data[o + c] = Math.round(sum[c] / n)
  }
  return { width, height, data }
}

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
/** An 8-bit RGBA PNG of `img`, with no filtering: what Satori reads, not what a file should be. */
export function encodePng(img: { width: number; height: number; data: Uint8Array }): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'latin1')
    const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0)
    return Buffer.concat([head, data, tail])
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(img.width, 0); ihdr.writeUInt32BE(img.height, 4); ihdr[8] = 8; ihdr[9] = 6
  const stride = img.width * 4
  const raw = Buffer.alloc((stride + 1) * img.height)
  for (let y = 0; y < img.height; y++) raw.set(img.data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

/** WebP art as a PNG data URI Satori can draw, scaled down, or null when it will not decode. */
async function webpAsPng(bytes: Uint8Array, size: { width: number; height: number }) {
  if (size.width * size.height > MAX_WEBP_PIXELS) return null
  const { decodeWebp } = await import('./webp.js')
  const img = decodeWebp(bytes)
  if (!img || !img.width || !img.height) return null
  const small = shrink(img, Math.ceil(Math.max(img.width, img.height) / MAX_ART_SIDE))
  return { src: `data:image/png;base64,${encodePng(small).toString('base64')}`, width: small.width, height: small.height }
}

/** The first of `sources` that fetches and decodes, as a data URI with its front crop; null when
 *  none does. Never throws: a share image with no art beats no share image. */
export async function loadCardArt(sources: ArtSource[], fetchImpl: typeof fetch = fetch): Promise<CardArt | null> {
  for (const s of sources) {
    try {
      const r = await fetchImpl(s.url, { signal: AbortSignal.timeout(6000) })
      if (!r.ok) continue
      const bytes = new Uint8Array(await r.arrayBuffer())
      if (!bytes.length || bytes.length > MAX_ART_BYTES) continue
      const size = imageSize(bytes)
      if (!size || !size.width || !size.height) continue
      if (size.type === 'webp') {
        const png = await webpAsPng(bytes, size)
        if (!png) continue
        return { ...png, crop: frontOf(png.width, png.height, s.wrap) }
      }
      const src = `data:image/${size.type};base64,${Buffer.from(bytes).toString('base64')}`
      return { src, width: size.width, height: size.height, crop: frontOf(size.width, size.height, s.wrap) }
    } catch {
      // the next art, or none
    }
  }
  return null
}

/** The name gets smaller as it gets longer, so it holds two lines at most. */
export function nameSize(name: string): number {
  if (name.length <= 9) return 112
  if (name.length <= 14) return 92
  if (name.length <= 22) return 72
  return 56
}

// The card panel: a 3:4 front, the shape a folded greeting card has.
const PANEL = { left: 92, top: 62, w: 378, h: 504 }

export type CardShareProps = {
  to: string
  from: string
  occasion: VoiceEcardOccasion
  audio: boolean
  lang?: string
  ground: CardGround
  art: CardArt | null
  /** `seal:`: the image pressed into the wax in place of the initial. */
  seal?: CardArt | null
  /** The line at the lower right: the Supersuit credit, or the hub's own name when the credit is off. */
  wordmark: string
  fontName: string
}

export function CardShare({ to, from, occasion, audio, lang, ground, art, seal, wordmark, fontName }: CardShareProps) {
  const words = frameWords(lang).card
  const fill = { position: 'absolute', top: 0, left: 0, width: SHARE_W, height: SHARE_H, display: 'flex' } as const
  const initial = (from.trim()[0] ?? '·').toUpperCase()
  const box = art ? coverBox(art.crop, art.width, art.height, PANEL.w, PANEL.h) : null
  // The art again, large and faint, behind everything: the ground takes the card's own palette.
  const wash = art ? coverBox(art.crop, art.width, art.height, SHARE_W, SHARE_H) : null
  const textLeft = art ? 560 : 300
  return (
    <div data-card-share style={{ display: 'flex', position: 'relative', width: SHARE_W, height: SHARE_H, backgroundColor: ground.deep, fontFamily: fontName, color: ground.ink, overflow: 'hidden' }}>
      <div style={{ ...fill, backgroundImage: `radial-gradient(circle at 30% 45%, ${ground.mid} 0%, ${ground.deep} 75%)` }} />
      {art && wash ? (
        <div data-card-wash style={{ ...fill, overflow: 'hidden', opacity: 0.22 }}>
          <img src={art.src} alt="" width={wash.width} height={wash.height} style={{ position: 'absolute', left: wash.left, top: wash.top, width: wash.width, height: wash.height }} />
        </div>
      ) : null}
      {/* Contrast scrim, darkest under the words. */}
      <div style={{ ...fill, backgroundImage: `linear-gradient(90deg, ${alpha(ground.deep, 0.53)} 0%, ${alpha(ground.deep, 0.33)} 38%, ${alpha(ground.deep, 0.9)} 62%, ${alpha(ground.deep, 0.95)} 100%)` }} />
      {/* The foil frame. */}
      <div style={{ position: 'absolute', top: 24, left: 24, width: SHARE_W - 48, height: SHARE_H - 48, display: 'flex', border: `2px solid ${alpha(ground.foil, 0.4)}`, borderRadius: 14 }} />
      <div style={{ position: 'absolute', top: 34, left: 34, width: SHARE_W - 68, height: SHARE_H - 68, display: 'flex', border: `1px solid ${alpha(ground.foil, 0.2)}`, borderRadius: 10 }} />

      {art && box ? (
        <>
          {/* The inside of the card, peeking out behind the front: a card, not a photo. */}
          <div style={{ position: 'absolute', left: PANEL.left + 26, top: PANEL.top + 6, width: PANEL.w, height: PANEL.h, display: 'flex', backgroundColor: '#f4ecdc', borderRadius: 6, transform: 'rotate(4deg)', boxShadow: '0 18px 40px rgba(0,0,0,0.45)' }} />
          <div data-card-front style={{ position: 'absolute', left: PANEL.left, top: PANEL.top, width: PANEL.w, height: PANEL.h, display: 'flex', overflow: 'hidden', borderRadius: 6, transform: 'rotate(-2.5deg)', boxShadow: '0 28px 70px rgba(0,0,0,0.6), 0 4px 12px rgba(0,0,0,0.35)', border: `3px solid ${alpha(ground.foil, 0.6)}` }}>
            <img data-card-art src={art.src} alt="" width={box.width} height={box.height} style={{ position: 'absolute', left: box.left, top: box.top, width: box.width, height: box.height }} />
          </div>
        </>
      ) : null}

      {/* The wax seal with the sender's initial, pressed over the card's corner. */}
      <div data-card-seal style={{ position: 'absolute', left: art ? PANEL.left + PANEL.w - 58 : 128, top: art ? PANEL.top + PANEL.h - 84 : SHARE_H / 2 - 56, width: 112, height: 112, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundImage: `radial-gradient(circle at 35% 30%, #f7e4a8 0%, ${FOIL} 45%, #a8862f 100%)`, boxShadow: '0 14px 30px rgba(0,0,0,0.55)' }}>
        <div style={{ width: 88, height: 88, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid rgba(70, 48, 10, 0.35)', color: '#4a3208', fontSize: 54, paddingBottom: seal ? 0 : 6 }}>{seal ? <img data-card-seal-mark src={seal.src} alt="" width={62} height={62} style={{ width: 62, height: 62, objectFit: 'contain' }} /> : initial}</div>
      </div>

      {/* The address side. */}
      <div style={{ position: 'absolute', left: textLeft, top: 0, width: SHARE_W - textLeft - 80, height: SHARE_H, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div data-card-kicker style={{ display: 'flex', fontSize: 24, letterSpacing: 6, textTransform: 'uppercase', color: ground.foil, marginBottom: 18 }}>{words.cardFor[occasion]}</div>
        <div data-card-to style={{ display: 'flex', fontSize: nameSize(to), lineHeight: 1.04, letterSpacing: -1, marginBottom: 26, paddingBottom: 6,
          ...(ground.leaf ? { backgroundImage: GOLD_LEAF, backgroundClip: 'text', color: 'transparent' } : { color: ground.ink }) }}>{to}</div>
        <div data-card-from style={{ display: 'flex', fontSize: 40, color: ground.ink, marginBottom: audio ? 34 : 0 }}>{words.from(from)}</div>
        {audio ? (
          <div data-card-voice style={{ display: 'flex', alignItems: 'center', alignSelf: 'flex-start', padding: '14px 28px 14px 20px', borderRadius: 999, border: `2px solid ${alpha(ground.foil, 0.67)}`, backgroundColor: 'rgba(0, 0, 0, 0.32)', color: ground.foil, fontSize: 29 }}>
            <svg width="36" height="36" viewBox="0 0 34 34" style={{ marginRight: 14 }}>
              <circle cx="17" cy="17" r="16" fill={ground.foil} />
              <path d="M13 10 L25 17 L13 24 Z" fill={ground.deep} />
            </svg>
            {words.voice(from)}
          </div>
        ) : null}
      </div>

      <div data-card-wordmark style={{ position: 'absolute', right: 60, bottom: 50, display: 'flex', fontSize: 21, letterSpacing: 2, color: ground.ink, opacity: 0.72 }}>{wordmark}</div>
    </div>
  )
}

export type CardShareInput = Omit<CardShareProps, 'art' | 'seal' | 'fontName'> & { art: ArtSource[]; seal?: ArtSource }

const fonts = new WeakMap<BrandPack, Promise<{ name: string; data: ArrayBuffer; weight: number }>>()
let bundled: Promise<{ name: string; data: ArrayBuffer; weight: number }> | null = null
function fontFor(pack: BrandPack) {
  const load = pack.share?.font
  if (!load) return (bundled ??= newsreader())
  let p = fonts.get(pack)
  if (!p) fonts.set(pack, (p = load()))
  return p
}

/** A 1200x630 PNG of a voice eCard for its unfurl. Uses the pack's share font, or the bundled one. */
export async function renderCardShare(pack: BrandPack, input: CardShareInput, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const [font, art, seal] = await Promise.all([fontFor(pack), loadCardArt(input.art, fetchImpl), input.seal ? loadCardArt([input.seal], fetchImpl) : null])
  return new ImageResponse(<CardShare {...input} art={art} seal={seal} fontName={font.name} />, {
    width: SHARE_W,
    height: SHARE_H,
    fonts: [{ name: font.name, data: font.data, weight: font.weight as 600, style: 'normal' }],
    headers: { 'cache-control': 'public, max-age=3600, s-maxage=31536000, stale-while-revalidate=86400' },
  })
}
