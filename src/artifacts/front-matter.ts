// The artifact contract: markdown plus a small front matter.
// Documented in README, "Front matter".
import matter from 'gray-matter'
import { ACCESS_LEVELS, type Access } from './reader.js'
import { parseStateConfig, type StateConfig } from './state.js'
import { mergeChecklistState, mergeWidgetState, scanWidgets } from './widgets.js'
import { COMMENTS_MODES, mergeCommentsState, type CommentsMode, type CommentsVisible } from './comments.js'
import { THEME_MODES, type ThemeMode } from '../brand/theme.js'
import { parseDefinitions, type Definition } from './definitions.js'
import { parseGoal, checkGoalAgainstBody, type ArtifactGoal } from './goal.js'
import { parseLang, parseTranslations } from './language.js'
import { parseFileBody, type FileBody } from './file-page.js'
import { parseAsks, askcardIds, mergeAsksState, type AskData } from './asks.js'
import { commentProblem, readerMarkdown } from './hidden-comments.js'
import { deckProblems } from './deck.js'
import { VOICE_ECARD_KEYS, parseVoiceEcard, type VoiceEcardSpec } from './voice-ecard.js'

export type ArtifactMeta = {
  title: string
  summary: string
  /** The page kind. `document` (the default) is the read-along reader; `broadcast` is one message
   *  card sent to several people, each through their own link (0.37.0). */
  template: ArtifactKind
  /** `format: deck`: the page is shown as slides, one for each of its largest headings (deck.ts). Only
   *  on a document, and only on a host that turned decks on. Content, like `theme:`: a republish
   *  without the line makes it an ordinary page again. */
  format?: 'deck'
  /** A line under the title. Title, subtitle and summary are three separate fields; the summary
   *  is the teaser, and the unfurl carries the title and the summary. */
  subtitle?: string
  /** Who the page is for ("For <name>" in the kicker, the unfurl title and the share card). A
   *  label, not an access control: a republish without it removes it. Never spoken. Distinct from
   *  `audience`, which is stored and never shown. */
  to?: string
  audience?: string
  cover?: string
  id?: string
  /** Narrator to generate with (a voice id the host's publisher knows). The publisher acts on it; the API stores it. */
  voice?: string
  /** Bucket URLs written by the publisher after narration; absent means no player. */
  narration?: string
  timings?: string
  /** Hash of the narrated text, so a changed body is re-narrated and an unchanged one is not. */
  narrationHash?: string
  /** Shut the page behind this until `?key=<password>` or the cookie it sets. Never rendered. */
  password?: string
  /** Who may read it, checked against a signed-in reader: `invite` is the host-side allowlist
   *  only; `freedom` is any active Freedom account plus that list; `public` opens it again.
   *  ABSENT CHANGES NOTHING: the level is host-side state, so a republish that omits the line
   *  (or a publisher that strips unknown keys) can never reopen a confidential page. */
  access?: Access | 'public'
  /** `per-reader`: the page opens only through a link made for one reader (recipients.ts).
   *  `tracked`: anyone can open the page at its address, and a reader who arrives through a link
   *  made for them is counted as that reader, exactly as on a per-reader page. `open`: the page has
   *  no reader links of its own (the stored setting is cleared). Absent changes nothing, so a
   *  publisher that strips unknown keys can never reopen a per-reader page; only a file that says
   *  `tracked` or `open` does. */
  links?: LinksMode
  /** `media: private` in the file: body media are stored unlisted and served only to a valid reader. */
  privateMedia?: true
  /** `template: file`: the one file this page is (file-page.ts). */
  file?: FileBody
  /** What readers may put into the page. Content, like the body: a republish without it removes
   *  the slots from the page and KEEPS the answers already given. */
  state?: StateConfig
  /** Light, dark, or the reader's device, overriding the brand pack's mode for this page. */
  theme?: ThemeMode
  /** The brand pack this page renders in, by the name the host registered it under (`packs` in
   *  the routes config). A name the host does not know renders in its default pack. Content, like
   *  `theme:`: a republish without the line goes back to the default. */
  pack?: string
  /** The table of contents: absent draws it once the page has four sections, false never. */
  toc?: boolean
  /** `shelf: proposals` (issue #15): the shelf a signed-in reader's home lists this page on, when the
   *  page is shared with them by name. A short lowercase name. It only says where a shared page goes;
   *  it never shares it. Content, like `toc:`: a republish without it moves the page off its shelf. */
  shelf?: string
  /** Terms this page defines inline: the first occurrence of each is underlined and opens its
   *  definition. Content, like the body: a republish without it removes them. */
  definitions?: Definition[]
  /** One line saying what changed in this version. Stored with the version it arrives on; a line
   *  left in the file from the previous publish is recognised and not repeated. */
  change?: string
  /** Who may leave SHARED comments: `off` (the default; readers still keep personal notes),
   *  `anyone`, or `signed-in`. Forced to signed-in on a gated page. Not an access control, so a
   *  republish without the line goes back to off. */
  comments?: CommentsMode
  /** Who sees shared comments: `owner` (the default) or every reader (`readers`). */
  commentsVisible?: CommentsVisible
  /** `comment_name: required` (0.40.0): on a per-reader page, a comment through a group link must
   *  carry a typed first name, and a named link is never asked for one. Opt-in; content, like `toc:`. */
  commentName?: 'required'
  /** Questions to readers, sent as data (asks.ts); each is answered in the `asks` slot. */
  asks?: AskData[]
  /** `history: everyone | admins` (0.42.0): who sees this page's version number and past versions,
   *  overriding the host's `history` for this one page. `everyone` suits a document its readers
   *  follow from draft to draft; a page that reads as a message leaves the line out. Content, like
   *  `toc:`: a republish without the line goes back to the host's setting. */
  history?: PageHistory
  /** `forward: off | signed-in | open` (0.56.0): whether a reader of a per-reader page may make a
   *  link to pass it on, and whether they must sign in first. Absent is off. A door like `links:`,
   *  so sticky: a republish that leaves the line out changes nothing. */
  forward?: ForwardMode
  /** `goal: read | respond | ack | { click: <cta id> }` (issue #12): what a send of this page is
   *  for, so each reader's outcome says whether the send succeeded. Absent is `read`. Content, like
   *  `toc:`: a republish without the line goes back to read. */
  goal?: ArtifactGoal
  /** `mark: none` (supersuit-dev#2151): this page leaves out the pack's mark that every page of a
   *  branded hub shows above the kicker. Content, like `toc:`: a republish without it shows it.
   *  On a voice eCard, `mark: true | false` is the voice eCard's own line instead (VoiceEcardSpec.mark). */
  mark?: 'none'
  /** `template: voice-ecard` (0.74.0): the envelope, the art, the voice and the timed letter (voice-ecard.ts). */
  voiceEcard?: VoiceEcardSpec
  /** `lang: es` (supersuit-dev#2156): the language the page is written in, a BCP 47 tag. Marks the
   *  page's words for screen readers and translation, and sets og:locale. Content, like `toc:`. */
  lang?: string
  /** `translations: {"es": "<id>"}`: the same document in other languages on this host, by page id
   *  (the publisher resolves each twin's file to its id). Draws the language switch. Content. */
  translations?: Record<string, string>
}
/** What `links:` may say. `per-reader` shuts the page to anyone without their own link; `tracked`
 *  keeps the address open and counts the readers who came through their own link; `open` clears
 *  the stored setting. */
export const LINKS_MODES = ['per-reader', 'tracked', 'open'] as const
export type LinksMode = (typeof LINKS_MODES)[number]
export const FORWARD_MODES = ['off', 'signed-in', 'open'] as const
export type ForwardMode = (typeof FORWARD_MODES)[number]

/** Who sees a page's version number and past versions. */
export type PageHistory = 'admins' | 'everyone'
export const PAGE_HISTORY: readonly PageHistory[] = ['admins', 'everyone']

/** What a page is. A broadcast is its own kind, not a document with extra flags: it renders as a
 *  message card, opens only through per-reader links, keeps its media private, has comments off
 *  and no narration by default, and expires 90 days after publish unless kept. */
export type ArtifactKind = 'document' | 'broadcast' | 'file' | 'voice-ecard'
export const ARTIFACT_KINDS: readonly ArtifactKind[] = ['document', 'broadcast', 'file', 'voice-ecard']

/** Any media in a body: an image, a video or an audio clip, written as markdown image syntax. */
const MEDIA_IN_BODY = /!\[[^\]]*\]\(\s*<?([^)\s>]+)/g
/** A reference the publisher uploads before the page is finished: neither a URL, a site path nor
 *  an already-stored private file. */
const LOCAL_REF = /^(?![a-z][a-z0-9+.-]*:|\/|#)/i
/** A file already stored in the page's private store. */
const PRIVATE_REF_IN_BODY = /^private:/

/** A pack name, as a host registers one. */
export const PACK_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/

/** The longest `to:` a page may carry: a name or two, never a sentence. */
export const MAX_TO_CHARS = 60

/** A shelf's name: lowercase letters, digits and single hyphens, at most 32 characters. */
export const SHELF_NAME = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,31}$/

const KNOWN = new Set(['title', 'summary', 'subtitle', 'to', 'template', 'format', 'audience', 'cover', 'id', 'voice', 'narration', 'timings', 'narrationHash', 'password', 'access', 'state', 'theme', 'pack', 'toc', 'shelf', 'definitions', 'change', 'comments', 'comments_visible', 'links', 'media', 'comment_name', 'history', 'forward', 'goal', 'mark', 'lang', 'translations', 'file', 'asks', ...VOICE_ECARD_KEYS])

export function parseArtifactSource(
  text: string,
  /** The kind a file that leaves `template:` out is read as: the stored page's kind on a
   *  republish, so a broadcast stays one (sticky, like `links:`). Default `document`. */
  opts: { defaultKind?: ArtifactKind } = {},
): { ok: true; meta: ArtifactMeta; body: string } | { ok: false; error: string } {
  const { data, content, matter: header } = matter(text)
  const d = data as Record<string, unknown>
  for (const k of Object.keys(d)) {
    if (!KNOWN.has(k)) return { ok: false, error: `front matter has an unknown key: ${k}` }
  }
  for (const k of ['title', 'summary'] as const) {
    const v = d[k]
    if (typeof v !== 'string' || !v.trim()) return { ok: false, error: `front matter is missing ${k}` }
  }
  const template = d.template ?? opts.defaultKind ?? 'document'
  if (!ARTIFACT_KINDS.includes(template as ArtifactKind)) return { ok: false, error: 'template must be document, broadcast, file or voice-ecard' }
  const meta: ArtifactMeta = {
    title: String(d.title).trim(),
    summary: String(d.summary).trim(),
    template: template as ArtifactKind,
  }
  if (d.format !== undefined && d.format !== null) {
    if (d.format !== 'deck') return { ok: false, error: 'format must be deck, or left out' }
    if (meta.template !== 'document') return { ok: false, error: 'format: deck belongs to an ordinary page: drop template' }
    meta.format = 'deck'
  }
  // A broadcast opens only through each person's own link: a door or a shared thread of comments
  // would make it something else, so those lines are refused in words rather than dropped.
  if (meta.template === 'broadcast') {
    if (d.access !== undefined && d.access !== null) return { ok: false, error: 'a broadcast opens only through each person\'s own link: drop access' }
    if (d.password !== undefined && d.password !== null) return { ok: false, error: 'a broadcast opens only through each person\'s own link: drop password' }
    if (d.comments_visible === 'readers') return { ok: false, error: 'a broadcast keeps each person\'s comments to the owner: drop comments_visible: readers' }
  }
  // A file page IS its file: no body, no door, no comments, no narration and no cover. Per-reader
  // links and private storage are what it is, whatever the file says or leaves out.
  if (meta.template === 'file') {
    for (const k of ['access', 'password', 'state', 'comments', 'voice', 'narration', 'timings', 'cover'] as const)
      if (d[k] !== undefined && d[k] !== null) return { ok: false, error: `a file page holds one file: drop ${k}` }
    if (content.trim()) return { ok: false, error: 'a file page holds one file: drop the body' }
    const f = parseFileBody(d.file)
    if (!f.ok) return { ok: false, error: f.error }
    meta.file = f.file
    meta.links = 'per-reader'
    meta.privateMedia = true
  } else if (d.file !== undefined && d.file !== null) return { ok: false, error: 'file: belongs to template: file' }
  // A voice eCard is an envelope, a voice and a timed letter: its own lines, refused anywhere else.
  let voiceEcardTimings: string | undefined
  if (meta.template === 'voice-ecard') {
    const c = parseVoiceEcard(d, content, header)
    if (!c.ok) return { ok: false, error: c.error }
    meta.voiceEcard = c.voiceEcard
    voiceEcardTimings = c.timingsUrl
  } else {
    for (const k of VOICE_ECARD_KEYS) if (d[k] !== undefined && d[k] !== null) return { ok: false, error: `${k}: belongs to template: voice-ecard` }
  }
  for (const k of ['subtitle', 'audience', 'cover', 'id', 'voice', 'narration', 'timings', 'narrationHash', 'password'] as const) {
    const v = d[k]
    if (typeof v === 'string' && v) meta[k] = v
  }
  // A voice eCard's inline timings live in meta.voiceEcard; only an address is kept where narration keeps one.
  if (meta.template === 'voice-ecard') {
    if (voiceEcardTimings) meta.timings = voiceEcardTimings
    else delete meta.timings
  }
  if (d.to !== undefined && d.to !== null) {
    const to = typeof d.to === 'string' ? d.to.trim() : ''
    if (!to || to.length > MAX_TO_CHARS || /[\r\n]/.test(to)) return { ok: false, error: `to must be one line naming who the page is for, 1 to ${MAX_TO_CHARS} characters` }
    meta.to = to
  }
  if (d.change !== undefined && d.change !== null) {
    if (typeof d.change !== 'string') return { ok: false, error: 'change must be one line of text' }
    if (d.change.trim()) meta.change = d.change.replace(/\s+/g, ' ').trim()
  }
  if (d.access !== undefined) {
    if (d.access !== 'public' && !ACCESS_LEVELS.includes(d.access as Access))
      return { ok: false, error: `access must be one of: public, ${ACCESS_LEVELS.join(', ')}` }
    meta.access = d.access as Access | 'public'
  }
  if (d.links !== undefined && d.links !== null) {
    if (!LINKS_MODES.includes(d.links as LinksMode)) return { ok: false, error: 'links must be per-reader, tracked or open' }
    if (d.links !== 'open' && (meta.password || meta.access)) return { ok: false, error: `${d.links} links stand alone: drop password and access` }
    // A broadcast and a file page ARE per-reader: a door that opened them to anyone would make them
    // something else, so saying otherwise is refused rather than quietly overridden below.
    if (d.links !== 'per-reader' && (meta.template === 'broadcast' || meta.template === 'file'))
      return { ok: false, error: `a ${meta.template} opens only through each person's own link: drop links: ${d.links}` }
    meta.links = d.links as LinksMode
  }
  if (d.media !== undefined && d.media !== null) {
    if (d.media !== 'private') return { ok: false, error: 'media must be private' }
    meta.privateMedia = true
  }
  if (d.comment_name !== undefined && d.comment_name !== null) {
    if (d.comment_name !== 'required') return { ok: false, error: 'comment_name must be required' }
    meta.commentName = 'required'
  }
  if (d.forward !== undefined && d.forward !== null) {
    if (!FORWARD_MODES.includes(d.forward as ForwardMode)) return { ok: false, error: 'forward must be off, signed-in or open' }
    meta.forward = d.forward as ForwardMode
  }
  if (d.mark !== undefined && d.mark !== null && meta.template !== 'voice-ecard') {
    if (d.mark !== 'none') return { ok: false, error: 'mark must be none (it hides the brand mark on this page)' }
    meta.mark = 'none'
  }
  if (d.shelf !== undefined && d.shelf !== null) {
    if (typeof d.shelf !== 'string' || !SHELF_NAME.test(d.shelf)) return { ok: false, error: 'shelf must be a short lowercase name, like proposals or board-papers (letters, digits and hyphens, at most 32)' }
    meta.shelf = d.shelf
  }
  if (d.lang !== undefined && d.lang !== null) {
    const l = parseLang(d.lang)
    if (!l.ok) return { ok: false, error: l.error }
    meta.lang = l.lang
  }
  if (d.translations !== undefined && d.translations !== null) {
    const t = parseTranslations(d.translations)
    if (!t.ok) return { ok: false, error: t.error }
    if (Object.keys(t.translations).length) meta.translations = t.translations
  }
  if (d.goal !== undefined && d.goal !== null) {
    const g = parseGoal(d.goal)
    if (!g.ok) return { ok: false, error: g.error }
    meta.goal = g.goal
  }
  // Errors name the line in the FILE: the body's lines are counted after the front matter's.
  const offset = text.endsWith(content) ? (text.slice(0, text.length - content.length).match(/\n/g) ?? []).length : 0
  const hidden = commentProblem(content)
  if (hidden) return { ok: false, error: `line ${hidden.line + offset}: ${hidden.why}` }
  if (meta.format === 'deck') {
    const wrong = deckProblems(content, meta, offset)
    if (wrong.length) return { ok: false, error: wrong.join(' ') }
  }
  // What a reader can press or answer is asked of the body the page draws. The media check below reads
  // the body as written: a private file named in a comment still counts.
  const drawn = readerMarkdown(content)
  {
    const why = checkGoalAgainstBody(meta.goal, drawn)
    if (why) return { ok: false, error: why }
  }
  if (meta.goal === 'listen' && !meta.voiceEcard?.audio) return { ok: false, error: 'goal: listen needs a voice eCard with audio: (a play that reaches the last word is the listen)' }
  if (d.theme !== undefined) {
    if (!THEME_MODES.includes(d.theme as ThemeMode)) return { ok: false, error: `theme must be one of: ${THEME_MODES.join(', ')}` }
    meta.theme = d.theme as ThemeMode
  }
  if (d.pack !== undefined && d.pack !== null) {
    if (typeof d.pack !== 'string' || !PACK_NAME.test(d.pack)) return { ok: false, error: 'pack must be a pack name: lowercase letters, digits and dashes, up to 40 characters' }
    meta.pack = d.pack
  }
  if (d.history !== undefined && d.history !== null) {
    if (!PAGE_HISTORY.includes(d.history as PageHistory)) return { ok: false, error: `history must be one of: ${PAGE_HISTORY.join(', ')}` }
    meta.history = d.history as PageHistory
  }
  if (d.toc !== undefined) {
    if (typeof d.toc !== 'boolean') return { ok: false, error: 'toc must be true or false' }
    meta.toc = d.toc
  }
  if (d.definitions !== undefined) {
    const r = parseDefinitions(d.definitions)
    if (!r.ok) return { ok: false, error: r.error }
    if (r.definitions.length) meta.definitions = r.definitions
  }
  if (d.state !== undefined) {
    const s = parseStateConfig(d.state)
    if (!s.ok) return { ok: false, error: s.error }
    meta.state = s.state
  }
  // A reply on a voice eCard is a shared comment, so a voice eCard takes them from anyone unless the file says
  // otherwise. (Never written back into `d`: gray-matter caches what it parsed.)
  const commentsLine = d.comments ?? (meta.template === 'voice-ecard' ? 'anyone' : undefined)
  if (commentsLine !== undefined && commentsLine !== null) {
    // A bare `off` is a string in YAML 1.2, but `false` is a boolean and means the same thing.
    const c = commentsLine === false ? 'off' : commentsLine
    if (!COMMENTS_MODES.includes(c as CommentsMode)) return { ok: false, error: `comments must be one of: ${COMMENTS_MODES.join(', ')}` }
    meta.comments = c as CommentsMode
  }
  if (d.comments_visible !== undefined && d.comments_visible !== null) {
    if (d.comments_visible !== 'owner' && d.comments_visible !== 'readers') return { ok: false, error: 'comments_visible must be owner or readers' }
    meta.commentsVisible = d.comments_visible
  }
  if (d.asks !== undefined && d.asks !== null) {
    const r = parseAsks(d.asks)
    if (!r.ok) return { ok: false, error: r.error }
    if (r.asks.length) meta.asks = r.asks
  }
  for (const id of askcardIds(drawn)) if (!meta.asks?.some((a) => a.id === id)) return { ok: false, error: `the askcard slot "${id}" names no ask in asks:` }
  if (meta.template === 'broadcast') {
    // Per-reader links are what a broadcast is, whatever the file says or leaves out.
    meta.links = 'per-reader'
    const refs = [...content.matchAll(MEDIA_IN_BODY)].map((m) => m[1]).filter((r) => LOCAL_REF.test(r) || PRIVATE_REF_IN_BODY.test(r))
    // The publisher uploads a local file privately only when the file itself says `media: private`,
    // so a broadcast that would send one up in public is refused before anything is uploaded.
    if (!meta.privateMedia && refs.some((r) => LOCAL_REF.test(r)))
      return { ok: false, error: 'a broadcast keeps its media private: add media: private so the publisher uploads it privately' }
    // A remote URL alone stores nothing here, so only a stored private file or a local one counts.
    if (refs.length) meta.privateMedia = true
  }
  // Only the per-reader page resolves private media, so on any other page it would ship broken.
  if (meta.privateMedia && meta.links !== 'per-reader') return { ok: false, error: 'media: private needs links: per-reader' }
  // People on one broadcast never see each other's comments, so a per-reader page cannot share them.
  if (meta.links === 'per-reader' && meta.commentsVisible === 'readers')
    return { ok: false, error: 'a per-reader page keeps each reader\'s comments to the owner: drop comments_visible: readers' }
  // /<id>/v/<n> of a per-reader page is never served, so the history list would be dead links.
  if (meta.history === 'everyone' && meta.links === 'per-reader')
    return { ok: false, error: 'a per-reader page serves no past versions: drop history: everyone' }
  // A page anyone can open is forwarded by its own address: forward links are for per-reader pages.
  if (meta.forward && meta.links !== 'per-reader') return { ok: false, error: 'forward needs links: per-reader' }
  if (meta.commentName && meta.links !== 'per-reader') return { ok: false, error: 'comment_name: required needs links: per-reader' }
  if (meta.asks && meta.links !== 'per-reader') return { ok: false, error: 'asks needs links: per-reader' }
  // Widgets declare their own slots, so a notes block (and a checklist with send) is merged into state: here, before the
  // page is stored, and the state API and the republish shape checks see it like any slot.
  const w = scanWidgets(drawn, offset, meta)
  if (!w.ok) return { ok: false, error: w.error }
  const noted = mergeWidgetState(meta.state, w.notes)
  if (!noted.ok) return { ok: false, error: noted.error }
  const merged = mergeChecklistState(noted.state, w.checklists)
  if (!merged.ok) return { ok: false, error: merged.error }
  const withComments = mergeCommentsState(merged.state, meta.comments, meta.commentsVisible)
  if (!withComments.ok) return { ok: false, error: withComments.error }
  if (withComments.state) meta.state = withComments.state
  const withAsks = mergeAsksState(meta.state, meta.asks)
  if (!withAsks.ok) return { ok: false, error: withAsks.error }
  if (withAsks.state) meta.state = withAsks.state
  return { ok: true, meta, body: content }
}
