// SupersuitUp/artifacts#28: on a `links: per-reader` page with a `sync:` checklist, the state answer carries the reader's own
// ticks as `mine` and no `shared` list, and every poll cleared the box the reader had just ticked.
import { describe, expect, it } from 'vitest'
import { latestSharedDone } from './checklist-sync.js'

const body = (slot: unknown) => ({ slots: { checklist: slot } })

describe('latestSharedDone', () => {
  it('reads the reader\'s own ticks when the answer has no shared list', () => {
    expect(latestSharedDone(body({ shape: 'one', visibility: 'private', mine: { done: ['a', 'b'] } }))).toEqual(['a', 'b'])
  })
  it('is empty for a reader through their own link who has ticked nothing', () => {
    expect(latestSharedDone(body({ shape: 'one', visibility: 'private' }))).toEqual([])
    expect(latestSharedDone(body({ shape: 'one', visibility: 'private', mine: null }))).toEqual([])
  })
  it('takes the newest shared entry when there is a shared list, never the reader\'s own', () => {
    expect(latestSharedDone(body({ mine: { done: ['old'] }, shared: [{ value: { done: ['x'] }, at: '2026-01-02' }, { value: { done: ['y'] }, at: '2026-01-01' }] }))).toEqual(['x'])
  })
  it('an empty shared list is an empty set', () => {
    expect(latestSharedDone(body({ mine: { done: ['old'] }, shared: [] }))).toEqual([])
  })
})
