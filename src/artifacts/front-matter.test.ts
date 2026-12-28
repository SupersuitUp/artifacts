import { describe, it, expect } from 'vitest'
import { parseArtifactSource } from './front-matter.js'

const good = `---\ntitle: Hello\nsummary: One line\n---\n# Body\n`

describe('parseArtifactSource', () => {
  it('parses title, summary, body and defaults template', () => {
    const r = parseArtifactSource(good)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.meta).toEqual({ title: 'Hello', summary: 'One line', template: 'document' })
    expect(r.body.trim()).toBe('# Body')
  })
  it('requires title and summary, naming the field', () => {
    const r = parseArtifactSource(`---\ntitle: X\n---\nbody`)
    expect(r).toEqual({ ok: false, error: 'front matter is missing summary' })
  })
  it('rejects an unknown key by name', () => {
    const r = parseArtifactSource(`---\ntitle: X\nsummary: Y\ncolour: red\n---\nbody`)
    expect(r).toEqual({ ok: false, error: 'front matter has an unknown key: colour' })
  })
  it('rejects a template other than document or broadcast', () => {
    const r = parseArtifactSource(`---\ntitle: X\nsummary: Y\ntemplate: slides\n---\nbody`)
    expect(r).toEqual({ ok: false, error: 'template must be document, broadcast, file or voice-ecard' })
  })
  it('keeps optional audience, cover and id', () => {
    const r = parseArtifactSource(`---\ntitle: X\nsummary: Y\naudience: Yasmin\ncover: https://x/y.webp\nid: abc23456\n---\nbody`)
    expect(r.ok && r.meta.audience).toBe('Yasmin')
    expect(r.ok && r.meta.cover).toBe('https://x/y.webp')
    expect(r.ok && r.meta.id).toBe('abc23456')
  })
  it('keeps a password, which the page renders as a door and never as text', () => {
    const r = parseArtifactSource(`---\ntitle: X\nsummary: Y\npassword: "day ones"\n---\nbody`)
    expect(r.ok && r.meta.password).toBe('day ones')
  })
  it('rejects a body with no front matter', () => {
    expect(parseArtifactSource('# just markdown')).toEqual({ ok: false, error: 'front matter is missing title' })
  })
})

describe('access', () => {
  it('takes invite or freedom, and refuses anything else by name', () => {
    const ok = parseArtifactSource(`---\ntitle: T\nsummary: S\naccess: freedom\n---\nx`)
    expect(ok.ok && ok.meta.access).toBe('freedom')
    const bad = parseArtifactSource(`---\ntitle: T\nsummary: S\naccess: everyone\n---\nx`)
    expect(bad).toEqual({ ok: false, error: 'access must be one of: public, invite, freedom' })
  })
})

describe('subtitle', () => {
  it('is its own field, separate from title and summary', () => {
    const r = parseArtifactSource(`---\ntitle: FREEDOM\nsubtitle: A First-of-its-Kind System\nsummary: The teaser.\n---\nx`)
    expect(r.ok && [r.meta.title, r.meta.subtitle, r.meta.summary]).toEqual(['FREEDOM', 'A First-of-its-Kind System', 'The teaser.'])
  })
})

describe('state', () => {
  it('parses a state block', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\nstate:\n  writers: anyone\n  slots:\n    progress: { shape: one }\n---\nbody')
    expect(r.ok && r.meta.state).toEqual({ writers: 'anyone', visibility: 'private', slots: { progress: { shape: 'one' } } })
  })
  it('refuses a bad state block with its reason', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\nstate:\n  slots:\n    x: { shape: few }\n---\nbody')
    expect(r).toEqual({ ok: false, error: 'slot "x" needs shape one or many' })
  })
})

describe('widgets in the body', () => {
  it('a notes block declares the notes slot, creating state: with its defaults', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\n---\n## Sales\n\n```notes\n```\n')
    expect(r.ok && r.meta.state).toEqual({ writers: 'signed-in', visibility: 'private', slots: { notes: { shape: 'many' } } })
  })
  it('the first real page (access, shared, notes declared many) parses to the state it wrote', () => {
    const src = '---\ntitle: T\nsummary: S\naccess: freedom\nstate:\n  writers: signed-in\n  visibility: shared\n  slots:\n    notes: { shape: many }\n---\n## Sales\n\n```notes\n```\n'
    const r = parseArtifactSource(src)
    expect(r.ok && r.meta.state).toEqual({ writers: 'signed-in', visibility: 'shared', slots: { notes: { shape: 'many' } } })
  })
  it('refuses with the line number in the FILE, counting the front matter', () => {
    const src = '---\ntitle: T\nsummary: S\n---\n## A\n\n```notes\n```\n\n## B\n\n```notes\n```\n'
    expect(parseArtifactSource(src)).toEqual({ ok: false, error: 'line 12: a page takes at most one notes block' })
  })
  it('refuses a notes block on a page whose state: declares notes as one', () => {
    const src = '---\ntitle: T\nsummary: S\nstate:\n  slots:\n    notes: { shape: one }\n---\n\n```notes\n```\n'
    expect(parseArtifactSource(src)).toEqual({ ok: false, error: 'line 9: the notes block writes to slot "notes" as shape many, and state: declares it shape one; rename that slot' })
  })
  it('refuses a poll block, which this version does not draw', () => {
    expect(parseArtifactSource('---\ntitle: T\nsummary: S\n---\n```poll next-city\nquestion: x\n```\n')).toEqual({ ok: false, error: 'line 5: the poll widget is not available in this version of the artifacts package' })
  })
  it('a page with no widget keeps its state exactly as written, or none', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\n---\n# plain\n\n```bash\nls\n```\n')
    expect(r.ok && r.meta.state).toBeUndefined()
  })
})

describe('history', () => {
  const src = (lines: string) => `---\ntitle: T\nsummary: S\n${lines}---\nx`
  it('a page says who sees its version number and past versions; absent leaves it to the host', () => {
    const e = parseArtifactSource(src('history: everyone\n'))
    expect(e.ok && e.meta.history).toBe('everyone')
    const a = parseArtifactSource(src('history: admins\n'))
    expect(a.ok && a.meta.history).toBe('admins')
    const d = parseArtifactSource(src(''))
    expect(d.ok && d.meta.history).toBeUndefined()
  })
  it('refuses a value it does not know', () => {
    expect(parseArtifactSource(src('history: true\n'))).toEqual({ ok: false, error: 'history must be one of: admins, everyone' })
  })
  it('refuses everyone on a per-reader page, whose past versions are never served', () => {
    expect(parseArtifactSource(src('links: per-reader\nhistory: everyone\n'))).toEqual({ ok: false, error: 'a per-reader page serves no past versions: drop history: everyone' })
    expect(parseArtifactSource(src('template: broadcast\nhistory: everyone\n')).ok).toBe(false)
  })
})

describe('theme and toc', () => {
  it('a page may pick its mode and turn the contents on or off', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\ntheme: system\ntoc: false\n---\nx')
    expect(r.ok && r.meta.theme).toBe('system')
    expect(r.ok && r.meta.toc).toBe(false)
    const d = parseArtifactSource('---\ntitle: T\nsummary: S\n---\nx')
    expect(d.ok && d.meta.theme).toBeUndefined()
    expect(d.ok && d.meta.toc).toBeUndefined()
  })
  it('refuses a mode it does not know and a toc that is not true or false', () => {
    expect(parseArtifactSource('---\ntitle: T\nsummary: S\ntheme: sepia\n---\nx')).toEqual({ ok: false, error: 'theme must be one of: light, dark, system' })
    expect(parseArtifactSource('---\ntitle: T\nsummary: S\ntoc: yes please\n---\nx')).toEqual({ ok: false, error: 'toc must be true or false' })
  })
  it('change: is one line of text saying what this version changed', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\nchange: "Rewrote the\n  opening"\n---\nx')
    expect(r.ok && r.meta.change).toBe('Rewrote the opening')
    const none = parseArtifactSource('---\ntitle: T\nsummary: S\nchange: ""\n---\nx')
    expect(none.ok && none.meta.change).toBeUndefined()
    expect(parseArtifactSource('---\ntitle: T\nsummary: S\nchange: [a, b]\n---\nx')).toEqual({ ok: false, error: 'change must be one line of text' })
  })

  it('comments: and comments_visible: parse, and a page with comments on gets the comments slot', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\ncomments: anyone\ncomments_visible: readers\n---\nb')
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.comments).toBe('anyone')
    expect(r.meta.commentsVisible).toBe('readers')
    expect(r.meta.state?.slots.comments).toEqual({ shape: 'many', visibility: 'shared', writers: 'anyone' })
  })
  it('comments: off stores off and declares no slot', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\ncomments: off\n---\nb')
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.comments).toBe('off')
    expect(r.meta.state).toBeUndefined()
  })
  it('refuses a comments value or a visibility it does not know, by name', () => {
    const bad = parseArtifactSource('---\ntitle: T\nsummary: S\ncomments: everyone\n---\nb')
    expect(bad.ok).toBe(false)
    expect(!bad.ok && bad.error).toContain('comments must be one of: off, anyone, signed-in')
    const vis = parseArtifactSource('---\ntitle: T\nsummary: S\ncomments: anyone\ncomments_visible: public\n---\nb')
    expect(!vis.ok && vis.error).toContain('comments_visible must be owner or readers')
  })
  it('a YAML false for comments reads as off', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\ncomments: false\n---\nb')
    if (!r.ok) throw new Error(r.error)
    expect(r.meta.comments).toBe('off')
  })
})


describe('to', () => {
  const src = (line: string) => `---\ntitle: T\nsummary: S\n${line}\n---\nb`
  it('names who the page is for, trimmed', () => {
    const r = parseArtifactSource(src('to: "  Marisol Quint  "'))
    expect(r.ok && r.meta.to).toBe('Marisol Quint')
  })
  it('absent or empty-valued means no one in particular', () => {
    const none = parseArtifactSource(src('audience: x'))
    expect(none.ok && 'to' in none.meta).toBe(false)
    const bare = parseArtifactSource(src('to:'))
    expect(bare.ok && 'to' in bare.meta).toBe(false)
  })
  it('refuses a blank, a non-string, a newline and anything over 60 characters, naming the rule', () => {
    for (const line of ['to: "   "', 'to: 42', 'to: [a, b]', 'to: "Marisol\\nQuint"', `to: ${'x'.repeat(61)}`]) {
      const r = parseArtifactSource(src(line))
      expect(r.ok, line).toBe(false)
      expect(!r.ok && r.error, line).toBe('to must be one line naming who the page is for, 1 to 60 characters')
    }
    const sixty = parseArtifactSource(src(`to: ${'x'.repeat(60)}`))
    expect(sixty.ok && sixty.meta.to).toBe('x'.repeat(60))
  })
})

describe('links and media', () => {
  it('links: per-reader and media: private are kept', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\nlinks: per-reader\nmedia: private\n---\nbody')
    expect(r.ok && r.meta.links).toBe('per-reader')
    expect(r.ok && r.meta.privateMedia).toBe(true)
  })
  it('any other value is refused in words', () => {
    const a = parseArtifactSource('---\ntitle: T\nsummary: S\nlinks: everyone\n---\nbody')
    expect(a.ok).toBe(false)
    expect(!a.ok && a.error).toMatch(/links must be per-reader/)
    const b = parseArtifactSource('---\ntitle: T\nsummary: S\nmedia: secret\n---\nbody')
    expect(!b.ok && b.error).toMatch(/media must be private/)
  })
  it('media: private without links: per-reader is refused', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\nmedia: private\n---\nbody')
    expect(!r.ok && r.error).toMatch(/media: private needs links: per-reader/)
  })
  it('per-reader cannot be combined with password or access', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\nlinks: per-reader\npassword: x\n---\nbody')
    expect(!r.ok && r.error).toMatch(/per-reader links stand alone/)
  })
  it('a per-reader page refuses comments_visible: readers', () => {
    const r = parseArtifactSource('---\ntitle: T\nsummary: S\nlinks: per-reader\ncomments: anyone\ncomments_visible: readers\n---\nbody')
    expect(!r.ok && r.error).toMatch(/per-reader/)
    expect(parseArtifactSource('---\ntitle: T\nsummary: S\nlinks: per-reader\ncomments: anyone\ncomments_visible: owner\n---\nbody').ok).toBe(true)
  })
})

describe('comment_name', () => {
  const page = (extra: string) => `---\ntitle: T\nsummary: S\n${extra}---\nx`
  it('required is kept on a per-reader page, and absent stays absent', () => {
    const r = parseArtifactSource(page('links: per-reader\ncomments: anyone\ncomment_name: required\n'))
    expect(r.ok && r.meta.commentName).toBe('required')
    const d = parseArtifactSource(page('links: per-reader\n'))
    expect(d.ok && d.meta.commentName).toBeUndefined()
  })
  it('refuses any other value, and refuses it on a page that is not per-reader', () => {
    expect(parseArtifactSource(page('links: per-reader\ncomment_name: optional\n'))).toEqual({ ok: false, error: 'comment_name must be required' })
    expect(parseArtifactSource(page('comment_name: required\n'))).toEqual({ ok: false, error: 'comment_name: required needs links: per-reader' })
  })
})

describe('hidden comments in the body', () => {
  const page = (body: string, extra = '') => parseArtifactSource(`---\ntitle: T\nsummary: S\n${extra}---\n${body}`)
  const never = (line: number) => ({ ok: false, error: `line ${line}: a hidden comment starts here and never ends. Close it with -->, or put it in a code fence to show it.` })
  it('refuses one that never ends, naming its line in the file', () => {
    expect(page('Hi.\n\n- point <!-- a note\n\nMore.')).toEqual(never(7))
    expect(page('<!-- a note --!>\n')).toEqual(never(5))
    expect(page('```checklist\n- One <!-- a note\n```\n')).toEqual(never(6))
  })
  it('refuses one inside another, and one whose hyphens became a dash, naming the line', () => {
    const nested = page('Hi.\n\n<!-- one <!-- two --> three -->')
    expect(!nested.ok && nested.error).toMatch(/^line 7: another <!-- starts inside this hidden comment/)
    const dashed = page('Hi.\n\n<!\u2014 a note \u2014>')
    expect(!dashed.ok && dashed.error).toMatch(/^line 7: .*turned into a dash/)
  })
  it('keeps a closed one in the body as written, and takes one shown in code', () => {
    for (const body of ['Hi <!-- a\n\nnote --> there.', 'Start it with `<!--`.', '```html\n<!--\n```\n']) {
      const r = page(body)
      expect(r.ok && r.body).toBe(body)
    }
  })
  it('counts a button only where a reader can press it', () => {
    expect(page('<!-- [Got it](#got-it "cta:ack") -->', 'goal: ack\n')).toEqual({ ok: false, error: 'goal: ack needs a link marked "cta:ack" for the reader to press' })
  })
  it('ignores a question or a widget put away in a comment, and declares one drawn after it', () => {
    expect(page('<!--\n```askcard\nold-question\n```\n-->\n\nHi.').ok).toBe(true)
    expect(page('- point <!-- later\n```poll next-city\nquestion: x\n```\n-->\n\nHi.').ok).toBe(true)
    const r = page('<!-- for Ana --> ```checklist\nsend: anyone\n- Bring a pen\n```\n')
    expect(r.ok && r.meta.state?.slots.checklist).toEqual({ shape: 'one', visibility: 'private', writers: 'anyone' })
  })
  it('still counts private media named in a comment: the stricter reading', () => {
    const r = page('Hi.\n\n<!-- ![Old](old.jpg) -->', 'template: broadcast\n')
    expect(!r.ok && r.error).toContain('media: private')
  })
})

describe('format: deck', () => {
  const page = (lines: string, body = '## A {#a}\n\nHi.\n') => parseArtifactSource(`---\ntitle: X\nsummary: Y\n${lines}---\n${body}`)
  it('is taken on a document, and absent on every other page', () => {
    const r = page('format: deck\n')
    expect(r.ok && r.meta.format).toBe('deck')
    expect(page('template: document\nformat: deck\n').ok).toBe(true)
    const plain = page('')
    expect(plain.ok && 'format' in plain.meta).toBe(false)
  })
  it.each(['slides', 'true', '[deck]', 'Deck'])('refuses %s', (v) => {
    expect(page(`format: ${v}\n`)).toEqual({ ok: false, error: 'format must be deck, or left out' })
  })
  it.each(['broadcast', 'file', 'voice-ecard'])('refuses a %s', (template) => {
    expect(page(`template: ${template}\nformat: deck\n`)).toEqual({ ok: false, error: 'format: deck belongs to an ordinary page: drop template' })
  })
  it('refuses a deck with a problem, saying all of them, with lines counted in the file', () => {
    const body = '## It [works][^gone]\n\n[^lost]: x\n'
    const r = page('format: deck\n', body)
    expect(r).toEqual({ ok: false, error: 'slide 2, "It works": the claim [^gone] has no page behind it. Write one that starts with [^gone]: at the end of the file. line 8: no slide opens the page [^lost]. Put [some words][^lost] on a slide, or take the page out.' })
    expect(page('', body).ok).toBe(true)
  })
})
