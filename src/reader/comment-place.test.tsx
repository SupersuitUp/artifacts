// Where a question from a deck sits on the ordinary page: under the slide it was asked on.
import { afterEach, describe, expect, it } from 'vitest'
import { parseAnchor } from '../artifacts/anchor.js'
import { indexText, placeAnchor } from './comment-place.js'

afterEach(() => { document.body.innerHTML = '' })
describe('a question that names its slide', () => {
  const at = (heading: string | undefined, more = {}) => {
    document.body.innerHTML = '<h1 id="cover">Costs</h1><h2 id="one">First</h2><p id="a">It saves time.</p><h2 id="two">Second</h2><p id="b">It saves time.</p>'
    const place = placeAnchor(document.body, indexText(document.body), parseAnchor({ kind: 'text', quote: 'saves time', prefix: '', suffix: '', ...(heading ? { heading } : {}), ...more })!)
    return place?.kind === 'text' ? place.range.startContainer.parentElement!.id : null
  }
  it('is put on the words of that slide, where two slides have the same words', () => {
    expect(at('one')).toBe('a')
    expect(at('two')).toBe('b')
  })
  it('is on the first ones once that slide is gone, and on none when the words are', () => {
    expect(at('three')).toBe('a')
    expect(at('two', { quote: 'nowhere' })).toBeNull()
  })
  it('leaves an anchor that has the words around it as it was', () => {
    expect(at('two', { prefix: 'FirstIt ' })).toBe('a')
  })
})
