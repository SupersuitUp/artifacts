import { describe, expect, it } from 'vitest'
import { hiddenCommentsOf, readerMarkdown } from './hidden-comments.js'

describe('readerMarkdown', () => {
  it('takes a comment out of a line, a block and a footnote', () => {
    const md = 'Hello <!-- quiet --> there.\n\n<!-- say this\nslowly -->\n\nNext.[^a]\n\n[^a]:\n    <!-- source: x -->\n    Proof.\n'
    const out = readerMarkdown(md)
    expect(out).not.toMatch(/quiet|slowly|source|<!--|-->/)
    expect(out).toContain('Hello  there.')
    expect(out).toContain('    Proof.')
  })
  it('keeps every other line on its own line number, so an error still names the right one', () => {
    const md = 'a\n\n<!-- one\ntwo\nthree -->\n\nb'
    expect(readerMarkdown(md).split('\n').indexOf('b')).toBe(md.split('\n').indexOf('b'))
  })
  it('leaves a comment that is shown on purpose, in code', () => {
    const md = 'Write `<!-- like this -->`.\n\n```html\n<!-- and this -->\n```\n'
    expect(readerMarkdown(md)).toBe(md)
    expect(hiddenCommentsOf(md)).toEqual([])
  })
  it('keeps words written after a comment on its last line', () => {
    expect(readerMarkdown('<!-- a --> kept')).toContain('kept')
  })
  it('finds a comment in a body that opens with a byte order mark', () => {
    expect(readerMarkdown('\uFEFFHi <!-- quiet --> there.')).toBe('\uFEFFHi  there.')
  })
  it('gives each comment with its words and line', () => {
    expect(hiddenCommentsOf('a\n\n<!-- say hi -->\n')).toMatchObject([{ text: 'say hi', line: 3 }])
  })
  it('returns the very same string when there is nothing to hide', () => {
    const md = '# A page\n\nWords.'
    expect(readerMarkdown(md)).toBe(md)
  })
})
