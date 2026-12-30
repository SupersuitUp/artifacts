// The `chat` block: a few typed lines, drawn as speech bubbles.
//
//   ```chat
//   me: Send Ana the proposal.
//   them: Drafted. Send it like this?
//   ```
//
// `me` is the person, on the right; `them` (or `pluma`) is the other side. Pure and server-safe.
export const CHAT_LANG = 'chat'
export type ChatLine = { me: boolean; text: string }

const MAX_LINES = 8
const MAX_CHARS = 400
const ROW = /^(me|them|pluma)\s*:\s*(\S.*)$/i

/** Parses a chat fence's body. `line` is the line the fence opens on in the file, so every error names
 *  the line the author sees in their editor. */
export function parseChatFence(value: string, line: number): { ok: true; lines: ChatLine[] } | { ok: false; error: string } {
  const lines: ChatLine[] = []
  const rows = value.split('\n')
  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i].trim()
    // A hidden comment taken out of the block leaves an empty line.
    if (!raw) continue
    const at = line + 1 + i
    const m = ROW.exec(raw)
    if (!m) return { ok: false, error: `line ${at}: a chat line is "me: words" or "them: words"` }
    if ([...m[2]].length > MAX_CHARS) return { ok: false, error: `line ${at}: a chat line is at most ${MAX_CHARS} characters` }
    if (lines.length === MAX_LINES) return { ok: false, error: `line ${at}: a chat block takes at most ${MAX_LINES} lines` }
    lines.push({ me: m[1].toLowerCase() === 'me', text: m[2] })
  }
  return lines.length ? { ok: true, lines } : { ok: false, error: `line ${line}: a chat block needs at least one line, like "me: words"` }
}
