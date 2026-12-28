import { describe, it, expect } from 'vitest'
import { slugify, headingsOf, scanWidgets, mergeWidgetState, checkNoteValue, placeNotes, NOTES_SLOT, blocksOf } from './widgets.js'

describe('slugify and headingsOf', () => {
  it('slugs like GitHub: lowercase, punctuation dropped, spaces to dashes', () => {
    expect(slugify('Sales & Marketing!')).toBe('sales--marketing')
    expect(slugify('  Café Ops 2 ')).toBe('café-ops-2')
    expect(slugify('???')).toBe('section')
  })
  it('lists every heading with its line, and numbers duplicates', () => {
    const md = '# Title\n\nintro\n\n## Sales\n\ntext\n\n## Sales\n\n### Deep *dive*'
    expect(headingsOf(md)).toEqual([
      { depth: 1, line: 1, text: 'Title', slug: 'title' },
      { depth: 2, line: 5, text: 'Sales', slug: 'sales' },
      { depth: 2, line: 9, text: 'Sales', slug: 'sales-1' },
      { depth: 3, line: 11, text: 'Deep dive', slug: 'deep-dive' },
    ])
  })
  it('does not count a heading-looking line inside a code fence', () => {
    expect(headingsOf('```bash\n# not a heading\n```\n\n## Real').map((h) => h.slug)).toEqual(['real'])
  })
})

describe('a name written on a heading', () => {
  const slugs = (md: string) => headingsOf(md).map((h) => h.slug)
  it('is its address, and is not in its words', () => {
    expect(headingsOf('## Why us {#why}')).toEqual([{ depth: 2, line: 1, text: 'Why us', slug: 'why' }])
  })
  it('leaves braces that are no name, or a name shown as code, as they were', () => {
    expect(headingsOf('## Why {braces}')).toEqual([{ depth: 2, line: 1, text: 'Why {braces}', slug: 'why-braces' }])
    expect(headingsOf('## Write `{#why}`')).toEqual([{ depth: 2, line: 1, text: 'Write {#why}', slug: 'write-why' }])
  })
  it('is kept for its own heading, whatever comes before it', () => {
    expect(slugs('## Why\n\n## Same\n\n## Same\n\n## Other {#why}\n\n## Third {#same-1}\n\n## Again {#why}')).toEqual(['why-2', 'same', 'same-2', 'why', 'same-1', 'why-1'])
  })
  it('does not move the comments left on the heading', () => {
    expect([...blocksOf('## Why us {#why}').values()]).toEqual([...blocksOf('## Why us').values()])
    expect([...blocksOf('## Why **us** {#why}').values()]).toEqual([...blocksOf('## Why **us**').values()])
  })
})

describe('headings in a footnote', () => {
  const md = 'It [works][^how], as noted.[^1]\n\n## A\n\n[^how]:\n    ## How\n\n[^1]:\n    ## Note\n'
  it('in a deck are not the page\'s own when a claim opens it, and still are in a plain footnote', () => {
    expect(headingsOf(md, { format: 'deck' }).map((h) => h.text)).toEqual(['A', 'Note'])
  })
  it('on an ordinary page all are its own, with the ids they always had', () => {
    expect(headingsOf(md).map((h) => h.text)).toEqual(['A', 'How', 'Note'])
    const old = '## Why x\n\nSome [words][^a].\n\n## Why\n\n[^a]:\n    ## Deep\n\n    ## Why\n'
    expect(headingsOf(old).map((h) => h.slug)).toEqual(['why-x', 'why', 'deep', 'why-1'])
    expect(headingsOf(old, { format: 'deck' }).map((h) => h.slug)).toEqual(['why-x', 'why'])
  })
})

describe('scanWidgets', () => {
  it('finds a notes fence with its line and optional visibility', () => {
    const r = scanWidgets('## A\n\n```notes\nvisibility: shared\n```\n', 10)
    expect(r).toEqual({ ok: true, notes: { line: 13, visibility: 'shared' }, checklists: [] })
  })
  it('an empty notes fence is fine; a page without one has none', () => {
    expect(scanWidgets('```notes\n```', 0)).toEqual({ ok: true, notes: { line: 1 }, checklists: [] })
    expect(scanWidgets('# plain\n\n```bash\nls\n```', 0)).toEqual({ ok: true, notes: null, checklists: [] })
  })
  it('refuses a second notes fence, naming its line', () => {
    const r = scanWidgets('```notes\n```\n\n## B\n\n```notes\n```', 4)
    expect(r).toEqual({ ok: false, error: 'line 10: a page takes at most one notes block' })
  })
  it('refuses a name, an unknown key, a bad line, and tally', () => {
    expect(scanWidgets('```notes mine\n```', 0)).toEqual({ ok: false, error: 'line 1: the notes block takes no name; it always writes to slot "notes"' })
    expect(scanWidgets('```notes\ncolor: red\n```', 0)).toEqual({ ok: false, error: 'line 2: the notes block has an unknown key: color' })
    expect(scanWidgets('```notes\njust words\n```', 0)).toEqual({ ok: false, error: 'line 2: the notes block takes lines like "visibility: shared"' })
    expect(scanWidgets('```notes\nvisibility: tally\n```', 0)).toEqual({ ok: false, error: 'line 2: notes visibility must be private or shared' })
  })
  it('refuses the widgets this version does not draw yet, rather than showing them as code', () => {
    for (const w of ['poll', 'form'])
      expect(scanWidgets(`intro\n\n\`\`\`${w} x\nq: y\n\`\`\``, 0)).toEqual({ ok: false, error: `line 3: the ${w} widget is not available in this version of the artifacts package` })
  })
})

describe('mergeWidgetState', () => {
  it('a notes fence on a page with no state: declares the slot with the defaults', () => {
    expect(mergeWidgetState(undefined, { line: 3 })).toEqual({ ok: true, state: { writers: 'signed-in', visibility: 'private', slots: { notes: { shape: 'many' } } } })
  })
  it('keeps the page\'s own state and slots, and takes the fence\'s visibility', () => {
    const state = { writers: 'anyone' as const, visibility: 'tally' as const, slots: { vote: { shape: 'one' as const } } }
    expect(mergeWidgetState(state, { line: 3, visibility: 'shared' })).toEqual({
      ok: true, state: { writers: 'anyone', visibility: 'tally', slots: { vote: { shape: 'one' }, notes: { shape: 'many', visibility: 'shared' } } },
    })
  })
  it('accepts a page that already declares notes as many (the first real page)', () => {
    const state = { writers: 'signed-in' as const, visibility: 'shared' as const, slots: { notes: { shape: 'many' as const } } }
    expect(mergeWidgetState(state, { line: 3 })).toEqual({ ok: true, state })
  })
  it('refuses a notes slot declared as one, and a visibility that disagrees', () => {
    const one = { writers: 'signed-in' as const, visibility: 'private' as const, slots: { notes: { shape: 'one' as const } } }
    expect(mergeWidgetState(one, { line: 7 })).toEqual({ ok: false, error: 'line 7: the notes block writes to slot "notes" as shape many, and state: declares it shape one; rename that slot' })
    const priv = { writers: 'signed-in' as const, visibility: 'private' as const, slots: { notes: { shape: 'many' as const, visibility: 'private' as const } } }
    expect(mergeWidgetState(priv, { line: 7, visibility: 'shared' })).toEqual({ ok: false, error: 'line 7: the notes block says visibility shared and state: says private for slot "notes"; say it once' })
  })
  it('no fence leaves state alone', () => {
    expect(mergeWidgetState(undefined, null)).toEqual({ ok: true, state: undefined })
  })
})

describe('checkNoteValue', () => {
  it('takes { slug, heading, note } and nothing else', () => {
    expect(NOTES_SLOT).toBe('notes')
    expect(checkNoteValue({ slug: 'sales', heading: 'Sales', note: 'Add the pipeline review' })).toBeNull()
    expect(checkNoteValue('hello')).toBe('a note is { slug, heading, note }')
    expect(checkNoteValue({ slug: 'sales', heading: 'Sales', note: '   ' })).toBe('a note needs some text')
    expect(checkNoteValue({ slug: 'sales', heading: 'Sales', note: 'x'.repeat(4001) })).toBe('a note is at most 4000 characters')
    expect(checkNoteValue({ slug: 'Bad Slug', heading: 'Sales', note: 'x' })).toBe('a note needs the slug of the heading it is under')
    expect(checkNoteValue({ slug: 's', heading: 'h'.repeat(301), note: 'x' })).toBe('a note needs the heading it is under')
    expect(checkNoteValue({ slug: 's', heading: 'S', note: 'x', extra: 1 })).toBe('a note is { slug, heading, note }')
  })
})

describe('placeNotes', () => {
  const headings = [
    { depth: 2, line: 1, text: 'Sales', slug: 'sales' },
    { depth: 2, line: 3, text: 'Ops', slug: 'ops' },
    { depth: 2, line: 5, text: 'Ops', slug: 'ops-1' },
  ]
  const n = (id: string, slug: string, heading: string) => ({ id, slug, heading, note: id, name: 'Sam', at: '2026-09-25T00:00:00Z', mine: false })
  it('puts a note under its heading by slug', () => {
    const r = placeNotes(headings, [n('a', 'sales', 'Sales'), n('b', 'ops-1', 'Ops')])
    expect(r.bySlug.sales.map((x) => x.id)).toEqual(['a'])
    expect(r.bySlug['ops-1'].map((x) => x.id)).toEqual(['b'])
    expect(r.earlier).toEqual([])
  })
  it('falls back to the exact heading text when the slug is gone', () => {
    const r = placeNotes([{ depth: 2, line: 1, text: 'Ops', slug: 'ops' }], [n('c', 'ops-1', 'Ops')])
    expect(r.bySlug.ops.map((x) => x.id)).toEqual(['c'])
  })
  it('a renamed or removed heading\'s notes go to earlier versions, never to the wrong section', () => {
    const r = placeNotes(headings, [n('d', 'marketing', 'Marketing'), n('e', 'sales', 'Sales')])
    expect(r.earlier.map((x) => x.id)).toEqual(['d'])
    expect(r.bySlug.sales.map((x) => x.id)).toEqual(['e'])
  })
})

describe('scanWidgets and the simulator block', () => {
  it('refuses a malformed simulator block at publish, naming the line the author sees', () => {
    const r = scanWidgets('# T\n\n```simulator\nscenario: a\n```\n', 10)
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error).toMatch(/^line 13: .*caption/)
  })
  it('passes a well-formed one', () => {
    expect(scanWidgets('```simulator\nscenario: a\ncaption: Play it.\n```\n', 0).ok).toBe(true)
  })
})

describe('scanWidgets and the messages block', () => {
  it('refuses a messages block with no caption, naming the line', () => {
    const r = scanWidgets('```messages\nchat: fritz\n```\n', 4)
    expect(!r.ok && r.error).toMatch(/^line 5: .*caption/)
  })
})

describe('scanWidgets and the figure and helm blocks', () => {
  it('refuses a figure or helm block with no id, naming the line the author sees', () => {
    const f = scanWidgets('# T\n\n```figure\ncaption: A week.\n```\n', 10)
    expect(!f.ok && f.error).toBe('line 13: the figure block needs a figure')
    const h = scanWidgets('```helm\ncaption: A year later.\n```\n', 0)
    expect(!h.ok && h.error).toBe('line 1: the helm block needs a scene')
  })
  it('refuses a figure or helm block with no caption', () => {
    const f = scanWidgets('```figure\nfigure: doug-week\n```\n', 4)
    expect(!f.ok && f.error).toMatch(/^line 5: the figure block needs a caption/)
    const h = scanWidgets('```helm\nscene: doug-walk\nautoplay: true\n```\n', 4)
    expect(!h.ok && h.error).toMatch(/^line 5: the helm block needs a caption/)
  })
  it('passes well-formed ones', () => {
    expect(scanWidgets('```figure\nfigure: doug-week\ncaption: A week.\n```\n\n```helm\nscene: doug-walk\ncaption: A year later.\nautoplay: true\n```\n', 0).ok).toBe(true)
  })
})

describe('blocksOf and embed blocks', () => {
  it('gives no embed block a comment anchor: the player is not text a reader can select', () => {
    for (const fence of ['```simulator\nscenario: a\ncaption: x\n```', '```messages\nchat: a\ncaption: x\n```', '```figure\nfigure: a\ncaption: x\n```', '```helm\nscene: a\ncaption: x\n```']) {
      const ids = [...blocksOf(`Before.\n\n${fence}\n\nAfter.\n`).values()]
      expect(ids).toHaveLength(2)
      expect(ids.every((id) => !id.startsWith('b-code'))).toBe(true)
    }
  })
})

