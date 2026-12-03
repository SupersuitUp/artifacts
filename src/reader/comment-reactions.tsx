'use client'
// The reaction row under every shared comment and reply. It mirrors @supersuit/cowitness's
// EmojiReactions and EmojiFreePick (client/discussion-controls.tsx), as Cofounders' Discussion draws
// them under each message: the reactions already given, each emoji with its count, then a React
// button that opens the six quick picks (with any emoji already used here after them) and a + that
// takes any other emoji from the phone's own keyboard. Tapping your own reaction takes it away.
// Every button is at least 44 px square.
//
// Mirrored rather than imported: cowitness styles its controls with its own theme constants, and
// this package draws with the page's theme variables (--a-line, the accent), so the comment layer
// matches the page it sits on. The server shows counts, never who reacted, so this takes counts.
import { useState, type CSSProperties } from 'react'
import { REACTION_EMOJIS, isSingleEmoji, type ReactionCount } from '../artifacts/reactions.js'
import { NO_ZOOM_FONT } from './no-zoom.js'

const TAP: CSSProperties = { minHeight: 44, minWidth: 44 }
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`

/** The last grapheme typed into the free pick, so a keyboard that inserts beside earlier text still works. */
function lastGrapheme(text: string): string {
  const Seg = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter
  if (!Seg) return text.trim()
  const parts = [...new Seg(undefined, { granularity: 'grapheme' }).segment(text.trim())]
  return parts.length ? parts[parts.length - 1].segment : ''
}

/** A + that becomes a field for the phone's own emoji keyboard and hands back exactly one emoji. */
function FreePick({ onPick, busy, accent }: { onPick: (emoji: string) => void; busy: boolean; accent: string }) {
  const [picking, setPicking] = useState(false)
  const [draft, setDraft] = useState('')
  const close = () => { setPicking(false); setDraft('') }
  if (!picking) return (
    <button type="button" data-reaction-any disabled={busy} aria-label="Add any emoji" title="Any emoji" onClick={() => setPicking(true)}
      className="rounded-full border border-[color:var(--a-line)] px-3 text-xl leading-none disabled:opacity-40" style={TAP}>+</button>
  )
  return (
    <input autoFocus type="text" data-reaction-any-field value={draft} disabled={busy} aria-label="Pick any emoji" placeholder="Any emoji"
      enterKeyHint="done" autoComplete="off" autoCorrect="off" spellCheck={false}
      onChange={(e) => {
        const emoji = lastGrapheme(e.target.value)
        if (!isSingleEmoji(emoji)) { setDraft(e.target.value); return }
        close(); onPick(emoji)
      }}
      onBlur={close} onKeyDown={(e) => { if (e.key === 'Escape') close() }}
      className="rounded-full border bg-transparent px-3 text-xl"
      style={{ ...NO_ZOOM_FONT, ...TAP, borderColor: accent, width: 120, fontSize: 20 }} />
  )
}

/** One comment's reactions. `onToggle` is absent where this reader may not react: the counts still show. */
export function CommentReactions({ reactions, accent, onToggle }: {
  reactions: ReactionCount[]; accent: string
  onToggle?: (emoji: string, on: boolean) => Promise<string | null>
}) {
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const toggle = async (emoji: string, on: boolean) => {
    if (!onToggle || busy) return
    setBusy(true)
    const e = await onToggle(emoji, on)
    setBusy(false)
    setError(e)
    if (!e) setPicking(false)
  }
  const byEmoji = new Map(reactions.map((r) => [r.emoji, r]))
  const quick = REACTION_EMOJIS as readonly string[]
  // Picking: the six quick picks, then any other emoji already used here. Otherwise only those given.
  const shown = picking ? [...quick, ...reactions.map((r) => r.emoji).filter((e) => !quick.includes(e))] : reactions.map((r) => r.emoji)
  if (!shown.length && !onToggle) return null
  return (
    <div data-comment-reactions className="mt-1">
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label={picking ? 'Choose a reaction' : 'Reactions'}>
        {shown.map((emoji) => {
          const r = byEmoji.get(emoji)
          const mine = !!r?.mine
          return (
            <button key={emoji} type="button" data-reaction={emoji} disabled={!onToggle || busy} aria-pressed={mine}
              aria-label={onToggle ? `${mine ? 'Remove' : 'Add'} ${emoji}${r ? `, ${people(r.count)}` : ''}` : `${emoji}, ${people(r?.count ?? 0)}`}
              title={r ? people(r.count) : undefined} onClick={() => void toggle(emoji, !mine)}
              className="rounded-full border px-3 text-xl leading-none disabled:cursor-default"
              style={{ ...TAP, borderColor: mine ? accent : 'var(--a-line, rgba(127,127,127,.35))', ...(mine ? { background: `color-mix(in srgb, ${accent} 14%, transparent)` } : {}) }}>
              {emoji}{r ? <span className="ml-1 text-sm">{r.count}</span> : null}
            </button>
          )
        })}
        {onToggle && picking ? <FreePick busy={busy} accent={accent} onPick={(emoji) => { if (!byEmoji.get(emoji)?.mine) void toggle(emoji, true); else setPicking(false) }} /> : null}
        {onToggle ? (
          <button type="button" data-react-open={picking ? undefined : ''} data-react-done={picking ? '' : undefined} onClick={() => setPicking(!picking)}
            aria-expanded={picking} className="px-2 text-xs underline opacity-80" style={TAP}>{picking ? 'Done' : 'React'}</button>
        ) : null}
      </div>
      {error ? <p role="alert" className="m-0 mt-1 text-xs text-amber-500">{error}</p> : null}
    </div>
  )
}
