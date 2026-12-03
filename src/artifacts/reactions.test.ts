// Reactions on a comment: the six quick picks, the one-emoji rule, the toggle, the caps, and the
// counts a reader is shown (never who reacted, by key).
import { describe, it, expect } from 'vitest'
import {
  REACTION_EMOJIS, isSingleEmoji, setEmojiReaction, applyReaction, marksOf, reactionCounts, withoutReactions,
  MAX_REACTIONS_PER_COMMENT, MAX_REACTIONS_PER_READER, EMOJI_MAX_LENGTH,
} from './reactions.js'

const at = '2026-12-03T00:00:00.000Z'

describe('the reaction rule', () => {
  it('offers the same six quick picks, in the same order, as Cofounders\' Discussion', () => {
    expect([...REACTION_EMOJIS]).toEqual(['❤️', '😂', '🥹', '😮', '🔥', '🙏'])
  })

  it('takes any one emoji: a pictograph, a skin tone, a family, a flag, a keycap', () => {
    for (const e of ['❤️', '👍', '👍🏽', '👨‍👩‍👧', '🇺🇸', '1️⃣', '🏳️‍🌈']) expect(isSingleEmoji(e), e).toBe(true)
  })

  it('refuses words, two emoji, blanks, and anything that is not a string', () => {
    for (const e of ['', ' ', 'a', 'hi', 'lol', '❤️❤️', '❤️ ', '👍x', '<b>', 'x'.repeat(EMOJI_MAX_LENGTH + 1), null, 3, {}, ['❤️']])
      expect(isSingleEmoji(e), JSON.stringify(e)).toBe(false)
  })

  it('a toggle on adds one mark per person per emoji; on twice is still one; off removes only theirs', () => {
    let marks = setEmojiReaction([], { by: 'u:a', emoji: '❤️', at }, true).reactions
    expect(setEmojiReaction(marks, { by: 'u:a', emoji: '❤️', at }, true).changed).toBe(false)
    marks = setEmojiReaction(marks, { by: 'u:b', emoji: '❤️', at }, true).reactions
    marks = setEmojiReaction(marks, { by: 'u:a', emoji: '🔥', at }, true).reactions
    expect(marks).toHaveLength(3)
    marks = setEmojiReaction(marks, { by: 'u:a', emoji: '❤️', at }, false).reactions
    expect(marks.map((m) => `${m.by} ${m.emoji}`)).toEqual(['u:b ❤️', 'u:a 🔥'])
  })
})

describe('applyReaction on a stored comment', () => {
  const comment = { anchor: { kind: 'text', quote: 'q', prefix: '', suffix: '' }, body: 'Hi', version: 1 }

  it('adds the mark to the comment\'s own value and keeps everything else', () => {
    const r = applyReaction(comment, { by: 'u:a', emoji: '🙏', on: true, at })
    if ('full' in r) throw new Error('unexpected')
    expect(r.changed).toBe(true)
    expect(r.value).toEqual({ ...comment, reactions: [{ by: 'u:a', emoji: '🙏', at }] })
  })

  it('removing the last mark leaves no empty list behind', () => {
    const r = applyReaction({ ...comment, reactions: [{ by: 'u:a', emoji: '🙏', at }] }, { by: 'u:a', emoji: '🙏', on: false, at })
    if ('full' in r) throw new Error('unexpected')
    expect(r.value).toEqual(comment)
  })

  it('a comment takes at most MAX_REACTIONS_PER_COMMENT, and a person at most MAX_REACTIONS_PER_READER on one comment', () => {
    const many = Array.from({ length: MAX_REACTIONS_PER_COMMENT }, (_, i) => ({ by: `u:${i}`, emoji: '❤️', at }))
    expect(applyReaction({ ...comment, reactions: many }, { by: 'u:new', emoji: '❤️', on: true, at })).toEqual({ full: true })
    // Taking one away is always allowed.
    expect('full' in applyReaction({ ...comment, reactions: many }, { by: 'u:0', emoji: '❤️', on: false, at })).toBe(false)
    const mine = ['😀', '😁', '😂', '🤣', '😃', '😄', '😅', '😆', '😉', '😊', '😋', '😎', '😍', '😘', '🥰', '😗', '😙', '🥲', '😚', '🙂'].slice(0, MAX_REACTIONS_PER_READER)
      .map((emoji) => ({ by: 'u:a', emoji, at }))
    expect(applyReaction({ ...comment, reactions: mine }, { by: 'u:a', emoji: '🤗', on: true, at })).toEqual({ full: true })
  })
})

describe('what a reader is shown', () => {
  const marks = [
    { by: 'u:b', emoji: '🦄', at }, { by: 'u:a', emoji: '❤️', at }, { by: 'a:XYZ', emoji: '❤️', at }, { by: 'u:a', emoji: '🔥', at },
  ]
  it('counts per emoji, quick picks first in their order, then others as they first appeared, with mine marked', () => {
    expect(reactionCounts(marks, 'u:a')).toEqual([
      { emoji: '❤️', count: 2, mine: true }, { emoji: '🔥', count: 1, mine: true }, { emoji: '🦄', count: 1, mine: false },
    ])
    expect(reactionCounts(marks, null).every((c) => !c.mine)).toBe(true)
  })

  it('marksOf reads stored JSON tolerantly, dropping anything that is not a mark of one emoji', () => {
    expect(marksOf({ reactions: [{ by: 'u:a', emoji: '❤️', at }, { by: 'u:a', emoji: 'hi', at }, 'junk', { emoji: '🔥' }] })).toEqual([{ by: 'u:a', emoji: '❤️', at }])
    expect(marksOf(null)).toEqual([])
    expect(marksOf({ reactions: 'no' })).toEqual([])
  })

  it('withoutReactions strips the marks (and with them every reader key) from a value it copies', () => {
    const v = { body: 'Hi', reactions: marks }
    expect(withoutReactions(v)).toEqual({ body: 'Hi' })
    expect(v.reactions).toBe(marks)
  })
})
