import { describe, expect, it, vi } from 'vitest'
import { commentProblem, hiddenCommentsOf, readerMarkdown } from './hidden-comments.js'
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
  it('counts out no list of the page before it knows of a comment', () => {
    const keys = vi.spyOn(Array.prototype, 'keys')
    const page = 'Words and `code`. '.repeat(1000)
    expect(readerMarkdown(page)).toBe(page)
    expect(readerMarkdown(page + '`<!-- shown -->`')).toBe(page + '`<!-- shown -->`')
    const asked = keys.mock.contexts.filter((a) => (a as unknown[]).length >= page.length).length
    keys.mockRestore()
    expect(asked).toBe(0)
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
  'a stray backtick before the note and one inside it': 'Use the ` key. <!-- the ` key SECRET -->\n\nEnd.',
  'a stray backtick around the start of the note': 'The key is ` <!-- ` is SECRET -->\n\nEnd.',
  'a stray backtick on each side of the note': 'Press the ` key <!-- SECRET --> and then ` again.\n\nEnd.',
  'a backtick typed for an apostrophe on each side': 'it`s Ana <!-- SECRET --> and Ben`s.\n\nEnd.',
  'a note indented by four that ends outside the indent': 'Words.\n\n    <!-- one\nSECRET -->\n\nEnd.',
  'a note indented by four': 'Words.\n\n    <!-- SECRET -->\n\nEnd.',
  'a note indented by a tab': 'Words.\n\n\t<!-- SECRET -->\n\nEnd.',
  'two notes indented by four, one of them over two lines': 'Words.\n\n    <!-- SECRET -->\n\n    <!-- one\n    SECRET -->\n\nEnd.',
  'two notes indented by four, the second ending outside': 'Words.\n\n    <!-- SECRET -->\n    <!-- one\nSECRET -->\n\nEnd.',
  'a note indented under a list item': '- point\n\n      <!-- SECRET -->\n\nEnd.',
  'a note indented in a quote': '> Words.\n>\n>     <!-- one\n>     SECRET -->\n\nEnd.',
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

/** A comment the page means to show: a fence, or a whole one in backticks. */
const SHOWN: Record<string, string> = {
  'a fence in a list': '- one\n\n  ```html\n  <!-- shown -->\n  ```\n',
  'a fence in a quote': '> ```html\n> <!-- shown\n> twice -->\n> ```\n',
  'a fence after a byte order mark': '\uFEFF```\n<!-- shown -->\n```',
  'a fence that shows only how one starts': '~~~\n<!--\n~~~\n',
  'the two marks, each in backticks': 'Open with `<!--` and close with `-->`.',
  'the first mark in backticks': 'Start it with `<!--`.',
  'a whole one in backticks': 'Write `<!-- like this -->`.',
  'a whole one in two backticks, with the spaces those take': 'Write `` <!-- a ` b --> ``.',
  'an indented block that holds more than comments': 'Words.\n\n    <div>\n    <!-- shown -->\n    </div>\n',
}

describe('code shown on purpose keeps its comments, and a widget is not code', () => {
  it.each(Object.entries(SHOWN))('%s', (_, md) => {
    expect(readerMarkdown(md)).toBe(md)
    expect(hiddenCommentsOf(md)).toEqual([])
    expect(commentProblem(md)).toBeNull()
  })
  it('one shown only in part is hidden: a fence is the way to show it', () => {
    expect(readerMarkdown('Start `<!-- your note` and end `-->`.')).not.toContain('your note')
  })
  it.each([
    ['a fence', '```\nSECRET -->\n\n```html\n<!-- shown -->\n```\n'],
    ['a fence, above one that shows how a comment starts', '```\nSECRET -->\n\n```html\n<!--\n```\n'],
    ['a widget', '```checklist\nSECRET -->\n\n```html\n<!-- shown -->\n```\n'],
  ])('a note that opens %s and never closes it leaves the fence below it alone', (_, rest) => {
    const md = `- a <!-- one\n${rest}`
    expect(readerMarkdown(md)).toBe(`- a \n\n\n\n${rest.slice(rest.indexOf('```html'))}`)
    expect(hiddenCommentsOf(md)).toHaveLength(1)
    expect(commentProblem(md)).toBeNull()
  })
  it('a page whose notes keep upsetting what is code is read four times, then hides every comment left', () => {
    const page = (notes: number) => '- a <!-- one\n\n  the ` key --> then `b`.\n\n'.repeat(notes) + '```html\n<!-- shown -->\n```\n'
    expect(readerMarkdown(page(3))).toContain('<!-- shown -->')
    expect(readerMarkdown(page(3))).not.toContain('key')
    expect(readerMarkdown(page(6))).not.toMatch(/<!--|key/)
    expect(readerMarkdown(page(40))).not.toMatch(/<!--|key/)
  })
  it.each([
    ['```html <!-- SECRET -->\n<!-- shown -->\n```\n', '```html \n<!-- shown -->\n```\n'],
    ['```html<!--SECRET-->\n<!-- shown -->\n```\n', '```html\n<!-- shown -->\n```\n'],
    ['~~~js one <!-- SECRET --> two\ncode\n~~~\n', '~~~js one  two\ncode\n~~~\n'],
  ])('a comment on the line that opens a fence is hidden: %j', (md, out) => {
    expect(readerMarkdown(md)).toBe(out)
  })
  it.each(['links', 'checklist', 'notes', 'askcard', 'transcript', 'simulator', 'messages', 'figure', 'helm'])('a comment in a %s block is hidden', (lang) => {
    expect(readerMarkdown(`\`\`\`${lang}\n- One <!-- SECRET -->\n\`\`\`\n`)).toBe(`\`\`\`${lang}\n- One \n\`\`\`\n`)
  })
})

it('a verse has no code, so an indented line of it keeps no comment', () => {
  expect(verseText('One\n\n    two <!-- SECRET -->\n    three <!-- SECRET\nSECRET -->\n\nEnd.')).toBe('One\n\ntwo\nthree\n\nEnd.')
})

const SPACES: [string, string][] = [
  ['<!-- a -->    kept', 'kept'],
  ['   <!-- a -->    kept', '   kept'],
  ['<!-- a\nb -->     kept', '\nkept'],
  ['-    <!-- a -->     kept', '-    kept'],
  ['> <!-- a -->      kept', '>  kept'],
  ['<!-- a --> <!-- b -->     kept', 'kept'],
]

describe('words after a comment never turn into a code block', () => {
  it.each(SPACES)('%j', (md, out) => {
    expect(readerMarkdown(md)).toBe(out)
    expect(narrationTextFromMarkdown(md)).toBe('kept')
  })
  it('leaves the two spaces that break a line', () => {
    expect(readerMarkdown('One <!-- a -->  \nTwo')).toBe('One   \nTwo')
  })
})

const NEVER_ENDS: [string, string, number][] = [
  ['on its own line', 'Hi.\n\n<!-- SECRET\n\nMore.', 3],
  ['mid-line', 'Hi <!-- SECRET', 1],
  ['closed with --!>, which is not a close', 'Hi.\n<!-- SECRET --!>\nMore.', 2],
  ['after one that does end', '<!-- a -->\n\n- b <!-- SECRET', 3],
  ['in a checklist', '```checklist\n- One <!-- SECRET\n```', 2],
  ['closed with a dash', 'Hi.\n\n<!-- SECRET \u2014>\n\nMore.', 3],
]

describe('a comment that never ends', () => {
  it.each(NEVER_ENDS)('%s hides the rest of the page, and says its line', (_, md, line) => {
    expect(readerMarkdown(md)).not.toMatch(/SECRET|More|<!--/)
    expect(readerMarkdown(md).split('\n')).toHaveLength(md.split('\n').length)
    expect(commentProblem(md)).toEqual({ line, why: 'a hidden comment starts here and never ends. Close it with -->, or put it in a code fence to show it.' })
  })
  it('says nothing when every comment ends', () => {
    expect(commentProblem('Hi <!-- a\n\nb --> there.')).toBeNull()
  })
})

const INSIDE: [string, number][] = [
  ['Hi.\n\n<!-- one <!-- two --> SECRET -->', 3],
  ['<!-- fine -->\n<!-- never closed\n\nWords.\n\n<!-- two -->', 2],
]

describe('what would show by mistake is named', () => {
  it.each(INSIDE)('another comment starting inside one: %j', (md, line) => {
    expect(commentProblem(md)).toEqual({ line, why: expect.stringContaining('another <!-- starts inside this hidden comment') })
  })
  it.each(['\u2014', '\u2013'])('two hyphens turned into %s', (dash) => {
    expect(commentProblem(`<!-- a\nb -->\n\nHi <!${dash} SECRET ${dash}>`)).toEqual({ line: 4, why: expect.stringContaining('turned into a dash') })
    expect(commentProblem('```\n<!' + dash + ' shown\n```\n')).toBeNull()
    expect(commentProblem(`<!-- not <!${dash} this -->`)).toBeNull()
  })
  it('the first one on the page is the one named', () => {
    expect(commentProblem('<!\u2014 a\n\n<!-- b')?.line).toBe(1)
    expect(commentProblem('<!-- a <!-- b -->\n\n<!\u2014 c')?.line).toBe(1)
  })
})

describe('the comments a page keeps are the ones it hides', () => {
  const second = '<!-- a --> b\n    <!-- SECOND -->\n'
  it('one that is found only once another is out is there too, in its own place', () => {
    expect(hiddenCommentsOf(second)).toEqual([{ text: 'a', line: 1, start: 0, end: 10 }, { text: 'SECOND', line: 2, start: 17, end: 32 }])
  })
  it('a comment that forms around another takes it in', () => {
    const md = 'Hi <!<!-- a -->-- SECRET --> there.'
    expect(readerMarkdown(md)).toBe('Hi  there.')
    expect(hiddenCommentsOf(md)).toEqual([{ text: '-- a -->-- SECRET', line: 1, start: 3, end: 28 }])
  })
  const shapes = [second, ...Object.values(CUT_THROUGH), ...Object.values(SHOWN), ...SPACES.map(([md]) => md), ...NEVER_ENDS.map(([, md]) => md), ...INSIDE.map(([md]) => md)]
  it.each(shapes)('%j', (md) => {
    const found = hiddenCommentsOf(md)
    const rest = [...found].reverse().reduce((out, c) => out.slice(0, c.start) + out.slice(c.end), md)
    expect(rest.replace(/\s/g, '')).toBe(readerMarkdown(md).replace(/\s/g, ''))
    for (const c of found) {
      expect(md.slice(c.start, c.start + 4)).toBe('<!--')
      expect(md.slice(0, c.start).split('\n')).toHaveLength(c.line)
    }
  })
})
