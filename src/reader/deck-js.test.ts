import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { DECK_JS, DECK_JS_SHA } from './deck-js'

// The same line is pinned beside the player in Supersuit's deck skill.
const PLAYER_SHA = '4967464b962d4016ac0e8f9d69b2eba78840b1a430a8f07131b219f3e8331809'
const CHANGED = "the deck player changed: change it in Supersuit's deck skill too, then run scripts/sync-deck-player.mjs and update this line in both"

describe('the shared deck player', () => {
  it('carries the sha256 of the words it holds', () => {
    expect(createHash('sha256').update(DECK_JS).digest('hex')).toBe(DECK_JS_SHA)
  })

  it('is the copy the deck skill holds', () => {
    expect(DECK_JS_SHA, CHANGED).toBe(PLAYER_SHA)
  })
})
