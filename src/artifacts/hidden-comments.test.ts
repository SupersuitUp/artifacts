import { describe, expect, it } from 'vitest'
import { hiddenCommentsOf, readerMarkdown, unclosedCommentLine } from './hidden-comments.js'
import { narrationTextFromMarkdown } from './narration.js'
import { letterText, verseText } from './voice-ecard-page.js'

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

/** Closed comments that markdown's blocks cut through: to the parser most of these are not comments. */
const CUT_THROUGH: Record<string, string> = {
  'a bullet': '- point\n  <!-- say this\nSECRET slowly -->\n\nEnd.',
  'a footnote': 'Next.[^a]\n\n[^a]: Proof.\n    <!-- source\nSECRET -->\n\nEnd.',
  'a quote': '> hi\n> <!-- one\nSECRET -->\n\nEnd.',
  'a table cell, with a pipe in the note': '| a | b |\n|---|---|\n| x <!-- one | SECRET --> | y |\n\nEnd.',
  'a note that holds a list': 'Words <!-- one\n- SECRET\n- two -->\n\nEnd.',
  'a heading': '# T <!-- one\nSECRET -->\n\nEnd.',
  'a blank line in a note that starts mid-line': 'Words <!-- one\n\nSECRET --> more\n\nEnd.',
  'a note that holds a code fence': '- point <!-- one\n```js\nSECRET\n```\nSECRET -->\n\nEnd.',
  'an audio description': '![Clip <!-- SECRET -->](/a.mp3)\n\nEnd.',
  'a description with a bracket in the note': '![Clip <!-- one ] SECRET -->](/a.mp3)\n\nEnd.',
  'a reference-style image': '![Still <!-- SECRET -->][s]\n\n[s]: /a.png\n\nEnd.',
  'a backtick in an earlier note': 'Words <!-- it`s --> and <!-- SECRET --> `a`\n\nEnd.',
  'a line that is code only while the note above it stands': '<!-- a --> b\n    <!-- SECRET -->\n\nEnd.',
  'a body that opens with a byte order mark': '\uFEFF- point\n  <!-- say this\nSECRET slowly -->\n\nEnd.',
}

describe('a closed comment is hidden wherever markdown cuts through it', () => {
  it.each(Object.entries(CUT_THROUGH))('%s', (_, md) => {
    const out = readerMarkdown(md)
    expect(out).not.toMatch(/SECRET|<!--|-->/)
    expect(out.split('\n').indexOf('End.')).toBe(md.split('\n').indexOf('End.'))
    expect(readerMarkdown(out)).toBe(out)
    for (const read of [narrationTextFromMarkdown, letterText, verseText]) {
      expect(read(md)).not.toMatch(/SECRET|<!--|-->/)
      expect(read(md)).toContain('End.')
    }
  })
  it('keeps the words around it', () => {
    expect(readerMarkdown(CUT_THROUGH['a table cell, with a pipe in the note'])).toContain('| x  | y |')
    expect(readerMarkdown(CUT_THROUGH['a blank line in a note that starts mid-line'])).toBe('Words \n\nmore\n\nEnd.')
    expect(readerMarkdown(CUT_THROUGH['a reference-style image'])).toContain('![Still ][s]')
  })
  it('gives the note its words and the line it starts on', () => {
    expect(hiddenCommentsOf(CUT_THROUGH['a bullet'])).toEqual([{ text: 'say this SECRET slowly', line: 2, start: 10, end: 41 }])
  })
})

describe('code shown on purpose keeps its comments, and a widget is not code', () => {
  it.each([
    ['a fence in a list', '- one\n\n  ```html\n  <!-- shown -->\n  ```\n'],
    ['a fence in a quote', '> ```html\n> <!-- shown\n> twice -->\n> ```\n'],
    ['the two marks, each in backticks', 'Open with `<!--` and close with `-->`.'],
    ['a fence after a byte order mark', '\uFEFF```\n<!-- shown -->\n```'],
  ])('%s', (_, md) => {
    expect(readerMarkdown(md)).toBe(md)
    expect(hiddenCommentsOf(md)).toEqual([])
    expect(unclosedCommentLine(md)).toBeNull()
  })
  it.each(['links', 'checklist', 'notes', 'askcard', 'transcript', 'simulator', 'messages', 'figure', 'helm'])('a comment in a %s block is hidden', (lang) => {
    expect(readerMarkdown(`\`\`\`${lang}\n- One <!-- SECRET -->\n\`\`\`\n`)).toBe(`\`\`\`${lang}\n- One \n\`\`\`\n`)
  })
})

it('a verse has no code, so an indented line of it keeps no comment', () => {
  expect(verseText('One\n\n    two <!-- SECRET -->\n    three <!-- SECRET\nSECRET -->\n\nEnd.')).toBe('One\n\ntwo\nthree\n\nEnd.')
})

describe('words after a comment never turn into a code block', () => {
  it.each([
    ['<!-- a -->    kept', 'kept'],
    ['   <!-- a -->    kept', '   kept'],
    ['<!-- a\nb -->     kept', '\nkept'],
    ['-    <!-- a -->     kept', '-    kept'],
    ['> <!-- a -->      kept', '>  kept'],
    ['<!-- a --> <!-- b -->     kept', 'kept'],
  ])('%j', (md, out) => {
    expect(readerMarkdown(md)).toBe(out)
    expect(narrationTextFromMarkdown(md)).toBe('kept')
  })
  it('leaves the two spaces that break a line', () => {
    expect(readerMarkdown('One <!-- a -->  \nTwo')).toBe('One   \nTwo')
  })
})

describe('a comment that never ends', () => {
  it.each([
    ['on its own line', 'Hi.\n\n<!-- SECRET\n\nMore.', 3],
    ['mid-line', 'Hi <!-- SECRET', 1],
    ['closed with --!>, which is not a close', 'Hi.\n<!-- SECRET --!>\nMore.', 2],
    ['after one that does end', '<!-- a -->\n\n- b <!-- SECRET', 3],
    ['in a checklist', '```checklist\n- One <!-- SECRET\n```', 2],
  ])('%s hides the rest of the page, and says its line', (_, md, line) => {
    expect(readerMarkdown(md)).not.toMatch(/SECRET|More|<!--/)
    expect(readerMarkdown(md).split('\n')).toHaveLength(md.split('\n').length)
    expect(unclosedCommentLine(md)).toBe(line)
    expect(hiddenCommentsOf(md).map((c) => c.text)).not.toContain('SECRET')
  })
  it('says nothing when every comment ends', () => {
    expect(unclosedCommentLine('Hi <!-- a\n\nb --> there.')).toBeNull()
  })
})
