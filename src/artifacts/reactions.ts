// Emoji reactions on a shared comment or reply.
//
// The rule mirrors @supersuit/cowitness's discussion rule (src/discussion.ts) so a reaction behaves
// the same here as in Cofounders' Discussion: six quick picks first, then any other single emoji;
// each person holds at most one mark per emoji on a comment, and tapping your own again takes it
// away. It is mirrored rather than imported because that package is a whole app module (Firestore
// store, Next.js routes, screens styled for its own theme, and a narrower `next` peer range); this
// public publishing package needs only these forty lines, and the shapes are kept identical.
//
// Marks are stored ON the comment's own value (`reactions: [{ by, emoji, at }]`), where `by` is the
// reactor's reader key. A reader key is a credential (an anonymous key can be replayed as a
// cookie), so readers are only ever shown `reactionCounts`: per emoji, how many, and whether one is
// theirs. Pure and browser-safe: the comment layer imports the picks and the one-emoji check.

export const REACTION_EMOJIS = ['❤️', '😂', '🥹', '😮', '🔥', '🙏'] as const

// One grapheme only: a flag pair, a keycap, or one pictograph with its skin tone, variation
// selector, tag letters and ZWJ-joined parts. Letters, words, spaces and two emoji are refused, and
// the length cap keeps a stored key small. Same expression as cowitness's isSingleEmoji.
const EMOJI_PART = String.raw`(?!\p{Regional_Indicator})(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})(?:️|[\u{1F3FB}-\u{1F3FF}]|[\u{E0020}-\u{E007F}])*`
const SINGLE_EMOJI = new RegExp(String.raw`^(?:\p{Regional_Indicator}{2}|[0-9#*]️?⃣|${EMOJI_PART}(?:‍${EMOJI_PART})*)$`, 'u')
export const EMOJI_MAX_LENGTH = 32
export function isSingleEmoji(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > EMOJI_MAX_LENGTH || !SINGLE_EMOJI.test(value)) return false
  const Seg = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter
  return !Seg || [...new Seg(undefined, { granularity: 'grapheme' }).segment(value)].length === 1
}

/** One person's mark on a comment. `by` is a reader key, never shown to a reader. */
export type ReactionMark = { by: string; emoji: string; at: string }
/** What a reader is shown for one emoji on one comment. */
export type ReactionCount = { emoji: string; count: number; mine: boolean }

/** Every mark one comment may carry, so a comment's stored value stays bounded. */
export const MAX_REACTIONS_PER_COMMENT = 500
/** Different emoji one person may hold on one comment. */
export const MAX_REACTIONS_PER_READER = 20

/** The refusals, in words a reader can act on. */
export const REACTION_NOT_EMOJI = 'A reaction is one emoji.'
export const REACTION_NO_COMMENT = 'That comment is not here any more.'
export const REACTION_FULL = 'This comment has all the reactions it can take.'

/** Cowitness's setEmojiReaction: one mark per person per emoji, added or taken away. */
export function setEmojiReaction<R extends { by: string; emoji: string }>(
  reactions: R[], proposed: R, value: boolean,
): { reactions: R[]; changed: boolean } {
  const same = (r: R) => r.by === proposed.by && r.emoji === proposed.emoji
  if (reactions.some(same) === value) return { reactions, changed: false }
  return { reactions: value ? [...reactions, proposed] : reactions.filter((r) => !same(r)), changed: true }
}

const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The marks a stored comment value carries. Tolerant of anything, since it reads stored JSON. */
export function marksOf(value: unknown): ReactionMark[] {
  const raw = isMap(value) ? value.reactions : undefined
  if (!Array.isArray(raw)) return []
  return raw.filter((m): m is ReactionMark => isMap(m) && typeof m.by === 'string' && typeof m.at === 'string' && isSingleEmoji(m.emoji))
    .map(({ by, emoji, at }) => ({ by, emoji, at }))
}

/** A copy of a comment value without its marks: what a reader's row carries as `value`. */
export function withoutReactions<T>(value: T): T {
  if (!isMap(value) || !('reactions' in value)) return value
  const { reactions: _drop, ...rest } = value
  return rest as T
}

/** Add or take away one mark on a stored comment value. `full` when adding would pass a cap. */
export function applyReaction(
  value: unknown, m: { by: string; emoji: string; on: boolean; at: string },
): { value: unknown; changed: boolean } | { full: true } {
  const marks = marksOf(value)
  const r = setEmojiReaction(marks, { by: m.by, emoji: m.emoji, at: m.at }, m.on)
  if (!r.changed) return { value, changed: false }
  if (m.on && (marks.length >= MAX_REACTIONS_PER_COMMENT || marks.filter((x) => x.by === m.by).length >= MAX_REACTIONS_PER_READER)) return { full: true }
  const base = isMap(value) ? withoutReactions(value) : {}
  return { value: r.reactions.length ? { ...base, reactions: r.reactions } : base, changed: true }
}

/** Per emoji: how many people, and whether `me` is one of them. The quick picks come first in their
 *  own order, then any other emoji in the order it first appeared, as cowitness draws them. */
export function reactionCounts(marks: ReactionMark[], me: string | null): ReactionCount[] {
  const quick = REACTION_EMOJIS as readonly string[]
  const extras = [...new Set(marks.map((m) => m.emoji))].filter((e) => !quick.includes(e))
  const out: ReactionCount[] = []
  for (const emoji of [...quick, ...extras]) {
    const people = new Set(marks.filter((m) => m.emoji === emoji).map((m) => m.by))
    if (people.size) out.push({ emoji, count: people.size, mine: !!me && people.has(me) })
  }
  return out
}

/** The state POST's check on a reaction's value: `{ emoji, on }`. */
export function checkReaction(v: unknown): { ok: true; emoji: string; on: boolean } | { ok: false; error: string } {
  if (!isMap(v) || Object.keys(v).some((k) => k !== 'emoji' && k !== 'on')) return { ok: false, error: REACTION_NOT_EMOJI }
  if (!isSingleEmoji(v.emoji)) return { ok: false, error: REACTION_NOT_EMOJI }
  if (typeof v.on !== 'boolean') return { ok: false, error: 'Say whether to add the reaction or take it away.' }
  return { ok: true, emoji: v.emoji, on: v.on }
}
