import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DECK_JS, DECK_JS_SHA } from './deck-js'

// The same line is pinned beside the player in Supersuit's deck skill.
const PLAYER_SHA = 'c7417b8f01e03a14322c0c45009ed5d96932aacebb13ab53c7bdc8f2b41b4816'
const CHANGED = "the deck player changed: change it in Supersuit's deck skill too, then run scripts/sync-deck-player.mjs and update this line in both"

describe('the shared deck player', () => {
  it('carries the sha256 of the words it holds', () => {
    expect(createHash('sha256').update(DECK_JS).digest('hex')).toBe(DECK_JS_SHA)
  })

  it('is the copy the deck skill holds', () => {
    expect(DECK_JS_SHA, CHANGED).toBe(PLAYER_SHA)
  })
})

describe('the script that copies the player', () => {
  it('says a wrong path in one line and exits 2, so 1 keeps meaning they differ', () => {
    const script = resolve(__dirname, '../../scripts/sync-deck-player.mjs')
    const run = spawnSync('node', [script, resolve(__dirname, 'no-such-player.js'), '--check'], { encoding: 'utf8' })
    expect(run.status).toBe(2)
    expect(run.stderr.trim().split('\n')).toHaveLength(1)
  })
})
