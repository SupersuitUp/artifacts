// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { trackSections, trackSlides, narrationEvent } from './page-analytics.js'
import { announcePlace, PLACE_ASK } from './page-bridge.js'

function page(tops: Record<string, number>) {
  document.body.innerHTML = Object.keys(tops).map((id) => `<h2 id="${id}">Heading ${id}</h2>`).join('')
  for (const [id, top] of Object.entries(tops)) {
    document.getElementById(id)!.getBoundingClientRect = () => ({ top } as DOMRect)
  }
}

describe('trackSections', () => {
  it('reports the section left, with its visible seconds, by the rail\'s rule', () => {
    page({ one: 0, two: 900 })
    const events: [string, Record<string, unknown>?][] = []
    let t = 0
    const s = trackSections(['one', 'two'], (e, p) => events.push([e, p]), document, () => t)
    s.check()
    t = 12_000
    document.getElementById('two')!.getBoundingClientRect = () => ({ top: 100 } as DOMRect)
    s.check()
    expect(events).toEqual([['section_viewed', { section_index: 1, seconds: 12 }]])
    t = 13_000
    s.stop() // under the minimum: passed over, not read
    expect(events).toHaveLength(1)
  })
  it('names the section by its heading only on a public page; any other kind sends its place alone (issue #6)', () => {
    for (const named of [true, false]) {
      page({ one: 0, two: 900 })
      const events: [string, Record<string, unknown>?][] = []
      let t = 0
      const s = trackSections(['one', 'two'], (e, p) => events.push([e, p]), document, () => t, named)
      s.check()
      document.getElementById('two')!.getBoundingClientRect = () => ({ top: 100 } as DOMRect)
      document.getElementById('one')!.getBoundingClientRect = () => ({ top: -900 } as DOMRect)
      t = 5_000
      s.check()
      t = 9_000
      s.stop()
      expect(events).toEqual(named
        ? [['section_viewed', { section_id: 'one', heading: 'Heading one', section_index: 1, seconds: 5 }], ['section_viewed', { section_id: 'two', heading: 'Heading two', section_index: 2, seconds: 4 }]]
        : [['section_viewed', { section_index: 1, seconds: 5 }], ['section_viewed', { section_index: 2, seconds: 4 }]])
      expect(JSON.stringify(named ? [] : events)).not.toMatch(/Heading|"one"|"two"/)
    }
  })
})

describe('trackSlides', () => {
  const run = (named: boolean) => {
    document.body.innerHTML = '<div data-deck="a"><div id="stage"><section class="s" id="cover"><h1>The plan</h1></section><section class="s" id="why"><h2>Why us</h2><p>Words nobody asked for</p></section></div></div>'
    const events: [string, Record<string, unknown>?][] = []
    let t = 0
    const s = trackSlides((e, p) => events.push([e, p]), document, () => t, named)
    return { events, s, to: (at: string, slide: number, ms: number) => { t += ms; announcePlace({ at, slide, of: 2, how: 'move' }) }, wait: (ms: number) => { t += ms } }
  }
  it('has each slide as a section, timed by where the deck says the reader is, a claim with its slide', () => {
    const { events, s, to, wait } = run(true)
    to('cover', 1, 0)
    to('why', 2, 6_000)
    to('why/learns', 2, 3_000)
    to('why', 2, 4_000)
    to('cover', 1, 1_000)
    to('why', 2, 1_000)
    wait(5_000)
    s.stop()
    expect(events).toEqual([
      ['section_viewed', { section_id: 'cover', heading: 'The plan', section_index: 1, seconds: 6 }], ['section_viewed', { section_id: 'why', heading: 'Why us', section_index: 2, seconds: 8 }],
      ['section_viewed', { section_id: 'why', heading: 'Why us', section_index: 2, seconds: 5 }],
    ])
    to('cover', 1, 9_000)
    to('why', 2, 9_000)
    expect(events).toHaveLength(3)
  })
  it('names a slide by its heading whatever its size', () => {
    const { events, s, to, wait } = run(true)
    document.querySelector('#why')!.innerHTML = '<h3>Why so small</h3><p>Words</p>'
    to('why', 2, 0)
    wait(5_000)
    s.stop()
    expect(events).toMatchObject([['section_viewed', { heading: 'Why so small' }]])
  })
  it('names no slide where a page names no section', () => {
    const { events, s, to, wait } = run(false)
    to('why', 2, 0)
    wait(5_000)
    s.stop()
    expect(events).toEqual([['section_viewed', { section_index: 2, seconds: 5 }]])
  })
  it('hears where the deck is when it started first', () => {
    const answer = (e: Event) => Object.assign((e as CustomEvent).detail, { at: 'why', slide: 2, of: 2, how: 'link' })
    document.addEventListener(PLACE_ASK, answer)
    const { events, s, wait } = run(true)
    document.removeEventListener(PLACE_ASK, answer)
    wait(4_000)
    s.stop()
    expect(events).toMatchObject([['section_viewed', { section_id: 'why', seconds: 4 }]])
  })
})

describe('narrationEvent', () => {
  it('names play, pause and complete, and drops the pause that precedes ended', () => {
    expect(narrationEvent('play', { currentTime: 0.4, duration: 61.2 })).toEqual(['narration_play', { position_seconds: 0, duration_seconds: 61 }])
    expect(narrationEvent('pause', { currentTime: 30.6, duration: 61.2 })![0]).toBe('narration_pause')
    expect(narrationEvent('pause', { currentTime: 61.2, duration: 61.2, ended: true })).toBeNull()
    expect(narrationEvent('ended', { currentTime: 61.2, duration: NaN })).toEqual(['narration_complete', { position_seconds: 61, duration_seconds: null }])
  })
})
