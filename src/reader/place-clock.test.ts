import { beforeEach, describe, expect, it } from 'vitest'
import { placeClock, type Report } from './place-clock.js'

let t = 0
const now = () => t
const pass = (seconds: number) => { t += seconds * 1000 }
const clock = (start = 'what') => placeClock({ start, now })
/** Every report that is waiting, as one. */
const all = (c: { take: () => Report | null }) => {
  const sum = { seconds: 0, places: {} as Record<string, number>, live: {} as Record<string, number> }
  for (let r = c.take(); r; r = c.take()) {
    sum.seconds += r.seconds
    for (const k of ['places', 'live'] as const) for (const [p, n] of Object.entries(r[k])) sum[k][p] = (sum[k][p] ?? 0) + n
  }
  return sum
}
beforeEach(() => { t = 1_000_000 })

describe('placeClock', () => {
  it('gives each slide and each claim its own seconds', () => {
    const c = clock()
    pass(9)
    c.open('what/knows', 'tap')
    pass(6)
    c.move('what')
    expect(c.take()).toEqual({ seconds: 15, places: { what: 9, 'what/knows': 6 }, live: {}, opened: [{ place: 'what/knows', how: 'tap' }], at: 'what' })
  })
  it('lists a slide that was passed in under a second, with 0', () => {
    const c = clock()
    pass(2)
    c.move('sees'); pass(0.3); c.move('end'); pass(3)
    expect(c.take()).toMatchObject({ places: { what: 2, sees: 0, end: 3 }, seconds: 5, at: 'end' })
  })
  it('stops after a minute with no touch, and starts again on one', () => {
    const c = clock()
    pass(600)
    expect(all(c).places).toEqual({ what: 60 })
    pass(100)
    c.touch()
    pass(5)
    expect(all(c)).toMatchObject({ seconds: 5, places: { what: 5 } })
  })
  it('takes a move and an opening as a touch', () => {
    const c = clock()
    pass(50); c.move('sees'); pass(50); c.open('sees/how', 'key'); pass(50)
    expect(all(c).seconds).toBe(150)
  })
  it('goes on while a film plays, and for a minute after it ends', () => {
    const c = clock()
    pass(30); c.film(true); pass(300); c.film(false); pass(200)
    expect(all(c).seconds).toBe(390)
  })
  it('stops while the page is hidden, a film too, and waits a whole minute again once it is seen', () => {
    const c = clock()
    c.film(true)
    pass(10); c.hide(); pass(500)
    c.film(false)
    c.show(); pass(100)
    expect(all(c).seconds).toBe(70)
  })
  it('keeps the time with a live web page apart, under the same claim', () => {
    const c = clock()
    pass(2); c.open('what/numbers', 'tap'); pass(1); c.page(true); pass(7); c.page(false); pass(2)
    expect(c.take()).toMatchObject({ seconds: 12, places: { what: 2, 'what/numbers': 3 }, live: { 'what/numbers': 7 } })
  })
  it('gives a report once, and then none', () => {
    const c = clock()
    pass(3)
    expect(c.take()).not.toBeNull()
    expect(c.take()).toBeNull()
    pass(0.4)
    expect(c.take()).toBeNull()
  })
  it('adds two halves of a second across two reports to one', () => {
    const c = clock()
    pass(0.5)
    expect(c.take()).toMatchObject({ seconds: 0, places: { what: 0 } })
    pass(0.5)
    expect(c.take()).toMatchObject({ seconds: 1, places: { what: 1 } })
    expect(c.take()).toBeNull()
  })
  it('says where the reader is, and what was opened, once each', () => {
    const c = clock()
    c.open('what/knows', 'link'); c.move('what'); c.open('what/knows', 'search')
    expect(c.take()).toMatchObject({ opened: [{ place: 'what/knows', how: 'link' }, { place: 'what/knows', how: 'search' }], at: 'what/knows' })
    pass(1)
    expect(c.take()!.opened).toEqual([])
  })
  it('never says more in one report than the host takes, and keeps the rest for the next', () => {
    const c = clock('s0')
    c.film(true)
    pass(50)
    for (let i = 1; i <= 130; i++) { c.move(`s${i}`); c.open(`s${i}/x`, 'tap') }
    const got: Report[] = []
    for (let r = c.take(); r; r = c.take()) got.push(r)
    for (const r of got) {
      expect(r.seconds).toBeLessThanOrEqual(20)
      expect(Object.keys(r.places).length).toBeLessThanOrEqual(60)
      expect(r.opened.length).toBeLessThanOrEqual(20)
      for (const n of Object.values(r.places)) expect(n).toBeLessThanOrEqual(20)
    }
    expect(got.reduce((n, r) => n + r.seconds, 0)).toBe(50)
    expect(got.reduce((n, r) => n + (r.places.s0 ?? 0), 0)).toBe(50)
    expect(got.flatMap((r) => r.opened)).toHaveLength(130)
    expect(new Set(got.flatMap((r) => Object.keys(r.places))).size).toBe(261)
  })
  it('is not turned back by a computer whose time is set back', () => {
    const c = clock()
    pass(5); c.touch(); pass(-100); c.touch(); pass(4)
    expect(all(c).seconds).toBe(9)
  })
})
