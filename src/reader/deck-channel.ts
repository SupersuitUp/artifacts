// How a deck and the presenter's notes hear each other: two windows of one browser, on one page's
// channel. Any page of the same host can listen to it, so a message says only a place in the deck and
// which deck it is about, and never what the presenter wrote. The same deck can be open in two tabs, so
// each gives itself a random name, a new one each time it is loaded.
export type DeckMessage =
  /** Asks every deck where it is. Each answers with `at`. */
  | { kind: 'hello' }
  /** Where a deck is: `<slide>`, or `<slide>/<claim>` while a claim is open. `moved`: it has just moved
   *  there. Else it only answers. */
  | { kind: 'at'; deck: string; at: string; moved: boolean }
  /** Moves that one deck a slide, or to a place. A claim that is open already closes. It answers with `at`. */
  | { kind: 'go'; deck: string; to: 'next' | 'back' | string }
  /** That deck closes, or is loaded again. */
  | { kind: 'bye'; deck: string }

export type DeckChannel = { say: (message: DeckMessage) => void; close: () => void }

/** Null in a browser that has no such channel. */
export function openDeckChannel(pageId: string, hear: (message: DeckMessage) => void): DeckChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  const channel = new BroadcastChannel(`artifact-deck:${pageId}`)
  channel.onmessage = ({ data }: { data: unknown }) => {
    const { kind, deck, at, to, moved } = Object(data) as Record<string, unknown>
    if (kind === 'hello') hear({ kind })
    if (typeof deck !== 'string' || !deck) return
    if (kind === 'at' && typeof at === 'string') hear({ kind, deck, at, moved: moved === true })
    else if (kind === 'go' && typeof to === 'string') hear({ kind, deck, to })
    else if (kind === 'bye') hear({ kind, deck })
  }
  return { say: (message) => channel.postMessage(message), close: () => channel.close() }
}
