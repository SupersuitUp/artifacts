// How a deck and the presenter's notes hear each other: two windows of one browser, on one page's
// channel. Any page of the same host can listen to it, so a message says only a place in the deck, and
// never what the presenter wrote.
export type DeckMessage =
  /** Asks the deck where it is. The deck answers with `at`. */
  | { kind: 'hello' }
  /** Where the deck is: `<slide>`, or `<slide>/<claim>` while a claim is open. */
  | { kind: 'at'; at: string }
  /** Moves the deck one slide, or to a place. A claim that is open already closes. The deck answers with `at`. */
  | { kind: 'go'; to: 'next' | 'back' | string }

export type DeckChannel = { say: (message: DeckMessage) => void; close: () => void }

/** Null in a browser that has no such channel. */
export function openDeckChannel(pageId: string, hear: (message: DeckMessage) => void): DeckChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  const channel = new BroadcastChannel(`artifact-deck:${pageId}`)
  channel.onmessage = ({ data }: { data: unknown }) => {
    const { kind, at, to } = Object(data) as Record<string, unknown>
    if (kind === 'hello') hear({ kind })
    else if (kind === 'at' && typeof at === 'string') hear({ kind, at })
    else if (kind === 'go' && typeof to === 'string') hear({ kind, to })
  }
  return { say: (message) => channel.postMessage(message), close: () => channel.close() }
}
