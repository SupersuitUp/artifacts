// Markdown to the house look, for /a/<id>. Server-safe: no hooks, no client
// directive. Raw HTML is escaped by react-markdown's default; never add
// rehype-raw here, this renders strangers' links on a public route.
// Three extensions past GFM, all small on purpose:
//   ```links   one "url | note" per line, rendered as link cards
//   ```checklist   items a reader ticks, kept in their browser (widgets/checklist.tsx)
//   > [!note] / > [!warning]   a callout instead of a blockquote
//   ```transcript   right under an audio line: a voice note whose words light up as spoken (voice-note.ts)
// A checklist's item text and descriptions are markdown drawn by the same safe renderer: raw
// HTML escaped, links only where a reader can follow them, no images.
// A change to the markup this draws for every page changes the golden page in
// src/routes/unchanged-default.test.tsx: rewrite it on purpose with WRITE_GOLDEN=1 (issue #11).
import { FRAME_WORDS, frameWords } from './frame-words.js'
import { Children, cloneElement, isValidElement, type ComponentType, type ReactElement, type ReactNode } from 'react'
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified, type Pluggable, type PluggableList } from 'unified'
import type { Root, RootContent } from 'mdast'
import type { FigureProps, SectionOutline, SectionProps } from '../brand/pack.js'
import { blocksOf, checklistSyncs, checklistsOf, hasNotesWidget, headingsOf, type Heading } from './widgets.js'
import type { ChecklistBlock } from './checklist.js'
import { HeadingNotes, NoteToggle, NotesEarlier, NotesProvider } from '../widgets/notes.js'
import { Checklist } from '../widgets/checklist.js'
import { AskFence, type AskCtx } from '../widgets/ask-card.js'
import { embedSrc, isEmbedKind, parseEmbedFence, type EmbedKind } from './simulator.js'
import { readerMarkdown, WIDGET_FENCES } from './hidden-comments.js'
import { placesOf, remarkNames, RESERVED_NAMES, type Place } from './deck.js'
import { CLAIM_CSS, CLAIM_PAGES, remarkClaims } from './claims-remark.js'
import { remarkSlides } from './slides-remark.js'
import { deckComponents, type DeckPage } from './deck-view.js'
import { CHAT_LANG, parseChatFence, type ChatLine } from './chat-block.js'
import { PAGE_LANG, parsePageFence, WEB_PAGE_CSS, type PageBlock } from './page-block.js'
import { EmbedFrame } from './embed-frame.js'
import { FILM_SRC, filmTitleOf } from './captions.js'
import { FilmCaptions } from '../reader/film-captions.js'
import { VideoAutoplay } from '../reader/video-autoplay.js'
import { CodeCopy } from '../reader/code-copy.js'
import { WebPage } from '../reader/web-page.js'
import { MediaViewer } from '../reader/media-viewer.js'
import { DefinitionLayer } from '../reader/definition-layer.js'
import { remarkDefinitions, type Definition } from './definitions.js'
import { remarkLetterBreaks } from './letter-breaks.js'
import { AUDIO_SRC, remarkVoiceNotes, TRANSCRIPT_LANG, type VoiceNoteBlock } from './voice-note.js'
import { VoiceNote } from '../widgets/voice-note.js'
import { CTA_ID, CTA_TITLE } from './goal.js'

// Every colour is a theme variable (brand/theme.ts), so a page follows its light, dark or system mode.
const GOLD = 'var(--a-accent)'

function hostOf(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object' && 'props' in node) {
    return textOf((node as { props: { children?: ReactNode } }).props.children)
  }
  return ''
}

function LinkCards({ source }: { source: string }) {
  const rows = source
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [url, ...rest] = l.split('|')
      return { url: url.trim(), note: rest.join('|').trim() }
    })
  return (
    <ul data-artifact-links className="my-6 grid list-none gap-3 p-0">
      {rows.map((r) => (
        <li key={r.url} className="m-0 p-0">
          <a
            href={r.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block rounded-lg border border-[color:var(--a-line)] bg-[color:var(--a-surface)] px-4 py-3 no-underline transition-colors hover:border-[color:var(--a-line-strong)]"
          >
            <span className="block text-[11px] uppercase tracking-[0.2em]" style={{ color: GOLD }}>
              {hostOf(r.url)}
            </span>
            <span className="block text-[color:var(--a-strong)]">{r.note || r.url}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}

const CALLOUT = /^\[!(note|warning)\]\s*/i

// A link the reader can actually follow: absolute, a scheme like mailto:, a
// root path on this host (uploaded assets), or an in-page fragment. Anything
// else is a path on the author's disk (../meeting-transcripts/x.md), which the
// publisher never uploads, so the anchor would 404. Those render as their text.
const REACHABLE = /^(?:[a-z][a-z0-9+.-]*:|\/|#)/i
/** The CTA id a link's title marks, or null. */
function ctaOf(title: unknown): string | null {
  const m = typeof title === 'string' ? CTA_TITLE.exec(title.trim()) : null
  return m && CTA_ID.test(m[1].trim()) ? m[1].trim() : null
}

export function isReachableHref(href: unknown): href is string {
  return typeof href === 'string' && REACHABLE.test(href)
}

/** `sms:` and `tel:` links open the reader's own Messages or Phone: a prep page's "text us your
 *  username" is one tap. react-markdown's default drops both schemes (it keeps http(s), mailto,
 *  xmpp and irc); everything else still goes through that default, so `javascript:` stays dead. */
const PHONE_LINK = /^(?:sms|tel):/i
export function artifactUrlTransform(url: string): string {
  return PHONE_LINK.test(url) ? url : defaultUrlTransform(url)
}

/** `![alt](x.mp4)` plays as video: an animation that must stay smooth on a phone. Animated WebP
 *  is decoded frame by frame on the CPU and stuttered on an iPhone at 24fps (2026-09-27); video
 *  is decoded in hardware. */
const VIDEO = FILM_SRC
/** `![caption](x.mp3)` is a clip the reader plays: an annotated conversation, a voice note, a
 *  quote heard rather than read. Native controls, and `preload="none"` so a page of clips fetches
 *  nothing until one is pressed. The alt is its caption, shown above the player. */
const AUDIO = AUDIO_SRC
/** The stored file's name, for play tracking: the last path segment before any query. */
const mediaName = (src: string) => {
  const last = src.split(/[?#]/)[0].split('/').pop() ?? ''
  try { return decodeURIComponent(last) } catch { return last }
}
const SOUND = /^sound:\s*/i
/** A title may follow the address: the publisher writes a preview image there. */
const VIDEO_IN_MD = /\]\(\s*<?[^)\s>]+\.mp4(?=[?#\s)>])/i
// A fenced block, which `links` and `notes` fences are too; mounting for those costs one
// no-op effect and is cheaper than parsing the markdown twice to find out.
const CODE_IN_MD = /^```/m
/** Its fence may open on the line of a list item, a quotation or a footnote. */
const PAGE_IN_MD = /^(?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t]|\[\^[^\]\s]+\]:)*(?:`{3,}|~{3,})[ \t]*page\b/m
const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Written as markup, not JSX: React renders `muted` as a property and leaves it out of server
// HTML, and iOS refuses to play a video unprompted whose markup is not muted. `playsinline` keeps
// iPhone from going full screen. No `autoplay`: VideoAutoplay starts each one as it nears the
// screen, so a page of videos does not download them all on open.
// A video the reader starts shows its first frame before play: `#t=0.001` makes iOS Safari, and every
// browser that otherwise waits for play, paint that frame instead of an empty box (#19). A src that
// already names a time keeps it. A video with a poster takes no time: once a video is moved off 0 the
// browser draws its frame and never the poster, and that frame is often nearly empty.
const firstFrame = (src: string) => (src.includes('#') ? src : `${src}#t=0.001`)

// A video's preview image (#19): the image's title `poster:<url>`, as in
// `![sound: A film](./media/film.mp4 "poster: ./media/film.poster.jpg")`. A film that opens on a
// fade from black has a black first frame, so that frame alone is a dark box; the poster shows its
// title card. Only an http(s) url or a path is taken (react-markdown's own url check, the
// one every image on the page passes); anything else draws no poster. The publisher uploads a
// local poster and rewrites its path, as it does the video's.
//
// The same title names the film's captions, `captions:<url>`, before or after the poster (captions.ts).
// Their text comes in `ArtifactMarkdown`'s `captions` and rides on the film as `data-captions`, for
// FilmCaptions to make a track of. Without the text the film is drawn as if the title named none.
function InlineVideo({ src, label, title, captions }: { src: string; label: string; title?: string | null; captions?: Record<string, string> }) {
  const name = escapeAttr(mediaName(src))
  const { poster: p, captions: from } = filmTitleOf(title)
  const poster = p ? ` poster="${escapeAttr(p)}"` : ''
  const said = from && captions && Object.hasOwn(captions, from) ? ` data-captions="${escapeAttr(captions[from])}"` : ''
  // `sound:` in the alt is a moment to watch: controls and sound, started by the reader.
  const html = SOUND.test(label)
    ? `<video src="${escapeAttr(p ? src : firstFrame(src))}"${poster}${said} aria-label="${escapeAttr(label.replace(SOUND, ''))}" data-artifact-media="${name}" controls playsinline preload="metadata" class="block w-full"></video>`
    : `<video src="${escapeAttr(src)}"${poster}${said} aria-label="${escapeAttr(label)}" data-artifact-video data-artifact-media="${name}" muted loop playsinline preload="metadata" disablepictureinpicture class="block w-full"></video>`
  return <span className="my-6 block overflow-hidden rounded-lg border border-[color:var(--a-line)]" dangerouslySetInnerHTML={{ __html: html }} />
}

function InlineAudio({ src, label }: { src: string; label: string }) {
  const html = `<audio src="${escapeAttr(src)}" aria-label="${escapeAttr(label)}" data-artifact-audio data-artifact-media="${escapeAttr(mediaName(src))}" controls preload="none" class="block w-full"></audio>`
  return (
    <span className="my-6 block rounded-lg border border-[color:var(--a-line)] bg-[color:var(--a-surface)] px-4 py-3">
      {label ? <span className="mb-2 block text-sm text-[color:var(--a-strong)]">{label}</span> : null}
      <span className="block" dangerouslySetInnerHTML={{ __html: html }} />
    </span>
  )
}

type Positioned = { position?: { start: { offset?: number } } } | undefined
type SimulatorCtx = { embed: string }
/** The host's embed page for each embed kind it serves (ArtifactMarkdown `embeds`). */
export type EmbedCtx = Partial<Record<EmbedKind, SimulatorCtx>>
/** Fences that draw something other than code, so `pre` must not wrap them. */
const OWN_BLOCK = new RegExp(`language-(${WIDGET_FENCES.join('|')})\\b`)

// A session demo on a wide screen is wider than the reading column, so the device it draws (a
// laptop, or a phone beside what was made) has room: up to 64rem, centred on the column, and clear
// of the contents rail fixed in the left margin from 1280px (w-56 at left-6, w-64 at left-12).
// Below 1024px, in a broadcast's card, for the Messages phone, and for a caption with no player
// over it (a host that names no embed page), the column is the width.
const WIDE = '[data-artifact-embed="simulator"][data-wide]'
const WIDE_EMBED_CSS =
  `@media (min-width:1024px){${WIDE}{width:max(100%,min(64rem,calc(100vw - 4rem)));margin-left:50%;transform:translateX(-50%)}` +
  `${WIDE} figcaption{text-align:center}` +
  `[data-broadcast] ${WIDE}{width:auto;margin-left:0;transform:none}[data-broadcast] ${WIDE} figcaption{text-align:inherit}}` +
  `@media (min-width:1280px){${WIDE}{width:max(100%,min(64rem,calc(100vw - 36rem)))}}` +
  `@media (min-width:1536px){${WIDE}{width:max(100%,min(64rem,calc(100vw - 40rem)))}}`

/** An embed block (```simulator, ```messages, ```figure, ```helm): the player in a frame when the host names one, its
 *  caption alone when it does not, and nothing when the block does not parse (a page published
 *  before validation existed). */
function EmbedFence({ kind, source, ctx }: { kind: EmbedKind; source: string; ctx?: SimulatorCtx }) {
  const r = parseEmbedFence(kind, source.replace(/\n$/, ''), 0)
  if (!r.ok) return null
  const src = ctx ? embedSrc(kind, ctx.embed, r.block.value, r.block.options) : null
  const wide = kind === 'simulator' && src != null
  return (
    // data-nospeak: the narration skips every fenced block (narration.ts), so the caption must not
    // be a read-along word either, or every word after it lights out of step with the voice.
    <figure data-artifact-embed={kind} data-nospeak {...(kind === 'simulator' ? { 'data-artifact-simulator': '' } : {})} {...(wide ? { 'data-wide': '' } : {})} className="my-8">
      {wide ? <style>{WIDE_EMBED_CSS}</style> : null}
      {src ? <EmbedFrame src={src} title={r.block.caption} height={r.block.height} /> : null}
      <figcaption className="mt-2 text-sm opacity-80">{r.block.caption}</figcaption>
    </figure>
  )
}

/** The lines of a ```chat block. Null when it holds something else: a page published before this block
 *  existed may show code under that name. */
function chatOf(source: string): ChatLine[] | null {
  const r = parseChatFence(source.replace(/\n$/, ''), 0)
  return r.ok ? r.lines : null
}

/** What a ```page block holds, or null when it is something else, as for a chat. A private picture that
 *  this host signed no address for is left out. */
function webPageOf(source: string, ownHost?: string): PageBlock | null {
  const r = parsePageFence(source.replace(/\n$/, ''), 0, ownHost)
  if (!r.ok) return null
  const { picture } = r.block
  return { ...r.block, picture: picture && !/^(?:#|private:)/i.test(picture) ? picture : null }
}

function ChatBubbles({ lines }: { lines: ChatLine[] }) {
  return (
    <div className="chat my-6 grid gap-3" data-nospeak>
      {lines.map((l, i) => (
        <p key={i} className={l.me
          ? 'me max-w-[84%] justify-self-end rounded-2xl bg-[color:var(--a-accent)] px-4 py-2 text-[color:var(--a-on-accent)]'
          : 'max-w-[84%] justify-self-start rounded-2xl border border-[color:var(--a-line)] bg-[color:var(--a-surface)] px-4 py-2 text-[color:var(--a-strong)]'}>{l.text}</p>
      ))}
    </div>
  )
}

/** `data-block` for a top-level block: the id a region comment is pinned to (widgets.blocksOf). */
type BlockAttr = (node: Positioned) => { 'data-block'?: string }
const DECK_MARKS = [['dataOwn', 'data-own'], ['dataTasks', 'data-tasks'], ['dataHeadings', 'data-headings']] as const

/** A pack's figure resolver (BrandPack.figure). */
export type FigureFor = (src: string, alt: string) => ComponentType<FigureProps> | undefined
type HastLike = { type: string; tagName?: string; value?: string; properties?: Record<string, unknown>; children?: HastLike[] }

/** The one image a paragraph holds and nothing else (whitespace aside), or null. */
function soleImage(node: unknown): { src: string; alt: string } | null {
  const kids = ((node as HastLike | undefined)?.children ?? []).filter((c) => !(c.type === 'text' && !c.value?.trim()))
  if (kids.length !== 1 || kids[0].type !== 'element' || kids[0].tagName !== 'img') return null
  const src = kids[0].properties?.src
  return typeof src === 'string' ? { src, alt: String(kids[0].properties?.alt ?? '') } : null
}

/** What the page's checklists need to draw: every fence by its opening line, and the page they
 *  keep ticks under. */
type ChecklistCtx = { byLine: Map<number, ChecklistBlock>; artifactId?: string; send: boolean; sync: boolean; owner?: string; accent?: string }

// Item text and descriptions: the page's own safe link, inline code and emphasis, nothing that
// would break out of a list row (no images, headings, tables, fences or rules).
const CHECKLIST_DISALLOWED = ['img', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'pre', 'hr', 'blockquote', 'input']
function checklistMarkdown(source: string, inline: boolean): ReactNode {
  const a = baseComponents(() => ({})).a
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      urlTransform={artifactUrlTransform}
      disallowedElements={CHECKLIST_DISALLOWED}
      unwrapDisallowed
      components={{
        a,
        p: ({ children }) => (inline ? <>{children}</> : <p className="my-1 leading-relaxed">{children}</p>),
        ul: ({ children }) => <ul className="my-1 list-disc pl-5">{children}</ul>,
        ol: ({ children }) => <ol className="my-1 list-decimal pl-5">{children}</ol>,
        code: ({ children }) => <code className="rounded bg-[color:var(--a-surface-strong)] px-1.5 py-0.5 text-[0.9em] text-[color:var(--a-strong)]">{children}</code>,
      }}
    >
      {source}
    </ReactMarkdown>
  )
}

function ChecklistFence({ line, ctx }: { line: number; ctx: ChecklistCtx }) {
  const c = ctx.byLine.get(line)
  // Not a checklist this page validated: draw nothing rather than its source as code.
  if (!c) return null
  return (
    <Checklist
      items={c.items.map((it) => ({ id: it.id, title: checklistMarkdown(it.text, true), description: it.description ? checklistMarkdown(it.description, false) : null }))}
      artifactId={ctx.artifactId}
      send={ctx.send && ctx.artifactId && !ctx.sync ? c.send : undefined}
      sync={ctx.sync && !!ctx.artifactId}
      owner={ctx.owner}
      accent={ctx.accent}
    />
  )
}

/** Did our own plugin put this property on the node? No page can: raw HTML is escaped. */
const propOf = (node: unknown, name: string) => (node as HastLike | undefined)?.properties?.[name]
const holdsClaim = (node: unknown): boolean => propOf(node, 'dataClaim') !== undefined || !!(node as HastLike | undefined)?.children?.some(holdsClaim)

/** A callout's children without its `[!note]`, which opens their first text. */
function withoutLabel(children: ReactNode): ReactNode {
  let done = false
  const strip = (n: ReactNode): ReactNode => {
    if (done) return n
    if (typeof n === 'string') {
      if (!n.trim()) return n
      done = true
      return n.replace(CALLOUT, '')
    }
    if (Array.isArray(n)) return n.map(strip)
    return isValidElement<{ children?: ReactNode }>(n) ? cloneElement(n, undefined, strip(n.props.children)) : n
  }
  return strip(children)
}

/** A blockquote, or a `> [!note]` / `> [!warning]` callout labelled in the page's language. */
function quoteComponent(block: BlockAttr, labels: { note: string; warning: string } = FRAME_WORDS.en.callout): Components['blockquote'] {
  return function Quote({ node, children }) {
    const t = textOf(children).trim()
    const m = CALLOUT.exec(t)
    if (!m) {
      return (
        <blockquote {...block(node)} className="my-6 border-l-2 pl-4 italic text-[color:var(--a-body)]" style={{ borderColor: GOLD }}>
          {children}
        </blockquote>
      )
    }
    const kind = m[1].toLowerCase() as 'note' | 'warning'
    const body = t.replace(CALLOUT, '')
    return (
      <aside
        {...block(node)}
        data-callout={kind}
        className="my-6 rounded-lg border px-4 py-3"
        style={{ borderColor: kind === 'warning' ? '#d97706' : GOLD, background: 'var(--a-surface)' }}
      >
        <span data-nospeak className="block text-[11px] uppercase tracking-[0.2em]" style={{ color: GOLD }}>
          {labels[kind]}
        </span>
        {/* A callout is drawn as plain words, except that a claim in one must still open. */}
        {holdsClaim(node)
          ? <div className="mt-1 text-[color:var(--a-strong)]">{withoutLabel(children)}</div>
          : <p className="mt-1 text-[color:var(--a-strong)]">{body}</p>}
      </aside>
    )
  }
}

function baseComponents(block: BlockAttr, figure?: FigureFor, checklists?: ChecklistCtx, embeds?: EmbedCtx, voiceNotes?: VoiceNoteBlock[], asks?: AskCtx, captions?: Record<string, string>, ownHost?: string): Components {
  return {
  // A voice note (remarkVoiceNotes): the audio line and its transcript, drawn as one keepsake.
  div: ({ node, ...props }) => {
    const at = (props as Record<string, unknown>)['data-artifact-voicenote-at']
    const v = at === undefined ? undefined : voiceNotes?.[Number(at)]
    // Any other div (a section body, a definition) is drawn as it would be with no override.
    if (!v) return <div {...props} />
    return <VoiceNote src={artifactUrlTransform(v.src)} label={v.label} media={mediaName(v.src)} paragraphs={v.paragraphs} kind={v.kind} block={block(node) as Record<string, string>} />
  },
  p: ({ node, children }) => {
    if (propOf(node, 'dataClaimWords') !== undefined) return <p data-claim-words="">{children}</p>
    // An image alone in its paragraph that the pack draws itself replaces the paragraph, so the
    // pack's figure may hold block content (a <p> cannot) and still carry the comment anchor.
    const img = figure ? soleImage(node) : null
    const F = img ? figure!(img.src, img.alt) : undefined
    if (img && F) {
      return (
        <div {...block(node)} data-nospeak data-artifact-figure>
          <F src={img.src} alt={img.alt} />
        </div>
      )
    }
    return <p {...block(node)} className="my-4 leading-relaxed">{children}</p>
  },
  ul: ({ node, children }) => <ul {...block(node)} className="my-4 list-disc space-y-1 pl-6">{children}</ul>,
  ol: ({ node, children }) => <ol {...block(node)} className="my-4 list-decimal space-y-1 pl-6">{children}</ol>,
  hr: () => <hr className="my-10 border-[color:var(--a-line)]" />,
  table: ({ node, children }) => (
    <div {...block(node)} className="my-6 overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-[color:var(--a-line-strong)] px-3 py-2 text-left font-semibold text-[color:var(--a-strong)]">{children}</th>
  ),
  td: ({ children }) => <td className="border-b border-[color:var(--a-line)] px-3 py-2 align-top">{children}</td>,
  img: ({ src, alt, title }) => {
    const F = typeof src === 'string' ? figure?.(src, alt ?? '') : undefined
    if (F) {
      return (
        <span data-nospeak data-artifact-figure className="block">
          <F src={src as string} alt={alt ?? ''} />
        </span>
      )
    }
    return typeof src === 'string' && VIDEO.test(src) ? (
      <InlineVideo src={src} label={alt ?? ''} title={title} captions={captions} />
    ) : typeof src === 'string' && AUDIO.test(src) ? (
      <InlineAudio src={src} label={alt ?? ''} />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img data-artifact-image src={typeof src === 'string' ? src : undefined} alt={alt ?? ''} className="my-6 w-full rounded-lg border border-[color:var(--a-line)]" />
    )
  },
  a: ({ node, ...props }) => {
    // A claim (remarkClaims) opens its page here, never a tab, and so does the way back.
    if (propOf(node, 'dataClaim') !== undefined || propOf(node, 'dataClaimBack') !== undefined) return <a {...props} />
    const { href, children, title } = props
    // A link titled `cta:<id>` is a CTA (issue #12): the page records a press of it for a
    // per-reader link, and the title, which is markup for this, is never shown.
    const cta = ctaOf(title)
    return !isReachableHref(href) ? (
      <span>{children}</span>
    ) : (
    <a
      href={href}
      // A phone link opens an app, not a tab, and an in-page CTA (an ack) stays on the page.
      target={PHONE_LINK.test(href) || (cta && href.startsWith('#')) ? undefined : '_blank'}
      {...(cta ? { 'data-artifact-cta': cta } : {})}
      rel="noopener noreferrer"
      className="text-[color:var(--a-strong)] underline decoration-[color:var(--a-line-strong)] underline-offset-4 hover:decoration-[color:var(--a-strong)]"
    >
      {children}
      {href && hostOf(href) ? (
        <span data-nospeak className="ml-1 text-xs text-[color:var(--a-muted)]">
          ({hostOf(href)})
        </span>
      ) : null}
    </a>
    )
  },
  code: ({ node, className, children }) => {
    const lang = /language-(\w+)/.exec(className ?? '')?.[1]
    if (lang === 'links') return <LinkCards source={textOf(children)} />
    if (lang === 'checklist') return checklists ? <ChecklistFence line={node?.position?.start.line ?? -1} ctx={checklists} /> : null
    // A notes fence is the widget's place on the page. Without notes enabled (the host keeps no
    // answers) it draws nothing: its settings are not prose and never shown as code.
    if (lang === 'askcard') return asks ? <AskFence id={textOf(children).trim()} ctx={asks} /> : null
    if (lang === 'notes') return null
    // A transcript not under an audio line draws nothing (publish refuses one; an old page may hold it).
    if (lang === TRANSCRIPT_LANG) return null
    const chat = lang === CHAT_LANG ? chatOf(textOf(children)) : null
    if (chat) return <ChatBubbles lines={chat} />
    const page = lang === PAGE_LANG ? webPageOf(textOf(children), ownHost) : null
    if (page) return <WebPage block={page} />
    if (isEmbedKind(lang)) return <EmbedFence kind={lang} source={textOf(children)} ctx={embeds?.[lang]} />
    if (!className) {
      return <code className="rounded bg-[color:var(--a-surface-strong)] px-1.5 py-0.5 text-[0.9em] text-[color:var(--a-strong)]">{children}</code>
    }
    return <code className={className}>{children}</code>
  },
  pre: ({ node, children }) => {
    // A links fence renders its own block; do not wrap it in <pre>.
    const inner = Array.isArray(children) ? children[0] : children
    const cls = (inner as { props?: { className?: string } })?.props?.className ?? ''
    if (OWN_BLOCK.test(cls) && !(/language-chat\b/.test(cls) && !chatOf(textOf(inner))) && !(/language-page\b/.test(cls) && !webPageOf(textOf(inner)))) return <>{children}</>
    return (
      <pre
        {...block(node)}
        data-artifact-code
        // whitespace-pre-wrap, because a fence here usually holds PROSE meant to be pasted
        // somewhere, written as one long line per paragraph. Under `pre` those lines do not
        // wrap: a 7 KB briefing rendered as a box 9,089px wide with every line clipped at the
        // right edge (2026-09-30). Soft wrapping inserts no characters, so what the reader
        // copies is still byte for byte what the author wrote.
        className="my-6 overflow-x-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded-lg border border-[color:var(--a-line)] bg-[color:var(--a-code)] p-4 pr-16 text-sm text-[color:var(--a-strong)]"
      >
        {children}
      </pre>
    )
  },
  blockquote: quoteComponent(block),
  }
}

// scroll-mt keeps a heading clear of the top of the screen when a contents link jumps to it.
const HEADING_CLASS: Record<number, string> = {
  1: 'mt-10 mb-4 scroll-mt-24 font-serif text-3xl text-[color:var(--a-strong)]',
  2: 'mt-10 mb-3 scroll-mt-24 font-serif text-2xl text-[color:var(--a-strong)]',
  3: 'mt-8 mb-2 scroll-mt-24 text-lg font-semibold text-[color:var(--a-strong)]',
  4: 'mt-6 mb-2 scroll-mt-24 font-semibold text-[color:var(--a-strong)]',
  5: 'mt-6 mb-2 scroll-mt-24 font-semibold text-[color:var(--a-strong)]',
  6: 'mt-6 mb-2 scroll-mt-24 font-semibold text-[color:var(--a-strong)]',
}

/** Components for any page: every heading gets its slug as an id, the one headingsOf derived,
 *  so a contents link and a note both land on it. */
function pageComponents(headings: Heading[], block: BlockAttr, figure?: FigureFor, checklists?: ChecklistCtx, embeds?: EmbedCtx, voiceNotes?: VoiceNoteBlock[], asks?: AskCtx, captions?: Record<string, string>, ownHost?: string): Components {
  const byLine = new Map(headings.map((h) => [h.line, h]))
  const heading = (depth: 1 | 2 | 3 | 4 | 5 | 6): Components['h1'] =>
    function Heading({ node, children }) {
      const Tag = `h${depth}` as const
      const h = byLine.get(node?.position?.start.line ?? -1)
      return <Tag id={h?.slug} {...block(node)} className={HEADING_CLASS[depth]}>{children}</Tag>
    }
  return { ...baseComponents(block, figure, checklists, embeds, voiceNotes, asks, captions, ownHost), h1: heading(1), h2: heading(2), h3: heading(3), h4: heading(4), h5: heading(5), h6: heading(6) }
}

/** Components for a page with a notes block: every heading gets its slug as an id, a note
 *  control, and its notes after it. The heading is found by its source line, so the slug is the
 *  one headingsOf derived, the same one a note stores. */
function notesComponents(headings: Heading[], block: BlockAttr, figure?: FigureFor, checklists?: ChecklistCtx, embeds?: EmbedCtx, voiceNotes?: VoiceNoteBlock[], asks?: AskCtx, captions?: Record<string, string>, ownHost?: string): Components {
  const components = baseComponents(block, figure, checklists, embeds, voiceNotes, asks, captions, ownHost)
  const byLine = new Map(headings.map((h) => [h.line, h]))
  const heading = (depth: 1 | 2 | 3 | 4 | 5 | 6): Components['h1'] =>
    function NotedHeading({ node, children }) {
      const Tag = `h${depth}` as const
      const h = byLine.get(node?.position?.start.line ?? -1)
      if (!h) return <Tag {...block(node)} className={HEADING_CLASS[depth]}>{children}</Tag>
      return (
        <>
          <Tag id={h.slug} {...block(node)} className={HEADING_CLASS[depth]}>
            {children}
            <NoteToggle slug={h.slug} />
          </Tag>
          <HeadingNotes slug={h.slug} text={h.text} />
        </>
      )
    }
  const Code = components.code!
  return {
    ...components,
    h1: heading(1), h2: heading(2), h3: heading(3), h4: heading(4), h5: heading(5), h6: heading(6),
    code: (props) => (/language-notes/.test(props.className ?? '') ? <NotesEarlier /> : <Code {...props} />),
  }
}

/** The page's top-level sections: every heading among the body's top-level blocks at the
 *  shallowest depth any of them uses. Headings inside lists or quotes never start a section. */
export function sectionOutline(markdown: string, headings: Heading[] = headingsOf(markdown)): SectionOutline[] {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root
  const tops = tree.children.filter((n): n is Extract<RootContent, { type: 'heading' }> => n.type === 'heading')
  if (!tops.length) return []
  const depth = Math.min(...tops.map((h) => h.depth))
  const byLine = new Map(headings.map((h) => [h.line, h]))
  return tops
    .filter((h) => h.depth === depth)
    .map((h, index) => {
      const known = byLine.get(h.position?.start.line ?? -1)
      return { index, depth, text: known?.text ?? '', slug: known?.slug ?? '' }
    })
}

/** Groups the root's blocks into one node per top-level section (a heading at `depth` and what
 *  follows it up to the next), so the renderer can hand each to the pack's Section. The blocks
 *  keep their positions, so comment anchors and heading slugs are exactly what they were. */
function remarkSections(depth: number) {
  return () => (tree: Root) => {
    const out: RootContent[] = []
    let body: { children: RootContent[] } | null = null
    let i = 0
    for (const n of tree.children) {
      if (n.type === 'heading' && n.depth === depth) {
        body = { children: [] }
        const b = { type: 'artifactSectionBody', data: { hName: 'div', hProperties: { dataArtifactSectionBody: '' } }, children: body.children }
        out.push({ type: 'artifactSection', data: { hName: 'section', hProperties: { dataArtifactSection: String(i++) } }, children: [n, b] } as unknown as RootContent)
      } else if (body && (n.type as string) !== CLAIM_PAGES) body.children.push(n)
      else out.push(n)
    }
    tree.children = out
  }
}

function sectionComponent(Section: ComponentType<SectionProps>, outline: SectionOutline[], block: BlockAttr): Components['section'] {
  return function ArtifactSection({ node, children }) {
    if (propOf(node, 'dataClaimPages') !== undefined) return <section data-claim-pages="" data-nospeak="" aria-label={String(propOf(node, 'ariaLabel'))}>{children}</section>
    const i = Number((node?.properties as Record<string, unknown> | undefined)?.dataArtifactSection)
    const o = outline[i]
    // Not one of ours (a raw <section> never reaches here: raw HTML is escaped).
    if (!o) return <section>{children}</section>
    const [heading, body] = Children.toArray(children).filter(isValidElement) as ReactElement<{ children?: ReactNode; node?: Positioned }>[]
    return (
      <Section
        index={i}
        count={outline.length}
        outline={outline}
        text={o.text}
        slug={o.slug}
        heading={heading}
        headingContent={heading?.props.children}
        headingAttrs={{ id: o.slug, ...block(heading?.props.node) }}
      >
        {body?.props.children}
      </Section>
    )
  }
}

// The term is text with a dotted underline; the description copy is visually hidden and out of
// flow (absolute), so it takes no room in the line. Neither ever changes size: the definition
// that opens is drawn by DefinitionLayer on document.body.
const DEFINED_TERM_CSS =
  '.artifact-defined-term{text-decoration-line:underline;text-decoration-style:dotted;' +
  'text-decoration-color:color-mix(in srgb,currentColor 55%,transparent);text-decoration-thickness:0.08em;' +
  'text-underline-offset:0.2em;text-decoration-skip-ink:none;cursor:help;-webkit-tap-highlight-color:transparent}' +
  '.artifact-defined-term:hover,.artifact-defined-term[aria-expanded="true"]{text-decoration-color:currentColor}' +
  '.artifact-defined-term:focus-visible{outline:2px solid var(--a-accent);outline-offset:2px;border-radius:2px}' +
  '.artifact-defined-term .artifact-word{cursor:inherit}' +
  '@media (hover:none){.artifact-defined-term{cursor:pointer}}' +
  '.artifact-defined-note{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;' +
  'clip:rect(0,0,0,0);white-space:nowrap;border:0}'

/** `notes` turns on the notes widget, for a host that keeps answers; it draws only when the
 *  page carries a ```notes block. */
export function ArtifactMarkdown({
  markdown: written,
  notes,
  checklist,
  definitions,
  Section,
  figure,
  simulator,
  messages,
  embeds: hosted,
  asks,
  captions,
  ownHost,
  lang,
  format,
  places: listed,
  deck,
}: {
  markdown: string
  /** The page a ```checklist keeps its ticks under, and whether its Send can reach the owner
   *  (a host that keeps answers, on a page that declares the slot). On a page whose checklists
   *  `sync`, the same `send` turns on the shared, page-wide set. Without it a checklist still
   *  draws and ticks, for the visit only. */
  checklist?: { artifactId: string; send?: boolean; owner?: string; accent?: string }
  /** The pack's section component (BrandPack.Section): each top-level section is drawn through it. */
  Section?: ComponentType<SectionProps>
  /** The pack's figure resolver (BrandPack.figure). */
  figure?: FigureFor
  notes?: { artifactId: string; accent?: string }
  /** Terms to define inline (front matter `definitions:`): the first occurrence of each is underlined. */
  definitions?: Definition[]
  /** The host's Supersuit Session demo, for ```simulator blocks. Without it a block shows its caption only. */
  simulator?: SimulatorCtx
  /** The host's Messages phone, for ```messages blocks. Without it a block shows its caption only. */
  messages?: SimulatorCtx
  /** The host's embed page for every embed kind it serves (```simulator, ```messages, ```figure,
   *  ```helm). A kind with none shows its caption only. `simulator` and `messages` above still work
   *  and win over this. */
  embeds?: EmbedCtx
  /** The questions this page asks its reader, for ```askcard blocks. Without it a block draws nothing. */
  asks?: AskCtx
  /** The text of the films' captions, by the address their title names (`readCaptions`). */
  captions?: Record<string, string>
  /** This hub's own host name. A ```page block of it is shown as its picture, never live. */
  ownHost?: string
  /** The page's `lang:`: host-drawn words (a callout's label) follow it. */
  lang?: string
  /** The page's `format:`, on a host that shows decks. */
  format?: 'deck'
  /** The page's places (`placesOf`), when the caller already has them: reading them is slow on a long
   *  page. Without them a page that can hold a claim is read here. */
  places?: Place[]
  /** Draws the body as a deck's slides, for `DeckView` to hold, with this page's title, summary and
   *  picture on the first. `over` is drawn there too, before the title, and `under` after the summary. */
  deck?: Omit<DeckPage, 'id'> & { over?: ReactNode; under?: ReactNode }
}) {
  // The one door every body is drawn through, so no caller can print the writer's comments.
  const markdown = readerMarkdown(written)
  const on = !!notes && hasNotesWidget(markdown)
  const embeds: EmbedCtx = { ...hosted, ...(simulator ? { simulator } : {}), ...(messages ? { messages } : {}) }
  // `][^` is in every claim, so a page without it never pays for the list. The cover's title is not drawn here.
  const places = deck || /\]\[\^/.test(markdown) ? listed ?? placesOf(written, { title: deck?.title ?? '' }) : []
  const claims = places.some((p) => p.claims.length > 0)
  // A slide's address is its section's, so nothing else on a deck may have it.
  const headings = headingsOf(markdown, { format }).filter((h) => !deck || !(RESERVED_NAMES.includes(h.slug) || places.some((p) => p.id === h.slug)))
  // A deck takes no comments on its blocks.
  const blocks = deck ? null : blocksOf(markdown)
  const block: BlockAttr = (node) => {
    // What a deck knows of its own words (slides-remark.ts), for its type and its tables.
    if (deck) return Object.fromEntries(DECK_MARKS.filter(([prop]) => propOf(node, prop) !== undefined).map(([, attr]) => [attr, '']))
    const id = blocks?.get(node?.position?.start.offset ?? -1)
    return id ? { 'data-block': id } : {}
  }
  const defined = definitions?.length ? definitions : null
  const outline = Section && !deck ? sectionOutline(markdown, headings) : []
  // Voice notes first, so a section groups the note node the pair became.
  const voiceNotes: VoiceNoteBlock[] = []
  // The blocks in a claim's page are indented, so there the tree is asked and not the text.
  const voiced = claims || /^ {0,3}(`{3,}|~{3,})\s*transcript\b/m.test(markdown)
  const plugins: PluggableList = [remarkGfm, ...(claims ? [[remarkClaims, { places, format, lang }] as Pluggable] : []), remarkNames, remarkLetterBreaks, ...(voiced ? [remarkVoiceNotes(voiceNotes)] : []), ...(defined ? [remarkDefinitions(defined)] : []), ...(outline.length ? [remarkSections(outline[0].depth)] : []), ...(deck ? [[remarkSlides, { places }] as Pluggable] : [])]
  const lists = claims || /^ {0,3}(`{3,}|~{3,})\s*checklist\b/m.test(markdown) ? checklistsOf(markdown) : null
  const checklists: ChecklistCtx | undefined = lists
    // `send` from the host means it keeps answers and the page declared the `checklist` slot; on a
    // page whose checklists sync, that same slot is the shared set, so it turns sync on instead.
    ? { byLine: lists, artifactId: checklist?.artifactId, send: !!checklist?.send, sync: !!checklist?.send && checklistSyncs(lists.values()), owner: checklist?.owner, accent: checklist?.accent }
    : undefined
  const components = on ? notesComponents(headings, block, figure, checklists, embeds, voiceNotes, asks, captions, ownHost) : pageComponents(headings, block, figure, checklists, embeds, voiceNotes, asks, captions, ownHost)
  components.blockquote = quoteComponent(block, frameWords(lang).callout)
  if (outline.length) components.section = sectionComponent(Section!, outline, block)
  const body = (
    <ReactMarkdown remarkPlugins={plugins} components={deck ? deckComponents(components, deck, deck) : components} urlTransform={artifactUrlTransform}>
      {markdown}
    </ReactMarkdown>
  )
  const extras = (
    <>
      {VIDEO_IN_MD.test(markdown) ? <VideoAutoplay /> : null}
      {captions && Object.keys(captions).length ? <FilmCaptions lang={lang} /> : null}
      {CODE_IN_MD.test(markdown) || (claims && /^[ \t]+(`{3}|~{3})/m.test(markdown)) ? <CodeCopy /> : null}
      <MediaViewer />
      {claims ? <style>{CLAIM_CSS}</style> : null}
      {PAGE_IN_MD.test(markdown) ? <style dangerouslySetInnerHTML={{ __html: WEB_PAGE_CSS }} /> : null}
      {defined ? (
        <>
          <style>{DEFINED_TERM_CSS}</style>
          <DefinitionLayer />
        </>
      ) : null}
    </>
  )
  // A deck's stage and pages stand side by side in the room that holds them.
  if (deck) return <>{body}{extras}</>
  return (
    // break-words: a bare URL in prose is one unbreakable word and pushed phones 7px sideways (2026-09-26).
    <div className="break-words text-[17px] text-[color:var(--a-body)]">
      {on ? (
        <NotesProvider artifactId={notes!.artifactId} headings={headings.map(({ slug, text }) => ({ slug, text }))} accent={notes!.accent}>
          {body}
        </NotesProvider>
      ) : body}
      {extras}
    </div>
  )
}
