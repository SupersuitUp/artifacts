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
/** The most caption text on one page. A film after that is drawn without. */
const PAGE_MAX_BYTES = 1024 * 1024
/** How long a page waits for its caption files before it is drawn without them. */
const WAIT_MS = 1500
/** How long a text that was read is kept, and how long a file that failed is not asked for again. */
const KEEP_MS = 60 * 60_000
const FAILED_MS = 60_000
/** The most files kept at once: 20 MB, if each is as long as it may be. */
const KEPT_MOST = 100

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

/** Where this host keeps its files: the only places that captions are read from. */
export type CaptionsFrom = {
  siteUrl: string
  /** The address that the host's public files begin with (`ArtifactAssets.publicBase`). */
  assetBase?: string
  /** Each address signed for this view, and the private file it is: `<page id>/<stored name>`. */
  signed?: ReadonlyMap<string, string>
}

/** The file that a page names, and the name it is kept by; null for any address that is not the host's.
 *  Only a `.vtt` is asked for: a page that named itself would ask for itself, over and over. */
function fileAt(ref: string, { siteUrl, assetBase, signed }: CaptionsFrom): { url: string; key: string } | null {
  if (!/^(?:https?:|\/)/i.test(ref)) return null
  let url: URL, site: URL
  try { url = new URL(ref, siteUrl); site = new URL(siteUrl) } catch { return null }
  const isHere = url.origin === site.origin
  const isLocal = isHere && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (!/\.vtt$/i.test(url.pathname) || (url.protocol !== 'https:' && !isLocal)) return null
  const stored = signed?.get(ref)
  if (stored) return { url: ref, key: `private:${stored}` }
  const isAsset = !!assetBase && url.href.startsWith(assetBase.replace(/\/*$/, '/'))
  return isHere || isAsset ? { url: url.href, key: url.href } : null
}

/** The text of one caption file, or null when it is too long or no captions at all. */
async function textAt(url: string, signal: AbortSignal): Promise<string | null> {
  // The framework must not keep the response: it would read a copy of it whole, however long it is.
  const r = await fetch(url, { cache: 'no-store', redirect: 'error', signal })
  if (!r.ok || !r.body) return null
  const reader = r.body.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > CAPTIONS_MAX_BYTES) {
      // Not waited for: where there is a copy after all, this ends only when the copy does.
      void reader.cancel().catch(() => {})
      return null
    }
    parts.push(value)
  }
  const text = Buffer.concat(parts).toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  return /^WEBVTT(?:[ \t\n]|$)/.test(text) ? text : null
}
/** The same, or null once the wait is over, whether the request listens to its signal or not. */
async function textInTime(url: string): Promise<string | null> {
  const ending = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), WAIT_MS) })
  try {
    return await Promise.race([textAt(url, ending.signal), late])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    ending.abort()
  }
}

/** What this server has read, by the file and never by an address signed for one view. A stored name
 *  carries a hash of the file, so a new file has a new name. */
const kept = new Map<string, { until: number; text: Promise<string | null> }>()
function textOf({ url, key }: { url: string; key: string }): Promise<string | null> {
  const had = kept.get(key)
  if (had && had.until > Date.now()) return had.text
  const now = { until: Infinity, text: textInTime(url) }
  void now.text.then((text) => { now.until = Date.now() + (text === null ? FAILED_MS : KEEP_MS) })
  kept.delete(key)
  if (kept.size >= KEPT_MOST) kept.delete(kept.keys().next().value!)
  kept.set(key, now)
  return now.text
}

/** The text of a page's captions, by address, for `ArtifactMarkdown`; undefined on a page with none. A
 *  file that is not the host's, does not come, or is no caption file is left out, and its film is drawn
 *  without. */
export async function readCaptions(markdown: string, from: CaptionsFrom): Promise<Record<string, string> | undefined> {
  const refs = captionRefsOf(markdown)
  if (!refs.length) return undefined
  const texts = await Promise.all(refs.map((ref) => {
    const file = fileAt(ref, from)
    return file && textOf(file)
  }))
  const read: Record<string, string> = {}
  let room = PAGE_MAX_BYTES
  refs.forEach((ref, i) => {
    const text = texts[i]
    const size = text === null ? Infinity : Buffer.byteLength(text)
    if (text === null || size > room) return
    room -= size
    read[ref] = text
  })
  return read
}
