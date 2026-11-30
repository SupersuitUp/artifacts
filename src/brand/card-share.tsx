// A voice eCard's share image: what a card unfurls as in a text thread (0.79.0).
//
// WHY ITS OWN IMAGE. A card's `cover:` is a landscape WRAP (back of card | front of card), and the
// left half is blank paper. Used raw as og:image it unfurled as half empty paper with the art cut
// off, no name and nothing saying a voice waits inside (Thanksgiving 2026). This draws the card the
// way BlessOut's own share image does (app/api/og/card/[id]/route.tsx, read 2026-11-29): the FRONT
// of the card as a card with depth, the reader's name large, who it is from, a wax seal, a voice
// cue when there is audio, on the envelope's colour with a scrim and a foil frame.
//
// Satori (next/og) lays out flex only, inline styles, and silently drops an image format it cannot
// decode. So the art is fetched here, its bytes sniffed (PNG and JPEG only, the formats resvg
// decodes), and the crop is done in layout: the whole image sits inside a clipped box, offset so
// only the front shows. No image library is needed. Anything that fails (a 404, a timeout, WebP)
// moves to the next art (cover, then inner, then background), and with none the card draws with no
// art panel rather than a broken image.
import { ImageResponse } from 'next/og'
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

/** A PNG's or a JPEG's size from its bytes, or null for anything else (resvg decodes only these). */
export function imageSize(b: Uint8Array): { type: 'png' | 'jpeg'; width: number; height: number } | null {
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
  /** The line at the lower right: the Supersuit credit, or the hub's own name when the credit is off. */
  wordmark: string
  fontName: string
}

export function CardShare({ to, from, occasion, audio, lang, ground, art, wordmark, fontName }: CardShareProps) {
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
        <div style={{ width: 88, height: 88, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid rgba(70, 48, 10, 0.35)', color: '#4a3208', fontSize: 54, paddingBottom: 6 }}>{initial}</div>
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

export type CardShareInput = Omit<CardShareProps, 'art' | 'fontName'> & { art: ArtSource[] }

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
  const [font, art] = await Promise.all([fontFor(pack), loadCardArt(input.art, fetchImpl)])
  return new ImageResponse(<CardShare {...input} art={art} fontName={font.name} />, {
    width: SHARE_W,
    height: SHARE_H,
    fonts: [{ name: font.name, data: font.data, weight: font.weight as 600, style: 'normal' }],
    headers: { 'cache-control': 'public, max-age=3600, s-maxage=31536000, stale-while-revalidate=86400' },
  })
}
