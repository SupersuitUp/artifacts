// Issue #18 (0.74.1): on a brand pack that sets its reading face on every paragraph
// (`[data-cw-maison] p { font-family: "DM Sans" }`), the letter drew in the pack's sans whatever
// `font:` said, because its paragraphs only INHERITED the card's face. Every text element the card
// sets in its face must DECLARE `--ve-face` with a selector that beats a pack's `[data-pack] p`.
import { describe, it, expect } from 'vitest'
import { GIFT_CSS, VOICE_ECARD_CSS } from './voice-ecard-css.js'

/** [ids, classes + attributes + pseudo-classes, elements] of one simple compound-chain selector. */
function specificity(sel: string): [number, number, number] {
  const s = sel.replace(/::?[a-z-]+\([^)]*\)/g, '.x').replace(/::[a-z-]+/g, ' e')
  const ids = (s.match(/#[\w-]+/g) ?? []).length
  const classes = (s.match(/\.[\w-]+|\[[^\]]+\]|:[a-z-]+/g) ?? []).length
  const els = (s.replace(/#[\w-]+|\.[\w-]+|\[[^\]]+\]|:[a-z-]+/g, ' ').match(/\b[a-z][a-z0-9]*\b/g) ?? []).length
  return [ids, classes, els]
}
const beats = (a: [number, number, number], b: [number, number, number]) => a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2]

/** The selectors (outside @media) whose block sets font-family to the card's face. */
function faceSelectors(): string[] {
  const css = VOICE_ECARD_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
  const out: string[] = []
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/font-family:\s*var\(--ve-face\)/.test(m[2])) continue
    out.push(...m[1].split(',').map((x) => x.trim()).filter(Boolean))
  }
  return out
}
const PACK_P = specificity('[data-cw-maison] p')

describe('the letter keeps the card\'s face on a pack that styles every paragraph (#18)', () => {
  for (const [what, el] of [
    ['the open letter\'s paragraphs', '.ve-para'],
    ['the envelope\'s peek', '.ve-preview'],
    ['the cover fallback\'s lines', '.ve-cover-fallback p'],
    ['the names', '.ve-names b'],
  ] as const) {
    it(`${what} declare --ve-face with a selector stronger than [data-pack] p`, () => {
      const key = el.split(' ').pop()!.replace(/^\./, '')
      const hits = faceSelectors().filter((s) => new RegExp(`(\\.${key}|\\b${key})$`).test(s) && s.includes(el.split(' ')[0]))
      expect(hits.length, `no rule sets ${el} in --ve-face`).toBeGreaterThan(0)
      expect(hits.some((s) => beats(specificity(s), PACK_P)), `${hits.join(' | ')} loses to [data-pack] p`).toBe(true)
    })
  }
  it('and the face is italic or upright as the card says, on the same rule', () => {
    const css = VOICE_ECARD_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => /\.ve-para\b/.test(m[1]) && /--ve-face\)/.test(m[2]))
    expect(rule?.[2]).toMatch(/font-style:\s*var\(--ve-face-style\)/)
  })
})

// WebKit (iPhone Safari) flattened the gift's turn: mid-flip the face showed mirrored through the
// front. A 3D context dies in WebKit when the element holding it, or the turning element, also
// clips, hides overflow, fades or filters; and a side needs its own layer (translateZ) for
// backface-visibility to hold. The face and the front also swap visibility at half the turn, so
// the right side shows even where backface-visibility fails.
describe('the gift\'s turn holds in WebKit', () => {
  const rules = (sel: string) => {
    const css = GIFT_CSS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{([\s\S]*?\})\s*\}/g, '')
    return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').map((x) => x.trim()).includes(sel)).map((m) => m[2]).join(';')
  }
  it('the stage and the turning element hold 3D, and never clip, hide overflow, fade or filter', () => {
    expect(rules('.ve-gift-stage')).toMatch(/perspective:/)
    expect(rules('.ve-gift-turn')).toMatch(/-webkit-transform-style:\s*preserve-3d/)
    expect(rules('.ve-gift-turn')).toMatch(/(^|;|\s)transform-style:\s*preserve-3d/)
    for (const sel of ['.ve-gift-stage', '.ve-gift-turn', '.ve-gift-turn.is-turned']) expect(rules(sel), sel).not.toMatch(/overflow|opacity|filter|clip-path|will-change/)
    expect(rules('.ve-gift-flyer')).not.toMatch(/perspective|preserve-3d/)
  })
  it('each side hides its back the WebKit way, on a layer of its own', () => {
    expect(rules('.ve-gift-side')).toMatch(/-webkit-backface-visibility:\s*hidden/)
    expect(rules('.ve-gift-side')).toMatch(/(^|;|\s)backface-visibility:\s*hidden/)
    expect(rules('.ve-gift-side-front')).toMatch(/translateZ\(/)
    expect(rules('.ve-gift-face')).toMatch(/rotateY\(180deg\)\s*translateZ\(/)
  })
  it('the face and the front swap at half the turn, whatever backface-visibility does', () => {
    expect(rules('.ve-gift-face')).toMatch(/visibility:\s*hidden/)
    expect(rules('.ve-gift-turn.is-turned .ve-gift-face')).toMatch(/visibility:\s*visible/)
    expect(rules('.ve-gift-turn.is-turned .ve-gift-side-front')).toMatch(/visibility:\s*hidden/)
    expect(rules('.ve-gift-side')).toMatch(/transition:\s*visibility 0s linear 0\.38s/)
  })
  it('the turn eases symmetrically, so its edge-on moment is exactly half its time, both ways', () => {
    const m = rules('.ve-gift-turn').match(/transition:\s*transform 0\.76s cubic-bezier\(([^)]*)\)/)
    expect(m).not.toBeNull()
    const [x1, y1, x2, y2] = m![1].split(',').map(Number)
    expect(x1 + x2).toBeCloseTo(1)
    expect(y1 + y2).toBeCloseTo(1)
    expect(rules('.ve-gift-returning .ve-gift-turn')).toMatch(/transition-duration:\s*0\.56s/)
    expect(rules('.ve-gift-returning .ve-gift-side')).toMatch(/transition-delay:\s*0\.28s/)
  })
})

describe('the Add to Apple Wallet badge', () => {
  const rule = (sel: string) => [...GIFT_CSS.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').map((x) => x.trim()).includes(sel)).map((m) => m[2]).join(';')
  it('is black, rounded, white text in the system font, at least 44px tall', () => {
    const r = rule('.ve-gift-link.ve-gift-wallet')
    expect(r).toMatch(/background:\s*#000/)
    expect(r).toMatch(/color:\s*#fff/)
    expect(r).toMatch(/border-radius:/)
    expect(r).toMatch(/min-height:\s*44px/)
    expect(r).toMatch(/-apple-system/)
    expect(r).toMatch(/SF Pro/)
  })
  it('takes the whole bottom row on a phone', () => {
    expect(GIFT_CSS).toMatch(/@media \(max-width: 767px\)[^{]*\{[^}]*\.ve-gift-foot\.has-wallet \{[^}]*flex-direction:\s*column/)
  })
})
