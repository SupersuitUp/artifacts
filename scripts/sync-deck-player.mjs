#!/usr/bin/env node
// The deck player is one file, held in Supersuit's deck skill (shell/deck.js) and here, as a string
// in src/reader/deck-js.ts. This writes the second from the first, so nobody edits it by hand.
//
//   node scripts/sync-deck-player.mjs <path to deck.js>            write src/reader/deck-js.ts
//   node scripts/sync-deck-player.mjs <path to deck.js> --check    write nothing; exit 1 if they differ
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const files = args.filter((a) => a !== '--check')
if (files.length !== 1 || files[0].startsWith('-')) {
  console.error('usage: node scripts/sync-deck-player.mjs <path to deck.js> [--check]')
  process.exit(2)
}

let player
try {
  player = readFileSync(files[0], 'utf8')
} catch (e) {
  console.error(`cannot read the player at ${files[0]} (${e.code})`)
  process.exit(2)
}
const sha = createHash('sha256').update(player).digest('hex')
const out = fileURLToPath(new URL('../src/reader/deck-js.ts', import.meta.url))
const text = [
  '// Written by scripts/sync-deck-player.mjs from the deck player. Do not edit by hand.',
  `export const DECK_JS_SHA = '${sha}'`,
  `export const DECK_JS = ${JSON.stringify(player)}`,
  '',
].join('\n')

if (args.includes('--check')) {
  if (existsSync(out) && readFileSync(out, 'utf8') === text) process.exit(0)
  console.error('src/reader/deck-js.ts differs from that player. Run this again without --check.')
  process.exit(1)
}
writeFileSync(out, text)
console.log(`wrote src/reader/deck-js.ts (${sha})`)
