import { describe, expect, it, vi } from 'vitest'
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
  it('splits and stems a deck once, and then only what is typed', () => {
    const words = (k: number) => Array.from({ length: 60 }, (_, i) => `word${(k * 7 + i) % 900} calendars`).join(' ')
    const big: DeckOutline[] = Array.from({ length: 100 }, (_, k) => ({ id: `s${k}`, n: k + 1, title: `Slide ${k}`, text: words(k), claims: [1, 2, 3, 4].map((n) => claim(`c${k}-${n}`, n, 'knows your work', words(k * n), ['how do I stop it'])) }))
    searchDeck(big, 'calendar')
    const split = vi.spyOn(String.prototype, 'match'), stemmed = vi.spyOn(String.prototype, 'replace'), started = vi.spyOn(String.prototype, 'startsWith')
    const hits = searchDeck(big, 'where are my calendars')
    const work = [split.mock.calls.length, stemmed.mock.calls.length, started.mock.calls.length]
    for (const spy of [split, stemmed, started]) spy.mockRestore()
    expect(hits).toHaveLength(500)
    expect(work[0]).toBe(1)
    expect(work[1]).toBeLessThan(60)
    // Each different word of the deck is looked at once, however often it is there.
    expect(work[2]).toBeLessThan(1100)
  })
  it('looks for twelve words at most', () => {
    const twelve = 'zebra ostrich giraffe buffalo cheetah gazelle hyena leopard meerkat pangolin warthog impala'
    expect(searchDeck(places, `${twelve.split(' ').slice(1).join(' ')} brokerage`)[0]?.claim).toBe('kept')
    expect(searchDeck(places, `${twelve} brokerage`)).toEqual([])
  })
  it('finds nothing for a word that no slide holds', () => expect(searchDeck(places, 'zebra')).toEqual([]))
})
