// A film's captions: where a page names them, and their text. The file sits beside the film in the
// host's store, often a private one, and a browser refuses a track from another address than the page's.
// So the server reads the text, the page carries it, and film-captions.tsx makes the track from it. The
// text is a file somebody wrote: it is only ever handed on as text.
import type { Root } from 'mdast'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { defaultUrlTransform } from 'react-markdown'
import { unified } from 'unified'

/** An address that a page plays as a film. */
export const FILM_SRC = /\.mp4(?:[?#].*)?$/i
/** The longest caption file that a page carries. An hour of speech is about half of it. */
export const CAPTIONS_MAX_BYTES = 200 * 1024
/** How long a page waits for a caption file before it is drawn without it. */
const WAIT_MS = 4000

const PART = /(poster|captions):\s*(\S+)(?:\s+|$)/iy

/** An http(s) address or a path, checked as every image's on the page is. */
function safe(url: string | undefined): string | null {
  if (!url || (/^[a-z][a-z0-9+.-]*:/i.test(url) && !/^https?:/i.test(url))) return null
  return defaultUrlTransform(url) || null
}

/** What a film's image title says: `"poster: a.jpg captions: a.vtt"`, in either order, or one alone. A
 *  title with anything else in it says neither. */
export function filmTitleOf(title: string | null | undefined): { poster: string | null; captions: string | null } {
  const said: Record<string, string> = {}
  const text = title ?? ''
  for (let at = 0; at < text.length; at = PART.lastIndex) {
    PART.lastIndex = at
    const m = PART.exec(text)
    const name = m?.[1].toLowerCase()
    if (!m || !name || name in said) return { poster: null, captions: null }
    said[name] = m[2]
  }
  return { poster: safe(said.poster), captions: safe(said.captions) }
}

type Node = { type: string; url?: string; title?: string | null; children?: Node[] }

/** The address of each film's captions in a page, once each. */
export function captionRefsOf(markdown: string): string[] {
  if (!/captions:/i.test(markdown)) return []
  const found = new Set<string>()
  const visit = (n: Node) => {
    if (n.type === 'image' && n.url && FILM_SRC.test(n.url)) {
      const { captions } = filmTitleOf(n.title)
      if (captions) found.add(captions)
    }
    n.children?.forEach(visit)
  }
  visit(unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root as Node)
  return [...found]
}

/** The text of one caption file, or null when it is too long or no captions at all. */
async function textAt(url: string): Promise<string | null> {
  const r = await fetch(url, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(WAIT_MS) } as RequestInit)
  if (!r.ok || !r.body) return null
  const reader = r.body.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > CAPTIONS_MAX_BYTES) {
      await reader.cancel().catch(() => {})
      return null
    }
    parts.push(value)
  }
  const text = Buffer.concat(parts).toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  return /^WEBVTT(?:[ \t\n]|$)/.test(text) ? text : null
}

/** The text of a page's captions, by address, for `ArtifactMarkdown`; undefined on a page with none. A
 *  file that does not come, or is no caption file, is left out, and its film is drawn without. Only a
 *  `.vtt` is asked for: a page that named itself would ask for itself, over and over. */
export async function readCaptions(markdown: string, siteUrl: string): Promise<Record<string, string> | undefined> {
  const refs = captionRefsOf(markdown)
  if (!refs.length) return undefined
  const read = await Promise.all(refs.map(async (ref) => {
    if (!/^(?:https?:|\/)/i.test(ref) || !/^[^?#]*\.vtt(?:[?#]|$)/i.test(ref)) return null
    const text = await textAt(ref.startsWith('/') ? `${siteUrl}${ref}` : ref).catch(() => null)
    return text === null ? null : [ref, text] as const
  }))
  return Object.fromEntries(read.filter((r) => r !== null))
}
