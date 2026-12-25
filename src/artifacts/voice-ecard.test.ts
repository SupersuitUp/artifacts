// `template: voice-ecard`: the front matter, the choreography's phases and timings, the geometry at the
// three sizes that matter, the wrap cover rule and the read-along, all from voice-ecard.ts, the one file
// the parser, the reader's browser and these tests share.
import { describe, it, expect } from 'vitest'
import { parseArtifactSource } from './front-matter.js'
import {
  VOICE_ECARD_OCCASIONS, ENVELOPE_COLORS, DEFAULT_ENVELOPE, RISE_MS, OPEN_MS, ZOOM_MS, CLOSE_MS, OPENING_MS, nextPhase,
  spreadGeom, viewportSize, cardBox, closeSpot, tiltHint, onePage, WRAP_FRONT, wrapFrontCrop, openCardBox, letterFontPx, REF_PAGE, REF_LETTER_FONT,
  letterParagraphs, letterLines, letterPreview, readAlong, wordState, reachedLastWord, timingsFromJson, letterMismatch, type VoiceEcardPhase, type VoiceEcardTiming,
} from './voice-ecard.js'
import { ENVELOPE_PAPER, LINER_PAPER, LETTER_PAPER, WAX_SEAL } from './voice-ecard-assets.js'
import { LINER_FOR, LINER_FOR_ENVELOPE, WAX_SEALED, MATTE, linerFor, readerGreeting, pocketSpot, giftFaceBox, REF_POCKET, verseBreaks, withVerse, GIFT_RESERVE, TILT_RESERVE } from './voice-ecard.js'
import { normalizeWord } from './narration.js'

const WORDS: VoiceEcardTiming[] = [
  { w: 'Dear', s: 4.0, e: 4.3 }, { w: 'Robin,', s: 4.35, e: 4.9, br: 1 },
  { w: 'Thank', s: 5.6, e: 5.9 }, { w: 'you', s: 5.95, e: 6.1 }, { w: 'for', s: 6.15, e: 6.3 }, { w: 'this', s: 6.35, e: 6.6 }, { w: 'year.', s: 6.65, e: 7.2 },
]
const timingsYaml = (ws: VoiceEcardTiming[]) => `timings:\n${ws.map((t) => `  - { w: ${JSON.stringify(t.w)}, s: ${t.s}, e: ${t.e}${t.br ? ', br: 1' : ''} }`).join('\n')}\n`
const src = (fm: string, body = '') => `---\ntitle: Happy Thanksgiving\nsummary: A card for you\ntemplate: voice-ecard\n${fm}---\n${body}`
const BASE = 'to: Robin\nfrom: Sam\n'

describe('front matter: template: voice-ecard', () => {
  it('is its own kind with its own keys, defaults filled', () => {
    const r = parseArtifactSource(src(BASE + 'occasion: thanksgiving\n'))
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.template).toBe('voice-ecard')
    expect(r.meta.to).toBe('Robin')
    expect(r.meta.voiceEcard).toEqual({ from: 'Sam', occasion: 'thanksgiving', envelope: 'gold', mark: true })
    // A reply needs shared comments, so a card takes them from anyone unless it says otherwise.
    expect(r.meta.comments).toBe('anyone')
  })
  it('takes every voice eCard key', () => {
    const r = parseArtifactSource(src(BASE + [
      'occasion: christmas', 'envelope: brand', 'cover: https://cdn.example.com/wrap.webp', 'inner: /art/inner.webp',
      'background: https://cdn.example.com/scene.png', 'cinemagraph: wxmmto7dj6mleawz66xc', 'font: script',
      'audio: https://cdn.example.com/card.m4a', 'mark: false', 'comments: off',
    ].join('\n') + '\n' + timingsYaml(WORDS), 'Dear Robin,\n\nThank you for this year.\n'))
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.cover).toBe('https://cdn.example.com/wrap.webp')
    expect(r.meta.comments).toBe('off')
    expect(r.meta.voiceEcard).toEqual({
      from: 'Sam', occasion: 'christmas', envelope: 'brand', inner: '/art/inner.webp', background: 'https://cdn.example.com/scene.png',
      cinemagraph: 'wxmmto7dj6mleawz66xc', font: 'script', audio: 'https://cdn.example.com/card.m4a', words: WORDS, mark: false,
    })
  })
  it('takes timings as an address too, kept where narration keeps its own', () => {
    const r = parseArtifactSource(src(BASE + 'audio: /a/card.m4a\ntimings: https://cdn.example.com/card.timings.json\n'))
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.timings).toBe('https://cdn.example.com/card.timings.json')
    expect(r.meta.voiceEcard?.words).toBeUndefined()
  })
  it('defaults the envelope by occasion: BlessOut\'s holiday colours, navy otherwise', () => {
    for (const o of VOICE_ECARD_OCCASIONS) {
      const r = parseArtifactSource(src(BASE + `occasion: ${o}\n`))
      expect(r.ok && r.meta.voiceEcard?.envelope).toBe(DEFAULT_ENVELOPE[o])
    }
    expect(DEFAULT_ENVELOPE.thanksgiving).toBe('gold')
    expect(DEFAULT_ENVELOPE.christmas).toBe('red')
    expect(DEFAULT_ENVELOPE.other).toBe('navy')
  })
  const refusals: [string, string, string?][] = [
    ['from: Sam\n', 'to:'],
    ['to: Robin\n', 'from:'],
    [BASE + 'occasion: halloween\n', 'occasion must be one of'],
    [BASE + 'envelope: plaid\n', 'envelope must be brand or one of'],
    [BASE + 'cover: wrap.webp\n', 'cover must be an https address'],
    [BASE + 'inner: http://cdn.example.com/i.png\n', 'inner must be an https address'],
    [BASE + 'background: javascript:alert(1)\n', 'background must be an https address'],
    [BASE + 'seal: mark.png\n', 'seal must be an https address'],
    [BASE + 'audio: //cdn.example.com/a.m4a\n', 'audio must be an https address'],
    [BASE + 'cinemagraph: "../evil"\n', 'cinemagraph must be a Flixel'],
    [BASE + 'font: comic\n', 'font must be one of'],
    [BASE + 'paper: glossy\n', 'paper must be one of'],
    [BASE + 'mark: maybe\n', 'mark must be true or false'],
    [BASE + timingsYaml(WORDS), 'add audio:'],
    [BASE + 'audio: /a.m4a\ntimings:\n  - { w: Hi, s: 2, e: 1 }\n', 'e at or after s'],
    [BASE + 'audio: /a.m4a\ntimings:\n  - { w: Hi, s: 2, e: 3 }\n  - { w: there, s: 1, e: 3 }\n', 'starts before'],
    [BASE + 'audio: /a.m4a\ntimings: []\n', 'non-empty'],
    [BASE + 'audio: /a.m4a\n' + timingsYaml(WORDS), 'disagree at word 3', 'Dear Robin,\n\nThanks for this year.\n'],
    [BASE + 'voice: kokoro\n', 'takes no voice'],
    [BASE + 'narration: https://cdn.example.com/n.mp3\n', 'takes no narration'],
    [BASE + 'goal: listen\n', 'goal: listen needs'],
  ]
  for (const [fm, why, body] of refusals) {
    it(`refuses, in words: ${why}`, () => {
      const r = parseArtifactSource(src(fm, body))
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error).toContain(why)
    })
  }
  it('refuses a voice eCard key on any other page', () => {
    for (const k of ['from: Sam', 'occasion: birthday', 'envelope: gold', 'inner: /i.png', 'background: /b.png', 'cinemagraph: abcdefgh12', 'font: script', 'audio: /a.m4a', 'seal: /m.png']) {
      const r = parseArtifactSource(`---\ntitle: T\nsummary: S\n${k}\n---\nx\n`)
      expect(r.ok, k).toBe(false)
      if (!r.ok) expect(r.error).toContain('template: voice-ecard')
    }
  })
  it('names: off hides the To and From labels; on (or absent) keeps them; to: stays required', () => {
    const off = parseArtifactSource(src(BASE + 'names: off\n'))
    if (!off.ok) throw new Error(off.error)
    expect(off.meta.voiceEcard?.names).toBe(false)
    expect(off.meta.to).toBe('Robin')
    const on = parseArtifactSource(src(BASE + 'names: on\n'))
    expect(on.ok && on.meta.voiceEcard?.names).toBeUndefined()
    const none = parseArtifactSource(src(BASE))
    expect(none.ok && none.meta.voiceEcard?.names).toBeUndefined()
    const bad = parseArtifactSource(src(BASE + 'names: maybe\n'))
    expect(!bad.ok && bad.error).toContain('names must be on or off')
    expect(parseArtifactSource(src('from: Sam\nnames: off\n')).ok).toBe(false)
    const doc = parseArtifactSource('---\ntitle: T\nsummary: S\nnames: off\n---\nx\n')
    expect(!doc.ok && doc.error).toContain('template: voice-ecard')
  })
  it('greeting: reader greets each per-reader link by name; off (or absent) adds nothing; anything else is refused', () => {
    const on = parseArtifactSource(src(BASE + 'greeting: reader\n'))
    if (!on.ok) throw new Error(on.error)
    expect(on.meta.voiceEcard?.greeting).toBe('reader')
    const off = parseArtifactSource(src(BASE + 'greeting: off\n'))
    expect(off.ok && off.meta.voiceEcard?.greeting).toBeUndefined()
    const none = parseArtifactSource(src(BASE))
    expect(none.ok && none.meta.voiceEcard?.greeting).toBeUndefined()
    const bad = parseArtifactSource(src(BASE + 'greeting: Hi Robin\n'))
    expect(!bad.ok && bad.error).toContain('greeting must be reader or off')
    const doc = parseArtifactSource('---\ntitle: T\nsummary: S\ngreeting: reader\n---\nx\n')
    expect(!doc.ok && doc.error).toContain('template: voice-ecard')
  })
  it('card_date: sets the date under the letter; absent adds nothing; anything but a real YYYY-MM-DD day is refused', () => {
    for (const line of ['card_date: 2026-12-25', 'card_date: "2026-12-25"', "card_date: '2026-12-25'", 'card_date: 2026-12-25 # the day it goes out', 'card_date: 2028-02-29']) {
      const r = parseArtifactSource(src(BASE + line + '\n'))
      if (!r.ok) throw new Error(`${line}: ${r.error}`)
      expect(r.meta.voiceEcard?.card_date, line).toBe(line.includes('2028') ? '2028-02-29' : '2026-12-25')
    }
    const none = parseArtifactSource(src(BASE))
    expect(none.ok && none.meta.voiceEcard && 'card_date' in none.meta.voiceEcard).toBe(false)
    // YAML rolls an unquoted 2026-02-30 over to March 2, so the line is read as it was written.
    for (const bad of ['2026-02-30', '"2026-02-30"', '2026-13-01', '2026-12-25T10:00:00Z', 'December 25', '12/25/2026', '2026-1-5', '20261225', 'true', '[2026-12-25]']) {
      const r = parseArtifactSource(src(BASE + `card_date: ${bad}\n`))
      expect(!r.ok && r.error, bad).toContain('card_date must be a real day written YYYY-MM-DD')
    }
    const doc = parseArtifactSource('---\ntitle: T\nsummary: S\ncard_date: 2026-12-25\n---\nx\n')
    expect(!doc.ok && doc.error).toContain('template: voice-ecard')
  })
  it('readerGreeting: "Dear <first word of the label>," for one named reader, nothing for the owner, a group, a forward, or a label that is not a name', () => {
    const spec = { from: 'Sam', occasion: 'other' as const, envelope: 'navy' as const, mark: true, greeting: 'reader' as const }
    const one = { label: 'Testy McTest', owner: false, group: false }
    expect(readerGreeting(spec, one)).toBe('Dear Testy,')
    expect(readerGreeting(spec, { ...one, label: '  YJ Lin ' })).toBe('Dear YJ,')
    expect(readerGreeting(spec, { ...one, label: "Mary-Jo O'Neil" })).toBe("Dear Mary-Jo,")
    expect(readerGreeting(spec, { ...one, label: 'José, the neighbor' })).toBe('Dear José,')
    expect(readerGreeting({ ...spec, greeting: undefined }, one)).toBeNull()
    expect(readerGreeting(spec, undefined)).toBeNull()
    expect(readerGreeting(spec, { ...one, owner: true })).toBeNull()
    expect(readerGreeting(spec, { ...one, group: true })).toBeNull()
    expect(readerGreeting(spec, { ...one, forwarded: true })).toBeNull()
    for (const label of ['', '   ', '<script>alert(1)</script>', 'ana@example.com', '42 Wallaby Way', 'https://x.co', 'A'.repeat(41)]) {
      expect(readerGreeting(spec, { ...one, label }), label).toBeNull()
    }
  })
  it('mark: none still means what it always meant on a document; true and false are a card\'s', () => {
    const doc = parseArtifactSource('---\ntitle: T\nsummary: S\nmark: none\n---\nx\n')
    expect(doc.ok && doc.meta.mark).toBe('none')
    expect(parseArtifactSource('---\ntitle: T\nsummary: S\nmark: false\n---\nx\n').ok).toBe(false)
  })
  it('names voice-ecard in the template error', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\ntemplate: poster\n---\nx\n')
    expect(!r.ok && r.error).toContain('voice-ecard')
  })
  it('a letter whose body says the timings\' words is accepted; punctuation and case do not count', () => {
    expect(letterMismatch('dear robin\n\nthank you, for this year', WORDS)).toBeNull()
    const r = parseArtifactSource(src(BASE + 'audio: /a.m4a\ngoal: listen\n' + timingsYaml(WORDS), 'Dear Robin,\n\nThank you for this year.\n'))
    expect(r.ok && r.meta.goal).toBe('listen')
  })
})

describe('the choreography: BlessOut\'s phases and timings', () => {
  it('rises 800, opens 950, zooms 700, closes 450', () => {
    expect([RISE_MS, OPEN_MS, ZOOM_MS, CLOSE_MS]).toEqual([800, 950, 700, 450])
    expect(OPENING_MS).toBe(2450)
  })
  it('runs idle → rising → opening → zooming → open, and closing back to idle', () => {
    const seen: VoiceEcardPhase[] = []
    let p: VoiceEcardPhase = 'rising'
    let t = 0
    for (;;) {
      seen.push(p)
      const n = nextPhase(p)
      if (!n) break
      t += n.after
      p = n.next
    }
    expect(seen).toEqual(['rising', 'opening', 'zooming', 'open'])
    expect(t).toBe(2450)
    expect(nextPhase('closing')).toEqual({ next: 'idle', after: 450 })
    expect(nextPhase('idle')).toBeNull()
    expect(nextPhase('open')).toBeNull()
  })
})

describe('geometry', () => {
  const win = (w: number, h: number, vv?: { width: number; height: number; scale: number }) => ({ innerWidth: w, innerHeight: h, document: { documentElement: { clientWidth: w, clientHeight: h } }, visualViewport: vv ?? null })
  // the operator, 2026-11-24, on an iPhone held sideways: "the card should shrink proportionally to what a
  // card would, like card proportions. So the text could be very small, which is okay." The open
  // card is one reference-size card (3:4 pages, a 3:2 spread) scaled as a unit to fit the screen.
  const sizes: [number, number][] = [[844, 390], [390, 844], [932, 430], [1280, 800], [2000, 921]]
  for (const [w, h] of sizes) {
    it(`${w}x${h}: the whole open card fits the screen at card proportions, scaled as one unit`, () => {
      const v = viewportSize(win(w, h))
      const g = spreadGeom(v)
      const one = onePage(v)
      const box = openCardBox(g, one)
      expect(box.left).toBeGreaterThanOrEqual(0)
      expect(box.top).toBeGreaterThanOrEqual(0)
      expect(box.left + box.width).toBeLessThanOrEqual(w)
      expect(box.top + box.height).toBeLessThanOrEqual(h)
      // One page is 3:4; the spread is 3:2.
      expect(Math.abs(box.width / box.height - (one ? 3 / 4 : 3 / 2)) / (one ? 3 / 4 : 3 / 2)).toBeLessThan(0.01)
      expect(Math.abs(g.pw / g.ph - 3 / 4)).toBeLessThan(0.0075)
      // Every size on the page is the reference size times one scale factor.
      expect(g.pw).toBeCloseTo(REF_PAGE.w * g.scale, 6)
      expect(g.ph).toBeCloseTo(REF_PAGE.h * g.scale, 6)
      expect(letterFontPx(g)).toBeCloseTo(REF_LETTER_FONT * g.scale, 6)
      // It fills the screen in its tight direction, with only the margin left over.
      const tight = one ? Math.min((w - 2 * g.margin) / REF_PAGE.w, (h - 2 * g.margin) / REF_PAGE.h) : Math.min((w - 2 * g.margin) / (2 * REF_PAGE.w), (h - 2 * g.margin) / REF_PAGE.h)
      expect(g.scale).toBeCloseTo(tight, 6)
      // The folded card in flight fits too.
      expect(g.riseTop + g.fh).toBeLessThanOrEqual(h)
      expect(g.fw / g.fh).toBeCloseTo(3 / 4, 6)
    })
  }
  it('a portrait phone sees one page with the tilt hint; landscape and desktop the whole spread', () => {
    expect(onePage({ vw: 390, vh: 844 })).toBe(true)
    expect(tiltHint('open', { vw: 390, vh: 844 })).toBe(true)
    expect(tiltHint('zooming', { vw: 390, vh: 844 })).toBe(false)
    for (const [vw, vh] of [[844, 390], [932, 430], [1280, 800], [2000, 921]]) expect(tiltHint('open', { vw, vh })).toBe(false)
    const one = spreadGeom({ vw: 390, vh: 844 })
    expect(one.spineX).toBeCloseTo((390 - one.pw) / 2)
    const spread = spreadGeom({ vw: 844, vh: 390 })
    expect(spread.spineX).toBe(422)
  })
  it('the close medallion sits on the open card\'s top-right corner, on screen', () => {
    for (const [vw, vh] of sizes) {
      const g = spreadGeom({ vw, vh })
      const c = closeSpot(g)
      expect(c.left + 42).toBeLessThanOrEqual(vw)
      expect(c.top).toBeGreaterThanOrEqual(0)
      expect(c.left).toBeCloseTo(Math.min(vw - 52, g.spineX + g.pw - 24))
    }
  })
  it('on a portrait phone the close medallion sits above the page, never over the names on it', () => {
    for (const [vw, vh] of [[390, 844], [393, 659], [375, 553], [430, 739], [320, 480]] as [number, number][]) {
      for (const reserve of [0, GIFT_RESERVE]) {
        const g = spreadGeom({ vw, vh }, reserve)
        const c = closeSpot(g)
        expect(c.top + 42).toBeLessThanOrEqual(g.pTop)
        expect(c.top).toBeGreaterThanOrEqual(g.margin - 0.001)
        expect(g.pTop + g.ph).toBeLessThanOrEqual(vh - reserve - g.margin + 0.001)
      }
    }
  })
  it('the visual viewport wins over stale layout numbers, except while pinch-zoomed', () => {
    expect(viewportSize(win(390, 844, { width: 390, height: 727, scale: 1 }))).toEqual({ vw: 390, vh: 727 })
    expect(viewportSize(win(390, 844, { width: 195, height: 400, scale: 2 }))).toEqual({ vw: 390, vh: 844 })
  })
  it('the card flies from the letter\'s box to the risen fold, slides its spine to the middle, then opens full size', () => {
    const g = spreadGeom({ vw: 1280, vh: 800 })
    const from = { top: 400, left: 600, width: 320, height: 80 }
    expect(cardBox('rising', from, false, g)).toEqual(from)
    expect(cardBox('rising', from, true, g)).toEqual({ top: g.riseTop, left: (1280 - g.fw) / 2, width: g.fw, height: g.fh })
    expect(cardBox('opening', from, true, g)).toEqual({ top: g.riseTop, left: 640, width: g.fw, height: g.fh })
    for (const p of ['zooming', 'open', 'closing'] as const) expect(cardBox(p, from, true, g)).toEqual({ top: g.pTop, left: 640, width: g.pw, height: g.ph })
  })

})

describe('the wrap cover', () => {
  it('draws the right half of a landscape wrap on the front, at 3:4', () => {
    expect(WRAP_FRONT).toEqual({ backgroundSize: '200% 100%', backgroundPosition: '100% 50%' })
    const crop = wrapFrontCrop(2400, 1600)
    expect(crop).toEqual({ x: 1200, y: 0, width: 1200, height: 1600 })
    expect(crop.width / crop.height).toBeCloseTo(3 / 4)
  })
  it('the folded card is the front\'s 3:4 shape', () => {
    const g = spreadGeom({ vw: 1280, vh: 800 })
    expect(g.fw / g.fh).toBeCloseTo(0.75)
  })
})

describe('the read-along', () => {
  it('the letter is the timings\' words, paragraphs where br says', () => {
    const paras = letterParagraphs(WORDS)
    expect(paras.map((p) => p.map((x) => x.word).join(' '))).toEqual(['Dear Robin,', 'Thank you for this year.'])
    expect(paras.flat().map((x) => x.index)).toEqual([0, 1, 2, 3, 4, 5, 6])
  })
  const at = (t: number, started = true) => {
    const a = readAlong(WORDS, t, started)
    return WORDS.map((_, i) => wordState(i, a, started))
  }
  it('nothing is dimmed before the voice starts', () => {
    expect(at(0, false)).toEqual(WORDS.map(() => null))
  })
  it('lights the word being said, keeps said words in full ink, fades the rest', () => {
    expect(readAlong(WORDS, 3.9, true).lit).toBe(-1)
    expect(at(3.9)).toEqual(Array(7).fill('coming'))
    expect(at(4.1)).toEqual(['saying', 'coming', 'coming', 'coming', 'coming', 'coming', 'coming'])
    expect(at(4.5)).toEqual(['said', 'saying', 'coming', 'coming', 'coming', 'coming', 'coming'])
    // A pause between paragraphs: the last word said stays said, never faded back.
    expect(at(5.4)).toEqual(['said', 'said', 'coming', 'coming', 'coming', 'coming', 'coming'])
    expect(at(6.2)).toEqual(['said', 'said', 'said', 'said', 'saying', 'coming', 'coming'])
    expect(at(9)).toEqual(Array(7).fill('said'))
  })
  it('a play is listened to the end when the last word has begun', () => {
    expect(reachedLastWord(WORDS, 6.6)).toBe(false)
    expect(reachedLastWord(WORDS, 6.65)).toBe(true)
    expect(reachedLastWord([], 100)).toBe(false)
  })
  it('reads a timings file in either shape, and nothing from a broken one', () => {
    expect(timingsFromJson(WORDS)).toEqual(WORDS)
    expect(timingsFromJson({ words: WORDS })).toEqual(WORDS)
    expect(timingsFromJson([{ t: 1, e: 2 }])).toEqual([])
    expect(timingsFromJson(null)).toEqual([])
  })
})

describe('envelope: chinese-red (0.80.0)', () => {
  it('parses, and keeps its own lattice liner whatever the occasion', () => {
    const r = parseArtifactSource(src(BASE + 'occasion: thanksgiving\nenvelope: chinese-red\n'))
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.voiceEcard).toMatchObject({ envelope: 'chinese-red', occasion: 'thanksgiving' })
    for (const o of VOICE_ECARD_OCCASIONS) expect(linerFor({ envelope: 'chinese-red', occasion: o })).toBe('lattice')
    expect(LINER_PAPER[LINER_FOR_ENVELOPE['chinese-red']!]).toMatch(/^data:image\/webp;base64,/)
  })
  it('every other envelope keeps the occasion\'s liner, and brand keeps white', () => {
    expect(linerFor({ envelope: 'red', occasion: 'christmas' })).toBe(LINER_FOR.christmas)
    expect(linerFor({ envelope: 'brand', occasion: 'christmas' })).toBe('white')
    expect(DEFAULT_ENVELOPE.thanksgiving).toBe('gold')
  })
})

describe('envelope: royal-red and seal: (0.85.0)', () => {
  it('parses, with its own damask liner whatever the occasion, and is the one drawn as stationery', () => {
    const r = parseArtifactSource(src(BASE + 'occasion: christmas\nenvelope: royal-red\nseal: /media/mark.png\n'))
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.voiceEcard).toMatchObject({ envelope: 'royal-red', seal: '/media/mark.png' })
    for (const o of VOICE_ECARD_OCCASIONS) expect(linerFor({ envelope: 'royal-red', occasion: o })).toBe('damask')
    expect(WAX_SEALED).toEqual(['royal-red'])
    expect(WAX_SEAL).toMatch(/^data:image\/webp;base64,/)
  })
})

describe('envelope_paper:, liner: and foil:, a card in the sender\'s own materials (0.91.0)', () => {
  it('parses all three, and refuses a local file and a foil with no cover', () => {
    const r = parseArtifactSource(src(BASE + 'cover: /c.webp\nenvelope_paper: /p.webp\nliner: /l.webp\nfoil: /f.webp\n'))
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.voiceEcard).toMatchObject({ envelope_paper: '/p.webp', liner: '/l.webp', foil: '/f.webp' })
    for (const [fm, why] of [['envelope_paper: p.webp', 'envelope_paper must be an https address'], ['foil: /f.webp', 'add cover:']]) {
      const bad = parseArtifactSource(src(BASE + fm + '\n'))
      expect(bad.ok).toBe(false)
      if (!bad.ok) expect(bad.error).toContain(why)
    }
  })
})

describe('envelope: matte-red and font: geometric (0.87.0)', () => {
  it('parses, and is never drawn as stationery, with a plain liner whatever the occasion', () => {
    const r = parseArtifactSource(src(BASE + 'occasion: christmas\nenvelope: matte-red\nfont: geometric\n'))
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.voiceEcard).toMatchObject({ envelope: 'matte-red', font: 'geometric' })
    for (const o of VOICE_ECARD_OCCASIONS) expect(linerFor({ envelope: 'matte-red', occasion: o })).toBe('white')
    expect(MATTE).toEqual(['matte-red'])
    expect(WAX_SEALED).not.toContain('matte-red')
  })
})

describe('the papers ship inside the package', () => {
  it('has every envelope colour, every occasion\'s liner, and the letter paper, as WebP data', () => {
    for (const c of ENVELOPE_COLORS) expect(ENVELOPE_PAPER[c], c).toMatch(/^data:image\/webp;base64,/)
    for (const o of VOICE_ECARD_OCCASIONS) expect(LINER_PAPER[LINER_FOR[o]], o).toMatch(/^data:image\/webp;base64,/)
    expect(LETTER_PAPER).toMatch(/^data:image\/webp;base64,/)
  })
})

describe('a letter\'s greeting and sign-off keep their lines (the operator, 2026-11-24: "the sign off needs new line from name")', () => {
  const timed = (text: string): VoiceEcardTiming[] => {
    const paras = text.split('\n')
    const out: VoiceEcardTiming[] = []
    let t = 1
    paras.forEach((p, i) => p.split(' ').forEach((w, k, all) => { out.push({ w, s: t, e: t + 0.3, ...(k === all.length - 1 && i < paras.length - 1 ? { br: 1 } : {}) }); t += 0.4 }))
    return out
  }
  const lines = (text: string) => letterLines(timed(text)).map((p) => p.map((l) => l.map((x) => x.word).join(' ')))
  for (const [close, a, b] of [
    ['With love, Sam.', 'With love,', 'Sam.'],
    ['Love, Dana', 'Love,', 'Dana'],
    ['Gratefully, Dana and Sam.', 'Gratefully,', 'Dana and Sam.'],
    ['Happy Thanksgiving, Robin', 'Happy Thanksgiving,', 'Robin'],
  ]) {
    it(`"${close}" signs off on two lines`, () => {
      expect(lines(`Dear Robin,\nThank you for this year.\n${close}`).at(-1)).toEqual([a, b])
    })
  }
  it('a long last paragraph with a comma in it does not break', () => {
    expect(lines('Dear Robin,\nI am grateful for you, today and always.').at(-1)).toEqual(['I am grateful for you, today and always.'])
    expect(lines('Dear Robin,\nThank you for every morning, every night, and every meal we shared, Sam.').at(-1)).toEqual(['Thank you for every morning, every night, and every meal we shared, Sam.'])
  })
  it('a greeting that already ends its paragraph stays one line; one run into the letter gets its own line', () => {
    expect(lines('Dear Robin,\nThank you.\nLove, Sam')[0]).toEqual(['Dear Robin,'])
    expect(lines('Dear Robin, thank you for this year.\nLove, Sam')[0]).toEqual(['Dear Robin,', 'thank you for this year.'])
    expect(lines('Thank you, Robin, for this year.\nLove, Sam')[0]).toEqual(['Thank you, Robin, for this year.'])
  })
  it('every word keeps its place and its timing: the break is visual only', () => {
    const words = timed('Dear Robin, thank you.\nWith love, Sam.')
    const flat = letterLines(words).flat(2)
    expect(flat.map((x) => x.index)).toEqual(words.map((_, i) => i))
    expect(flat.map((x) => x.word)).toEqual(words.map((w) => w.w))
  })
  it('the envelope\'s peek shows the same lines', () => {
    expect(letterPreview(timed('Dear Robin,\nThank you.\nWith love, Sam.'))).toBe('Dear Robin,\nThank you.\nWith love,\nSam.')
  })
})

describe('gift: a gift card tucked in the card\'s pocket', () => {
  const GIFT = 'gift:\n  title: Dinner for two at the Corner Table\n  amount: $200\n  note: For you and Robin, on me.\n  link: https://www.example.com/menu\n  link_label: See the menu\n  how: The card code is in your email from the vendor.\n'
  it('takes a whole gift block, every line as written', () => {
    const r = parseArtifactSource(src(BASE + GIFT))
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.voiceEcard?.gift).toEqual({
      title: 'Dinner for two at the Corner Table', amount: '$200', note: 'For you and Robin, on me.',
      link: 'https://www.example.com/menu', link_label: 'See the menu', how: 'The card code is in your email from the vendor.',
    })
  })
  it('needs only a title; the rest is left out, never stored empty', () => {
    const r = parseArtifactSource(src(BASE + 'gift:\n  title: A book of your choosing\n'))
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.voiceEcard?.gift).toEqual({ title: 'A book of your choosing' })
    const none = parseArtifactSource(src(BASE))
    expect(none.ok && none.meta.voiceEcard && 'gift' in none.meta.voiceEcard).toBe(false)
  })
  it('takes link_style: apple-wallet, stored after link_label, and refuses any other style', () => {
    const r = parseArtifactSource(src(BASE + 'gift:\n  title: Dinner\n  link: https://www.example.com/pass.pkpass\n  link_style: apple-wallet\n'))
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.voiceEcard?.gift).toEqual({ title: 'Dinner', link: 'https://www.example.com/pass.pkpass', link_style: 'apple-wallet' })
    expect(Object.keys(r.meta.voiceEcard!.gift!)).toEqual(['title', 'link', 'link_style'])
    for (const bad of ['google-wallet', 'Apple-Wallet', '""', '3']) {
      const x = parseArtifactSource(src(BASE + `gift:\n  title: Dinner\n  link: https://www.example.com/p\n  link_style: ${bad}\n`))
      expect(x.ok, bad).toBe(false)
      if (!x.ok) expect(x.error).toContain('gift link_style must be apple-wallet')
    }
  })
  const refusals: [string, string][] = [
    ['gift:\n  amount: $50\n', 'gift needs title:'],
    ['gift:\n  title: "' + 'x'.repeat(61) + '"\n', 'gift needs title:'],
    ['gift: a dinner\n', 'gift must be a block'],
    ['gift:\n  title: Dinner\n  link: http://www.example.com\n', 'gift link must be an https address'],
    ['gift:\n  title: Dinner\n  link: /menu\n', 'gift link must be an https address'],
    ['gift:\n  title: Dinner\n  colour: red\n', 'gift takes no colour'],
    ['gift:\n  title: Dinner\n  code: ABCD-EFGH\n', 'never go on a page'],
    ['gift:\n  title: Dinner\n  pin: 1234\n', 'never go on a page'],
    ['gift:\n  title: Dinner\n  card_number: 1234\n', 'never go on a page'],
    ['gift:\n  title: Dinner\n  how: Use 6011 0000 1234 5678 at the till\n', 'never go on a page'],
    ['gift:\n  title: Dinner\n  note: "' + 'y'.repeat(121) + '"\n', 'gift note'],
  ]
  for (const [fm, why] of refusals) {
    it(`refuses, in words: ${why}`, () => {
      const r = parseArtifactSource(src(BASE + fm))
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error).toContain(why)
    })
  }
  it('is a card\'s line only', () => {
    const doc = parseArtifactSource('---\ntitle: T\nsummary: S\ngift:\n  title: Dinner\n---\nx\n')
    expect(!doc.ok && doc.error).toContain('template: voice-ecard')
  })
  it('the pocket sits on the inside-left page of a spread, and under the one page on a portrait phone', () => {
    const wide = spreadGeom({ vw: 1280, vh: 800 })
    const p = pocketSpot(wide, false)
    expect(p.left).toBeGreaterThanOrEqual(wide.spineX - wide.pw)
    expect(p.left + REF_POCKET.w * p.scale).toBeLessThanOrEqual(wide.spineX)
    expect(p.top + REF_POCKET.h * p.scale).toBeLessThanOrEqual(wide.pTop + wide.ph)
    const phone = spreadGeom({ vw: 375, vh: 812 })
    const q = pocketSpot(phone, true)
    expect(q.top).toBeGreaterThanOrEqual(phone.pTop + phone.ph)
    expect(q.top + REF_POCKET.h * q.scale).toBeLessThanOrEqual(812)
    expect(q.left).toBeGreaterThanOrEqual(0)
    expect(q.left + REF_POCKET.w * q.scale).toBeLessThanOrEqual(375)
  })
  it('the gift\'s face is centred and fits a phone and a desktop with air round it', () => {
    for (const v of [{ vw: 375, vh: 812 }, { vw: 1280, vh: 800 }, { vw: 844, vh: 390 }]) {
      const f = giftFaceBox(v)
      expect(f.left).toBeGreaterThanOrEqual(12)
      expect(f.left + f.width).toBeLessThanOrEqual(v.vw - 12)
      expect(f.top).toBeGreaterThanOrEqual(12)
      expect(f.top + f.height).toBeLessThanOrEqual(v.vh - 12)
      expect(Math.abs(f.left + f.width / 2 - v.vw / 2)).toBeLessThan(1)
    }
  })
})

describe('layout: verse keeps a poem\'s lines', () => {
  it('accepts verse, and refuses anything else', () => {
    const r = parseArtifactSource(src(BASE + 'layout: verse\n'))
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.voiceEcard?.layout).toBe('verse')
    const none = parseArtifactSource(src(BASE))
    expect(none.ok && none.meta.voiceEcard && 'layout' in none.meta.voiceEcard).toBe(false)
    const bad = parseArtifactSource(src(BASE + 'layout: prose\n'))
    expect(!bad.ok && bad.error).toContain('layout must be verse')
    const doc = parseArtifactSource('---\ntitle: T\nsummary: S\nlayout: verse\n---\nx\n')
    expect(!doc.ok && doc.error).toContain('template: voice-ecard')
  })
  it('verseBreaks: the word after which each line of a stanza ends, counting only the words the timings count', () => {
    expect(verseBreaks('Roses are red,\nviolets blue —\nthank you.\n\nWith love,\nSam', (w) => normalizeWord(w) !== '')).toEqual([2, 4, 6, 8, 9])
    expect(verseBreaks('one two\nthree', () => true)).toEqual([1, 2])
  })
  it('withVerse: timings\' paragraphs split at the poem\'s line ends, each word keeping its index', () => {
    const ws: VoiceEcardTiming[] = ['Roses', 'are', 'red,', 'violets', 'blue,', 'thank', 'you.'].map((w, i) => ({ w, s: i, e: i + 0.5, ...(i === 4 ? { br: 1 } : {}) }))
    const lines = withVerse(letterParagraphs(ws), [2, 4, 6])
    expect(lines.map((p) => p.map((l) => l.map((x) => `${x.index}:${x.word}`).join(' ')))).toEqual([['0:Roses 1:are 2:red,', '3:violets 4:blue,'], ['5:thank 6:you.']])
  })
})

describe('the gift on a portrait phone keeps clear of the tilt pill (WebKit, iPhone 15)', () => {
  const PHONES = [{ vw: 375, vh: 812 }, { vw: 393, vh: 852 }, { vw: 393, vh: 659 }, { vw: 375, vh: 667 }, { vw: 320, vh: 568 }]
  it('a bottom reserve changes nothing when it is 0, or on a spread', () => {
    for (const v of [...PHONES, { vw: 1280, vh: 800 }, { vw: 844, vh: 390 }]) expect(spreadGeom(v, 0)).toEqual(spreadGeom(v))
    expect(spreadGeom({ vw: 1280, vh: 800 }, GIFT_RESERVE)).toEqual(spreadGeom({ vw: 1280, vh: 800 }))
  })
  for (const v of PHONES) {
    it(`${v.vw}x${v.vh}: the page, then the pocket, then the pill's band, none overlapping`, () => {
      const g = spreadGeom(v, GIFT_RESERVE)
      expect(g.pTop).toBeGreaterThanOrEqual(g.margin - 0.01)
      const p = pocketSpot(g, true)
      const h = REF_POCKET.h * p.scale, w = REF_POCKET.w * p.scale
      expect(p.top).toBeGreaterThanOrEqual(g.pTop + g.ph)
      expect(p.top + h).toBeLessThanOrEqual(v.vh - TILT_RESERVE)
      expect(p.left).toBeGreaterThanOrEqual(0)
      expect(p.left + w).toBeLessThanOrEqual(v.vw)
      expect(p.scale).toBeGreaterThanOrEqual(0.35)
    })
  }
})
