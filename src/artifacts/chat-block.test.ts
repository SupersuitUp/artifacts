import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { parseChatFence } from './chat-block.js'
import { blocksOf, scanWidgets } from './widgets.js'
import { placesOf } from './deck.js'
import { ArtifactMarkdown } from './render.js'

const fence = (body: string) => '```chat\n' + body + '\n```\n'

describe('a chat block', () => {
  it('is one line each, the person on one side and the other side on the other', () => {
    expect(parseChatFence('me: Send Ana the proposal.\npluma: Drafted: read it?\nthem: Yes', 4)).toEqual({ ok: true, lines: [
      { me: true, text: 'Send Ana the proposal.' }, { me: false, text: 'Drafted: read it?' }, { me: false, text: 'Yes' },
    ] })
  })
  it('passes over an empty line, which is what a hidden comment leaves', () => {
    expect(parseChatFence('me: Hi\n\nthem: Hello', 1)).toMatchObject({ ok: true, lines: [{ text: 'Hi' }, { text: 'Hello' }] })
  })
  it('refuses anything else, naming the line', () => {
    const why = (value: string) => { const r = parseChatFence(value, 10); return r.ok ? null : r.error }
    expect(why('me: Hi\nBen: Hello')).toMatch(/^line 12: /)
    expect(why('me: Hi\njust words')).toMatch(/^line 12: /)
    expect(why('me:   ')).toMatch(/^line 11: /)
    expect(why('')).toMatch(/^line 10: .*at least one/)
    expect(why(Array(8).fill('me: Hi').join('\n'))).toBeNull()
    expect(why(Array(9).fill('me: Hi').join('\n'))).toMatch(/^line 19: .*at most 8/)
    expect(why(`me: ${'a'.repeat(400)}`)).toBeNull()
    expect(why(`me: Hi\nme: ${'a'.repeat(401)}`)).toMatch(/^line 12: .*at most 400/)
  })
  it('is checked at publish, inside a claim too, and takes no comment anchor', () => {
    expect(scanWidgets(fence('me: Hi'), 5)).toMatchObject({ ok: true })
    expect(scanWidgets('Words.\n\n' + fence('oops'), 5, { format: 'deck' })).toEqual({ ok: false, error: expect.stringMatching(/^line 9: /) })
    expect(scanWidgets('It [is][^so].\n\n[^so]:\n    ```chat\n    oops\n    ```\n', 0, { format: 'deck' })).toEqual({ ok: false, error: expect.stringMatching(/^line 5: /) })
    expect(blocksOf(fence('me: Hi')).size).toBe(0)
  })
  it('is found by its words, without who says them', () => {
    expect(placesOf('## A {#a}\n\n' + fence('me: Send it.\nthem: Done.'), { title: 'T' })[1].text).toBe('Send it. Done.')
  })
  it('is drawn as bubbles on any page, and a block that is no chat stays the code it was', () => {
    const draw = (markdown: string) => renderToStaticMarkup(createElement(ArtifactMarkdown, { markdown }))
    const html = draw(fence('me: Send it.\nthem: Done.'))
    expect(html).toMatch(/<div class="chat[^>]*><p class="me[^>]*>Send it\.<\/p><p[^>]*>Done\.<\/p><\/div>/)
    expect(html).not.toMatch(/<pre|me:/)
    expect(draw(fence('10:02 hello'))).toMatch(/<pre[^>]*data-artifact-code[\s\S]*10:02 hello/)
    expect(blocksOf(fence('10:02 hello')).size).toBe(1)
  })
})
