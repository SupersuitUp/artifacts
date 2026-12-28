import { describe, it, expect } from 'vitest'
import { narrationText, normalizeWord } from './narration.js'

describe('narration text', () => {
  it('reads title, summary, headings and prose in order', () => {
    const t = narrationText({ title: 'T', summary: 'S', markdown: '# Head\n\nBody one.\n\n## Two\n\nBody two.' })
    expect(t.split('\n')).toEqual(['T', 'S', 'Head', 'Body one.', 'Two', 'Body two.'])
  })
  it('reads the subtitle between the title and the summary, where the page shows it', () => {
    const t = narrationText({ title: 'T', subtitle: 'Sub line.', summary: 'S', markdown: 'Body.' })
    expect(t.split('\n')).toEqual(['T', 'Sub line.', 'S', 'Body.'])
  })
  it('skips link hosts, link cards, code, callout labels and footnotes', () => {
    const md = [
      'See [Anthropic](https://www.anthropic.com/x) now.',
      '```links\nhttps://a.com | card\n```',
      '```bash\nls\n```',
      '> [!note]\n> Mind this.',
      'Ref[^1].',
      '[^1]: the note',
    ].join('\n\n')
    const t = narrationText({ title: 'T', summary: 'S', markdown: md })
    expect(t).toContain('See Anthropic now.')
    expect(t).not.toContain('anthropic.com')
    expect(t).not.toContain('card')
    expect(t).not.toContain('ls')
    expect(t).toContain('Mind this.')
    expect(t).not.toMatch(/\bnote\b/i)
    expect(t).not.toContain('the note')
    expect(t).toContain('Ref.')
  })
  it('reads the words after a hidden comment on its line, which the page draws, and never the comment', () => {
    const t = narrationText({ title: 'T', summary: 'S', markdown: '<!-- slowly --> Good morning.\n\nBye.' })
    expect(t.split('\n').slice(2)).toEqual(['Good morning.', 'Bye.'])
  })
  it.each([
    ['a bullet', '- point\n  <!-- say this\nSECRET slowly -->\n\nBye.', ['point', 'Bye.']],
    ['a table cell', '| a | b |\n|---|---|\n| x <!-- one | SECRET --> | y |\n\nBye.', ['a, b', 'x, y', 'Bye.']],
    ['an image description with a bracket in the note', 'Hi.\n\n![Clip <!-- one ] SECRET -->](/a.mp3)\n\nBye.', ['Hi.', 'Bye.']],
  ])('never reads a hidden comment that %s cuts through', (_, markdown, words) => {
    expect(narrationText({ title: 'T', summary: 'S', markdown }).split('\n').slice(2)).toEqual(words)
  })
  it('keeps punctuation and apostrophes as written', () => {
    expect(narrationText({ title: 'T', summary: 'S', markdown: "God's & mine, *really*." })).toContain("God's & mine, really.")
  })
  it('reads table rows and list items as lines', () => {
    const t = narrationText({ title: 'T', summary: 'S', markdown: '| a | b |\n|---|---|\n| 1 | 2 |\n\n- one\n- two' })
    expect(t.split('\n').slice(2)).toEqual(['a, b', '1, 2', 'one', 'two'])
  })
  it('normalizes words for matching', () => {
    expect(normalizeWord('"Hello,"')).toBe('hello')
    expect(normalizeWord('fifty-nine.')).toBe('fiftynine')
  })
  it('never speaks the notes widget: its fence is not prose', () => {
    const t = narrationText({ title: 'T', summary: 'S', markdown: '## Sales\n\nWords.\n\n```notes\nvisibility: shared\n```\n\nAfter.' })
    expect(t.split('\n')).toEqual(['T', 'S', 'Sales', 'Words.', 'After.'])
  })
})
