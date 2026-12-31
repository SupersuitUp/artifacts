import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// VideoAutoplay draws nothing, so this one leaves a mark: is the part that starts a loop on the page?
vi.mock('../reader/video-autoplay.js', () => ({ VideoAutoplay: () => <i data-starts-loops="" /> }))
const { ArtifactMarkdown } = await import('./render.js')

const starts = (markdown: string) => renderToStaticMarkup(<ArtifactMarkdown markdown={markdown} />).includes('data-starts-loops')
const LOOP = 'https://cdn.example.com/x/stack.abc12345.mp4'

describe('a page with a loop on it starts the loop', () => {
  it.each([
    ['alone', `![The stack](${LOOP})`],
    ['with a signed address', `![The stack](${LOOP}?X-Goog-Signature=1)`],
    // The publisher writes this title for a film with a preview image beside it. Every loop of a deck had
    // one, and none of them ever moved (2026-12-30).
    ['with a preview image', `![The stack](${LOOP} "poster: https://cdn.example.com/x/stack.poster.jpg")`],
    ['with a preview image and a signed address', `![The stack](${LOOP}?X-Goog-Signature=1 "poster: https://cdn.example.com/x/stack.poster.jpg")`],
    ['with a title in single quotes', `![The stack](${LOOP} 'The stack')`],
    ['in angle brackets', `![The stack](<${LOOP}>)`],
  ])('%s', (_, markdown) => { expect(starts(markdown)).toBe(true) })

  it('a page with no video does not carry it', () => {
    expect(starts('![A picture](https://cdn.example.com/x/stack.webp "about film.mp4")')).toBe(false)
    expect(starts('We cut stack.mp4 today.')).toBe(false)
  })
})
