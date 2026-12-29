import { describe, expect, it } from 'vitest'
import type { DeckOutline } from '../artifacts/deck.js'
import { searchDeck } from './deck-search.js'

const claim = (id: string, n: number, words: string, text = '', asks: string[] = [], title = '') => ({ id, n, run: n, words, title, text, asks })
const places: DeckOutline[] = [
  { id: 'cover', n: 1, title: 'What is it?', text: 'Tap any number.', claims: [] },
  { id: 'what', n: 2, title: 'An AI on your own computer', text: 'It is yours.', claims: [
    claim('knows', 1, 'knows your work', 'It reads calls and calendars.'),
    claim('helps', 2, 'helps you do it', 'You approve each message.', ['how do I stop it']),
  ] },
  { id: 'sees', n: 3, title: 'Who sees your data', text: 'A file goes to the AI company.', claims: [
    claim('kept', 1, 'Your files are kept', 'Keep the bank in another browser.', ['can it get into my brokerage account', 'my brokerage account']),
    claim('calendars', 2, 'It reads calendars', '', [], 'Calendars'),
  ] },
]
const first = (q: string) => { const r = searchDeck(places, q)[0]; return r && [r.slide, r.claim] }

describe('Contents search', () => {
  it('finds a claim by a question its writer said it answers', () => expect(first('brokerage')).toEqual(['sees', 'kept']))
  it('finds it through a typing mistake', () => expect(first('brokrage')).toEqual(['sees', 'kept']))
  it('puts an exact question first', () => {
    expect(first('my brokerage account')).toEqual(['sees', 'kept'])
    expect(first('How do I stop it?')).toEqual(['what', 'helps'])
  })
  it('gives every slide in order when nothing is asked', () => {
    for (const q of ['', '  ', '?']) expect(searchDeck(places, q)).toEqual(['cover', 'what', 'sees'].map((slide) => ({ slide, score: 0 })))
  })
  it('finds words that are only in a claim\'s page, below the same words in a title', () => {
    const hits = searchDeck(places, 'calendars')
    expect(hits.map((h) => h.claim)).toEqual(['calendars', 'knows'])
    expect(hits[0].score).toBeGreaterThan(hits[1].score)
  })
  it('finds a slide by its title', () => expect(first('data')).toEqual(['sees', undefined]))
  it('finds a word that is still being typed', () => expect(first('brok')).toEqual(['sees', 'kept']))
  it('finds a question made only of common words', () => expect(first('who')).toEqual(['sees', undefined]))
  it('finds nothing for a word that no slide holds', () => expect(searchDeck(places, 'zebra')).toEqual([]))
})
