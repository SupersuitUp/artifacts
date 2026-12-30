// A deck's readers for its owner: who read it by slide and by claim, then each person. A page's owner panel loads
// this file when an owner opens the numbers of a deck, and no other page asks for it.
import type { ReactNode } from 'react'
import type { Send } from '../analytics/index.js'
import type { DeckNumbers } from '../artifacts/deck-summary.js'
import { DeckReaders, DeckStrip, timeWords } from './deck-readers.js'
import type { ArtifactsTileTheme } from './index.js'
import { card, SendCard, type Ctx, type OnDeck } from './send-card.js'

/** What a deck with these slides adds to a reader's card. */
export const onDeck = (slides: DeckNumbers['slides']): OnDeck => ({
  strip: (s, t) => (s.deck ? <DeckStrip read={s.deck} slides={slides} t={t} shared={s.group ? { devices: s.devices, seconds: s.activeSeconds } : undefined} /> : null),
  time: timeWords,
})

/** A deck's readers: the whole answer by slide and by claim, then a line for each person. `actions` go under a
 *  person's line (the owner panel's buttons). */
export function DeckReaderList({ deck, sends, theme, level, actions, face }: { deck: DeckNumbers; sends: Send[]; theme: ArtifactsTileTheme; level: 'h2' | 'h3'; actions?: (s: Send) => ReactNode; face?: (name: string) => ReactNode }) {
  const c: Ctx = { t: theme, base: '', face }
  return (
    <DeckReaders deck={deck} sends={sends} t={theme} look={card(theme)} level={level}
      person={(s) => <SendCard key={s.rid} row c={c} s={s} title={s.label} onDeck={onDeck(deck.slides)} attr={{ 'data-reader': s.label }}>{actions?.(s)}</SendCard>} />
  )
}
