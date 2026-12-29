// The artifacts routes, built once per instance from its config. An instance's
// app/a/[id]/page.tsx and app/api/artifacts/*/route.ts are one-line re-exports of
// what this returns, so the shell owns the behaviour and the instance owns only
// the wiring: which store, which brand, which domain, which key.
import type { Metadata } from 'next'
import { revalidatePath } from 'next/cache'
import { notFound, redirect } from 'next/navigation'
import { NextRequest, NextResponse } from 'next/server'
import { callerOf, isPublisherAuthed, type OwnPass, type PublishAuth } from '../artifacts/auth.js'
import { keyOrOwner, type OwnerAuth } from './owner-auth.js'
import { ReaderShelves, shelvesFor, type ShelfConfig } from './reader-home.js'
import { ACTIVITY_MAX, activityOf, decodeCursor } from '../artifacts/activity.js'
import { ARTIFACT_KINDS, parseArtifactSource, type ArtifactKind } from '../artifacts/front-matter.js'
import { narrationText } from '../artifacts/narration.js'
import { readerMarkdown } from '../artifacts/hidden-comments.js'
import { ArtifactMarkdown, type EmbedCtx } from '../artifacts/render.js'
import { readCaptions } from '../artifacts/captions.js'
import { outlineOf, placesOf } from '../artifacts/deck.js'
import { DeckView } from '../artifacts/deck-view.js'
import { CHECKLIST_SLOT } from '../artifacts/checklist.js'
import { ArtifactDoor } from '../artifacts/door.js'
import { FileCard } from '../artifacts/file-card.js'
import { fileLinks } from '../artifacts/file-page.js'
import { isUnlocked, keyHash, unlockCookieName } from '../artifacts/unlock.js'
import { cleanNote, kindOf, type ArtifactRecord, type ArtifactStore, type VersionEntry } from '../artifacts/store.js'
import { effectiveWriters, shapeChanges } from '../artifacts/state.js'
import { COMMENTS_SLOT, type CommentsMode } from '../artifacts/comments.js'
import type { StateStore } from '../artifacts/state-store.js'
import { ASSET_DIGEST, ASSET_NAME, PRIVATE_REF, contentTypeFor, fileTypeFor, type ArtifactAssets } from '../artifacts/assets.js'
import { BrandGround } from '../brand/wrapper.js'
import { themedPack } from '../brand/theme.js'
import { showToc, tocOf, TocInline, TocRail } from '../artifacts/toc.js'
import { renderShareCard } from '../brand/share-card.js'
import { renderCardShare, cardGround, type CardShareInput } from '../brand/card-share.js'
import { shareVersion } from '../brand/share-version.js'
import type { BrandPack } from '../brand/pack.js'
import { ArtifactReader, type WordTiming } from '../reader/artifact-reader.js'
import { CommentLayer } from '../reader/comment-layer.js'
import { ReaderWatch } from '../reader/reader-watch.js'
import { UpdatedTime } from '../reader/updated-time.js'
import { FeedbackLeft, FeedbackWindow } from '../reader/feedback-window.js'
import { YourAnswers, type AskCtx } from '../widgets/ask-card.js'
import { perReaderGate, signInToAct, withPrivateNarration, withPrivateUrls, UNAVAILABLE, whoWrites } from './per-reader.js'
import { PerReaderDoor, AskForAccess, ASK_NOTE_MAX } from './per-reader-door.js'
import { ridCookieName, mintRenderToken, usableSecret, isUnfurlAgent, RID_COOKIE_MAX_AGE } from '../artifacts/recipients.js'
import type { RecipientsStore } from '../artifacts/recipients-store.js'
import { PageMenu, type PageRole } from '../reader/page-menu.js'
import type { PageSettings, SettingsFact } from '../reader/settings-sheet.js'
import { COMMENTS_MODES } from '../artifacts/comments.js'
import { newPageKey, type SettingsPatch } from '../artifacts/settings.js'
import { unlockedUrl } from '../artifacts/unlock.js'
import {
  ACCESS_LEVELS, GRANT_COOKIE, GRANT_TTL_SECONDS, decide, firstName, mintGrant, safeReturnPath, signInUrl, verifyGrant, verifyPass,
  type Access, type AllowEntry, type Reader,
} from '../artifacts/reader.js'
import { FLAG_KINDS, summarize, type FlagKind, type ReadersStore } from '../artifacts/readers-store.js'
import { readSecondsFor, wordCount, type ReaderEvent } from '../artifacts/read-alerts.js'
import type { ResolveEvent } from '../artifacts/resolve-digest.js'
import { AckDoor, ConfidentialBanner, ConfidentialLine, NO_PRINT_CSS, NotAllowedDoor, SignInDoor, Watermark, ackText } from '../artifacts/confidential.js'
import { ARTIFACT_ID_RE } from './ids.js'
import { Fragment } from 'react'
import { ogLocale } from '../artifacts/language.js'
import { frameWords, kickerIn, readInLabel } from '../artifacts/frame-words.js'
import { createStateRoutes } from './state-routes.js'
import { createRecipientsRoutes, type CheckMinter } from './recipients-routes.js'
import type { OutcomeThresholds } from '../artifacts/goal.js'
import { DeckBar } from '../reader/deck-bar.js'
import type { DeckAsk } from '../reader/deck-questions.js'
import { DeckNotesWindow } from '../reader/deck-notes-window.js'
import { QuietView } from '../reader/quiet-view.js'
import { VoiceEcard } from '../reader/voice-ecard.js'
import { readerGreeting } from '../artifacts/voice-ecard.js'
import { Recorder } from '../reader/recorder.js'
import { createRecordRoutes } from './record-routes.js'
import { RECORD_BATCH_ID, firstWaiting, type RecordStore } from '../artifacts/record-store.js'
import { dateLine, letterBlockId, letterText, recordingName, verseText, voiceEcardLook, voiceEcardWords } from '../artifacts/voice-ecard-page.js'
import { PageAnalytics } from '../reader/page-analytics.js'
import { analyticsPlan, type AnalyticsConfig } from '../reader/analytics-plan.js'
import { createPersonalRoutes } from './personal-routes.js'
import { createVoiceRoutes } from './voice-routes.js'
import type { PersonalStore } from '../artifacts/personal-store.js'
import type { Transcriber } from '../artifacts/transcribe.js'
import { guardRouteTable } from './backend-auth.js'
import { fetchSends } from '../analytics/index.js'
import { ArtifactsTile, themeFromPageVars, type HubPage } from '../owner/index.js'

export type ArtifactRoutesConfig = {
  /** HubHome's Waiting on: after how many days an unopened send is waiting. Default 3. */
  ownerQuietDays?: number
  store: ArtifactStore
  /** Where readers' answers live. Without it every state route answers 501. */
  state?: StateStore
  /** Where signed-in readers' personal notes live. Read ONLY by the reader's own /personal
   *  handlers, never by any publisher route. Without it every reader's notes stay on their device. */
  personal?: PersonalStore
  /** Where uploaded files go. Optional; without it PUT_ASSET answers 501. */
  assets?: ArtifactAssets
  brand: BrandPack
  /** Other packs a page may choose by name with `pack: <name>` in its front matter. A name this
   *  host does not know falls back to `brand`, so a page never fails to render over its look. */
  packs?: Record<string, BrandPack>
  /** Choose a page's pack on the host, ahead of its front matter: for a page whose file cannot
   *  carry the line, or a look the host decides. Undefined means no opinion. */
  packFor?: (artifact: ArtifactRecord) => BrandPack | undefined
  /** `true`: this host shows a page that says `format: deck` as slides. Off, publishing one is
   *  refused, and a deck already stored is shown as an ordinary page. */
  decks?: boolean
  /** The host that serves a 200, e.g. https://artifacts.example.com. No trailing slash. */
  siteUrl: string
  /** The embed page of this host's Supersuit Session demo (an https URL, e.g.
   *  https://example.com/simulator/embed), for ```simulator blocks. Without it a block shows its
   *  caption only. No default: this package points at nobody's service. */
  simulatorEmbed?: string
  /** The embed page of this host's Messages phone (an https URL), for ```messages blocks: a
   *  `chat=<id>` opens one thread. Without it a block shows its caption only. No default. */
  messagesEmbed?: string
  /** The embed page of this host's interactive figures (an https URL, e.g.
   *  https://example.com/figures/embed), for ```figure blocks: `figure=<id>` opens one. Without it
   *  a block shows its caption only. No default. */
  figureEmbed?: string
  /** The embed page of this host's Helm player (an https URL), for ```helm blocks: `scene=<id>`
   *  plays one, `autoplay=true` when the block asks. Without it a block shows its caption only. No default. */
  helmEmbed?: string
  /** Read at request time, so a rotated key needs no rebuild. */
  publishKey: () => string | undefined
  /** Verifies publisher passes (`p1`, see artifacts/publisher.ts): a signed, hour-long stand-in
   *  for the publish key, minted for one person by an authority that knows who may publish here.
   *  Read at request time. Without it, or without `publisherHost`, passes are refused. */
  publisherSecret?: () => string | undefined
  /** The hostname a publisher pass must name, e.g. artifacts.example.com. Set it only on a host
   *  that opts in to passes. */
  publisherHost?: string
  /** A personal hub's own door for passes (supersuit-dev#6557): the secret the sign-in authority signs
   *  passes for THIS hub with, and no other hub's. A pass must name this hub (siteUrl's hostname), and
   *  its holder must be `ownerEmail` or one of `admins`, checked on every call. Read at request time;
   *  without it only the publish key works. Not for a host that sets publisherSecret. */
  ownPassSecret?: () => string | undefined
  /** On a host whose list lives elsewhere (a company hub), asked on EVERY reader link made by pass, so
   *  someone removed is refused on their next mint. Throw when it cannot be reached: nothing is made. */
  checkMinter?: CheckMinter
  /** Share image when an artifact has no cover. Absolute or site-relative. */
  defaultShareImage?: string
  /** Where a page lives under the origin. '/' on a dedicated host (artifacts.<name>/<id>);
   *  '/a/' when the instance is a route inside a larger site. Default '/'. */
  pagePrefix?: string
  /** Read one request cookie by name. Default reads through next/headers; tests inject one. */
  readCookie?: (name: string) => Promise<string | undefined>
  /** Read one request header by name (the per-reader page reads `user-agent`, so an unfurl fetcher
   *  is never handed a signed media URL). Default reads through next/headers; tests inject one. */
  readHeader?: (name: string) => Promise<string | undefined>
  /** The record for gated pages (`access:` in front matter). Without it a gated page stays shut
   *  to everyone, never open: failing closed is the only safe default for a confidential page. */
  readers?: ReadersStore
  /** Shared with the sign-in authority, which mints the pass. Read at request time. */
  readerSecret?: () => string | undefined
  /** The sign-in authority's origin; readers go to `<signInOrigin>/artifact/sign-in?to=<page>`.
   *  No default: without it a gated page shows its door with no way through (fails closed). */
  signInOrigin?: string
  /** The line on the sign-in door, for a host whose readers do not sign in with a Freedom
   *  account. Default names the Freedom account. */
  signInNote?: string
  /** Who the banner says grants access, e.g. "Example Co". Default the brand name. */
  owner?: string
  /** The address the state routes' rate limit counts by. Default reads the first hop of
   *  `x-forwarded-for`, which is correct on Vercel (it overwrites XFF with the real client IP)
   *  and wrong behind any other proxy that appends rather than replaces; pass this there. */
  clientIp?: (req: NextRequest) => string
  /** The page owner's sign-in email. Signed in as them, a page shows every shared comment with
   *  its writer's name, whatever `comments_visible:` says. Without it nobody is the owner, and
   *  the publisher reads comments through /responses. */
  ownerEmail?: string
  /** Sign-in emails, besides `ownerEmail`, of the people who administer this host's pages. They
   *  see a page's version history; with `history: 'admins'` (the default) nobody else does. */
  admins?: readonly string[]
  /** Who sees a page's past versions and its version number: Version history in the page menu,
   *  every `/<id>/v/<n>`, and "Version N" on the line under the summary (0.41.0; to everyone else
   *  that line is only "Updated <minute>"). `'admins'` (default): only `ownerEmail` and `admins`, signed in; to everyone
   *  else the History control is absent and a past version is not found, because an earlier draft
   *  can hold what the current one was edited to remove. `'everyone'`: every reader who can open
   *  the page, which was the only behaviour before 0.21.0. */
  history?: 'admins' | 'everyone'
  /** Turns a reader's voice memo into text on the server, so the service's key never reaches a
   *  browser: `deepgramTranscriber(key)` or `openaiTranscriber(key)` from `./artifacts`, or your
   *  own. Without it the transcribe route answers 404 and readers get the browser's live
   *  transcript, or an empty box to type into. */
  transcribe?: Transcriber
  /** Told when a reader's state on a gated page changes: after a reading heartbeat is recorded,
   *  after a signed-in person is refused at the door, and for every listed reader when the host
   *  runs `sweepReaders()`. The host decides what, if anything, to do (`readAlertsDue` turns an
   *  event into the alerts worth sending). Awaited, and anything it throws is swallowed: a broken
   *  sink never costs a reader their page or their record. Without it nothing extra is read. */
  onReaderEvent?: (event: ReaderEvent) => void | Promise<void>
  /** Told after a comment thread is resolved or reopened (0.34.0): the page, the whole thread, the
   *  resolution (null on reopen) and who did it. Pass `createResolveDigests(...).onResolve` to email
   *  each signed-in commenter one digest per burst of resolving. Awaited; anything it throws is
   *  logged and swallowed, so the resolve itself always lands. */
  onResolve?: (event: ResolveEvent) => void | Promise<void>
  /** The read-only lines under the controls in the page menu's Share settings sheet (0.31.0), for
   *  a host that knows more than the package about how its pages are found: its robots.txt, who
   *  its sign-in admits. Given, its rows REPLACE the package's own two (what a stranger with the
   *  bare URL sees, and search engines). Called only for the owner and admins; a throw falls back
   *  to the package's rows. */
  shareFacts?: (artifact: ArtifactRecord) => SettingsFact[] | Promise<SettingsFact[]>
  /** Who each per-reader page was sent to (recipients-store.ts). Without it, or without
   *  `recipientSecret`, a `links: per-reader` page is shut to everyone. */
  recipients?: RecipientsStore
  /** The recorder's batches (0.74.0, record-store.ts): `/record/<batch>` and `/api/record/...`.
   *  Without it those routes answer 501 and the page 404. */
  record?: RecordStore
  /** Signs per-reader links and render tokens. At least 32 characters. Read at request time. */
  recipientSecret?: () => string | undefined
  /** The thresholds `GET /views` measures each send's outcome by (issue #12), over the package's
   *  OUTCOME_THRESHOLDS: `readSeconds` (default 30) and `returnGapMs` (default an hour). */
  outcomeThresholds?: Partial<OutcomeThresholds>
  /** Product analytics for this host's pages (0.50.0): PostHog with session replay, heatmaps,
   *  autocapture, scroll depth on leave, and section_viewed / narration_* events. Without a key no
   *  page loads any analytics script. Never records the owner or an admin, never a link-preview
   *  fetcher, never a past version; identifies a reader only on a gated page (their email) or a
   *  per-reader link (its recipient id alone, never the label). See reader/analytics-plan.ts. */
  /** Whether readers see a "Made with Supersuit" credit (a voice eCard's envelope and letter).
   *  Default true. False is a hub-wide setting for an operator who does not tell readers what
   *  made the page; a page's own `mark:` can only turn the credit off, never back on. */
  supersuitCredit?: boolean
  /** The shelves a signed-in reader's home groups the pages shared with them on (issue #15), in
   *  order: `name` is what a page's `shelf:` says, `title` what readers see. A page naming a shelf
   *  not listed here still gets one, after these; a page naming none goes on "Other pages". */
  shelves?: ShelfConfig[]
  analytics?: AnalyticsConfig | null
}

/** Ids are 8 chars from the safe alphabet; anything else is not a page and never reaches the store. */
export const ARTIFACT_ID = ARTIFACT_ID_RE

type Params = { params: Promise<{ id: string }> }
type PageProps = Params & { searchParams?: Promise<{ key?: string | string[]; r?: string | string[]; as?: string | string[]; view?: string | string[]; notes?: string | string[] }> }
type VersionParams = { params: Promise<{ id: string; n: string }> }
type VersionProps = VersionParams & { searchParams?: Promise<{ key?: string | string[]; r?: string | string[] }> }
/** `slides` is where a deck being read as one page is shown as slides. */
type Rec = NonNullable<Awaited<ReturnType<ArtifactStore['get']>>> & { slides?: string; signed?: ReadonlyMap<string, string> }
/** A version number as it appears in a URL: no zero, no leading zero, so each version has one address. */
const VERSION_N = /^[1-9]\d{0,5}$/

/** How long a broadcast lives when nobody gave it a date: 90 days from its first publish, unless
 *  the owner taps Keep (`expires: null` on the recipients route). */
export const BROADCAST_TTL_MS = 90 * 24 * 60 * 60 * 1000

/** Media in a body, as markdown image syntax: what an unfurl fetcher's copy of a page leaves out. The
 *  hidden comments go first: one in a description can hold a link, and cutting there would split it. */
const MEDIA_MD = /!\[[^\]]*\]\([^)]*\)/g
const withoutMedia = (md: string) => readerMarkdown(md).replace(MEDIA_MD, '')
/** A colour from a pack, only if it is plainly a colour: it is written into a raw HTML answer. */
const SAFE_COLOUR = /^(#[0-9a-f]{3,8}|[a-z]+|rgba?\([0-9.,\s%]+\))$/i

/** The page mark's height from a pack, or null for the default 32 px (`h-8`, the markup every hub
 *  had before supersuit-dev#5056). Only a whole-ish number from 8 to 400 is written into a page. */
export function pageMarkHeight(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 8 || v > 400) return null
  const h = Math.round(v)
  return h === 32 ? null : h
}

/** What a host with no private store answers to private media, in words that say what to set up. */
const NO_PRIVATE_STORE = 'this host keeps no private store, so media: private is refused and nothing was published. Give createArtifactAssets a privateBucket (its own bucket, never the public one) to keep private media'

async function defaultReadCookie(name: string): Promise<string | undefined> {
  const { cookies } = await import('next/headers')
  return (await cookies()).get(name)?.value
}

/** A header the request did not send reads as '' (so an agent that sends none is treated as a
 *  fetcher); a header that cannot be read at all, outside a request, reads as undefined. */
async function defaultReadHeader(name: string): Promise<string | undefined> {
  const { headers } = await import('next/headers')
  return (await headers()).get(name) ?? ''
}

/** `?as=reader` on a page's address: the owner's preview of the page as a reader sees it. */
function wantsReaderView(sp: { as?: string | string[] }): boolean {
  return (Array.isArray(sp.as) ? sp.as[0] : sp.as) === 'reader'
}

/** `?notes=1` on a deck's address: the presenter's notes. */
function wantsNotes(sp: { notes?: string | string[] }): boolean {
  return (Array.isArray(sp.notes) ? sp.notes[0] : sp.notes) === '1'
}
/** Set at the door of a deck's notes, to its page id, and read once where the sign-in lands. The sign-in
 *  side takes a page's own address and drops the rest of it, so the way back is kept here. */
const NOTES_BACK_COOKIE = 'artifact_back'

/** The owner's bar while previewing as a reader. Never spoken, never on a reader's page. */
function ViewingAsReader({ back }: { back: string }) {
  return (
    <div data-viewing-as-reader data-nospeak className="fixed inset-x-0 top-3 z-50 flex justify-center px-3">
      <p className="m-0 rounded-full border border-[color:var(--a-line-strong)] bg-[color:var(--a-surface)] px-4 py-1.5 font-sans text-xs text-[color:var(--a-strong)] shadow-lg">
        Viewing as a reader · <a href={back} className="underline">Back to your view</a>
      </p>
    </div>
  )
}

/** The same bar on a deck: a thin line over every slide (deck-view.tsx). */
function ViewingDeckAsReader({ back }: { back: string }) {
  return <p data-viewing-as-reader data-deck-notice="" data-nospeak>Viewing as a reader · <a href={back}>Back to your view</a></p>
}

/** Is this drawn as slides? A deck covers the screen, so what must be seen over it goes inside it. */
const isDeck = (a: { format?: string }) => a.format === 'deck'

export function createArtifactRoutes(config: ArtifactRoutesConfig) {
  const { store: kept, siteUrl } = config
  // An unpublished page (0.48.0) is KEPT, versions, comments and files all, and served to nobody:
  // every reader-facing path reads through this view, which does not see it. The publisher's own
  // routes (POST, GET, DELETE, the uploads) read `kept`, so the page can be put back or destroyed.
  // With decks off, a stored deck is an ordinary page to everything that draws or serves it.
  const store: ArtifactStore = { ...kept, get: async (id) => {
    const a = await kept.get(id)
    if (!a || a.unpublishedAt) return null
    return a.format && config.decks !== true ? { ...a, format: undefined } : a
  } }
  // The pack as configured draws the share card; the page paints with its theme variables, so a
  // page follows its light, dark or system mode (brand/theme.ts).
  const pack = config.brand
  const brand = themedPack(pack)
  /** The pack one page renders in: the host's choice, then the page's `pack:`, then the default. */
  const looks = new Map<BrandPack, { pack: BrandPack; brand: BrandPack }>()
  function lookOf(a: ArtifactRecord): { pack: BrandPack; brand: BrandPack } {
    const p = config.packFor?.(a) ?? (a.pack ? config.packs?.[a.pack] : undefined) ?? pack
    let l = looks.get(p)
    if (!l) looks.set(p, (l = { pack: p, brand: themedPack(p) }))
    return l
  }
  const prefix = config.pagePrefix ?? '/'
  const pageUrl = (id: string) => `${siteUrl}${prefix}${id}`
  const pagePath = (id: string) => `${prefix}${id}`
  const absolute = (p?: string) => (p ? (/^https?:\/\//.test(p) ? p : `${siteUrl}${p}`) : undefined)
  // The version in the URL is what makes a re-publish show up: every unfurler caches by URL.
  const signInOrigin = config.signInOrigin
  const owner = config.owner ?? brand.name
  // The embed page of each player this host serves, for every ArtifactMarkdown below.
  // A page of this hub itself is never live in a ```page block.
  const ownHost = new URL(siteUrl).hostname
  const embeds: EmbedCtx = {}
  for (const [kind, url] of [['simulator', config.simulatorEmbed], ['messages', config.messagesEmbed], ['figure', config.figureEmbed], ['helm', config.helmEmbed]] as const)
    if (url) embeds[kind] = { embed: url }
  const ownerEmail = config.ownerEmail?.trim().toLowerCase()
  const admins = new Set([ownerEmail, ...(config.admins ?? []).map((e) => e.trim().toLowerCase())].filter((e): e is string => !!e))
  /** Whether this reader may see this page's version number and past versions: the page's own
   *  `history:` line when it has one, else the host's (config `history`). Admins always may. */
  const seesHistory = (a: Pick<ArtifactRecord, 'history' | 'links'>, reader: Reader | null) => {
    // A per-reader page serves no past versions, and `links:` is sticky host-side state a later
    // file need not repeat, so the parser's refusal cannot catch every case: ignore the line here.
    const page = a.history === 'everyone' && a.links === 'per-reader' ? undefined : a.history
    return (page ?? config.history) === 'everyone' || (!!reader && admins.has(reader.email.trim().toLowerCase()))
  }
  const readerSecret = () => config.readerSecret?.()
  /** Who this reader is to this host's pages: the page menu's role. Owner and admins share a menu. */
  const roleOf = (reader: Reader | null): PageRole => {
    if (!reader) return 'visitor'
    const email = reader.email.trim().toLowerCase()
    return email === ownerEmail ? 'owner' : admins.has(email) ? 'admin' : 'reader'
  }
  const isAdmin = (reader: Reader | null) => roleOf(reader) === 'owner' || roleOf(reader) === 'admin'
  const signOutUrl = (id: string) => `/api/reader/leave?to=${encodeURIComponent(pagePath(id))}`
  // Signing out alone cannot change the account: the authority still holds the Google session
  // and vouches for it again on the next sign-in. This leaves AND sends them to choose one.
  const switchUrl = (id: string) => (signInOrigin ? `${signOutUrl(id)}&switch=1` : signOutUrl(id))
  // `v` is shareVersion(): the page's updatedAt and a hash of what the image draws (issue #25).
  const shareCardUrl = (id: string, v: string) => `${pageUrl(id)}/share.png?v=${encodeURIComponent(v)}`
  /** What a voice eCard's share image draws: the page's to:, its from:, occasion, envelope and art,
   *  the voice cue, the language and the credit. One function for the image and for its ?v=. */
  function cardShareInput(a: ArtifactRecord, look: { pack: BrandPack; brand: BrandPack }): CardShareInput {
    const spec = a.voiceEcard!
    const credit = spec.mark && a.mark !== 'none' && config.supersuitCredit !== false
    const art = [{ url: a.cover, wrap: true }, { url: spec.inner, wrap: false }, { url: spec.background, wrap: false }]
      .flatMap((s) => (s.url ? [{ url: absolute(s.url)!, wrap: s.wrap }] : []))
    return {
      to: a.to ?? '', from: spec.from, occasion: spec.occasion, audio: !!spec.audio, lang: a.lang,
      ground: cardGround(spec.envelope, look.pack), wordmark: credit ? frameWords(a.lang).card.madeWith : look.brand.name, art,
      ...(spec.seal ? { seal: { url: absolute(spec.seal)!, wrap: false } } : {}),
    }
  }
  /** The ?v= of a page's share image: for a card what cardShareInput draws, else the title card's
   *  inputs (the title, to:, the language), each with the look it is drawn in. */
  function shareImageVersion(a: ArtifactRecord, look: { pack: BrandPack; brand: BrandPack }): string {
    const drawn = kindOf(a) === 'voice-ecard' && a.voiceEcard ? cardShareInput(a, look) : { title: a.title, to: a.to, lang: a.lang }
    return shareVersion(a.updatedAt, { look: look.pack.name, ...drawn })
  }
  // Readers' recordings are played through short-lived signed URLs, issued only beside the comment
  // or note they belong to; a host whose assets cannot sign them shows no play control.
  const audioUrl = config.assets?.audioUrl ? (id: string, path: string) => config.assets!.audioUrl!(id, path) : undefined
  // The hub's own list is its owner and admins, the same people its panel already trusts.
  const ownPass: OwnPass | undefined = config.ownPassSecret
    ? { secret: config.ownPassSecret, host: new URL(siteUrl).hostname, allows: (email) => admins.has(email) }
    : undefined
  const publishAuth: PublishAuth = { publishKey: config.publishKey, publisherSecret: config.publisherSecret, publisherHost: config.publisherHost, ownPass }
  const authed = (request: Request) => isPublisherAuthed(request, publishAuth)
  /** The owner panel's endpoints: the publish key, or the owner or an admin signed in (owner-auth.ts). */
  const ownerAuth: OwnerAuth = { authed, readerSecret, isAdmin, siteUrl }
  const stateRoutes = createStateRoutes({
    store, state: config.state, readers: config.readers, readerSecret, recipients: config.recipients, recipientSecret: config.recipientSecret, publishKey: config.publishKey,
    publisherSecret: config.publisherSecret, publisherHost: config.publisherHost, ownPass, pageUrl, signInOrigin, siteUrl,
    clientIp: config.clientIp, ownerEmail: config.ownerEmail, admins: config.admins, audioUrl, onResolve: config.onResolve,
    decks: config.decks,
  })
  const recipientsRoutes = createRecipientsRoutes({
    store, recipients: config.recipients, recipientSecret: config.recipientSecret, publishKey: config.publishKey,
    state: config.state, assets: config.assets, pageUrl, authed, caller: (request) => callerOf(request, publishAuth), checkMinter: config.checkMinter, readerSecret, isAdmin, signInOrigin, siteUrl, outcomes: config.outcomeThresholds,
  })
  const recordRoutes = createRecordRoutes({ record: config.record, assets: config.assets, ownerAuth, siteUrl })
  const personalRoutes = createPersonalRoutes({ store, personal: config.personal, readers: config.readers, readerSecret, pageUrl, signInOrigin, siteUrl, audioUrl })
  const voiceRoutes = createVoiceRoutes({
    store, state: config.state, personal: config.personal, readers: config.readers, assets: config.assets, transcribe: config.transcribe,
    readerSecret, pageUrl, signInOrigin, siteUrl, clientIp: config.clientIp,
  })

  // ---- Reader events (onReaderEvent). Nothing here runs, and nothing extra is read, without it.
  const wordsCache = new Map<string, { updatedAt: string; words: number }>()
  /** Words a reader reads on the page, cached per version so a heartbeat does not re-parse it. */
  function wordsOf(a: Rec): number {
    const c = wordsCache.get(a.id)
    if (c && c.updatedAt === a.updatedAt) return c.words
    const words = wordCount(narrationText(a))
    wordsCache.set(a.id, { updatedAt: a.updatedAt, words })
    return words
  }
  const same = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase()
  async function emitReaderEvent(e: Omit<ReaderEvent, 'url' | 'title' | 'words' | 'readSeconds' | 'at' | 'artifactId'>, a: Rec) {
    if (!config.onReaderEvent) return
    try {
      const words = wordsOf(a)
      await config.onReaderEvent({ ...e, artifactId: a.id, title: a.title, url: pageUrl(a.id), words, readSeconds: readSecondsFor(words), at: new Date().toISOString() })
    } catch {
      // A broken sink never costs a reader their page or their record.
    }
  }
  /** One reader's record on one page, read fresh, for an event. */
  async function readerSummary(id: string, email: string) {
    const [sessions, flags] = await Promise.all([config.readers!.sessions(id), config.readers!.flags(id)])
    return summarize(sessions, flags).readers.find((r) => same(r.email, email)) ?? null
  }

  /** Tell `onReaderEvent` about every listed reader of every gated page, opened or not, so a host
   *  can notice what has NOT happened (a page nobody opened). Run it from a daily job. Needs a
   *  readers store with `listed()`; without one, or without the hook, it does nothing. */
  async function sweepReaders(): Promise<{ pages: number; readers: number }> {
    const readers = config.readers
    if (!config.onReaderEvent || !readers?.listed) return { pages: 0, readers: 0 }
    let pages = 0
    let count = 0
    for (const p of await readers.listed()) {
      const a = ARTIFACT_ID.test(p.artifactId) ? await store.get(p.artifactId) : null
      if (!a?.access) continue
      pages += 1
      const [sessions, flags] = await Promise.all([readers.sessions(a.id), readers.flags(a.id)])
      const sums = summarize(sessions, flags).readers
      for (const entry of p.readers) {
        const summary = sums.find((r) => same(r.email, entry.email)) ?? null
        await emitReaderEvent({ kind: 'sweep', reader: { email: entry.email, name: entry.name ?? summary?.name ?? null }, summary, entry }, a)
        count += 1
      }
    }
    return { pages, readers: count }
  }

  /** The package's own read-only lines for the Share settings sheet, from the rule `serve` applies
   *  and the metadata it emits (every page is noindex, nofollow). */
  function defaultFacts(a: Rec): SettingsFact[] {
    const unfurl = 'The title, the summary and the share card'
    const stranger = a.access
      ? `${unfurl}, then a sign-in door. The body never reaches them.`
      : a.password ? `${unfurl}, then a door asking for the key.` : 'The whole page. The bare link is all anyone needs.'
    return [
      { label: 'A stranger with the bare URL sees', text: stranger },
      { label: 'Search engines', text: 'Hidden from search engines (noindex, nofollow). People find it only through a link someone sends.' },
    ]
  }

  /** The page's settings as the sheets show them, or null: null for anyone but the owner and the
   *  admins, and on a store that cannot change them, so no one else's page carries the list or
   *  the key. The settings endpoint answers in this same shape. */
  async function settingsFor(a: Rec, reader: Reader | null): Promise<PageSettings | null> {
    if (!isAdmin(reader) || !store.setSettings) return null
    const list = config.readers ? await config.readers.allowList(a.id).catch(() => []) : null
    let facts = defaultFacts(a)
    if (config.shareFacts) {
      try { facts = await config.shareFacts(a) } catch { /* the package's own lines stand */ }
    }
    const on = !!a.comments && a.comments !== 'off' && !!a.state && Object.hasOwn(a.state.slots, COMMENTS_SLOT)
    return {
      endpoint: `/api/artifacts/${a.id}/settings`,
      access: a.access ?? 'public',
      levels: config.readers ? ['public', 'freedom', 'invite'] : ['public'],
      password: !!a.password,
      link: !a.access && a.password ? unlockedUrl(pageUrl(a.id), a.password) : pageUrl(a.id),
      list: list ? list.map((e) => ({ email: e.email, ...(e.name ? { name: e.name } : {}) })) : null,
      comments: config.state ? (on ? a.comments! : 'off') : null,
      commentsVisible: a.commentsVisible ?? 'owner',
      gated: !!a.access,
      facts,
    }
  }

  /** The page menu for one reader on one page. Everything an item needs is decided here, and only
   *  what this reader may use is passed: the markdown source and the history list never reach a
   *  reader who may not have them, so the browser has nothing to hide.
   *  - Share: public and `freedom` pages for everyone; `invite` pages too, with the line that only
   *    the list can open it; a password page only for the owner and admins, with the key in the
   *    link, since only they hold it.
   *  - Version history: whoever `history` lets see past versions (admins by default).
   *  - Copy the markdown: the owner and admins.
   *  - Presenter's notes: on a deck, the owner, admins, and the owner's own link where they can sign in. */
  function Menu({ a, reader, shutOut, allow, comments, history, viewing, source, settings, perReader }: {
    a: Rec; reader: Reader | null; shutOut?: boolean; allow?: AllowEntry[]; perReader?: { owner: boolean }
    comments?: boolean; history?: VersionEntry[] | null; viewing?: number; source?: string | null
    settings?: PageSettings | null
  }) {
    const role = roleOf(reader)
    const admin = isAdmin(reader)
    const name = reader ? (firstName(reader, allow ?? []) ?? reader.email) : null
    // A per-reader page opens only from a reader's own link, so its address is useless to pass on:
    // a reader shares through a forward link, where the page allows one, and otherwise not at all.
    const forwardNote = a.forward === 'open' ? 'This link says it came from yours.' : 'Your name goes with this link.'
    const share = a.links === 'per-reader' && !admin
      ? (perReader && !perReader.owner && (a.forward === 'signed-in' || a.forward === 'open')
        ? { url: pageUrl(a.id), title: a.title, note: forwardNote, forward: `/api/artifacts/${a.id}/forward` }
        : null)
      : a.access
      ? { url: pageUrl(a.id), title: a.title, ...(a.access === 'invite' ? { note: 'Only people on the list can open it.' } : {}) }
      : a.password
        ? (admin ? { url: `${pageUrl(a.id)}?key=${encodeURIComponent(a.password)}`, title: a.title, note: 'The link carries the password.' } : null)
        : { url: pageUrl(a.id), title: a.title }
    return (
      <PageMenu
        role={role}
        name={name}
        shutOut={shutOut}
        share={share}
        comments={!!comments}
        signIn={!reader && signInOrigin ? signInUrl(signInOrigin, pageUrl(a.id)) : null}
        signOut={reader ? signOutUrl(a.id) : null}
        email={reader?.email ?? null}
        switchAccount={reader ? switchUrl(a.id) : null}
        history={history && history.length > 1 && seesHistory(a, reader) && viewing ? { items: history, base: pagePath(a.id), viewing } : null}
        markdown={admin && source ? source : null}
        settings={admin ? settings ?? null : null}
        viewAsReader={admin && source ? `${pagePath(a.id)}?as=reader` : null}
        notes={isDeck(a) && (admin || (perReader?.owner && signInOrigin && readerSecret())) ? { href: `${pagePath(a.id)}?notes=1`, target: `deck-notes-${a.id}` } : null}
        ownerView={admin ? { id: a.id, title: a.title, url: pageUrl(a.id), home: `${siteUrl}/`, perReader: a.links === 'per-reader' || a.links === 'tracked' } : null}
      />
    )
  }

  /** The pack's mark, small, above the kicker (supersuit-dev#2151): a reader who opens a page from a
   *  text sees whose page it is. Only a pack that HAS a mark draws one, so the default look is
   *  unchanged; `mark: none` leaves it off one page. Never the cover or the unfurl. */
  function PageMark({ brand, mark }: { brand: BrandPack; mark?: 'none' }) {
    if (!brand.Mark || mark === 'none') return null
    // A hub's own size (supersuit-dev#5056): the link holds the height and the mark fills it,
    // so a pack Mark that takes only a className is sized too. The default is the old markup.
    const h = pageMarkHeight(brand.markHeight)
    return h === null ? (
      <a data-nospeak data-page-mark href={`${siteUrl}/`} aria-label={brand.name} className="mb-4 inline-block max-w-full">
        <brand.Mark className="h-8 w-auto max-w-full" />
      </a>
    ) : (
      <a data-nospeak data-page-mark href={`${siteUrl}/`} aria-label={brand.name} className="mb-4 inline-block max-w-full" style={{ height: `${h}px` }}>
        <brand.Mark className="h-full w-auto max-w-full" style={{ height: `${h}px` }} />
      </a>
    )
  }

  /** The kicker over every title: the pack's line, then who the page is for. Never spoken: the
   *  whole paragraph is data-nospeak, and narrationText has no `to` to read. */
  function Kicker({ to, brand, mark, lang }: { to?: string; brand: BrandPack; mark?: 'none'; lang?: string }) {
    return (
      <>
        <PageMark brand={brand} mark={mark} />
        <p data-nospeak className="mb-4 text-[11px] font-medium uppercase tracking-[0.3em]" style={{ color: brand.accent }}>
          {kickerIn(brand.kicker, lang)}
          {to ? <span data-nospeak data-to>{frameWords(lang).forReader(to)}</span> : null}
        </p>
      </>
    )
  }

  /** hreflang alternates: this page in its own language, then each translation (supersuit-dev#2156). */
  function languagesOf(a: ArtifactRecord): Record<string, string> | null {
    if (!a.lang || !a.translations) return null
    const out: Record<string, string> = { [a.lang]: pageUrl(a.id) }
    for (const [tag, id] of Object.entries(a.translations)) if (tag !== a.lang) out[tag] = pageUrl(id)
    return out
  }

  /** The other languages a page names in `translations:`, each labelled in its own words
   *  ("Read in English" on a Spanish page, "Leer en español" on an English one). */
  function translationsOf(a: ArtifactRecord): { lang: string; href: string; label: string }[] {
    if (!a.lang || !a.translations) return []
    return Object.entries(a.translations)
      .filter(([tag]) => tag !== a.lang)
      .sort(([x], [y]) => x.localeCompare(y))
      .map(([tag, id]) => ({ lang: tag, href: pagePath(id), label: readInLabel(tag) }))
  }

  /** The language switch at the top of a page that names its translations: a pill in the accent
   *  colour for each other language, named in that language, so a reader cannot miss it (it was
   *  small plain text until a host reported readers missing it, 2026-11-28). Unspoken; a link, so
   *  it works with no script. */
  function LanguageSwitch({ a, brand }: { a: ArtifactRecord; brand: BrandPack }) {
    const others = translationsOf(a)
    if (!others.length) return null
    return (
      <nav data-nospeak data-translations aria-label="Languages" className="mx-auto mb-0 mt-6 flex max-w-2xl flex-wrap justify-end gap-2 px-6">
        {others.map((t) => (
          <a key={t.lang} href={t.href} hrefLang={t.lang} lang={t.lang} data-lang-pill
            className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold leading-none no-underline shadow-sm"
            style={{ background: brand.accent, color: brand.ground }}>
            {t.label}
            <span aria-hidden>→</span>
          </a>
        ))}
      </nav>
    )
  }

  /** The reader's own `?r=` on a page that opens by link, or '' when there is none or it does not
   *  verify. Checked by the same gate the page uses, and rebuilt from the verified rid and sig, so
   *  nothing the visitor typed is echoed. Messages builds a link's preview from og:url, and a bare
   *  og:url turned a reader's link into the sign-in door when a held text was retried (supersuit-dev#2834). */
  async function readerQuery(a: ArtifactRecord, searchParams: PageProps['searchParams']): Promise<string> {
    if (a.access) return ''
    const kind = kindOf(a)
    if (!(a.links === 'per-reader' || a.links === 'tracked' || kind === 'broadcast' || kind === 'file')) return ''
    const sp = (await searchParams) ?? {}
    const param = Array.isArray(sp.r) ? sp.r[0] : sp.r
    if (!param) return ''
    const g = await perReaderGate({ id: a.id, param, cookie: undefined, secret: usableSecret(config.recipientSecret?.()), recipients: config.recipients }).catch(() => null)
    return g?.state === 'open' && g.fromLink ? `?r=${encodeURIComponent(`${g.rid}.${g.sig}`)}` : ''
  }

  async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
    const { id } = await params
    const a = ARTIFACT_ID.test(id) ? await store.get(id) : null
    if (!a) return { title: 'Not found', robots: { index: false, follow: false } }
    const rq = await readerQuery(a, searchParams)
    const url = pageUrl(a.id) + rq
    const look = lookOf(a)
    const { brand } = look
    const langs = languagesOf(a)
    // A voice eCard unfurls as its own share image, always: its cover is a wrap whose left half is
    // blank paper, so the raw cover unfurled as half an empty page (brand/card-share.tsx).
    const card = kindOf(a) === 'voice-ecard' && a.voiceEcard ? a.voiceEcard : null
    const image = card ? shareCardUrl(a.id, shareImageVersion(a, look)) : absolute(a.cover) ?? (brand.share ? shareCardUrl(a.id, shareImageVersion(a, look)) : absolute(config.defaultShareImage))
    const alt = card ? `${a.title}: a card for ${a.to ?? ''} from ${card.from}` : a.cover ? a.title : brand.name
    // Who it is for leads the unfurl, so a thread shows it before the reader opens anything.
    const title = a.to ? `For ${a.to}: ${a.title}` : a.title
    return {
      title,
      description: a.summary,
      alternates: { canonical: pagePath(a.id) + rq, ...(langs ? { languages: langs } : {}) },
      robots: { index: false, follow: false },
      openGraph: {
        title,
        description: a.summary,
        url,
        siteName: brand.name,
        type: 'article',
        ...(a.lang ? { locale: ogLocale(a.lang) } : {}),
        ...(image ? { images: [{ url: image, alt, ...(card ? { width: 1200, height: 630 } : {}) }] } : {}),
      },
      twitter: {
        card: image ? 'summary_large_image' : 'summary',
        title,
        description: a.summary,
        ...(image ? { images: [image] } : {}),
      },
    }
  }

  /** GET /<id>/v/<n>: the metadata of a past version. Never indexed, like every page. */
  async function generateVersionMetadata({ params }: VersionParams): Promise<Metadata> {
    const { id, n } = await params
    const m = await generateMetadata({ params: Promise.resolve({ id }) })
    if (!VERSION_N.test(n) || m.title === 'Not found') return { title: 'Not found', robots: { index: false, follow: false } }
    return { ...m, title: `${String(m.title)} (version ${n})`, alternates: { canonical: `${pagePath(id)}/v/${n}` } }
  }

  async function Page({ params, searchParams }: PageProps) {
    const { id } = await params
    return serve(id, searchParams, null)
  }

  /** /record/<batch> (0.74.0): the recorder, for the owner and the admins only. Anyone else gets the
   *  sign-in door, or, signed in as someone else, a line saying whose it is; never the batch. */
  async function RecordPage({ params }: { params: Promise<{ batch: string }> }) {
    const { batch } = await params
    const readCookie = config.readCookie ?? defaultReadCookie
    const me = readerSecret() ? verifyGrant(readerSecret(), await readCookie(GRANT_COOKIE).catch(() => undefined)) : null
    if (!isAdmin(me)) {
      return (
        <BrandGround pack={pack}>
          <div data-recorder-door className="mx-auto max-w-2xl px-6 pt-24 pb-8 text-center">
            <h1 className="text-3xl" style={{ fontFamily: brand.type.display, color: brand.ink }}>The recorder</h1>
          </div>
          {me
            ? <p data-nospeak className="mx-auto max-w-sm px-6 pb-24 text-center text-sm opacity-70">{`Only the owner of this hub records here. You are signed in as ${me.email}.`}</p>
            : <SignInDoor brand={brand} href={signInOrigin ? signInUrl(signInOrigin, `${siteUrl}/record/${batch}`) : undefined} note="Sign in as this hub's owner to record." action="Sign in to record" />}
        </BrandGround>
      )
    }
    const b = config.record && RECORD_BATCH_ID.test(batch) ? await config.record.get(batch) : null
    if (!b) notFound()
    return (
      <BrandGround pack={pack}>
        <Recorder batch={b} start={firstWaiting(b)} accent={brand.accent} />
      </BrandGround>
    )
  }

  /** /<id>/v/<n>: one past version, read-only, behind exactly the door the current page has. */
  async function VersionPage({ params, searchParams }: VersionProps) {
    const { id, n } = await params
    if (!VERSION_N.test(n)) notFound()
    return serve(id, searchParams, Number(n))
  }

  /** A deck as the visitor asked for it: `?view=page`, and every past version, is an ordinary page. */
  async function asAsked(a: Rec, searchParams: PageProps['searchParams'], n: number | null): Promise<Rec> {
    if (!a.format) return a
    const sp: Record<string, string | string[] | undefined> = (await searchParams) ?? {}
    const one = (k: string) => { const v = sp[k]; return Array.isArray(v) ? v[0] : v }
    if (n !== null) return { ...a, format: undefined }
    if (one('view') !== 'page') return a
    // What opened the page opens its slides too.
    const same = new URLSearchParams(['key', 'r', 'as'].flatMap((k) => { const v = one(k); return v === undefined ? [] : [[k, v]] })).toString()
    return { ...a, format: undefined, slides: pagePath(a.id) + (same ? `?${same}` : '') }
  }

  /** A deck's notes for whoever presents it. They leave the server here alone, and only to the owner or
   *  an admin signed in: a link can be passed on, the owner's own too. Everyone else gets a door that
   *  does not say what is behind it. Reading the grant is what keeps the answer out of every cache. */
  async function NotesPage(a: Rec) {
    const { pack, brand } = lookOf(a)
    const readCookie = config.readCookie ?? defaultReadCookie
    const me = readerSecret() ? verifyGrant(readerSecret(), await readCookie(GRANT_COOKIE).catch(() => undefined)) : null
    if (isAdmin(me)) return <BrandGround pack={pack} mode={a.theme}><DeckNotesWindow pageId={a.id} places={placesOf(a.markdown, a)} /></BrandGround>
    const back = `${NOTES_BACK_COOKIE}=${a.id}; Path=/api/reader; Max-Age=600; SameSite=Lax; Secure`
    return (
      <BrandGround pack={pack} mode={a.theme}>
        <script dangerouslySetInnerHTML={{ __html: `document.cookie=${JSON.stringify(back)}` }} />
        <div className="pt-32">
          {me ? (
            <div data-nospeak className="mx-auto max-w-sm px-6 pb-24 text-center text-sm">
              <p className="opacity-80">{`This address is for the page's owner. You are signed in as ${me.email}.`}</p>
              <a href={switchUrl(a.id)} className="mt-5 inline-block underline" style={{ color: brand.accent }}>Use a different account</a>
            </div>
          ) : <SignInDoor brand={brand} href={signInOrigin ? signInUrl(signInOrigin, pageUrl(a.id)) : undefined} note="Sign in to open this address." action="Sign in" />}
        </div>
      </BrandGround>
    )
  }

  /** The current page (n null) or one past version, through the same gate. The version is looked
   *  up only AFTER the gate opens, so a shut page never says which versions exist. */
  async function serve(id: string, searchParams: PageProps['searchParams'], n: number | null) {
    const stored = ARTIFACT_ID.test(id) ? await store.get(id) : null
    if (!stored) notFound()
    if (n === null && isDeck(stored) && wantsNotes((await searchParams) ?? {})) return NotesPage(stored)
    const a = await asAsked(stored, searchParams, n)
    const { pack, brand } = lookOf(a)
    const render = (top: boolean, reader: Reader | null, untracked = false, notice?: React.ReactNode, me?: Reader | null) => (n === null ? Body(a, { top, reader, me, untracked, notice }) : VersionBody(a, n, { top, reader }))
    if (a.access) return GatedPage(a, id, render, n)
    const broadcast = kindOf(a) === 'broadcast'
    const isFile = kindOf(a) === 'file'
    // A tracked page (0.70.0) is an open page that also knows its readers: a valid link of a
    // reader's own takes the per-reader path below and is counted, and anything else (the plain
    // address, a revoked or forged link, an admin, a past version) falls through to the open page.
    const tracked = a.links === 'tracked'
    byLink: if (a.links === 'per-reader' || broadcast || isFile || (tracked && n === null)) {
      if (n !== null) notFound() // a past version of a per-reader page is never served
      const sp = (await searchParams) ?? {}
      const param = Array.isArray(sp.r) ? sp.r[0] : sp.r
      const readCookie = config.readCookie ?? defaultReadCookie
      const privateUrl = config.assets?.privateUrl?.bind(config.assets)
      // An unfurl fetcher (or anything sending no agent at all) gets the card's text and never a
      // signed media URL: a preview service may cache what it fetched long after a link is revoked.
      const ua = await (config.readHeader ?? defaultReadHeader)('user-agent').catch(() => undefined)
      const bot = ua !== undefined && isUnfurlAgent(ua)
      const signed = new Map<string, string>()
      const media = async (md: string) => (bot ? withoutMedia(md) : a.privateMedia ? await withPrivateUrls(md, id, privateUrl, signed) : md)
      // The recording says every word of the page, so it opens for a reader exactly as the page does, and never for a fetcher.
      const voiced = async (r: Rec): Promise<Rec> => (bot && r.privateMedia ? { ...r, narration: undefined, timings: undefined } : withPrivateNarration(r, id, privateUrl))
      // A signed-in owner or admin gets through as the owner, with no link and no tracking.
      const me = readerSecret() ? verifyGrant(readerSecret(), await readCookie(GRANT_COOKIE).catch(() => undefined)) : null
      if (tracked && isAdmin(me)) break byLink
      if (isAdmin(me)) {
        const markdown = await media(a.markdown)
        const viewer = wantsReaderView(sp) ? null : me
        const page = isFile ? await FilePage(a, { reader: viewer, bot, untracked: true })
          : broadcast ? await BroadcastCard({ ...a, markdown, signed }, { reader: viewer, bot, untracked: true }) : await Body(await voiced({ ...a, markdown, signed }), { top: true, reader: viewer, me, untracked: true, notice: viewer ? null : <ViewingDeckAsReader back={pagePath(id)} /> })
        return <BrandGround pack={pack} mode={a.theme}>{viewer || isDeck(a) ? null : <ViewingAsReader back={pagePath(id)} />}{page}</BrandGround>
      }
      const secret = usableSecret(config.recipientSecret?.())
      const g = await perReaderGate({ id, param, cookie: await readCookie(ridCookieName(id)).catch(() => undefined), secret, recipients: config.recipients })
      if (g.state === 'shut' && tracked) break byLink
      if (g.state === 'shut') {
        // A signed-in visitor at the no-link door is a refusal like a gated page's: it goes on the
        // page's record (and to the publisher's read alerts), and the door says so only when it did.
        let recorded = false
        const asked = g.why === 'no-link' && me && config.readers ? await hasAsked(id, me.email) : false
        if (g.why === 'no-link' && me && config.readers && !bot && !asked) {
          recorded = await config.readers.flag({ artifactId: id, reader: me, kind: 'refused' }).then(() => true, () => false)
          if (recorded) await emitReaderEvent({ kind: 'refused', reader: { email: me.email, name: me.name }, summary: null, entry: null }, a)
        }
        return (
          <BrandGround pack={pack} mode={a.theme}>
            <PerReaderDoor brand={brand} why={g.why} reader={me} recorded={recorded} pageId={id} canAsk={!!config.readers} asked={asked}
              signInHref={signInOrigin ? signInUrl(signInOrigin, pageUrl(id)) : null} switchHref={switchUrl(id)} />
          </BrandGround>
        )
      }
      // A fetcher is not the reader: it sets no cookie, carries no render token and sees no note.
      const remember = g.fromLink && !bot
        ? [pagePath(id), `/api/artifacts/${id}`].map((p) => `document.cookie=${JSON.stringify(`${ridCookieName(id)}=${g.rid}.${g.sig}; Path=${p}; Max-Age=${RID_COOKIE_MAX_AGE}; SameSite=Lax; Secure`)}`).join(';')
        : null
      const perReader = bot ? undefined : { rid: g.rid, sig: g.sig, label: g.label, note: g.note, owner: g.owner, group: g.group, forwarded: g.forwarded, closesAt: g.closesAt, token: mintRenderToken(secret!, id, g.rid) }
      const markdown = await media(a.markdown)
      const body = isFile ? await FilePage(a, { reader: null, perReader, bot })
        : broadcast ? await BroadcastCard({ ...a, markdown, signed }, { reader: null, perReader, bot })
        : await Body(await voiced({ ...a, markdown, signed }), { top: true, reader: null, me, perReader })
      return (
        <BrandGround pack={pack} mode={a.theme}>
          {remember ? <script dangerouslySetInnerHTML={{ __html: remember }} /> : null}
          {body}
        </BrandGround>
      )
    }
    // A password shuts the body, never the title: the header stays so the reader knows which
    // page they were sent, and the unfurl (generateMetadata) keeps reading as the page.
    const sp = (await searchParams) ?? {}
    const key = Array.isArray(sp.key) ? sp.key[0] : sp.key
    const readCookie = config.readCookie ?? defaultReadCookie
    const cookie = a.password ? await readCookie(unlockCookieName(id)) : undefined
    const open = isUnlocked({ id, password: a.password, key, cookie })
    // Opened by the key in the URL: remember it in a cookie holding the hash, never the
    // password, scoped to this page, so a refresh or a shared device does not ask again.
    // The same cookie again on the page's state API: a cookie scoped to the page path is never
    // sent to /api/artifacts/<id>/state, so without it a password page could not take answers.
    const unlockLine = (path: string) => `${unlockCookieName(id)}=${keyHash(id, a.password!)}; Path=${path}; Max-Age=31536000; SameSite=Lax; Secure`
    // The API copy is set on EVERY open of a page with state: (or on a host keeping personal notes,
    // which every page takes), because the page cannot see it (a
    // cookie scoped to /api/... never reaches the page path): a reader who unlocked the page
    // before its API cookie existed would otherwise be refused every answer until they reopened
    // the ?key= link.
    const paths = !open || !a.password ? [] : [
      ...(key !== undefined && cookie !== keyHash(id, a.password) ? [pagePath(id)] : []),
      ...(a.state || config.personal ? [`/api/artifacts/${id}`] : key !== undefined && cookie !== keyHash(id, a.password) ? [`/api/artifacts/${id}`] : []),
    ]
    const remember = paths.length ? paths.map((p) => `document.cookie=${JSON.stringify(unlockLine(p))}`).join(';') : null
    // Who is reading, when they happen to be signed in: their comments follow them, and the menu
    // says who they are. Only a host that signs readers in can know one; the read never fails the page.
    const reader = readerSecret() ? verifyGrant(readerSecret(), await readCookie(GRANT_COOKIE).catch(() => undefined)) : null
    if (!open) {
      return (
        <BrandGround pack={pack} mode={a.theme}>
          <Menu a={a} reader={reader} settings={await settingsFor(a, reader)} />
          <div className="mx-auto max-w-2xl px-6 pt-24 pb-8 text-center sm:pt-28">
            <Kicker to={a.to} brand={brand} mark={a.mark} lang={a.lang} />
            <h1 className="text-4xl sm:text-5xl" style={{ fontFamily: brand.type.display, color: brand.ink }}>
              {a.title}
            </h1>
            {a.subtitle ? (
              <p className="mx-auto mt-4 max-w-xl text-xl sm:text-2xl" style={{ fontFamily: brand.type.display, color: brand.ink }}>
                {a.subtitle}
              </p>
            ) : null}
            <p className="mx-auto mt-6 max-w-xl text-lg italic opacity-80">{a.summary}</p>
          </div>
          <ArtifactDoor brand={brand} wrongKey={key !== undefined} />
        </BrandGround>
      )
    }
    // The owner or an admin previewing the page as the people it is sent to see it (`?as=reader`):
    // rendered for no one signed in, with a bar back to their own view. Anyone else asking gets the
    // page they already get.
    const asReader = isAdmin(reader) && wantsReaderView(sp)
    const back = n === null ? pagePath(id) : `${pagePath(id)}/v/${n}`
    const page = await render(true, asReader ? null : reader, asReader, asReader ? <ViewingDeckAsReader back={back} /> : null, reader)
    // The count is readers': never the owner or an admin looking at their own page, never a link
    // preview fetching it to draw a card (the same list the per-reader page uses).
    if (n === null && !isAdmin(reader)) {
      const ua = await (config.readHeader ?? defaultReadHeader)('user-agent').catch(() => undefined)
      if (!(ua !== undefined && isUnfurlAgent(ua))) void store.bumpViews(id)
    }
    return (
      <BrandGround pack={pack} mode={a.theme}>
        {remember ? <script dangerouslySetInnerHTML={{ __html: remember }} /> : null}
        {asReader && !isDeck(a) ? <ViewingAsReader back={back} /> : null}
        {page}
      </BrandGround>
    )
  }

  /** A page with `access:`. The body is rendered only after the reader is known and allowed;
   *  everyone else gets the title, the summary, and a door. */
  async function GatedPage(a: Rec, id: string, render: (top: boolean, reader: Reader | null, untracked?: boolean, notice?: React.ReactNode) => Promise<React.ReactNode>, n: number | null) {
    const { pack, brand } = lookOf(a)
    const here = n === null ? pageUrl(id) : `${pageUrl(id)}/v/${n}`
    const readCookie = config.readCookie ?? defaultReadCookie
    // Only a host that signs readers in can know one; the read never fails the page.
    const reader = readerSecret() ? verifyGrant(readerSecret(), await readCookie(GRANT_COOKIE).catch(() => undefined)) : null
    const allow = config.readers && reader ? await config.readers.allowList(id) : []
    const d = config.readers ? decide(a.access!, reader, allow, isAdmin(reader)) : ({ open: false, why: 'signed-out' } as const)
    const header = (
      <div className="mx-auto max-w-2xl px-6 pt-24 pb-8 text-center sm:pt-28">
        <Kicker to={a.to} brand={brand} mark={a.mark} lang={a.lang} />
        <h1 className="text-4xl sm:text-5xl" style={{ fontFamily: brand.type.display, color: brand.ink }}>
          {a.title}
        </h1>
        {a.subtitle ? (
          <p className="mx-auto mt-4 max-w-xl text-xl sm:text-2xl" style={{ fontFamily: brand.type.display, color: brand.ink }}>
            {a.subtitle}
          </p>
        ) : null}
        <p className="mx-auto mt-6 max-w-xl text-lg italic opacity-80">{a.summary}</p>
      </div>
    )
    if (!d.open) {
      if (d.why === 'not-allowed' && config.readers) {
        const flagged = config.readers.flag({ artifactId: id, reader: d.reader, kind: 'refused' }).catch(() => {})
        // Told after the refusal is on the record, so a sink that reads it back finds it.
        if (config.onReaderEvent) await flagged.then(() => emitReaderEvent({ kind: 'refused', reader: { email: d.reader.email, name: d.reader.name }, summary: null, entry: null }, a))
        else void flagged
      }
      return (
        <BrandGround pack={pack} mode={a.theme}>
          <Menu a={a} reader={reader} shutOut={d.why === 'not-allowed'} settings={await settingsFor(a, reader)} />
          {header}
          {d.why === 'not-allowed'
            ? <NotAllowedDoor brand={brand} reader={d.reader} signOutUrl={switchUrl(id)} ask={<AskForAccess brand={brand} pageId={id} canAsk asked={await hasAsked(id, d.reader.email)} />} />
            : <SignInDoor brand={brand} href={signInOrigin ? signInUrl(signInOrigin, here) : undefined} note={config.signInNote} />}
        </BrandGround>
      )
    }
    const r = reader as Reader
    // The agreement comes before the body, every reader, once per page. No agreement, no body.
    if (config.readers && !(await config.readers.acknowledged(id, r.email))) {
      return (
        <BrandGround pack={pack} mode={a.theme}>
          <Menu a={a} reader={r} allow={allow} settings={await settingsFor(a, r)} />
          {header}
          <AckDoor brand={brand} name={firstName(r, allow)} email={r.email} owner={owner} pageId={id} signOutUrl={switchUrl(id)} />
        </BrandGround>
      )
    }
    const banner = { name: firstName(r, allow), email: r.email, reason: d.reason, owner, signOutUrl: switchUrl(id) }
    const page = await render(false, r, false, <ConfidentialLine {...banner} />)
    // Readers only: the owner and admins open every gated page and are never its audience.
    if (n === null && !isAdmin(r)) void store.bumpViews(id)
    return (
      <BrandGround pack={pack} mode={a.theme}>
        <style dangerouslySetInnerHTML={{ __html: NO_PRINT_CSS }} />
        <Watermark email={r.email} />
        {/* Padding, never a margin: a top margin here collapses through the ground and leaves a
            white strip above the page (seen live 2026-09-24). */}
        {isDeck(a) ? null : <div className="px-6 pt-20 sm:pt-24"><ConfidentialBanner {...banner} brand={brand} /></div>}
        {page}
        <ReaderWatch artifactId={id} endpoint="/api/reader/track" accent={brand.accent} deck={isDeck(a)} />
      </BrandGround>
    )
  }

  /** Every version of a page, newest first, or null when the store keeps none. A failed read hides
   *  the History control rather than failing the page. */
  async function historyOf(id: string): Promise<VersionEntry[] | null> {
    if (!store.history) return null
    return store.history(id).catch(() => null)
  }

  /** "Version N · Updated <minute>": the line under the summary. The way into the history is the
   *  page menu's Version history (0.30.0), for whoever `history` lets see it. The number is part of
   *  that history, so the same readers see it (0.41.0): to anyone else the line is only "Updated
   *  <minute>", because a page sent to someone reads as a message, and "Version 9" on a message
   *  tells its reader about eight drafts they were never meant to think about. */
  function VersionLine({ n, at, numbered }: { n: number; at: string; numbered: boolean }) {
    return (
      <p data-nospeak className="mt-4 text-xs opacity-60">
        {numbered ? `Version ${n} · Updated ` : 'Updated '}<UpdatedTime iso={at} />
      </p>
    )
  }

  /** The source of one version as published: its front matter's identifying lines, then the body,
   *  so it pastes into a session and republishes onto the same page. Quoted as JSON strings, which
   *  are valid YAML. */
  function sourceOf(id: string, m: { title: string; subtitle?: string; summary: string; to?: string }, markdown: string): string {
    const lines = [`id: ${id}`, `title: ${JSON.stringify(m.title)}`, ...(m.subtitle ? [`subtitle: ${JSON.stringify(m.subtitle)}`] : []),
      `summary: ${JSON.stringify(m.summary)}`, ...(m.to ? [`to: ${JSON.stringify(m.to)}`] : [])]
    return `---\n${lines.join('\n')}\n---\n\n${markdown}`
  }

  /** The title block and the body, in the pack's Article when it has one. Without one this is
   *  exactly the markup every page had before packs could frame it. */
  function Framed({ pack, cover, toc, children }: { pack: BrandPack; cover: React.ReactNode; toc: React.ReactNode; children: React.ReactNode }) {
    if (pack.Article) return <pack.Article cover={cover} toc={toc}>{children}</pack.Article>
    return (
      <>
        {cover}
        <article className="mx-auto max-w-2xl px-6 pb-24">
          {toc}
          {children}
        </article>
      </>
    )
  }

  /** A past version: its own body and title, read-only (no narration, no answers), under a banner. */
  async function VersionBody(a: Rec, n: number, { top, reader }: { top: boolean; reader: Reader | null }) {
    const { pack, brand } = lookOf(a)
    // Past versions are for admins unless the host says otherwise: to anyone else none exists.
    if (!seesHistory(a, reader)) notFound()
    const v = store.version ? await store.version(a.id, n) : null
    if (!v) notFound()
    if (v.current) redirect(pagePath(a.id))
    const history = await historyOf(a.id)
    const of = history?.[0]?.version ?? n
    const title = v.title ?? a.title
    const summary = v.summary ?? a.summary
    const drawn = readerMarkdown(v.markdown)
    const toc = showToc(drawn, a.toc, a) ? tocOf(drawn, a) : []
    return (
      <>
        <Menu a={a} reader={reader} history={history} viewing={n} settings={await settingsFor(a, reader)}
          source={isAdmin(reader) ? sourceOf(a.id, { title, subtitle: v.subtitle, summary, to: v.to }, v.markdown) : null} />
        {toc.length ? <TocRail items={toc} label={frameWords(a.lang).contents} /> : null}
        <div data-nospeak className={`mx-auto max-w-2xl px-6 ${top ? 'pt-20 sm:pt-24' : 'pt-8'}`}>
          <p data-version-banner role="status" className="rounded-lg border px-4 py-3 text-sm" style={{ borderColor: brand.accent }}>
            {`You are reading version ${n} of ${of}. `}
            <a href={pagePath(a.id)} className="underline underline-offset-4" style={{ color: brand.accent }}>Read the current version</a>
          </p>
        </div>
        <Framed
          pack={pack}
          toc={toc.length ? <TocInline items={toc} label={frameWords(a.lang).contents} /> : null}
          cover={pack.Cover ? (
            <pack.Cover
              title={title} subtitle={v.subtitle} summary={summary} to={v.to} markdown={drawn}
              kicker={<Kicker to={v.to} brand={brand} mark={a.mark} lang={a.lang} />} meta={<VersionLine n={n} at={v.at} numbered />}
              version={n} showVersion updatedAt={v.at} createdAt={a.createdAt}
            />
          ) : (
            <div className={`mx-auto max-w-2xl px-6 ${top ? 'pt-10 sm:pt-12' : 'pt-10'} pb-8 text-center`}>
              <Kicker to={v.to} brand={brand} mark={a.mark} lang={a.lang} />
              <h1 className="text-4xl sm:text-5xl" style={{ fontFamily: brand.type.display, color: brand.ink }}>
                {title}
              </h1>
              {v.subtitle ? (
                <p className="mx-auto mt-4 max-w-xl text-xl sm:text-2xl" style={{ fontFamily: brand.type.display, color: brand.ink }}>
                  {v.subtitle}
                </p>
              ) : null}
              <p className="mx-auto mt-6 max-w-xl text-lg italic opacity-80">{summary}</p>
              <VersionLine n={n} at={v.at} numbered />
            </div>
          )}
        >
          <ArtifactMarkdown ownHost={ownHost} lang={a.lang} format={a.format} markdown={drawn} captions={await captionsOf(a, drawn)} embeds={embeds} definitions={a.definitions} checklist={{ artifactId: a.id, accent: brand.accent }} Section={pack.Section} figure={pack.figure} />
        </Framed>
      </>
    )
  }

  /** The text of the captions in what is drawn, read from this host's own files alone. */
  const captionsOf = (a: Rec, drawn: string) => readCaptions(drawn, { siteUrl, assetBase: config.assets?.publicBase, signed: a.signed })

  /** A `template: file` page (any-file artifacts): the thin page, its reader's quiet-view and analytics. */
  async function FilePage(a: Rec, { reader, perReader, bot, untracked = false }: { reader: Reader | null; bot: boolean; untracked?: boolean; perReader?: { rid: string; sig: string; label: string; note: string | null; owner: boolean; group: boolean; forwarded?: boolean; closesAt: string | null; token: string } }) {
    const { brand } = lookOf(a)
    const privateUrl = config.assets?.privateUrl?.bind(config.assets)
    // A fetcher gets the title and never a signed URL, as on every per-reader page.
    const links = bot || !privateUrl || !a.file ? null : await fileLinks(a.id, a.file, privateUrl)
    const label = perReader && !perReader.group && !perReader.owner ? perReader.label : null
    return (
      <>
        <FileCard owner={owner} title={a.title} label={label} file={a.file ?? null} links={links} display={brand.type.display} updatedAt={a.updatedAt} />
        {perReader && !perReader.owner ? <QuietView id={a.id} rid={perReader.rid} sig={perReader.sig} token={perReader.token} /> : null}
        {await Analytics(a, { reader, perReader, untracked, bot })}
      </>
    )
  }

  /** A broadcast: one message card. The sender's words at the top, then the media (a video with
   *  sound and controls, photos, a voice note's player, link cards) in the order the words put
   *  them, then this reader's own note. None of the document's furniture: no table of contents, no
   *  version line, no read-along (a voice note is its own audio), and no page menu for a reader.
   *  Comments only when the file turned them on; the quiet view beacon always, for a reader. */
  async function BroadcastCard(a: Rec, { reader, perReader, bot, untracked = false }: { reader: Reader | null; bot: boolean; untracked?: boolean; perReader?: { rid: string; sig: string; label: string; note: string | null; owner: boolean; group: boolean; forwarded?: boolean; closesAt: string | null; token: string } }) {
    const { brand } = lookOf(a)
    const mode: CommentsMode = !bot && config.state && a.state && a.comments && a.comments !== 'off' && a.state.slots[COMMENTS_SLOT] ? a.comments : 'off'
    const admin = isAdmin(reader)
    const drawn = readerMarkdown(a.markdown)
    // A photo sent with no other media can ride as the cover; with media in the body it would repeat it.
    const cover = !bot && a.cover && !/!\[[^\]]*\]\(/.test(drawn) ? a.cover : null
    return (
      <>
        {admin ? (
          <PageMenu role={roleOf(reader)} name={reader ? reader.name ?? reader.email : null} share={null} comments={mode !== 'off'}
            signIn={null} signOut={signOutUrl(a.id)} history={null} markdown={null} settings={null} />
        ) : null}
        <main data-broadcast className="mx-auto max-w-lg px-4 pt-16 pb-20 sm:pt-24">
          <article id="broadcast-root" data-broadcast-card className="rounded-2xl border border-[color:var(--a-line)] bg-[color:var(--a-surface)] px-5 py-6 sm:px-7 sm:py-8">
            <p data-nospeak data-broadcast-from className="text-[11px] font-medium uppercase tracking-[0.3em]" style={{ color: brand.accent }}>
              {`From ${owner}`}
            </p>
            <h1 className="mt-3 text-2xl sm:text-3xl" style={{ fontFamily: brand.type.display, color: brand.ink }}>
              {a.title}
            </h1>
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img data-artifact-image src={cover} alt="" className="mt-5 w-full rounded-xl border border-[color:var(--a-line)]" />
            ) : null}
            <div data-broadcast-body className="mt-4">
              <ArtifactMarkdown ownHost={ownHost} lang={a.lang} format={a.format}
                markdown={drawn}
                captions={await captionsOf(a, drawn)}
                checklist={{ artifactId: a.id, owner, accent: brand.accent }}
                embeds={embeds}
              />
            </div>
            {perReader?.note ? (
              <div data-for-reader className="mt-6 rounded-xl border border-[color:var(--a-line)] px-4 py-3">
                <p data-nospeak className="text-[11px] uppercase tracking-[0.2em] opacity-70">{`For ${perReader.label}`}</p>
                <p className="mt-1 text-lg">{perReader.note}</p>
              </div>
            ) : null}
          </article>
        </main>
        {mode !== 'off' ? (
          <CommentLayer lang={a.lang}
            artifactId={a.id}
            rootId="broadcast-root"
            ownerName={owner}
            comments={mode}
            canShare={reader !== null || (effectiveWriters(a.state!, a.access, COMMENTS_SLOT) === 'anyone' && !(perReader && signInToAct(a, perReader)))}
            signedIn={reader !== null}
            isOwner={admin}
            version={a.version ?? (a.versions?.length ?? 0) + 1}
            accent={brand.accent}
            ground={brand.ground}
            signIn={null}
            closesAt={perReader && !perReader.owner ? perReader.closesAt : null}
            requireName={a.commentName === 'required' && perReader?.group === true}
            knownName={a.commentName === 'required' && perReader && !perReader.group && !perReader.owner ? perReader.label : null}
          />
        ) : null}
        {perReader && !perReader.owner ? <QuietView id={a.id} rid={perReader.rid} sig={perReader.sig} token={perReader.token} /> : null}
        {await Analytics(a, { reader, perReader, untracked, bot })}
      </>
    )
  }

  /** A voice eCard (`template: voice-ecard`, 0.74.0): the envelope scene, its letter read along to the
   *  sender's voice, and everything a document keeps around it for a reader: the menu, the comment
   *  layer (a reply is a shared comment, pinned to the letter), the quiet view and the analytics.
   *  Open, gated, per-reader and tracked pages all reach it through Body, so every door is the same. */
  async function VoiceEcardBody(a: Rec, { reader, perReader, untracked = false }: { reader: Reader | null; untracked?: boolean; perReader?: { rid: string; sig: string; label: string; note: string | null; owner: boolean; group: boolean; forwarded?: boolean; closesAt: string | null; token: string } }) {
    const { brand } = lookOf(a)
    const spec = a.voiceEcard!
    const words = await voiceEcardWords(spec, a.timings, async (url) => {
      const r = await fetch(/^https?:/.test(url) ? url : `${siteUrl}${url}`, { next: { revalidate: 3600 } })
      if (!r.ok) throw new Error(String(r.status))
      return r.json()
    })
    const look = voiceEcardLook(spec, brand.type)
    const mode: CommentsMode = config.state && a.state && a.comments && a.comments !== 'off' && a.state.slots[COMMENTS_SLOT] ? a.comments : 'off'
    const canShare = mode !== 'off' && (reader !== null || (effectiveWriters(a.state!, a.access, COMMENTS_SLOT) === 'anyone' && !(perReader && signInToAct(a, perReader))))
    const rootId = 'voice-ecard-root'
    const Mark = brand.Mark
    return (
      <>
        <Menu a={a} reader={reader} perReader={perReader} comments={mode !== 'off'} history={await historyOf(a.id)} viewing={a.version ?? (a.versions?.length ?? 0) + 1}
          settings={await settingsFor(a, reader)} source={isAdmin(reader) ? sourceOf(a.id, a, a.markdown) : null} />
        <VoiceEcard
          rootId={rootId} to={a.to ?? ''} from={spec.from} letter={letterText(a.markdown)} words={words.length ? words : undefined}
          {...look}
          cover={a.cover} foilArt={spec.foil} inner={spec.inner} background={spec.background} cinemagraph={spec.cinemagraph}
          audio={spec.audio} media={spec.audio ? recordingName(spec.audio) : undefined}
          seal={spec.seal ? <img src={spec.seal} alt="" draggable={false} /> : Mark ? <Mark className="ve-seal-mark" /> : undefined}
          mark={spec.mark && a.mark !== 'none' && config.supersuitCredit !== false} names={spec.names !== false} greeting={readerGreeting(spec, perReader) ?? undefined} reply={canShare} blockId={letterBlockId(a.to ?? '', spec.from)} dateLine={dateLine(spec.card_date ?? a.createdAt)}
          artifactId={a.id} version={a.version ?? (a.versions?.length ?? 0) + 1} ownerName={owner} requireName={a.commentName === 'required' && perReader?.group === true}
          gift={spec.gift} verse={spec.layout === 'verse' ? verseText(a.markdown) : undefined}
        />
        {perReader && !perReader.owner ? <QuietView id={a.id} rid={perReader.rid} sig={perReader.sig} token={perReader.token} /> : null}
        {await Analytics(a, { reader, perReader, untracked })}
      </>
    )
  }

  /** The questions a page asks its reader, on a host that keeps the answers. */
  function askCtxOf(a: Rec, perReader?: { label: string; owner: boolean; group: boolean }): AskCtx | undefined {
    if (!a.asks?.length || !config.state || !a.state?.slots.asks) return undefined
    return { artifactId: a.id, asks: a.asks, owner, reader: perReader && !perReader.group && !perReader.owner ? perReader.label : null, requireName: a.commentName === 'required' && perReader?.group === true, display: lookOf(a).brand.type.display }
  }

  /** `me` is who is signed in, where the page is drawn as for somebody else: on a reader's link, or as a reader.
   *  A page that says `format: deck`, on a host that shows decks: one slide at a time. It keeps the page
   *  menu, the quiet view and the analytics, and has no contents list, no pins for comments and no
   *  audio player. A question asked in it is a comment. */
  async function DeckBody(a: Rec, { reader, me = reader, perReader, untracked = false, notice }: { reader: Reader | null; me?: Reader | null; untracked?: boolean; notice?: React.ReactNode; perReader?: { rid: string; sig: string; label: string; note: string | null; owner: boolean; group: boolean; forwarded?: boolean; closesAt: string | null; token: string } }) {
    const { pack, brand } = lookOf(a)
    // The one list of the deck's places. It holds the presenter's notes, so it stays on the server.
    const places = placesOf(a.markdown, a)
    const drawn = readerMarkdown(a.markdown)
    const page = { id: a.id, title: a.title, subtitle: a.subtitle, summary: a.summary, cover: a.cover, lang: a.lang }
    const comments: CommentsMode = config.state && a.state && a.comments && a.comments !== 'off' && a.state.slots[COMMENTS_SLOT] ? a.comments : 'off'
    const ownLink = a.links === 'per-reader' && !!perReader
    // The same doors as the comments of an ordinary page. The state route decides, and this only says it.
    const { may, ...who } = whoWrites(a, COMMENTS_SLOT, { reader: me, admin: isAdmin(me), link: ownLink ? perReader : null })
    const ask: DeckAsk = {
      ownerName: owner, version: a.version ?? (a.versions?.length ?? 0) + 1, comments,
      who, canSend: comments !== 'off' && may,
      known: who.is === 'account' || (ownLink && !perReader.group),
      requireName: a.commentName === 'required' && ownLink && perReader.group,
      own: isAdmin(reader) || (ownLink && perReader.owner),
      // Nobody on a link of their own is shown what another reader wrote.
      everyoneSees: comments !== 'off' && a.commentsVisible === 'readers' && a.links !== 'per-reader',
      signIn: signInOrigin ? signInUrl(signInOrigin, pageUrl(a.id)) : null,
      closesAt: perReader && !perReader.owner ? perReader.closesAt : null,
    }
    // `untracked` is the owner or an admin signed in, who asks for a fresh address with no link.
    const privateFilms = !a.privateMedia ? undefined : perReader ? { rid: perReader.rid, sig: perReader.sig } : untracked ? {} : undefined
    return (
      <>
        <Menu a={a} reader={reader} perReader={perReader} history={await historyOf(a.id)} viewing={a.version ?? (a.versions?.length ?? 0) + 1}
          settings={await settingsFor(a, reader)} source={isAdmin(reader) ? sourceOf(a.id, a, a.markdown) : null} />
        <DeckView page={page} places={places} brand={brand} player={<DeckBar pageId={a.id} places={outlineOf(places)} ask={ask} privateFilms={privateFilms} />} notice={notice}>
          <ArtifactMarkdown ownHost={ownHost} lang={a.lang} format={a.format}
            markdown={drawn}
            captions={await captionsOf(a, drawn)}
            places={places}
            deck={{ ...page, over: (
              <>
                <PageMark brand={brand} mark={a.mark} />
                {/* A personal note says the same name itself. */}
                {a.to && !(perReader?.note && perReader.label === a.to) ? <p data-nospeak data-to>{frameWords(a.lang).forReader(a.to).replace(/^ · /, '')}</p> : null}
              </>
            ), under: (
              <>
                {perReader?.note ? <p data-for-reader>{`For ${perReader.label}: ${perReader.note}`}</p> : null}
                {perReader?.closesAt && !perReader.owner ? <FeedbackLeft closesAt={perReader.closesAt} /> : null}
                <LanguageSwitch a={a} brand={brand} />
              </>
            ) }}
            definitions={a.definitions}
            checklist={{ artifactId: a.id, send: !!config.state && !!a.state && Object.hasOwn(a.state.slots, CHECKLIST_SLOT), owner, accent: brand.accent }}
            figure={pack.figure}
            embeds={embeds}
            asks={askCtxOf(a, perReader)}
          />
        </DeckView>
        {perReader && !perReader.owner ? <QuietView id={a.id} rid={perReader.rid} sig={perReader.sig} token={perReader.token} deck={{ version: a.version ?? (a.versions?.length ?? 0) + 1 }} /> : null}
        {await Analytics(a, { reader, perReader, untracked })}
      </>
    )
  }

  /** The page itself, shared by open and gated pages. */
  async function Body(a: Rec, { top, reader, me, perReader, untracked = false, notice }: { top: boolean; reader: Reader | null; me?: Reader | null; untracked?: boolean; notice?: React.ReactNode; perReader?: { rid: string; sig: string; label: string; note: string | null; owner: boolean; group: boolean; forwarded?: boolean; closesAt: string | null; token: string } }) {
    if (kindOf(a) === 'voice-ecard' && a.voiceEcard) return VoiceEcardBody(a, { reader, perReader, untracked })
    if (isDeck(a)) return DeckBody(a, { reader, me, perReader, untracked, notice })
    const { pack, brand } = lookOf(a)
    let words: WordTiming[] = []
    if (a.narration && a.timings) {
      try {
        const r = await fetch(a.timings, { next: { revalidate: 3600 } })
        if (r.ok) words = ((await r.json()) as { words: WordTiming[] }).words ?? []
      } catch {
        words = []
      }
    }
    // What is drawn and handed to the browser; only an admin's own source keeps the writer's comments.
    const drawn = readerMarkdown(a.markdown)
    const captions = await captionsOf(a, drawn)
    const toc = showToc(drawn, a.toc, a) ? tocOf(drawn, a) : []
    // Shared comments need the page to take them AND a host that keeps answers; personal notes need neither.
    const mode: CommentsMode = config.state && a.state && a.comments && a.comments !== 'off' && a.state.slots[COMMENTS_SLOT] ? a.comments : 'off'
    const askCtx = askCtxOf(a, perReader)
    const history = await historyOf(a.id)
    const current = a.version ?? (a.versions?.length ?? 0) + 1
    return (
      <>
        <Menu a={a} reader={reader} perReader={perReader} comments={mode !== 'off'} history={history} viewing={current} settings={await settingsFor(a, reader)}
          source={isAdmin(reader) ? sourceOf(a.id, a, a.markdown) : null} />
        {toc.length ? <TocRail items={toc} label={frameWords(a.lang).contents} /> : null}
        <div id="artifact-narration-root" lang={a.lang}>
          {a.slides ? (
            <p data-as-slides data-nospeak className="mx-auto mb-0 mt-4 max-w-2xl px-6 text-sm">
              <a href={a.slides} className="inline-flex min-h-[44px] items-center underline underline-offset-4" style={{ color: brand.accent }}>Show as slides</a>
            </p>
          ) : null}
          {await (async () => {
            const n = a.version ?? (a.versions?.length ?? 0) + 1
            const meta = (
              <>
                <VersionLine n={n} at={a.updatedAt} numbered={seesHistory(a, reader)} />
                {/* A signed-in reader's account (which email, Use a different account, Sign out)
                    lives in the page menu only, never as a line here: one place for the account. */}
              </>
            )
            const header = pack.Cover ? (
              <pack.Cover
                title={a.title} subtitle={a.subtitle} summary={a.summary} to={a.to} markdown={drawn}
                kicker={<Kicker to={a.to} brand={brand} mark={a.mark} lang={a.lang} />} meta={meta}
                version={n} showVersion={seesHistory(a, reader)} updatedAt={a.updatedAt} createdAt={a.createdAt}
              />
            ) : (
              <div className={`mx-auto max-w-2xl px-6 ${top ? 'pt-24 sm:pt-28' : 'pt-12'} pb-8 text-center`}>
                <Kicker to={a.to} brand={brand} mark={a.mark} lang={a.lang} />
                <h1 className="text-4xl sm:text-5xl" style={{ fontFamily: brand.type.display, color: brand.ink }}>
                  {a.title}
                </h1>
                {a.subtitle ? (
                  <p className="mx-auto mt-4 max-w-xl text-xl sm:text-2xl" style={{ fontFamily: brand.type.display, color: brand.ink }}>
                    {a.subtitle}
                  </p>
                ) : null}
                <p className="mx-auto mt-6 max-w-xl text-lg italic opacity-80">{a.summary}</p>
                {meta}
              </div>
            )
            return (
              <Framed
                pack={pack}
                toc={toc.length ? <TocInline items={toc} label={frameWords(a.lang).contents} /> : null}
                cover={
                  <>
                    {perReader?.closesAt && !perReader.owner ? (
                      <FeedbackWindow owner={owner} label={perReader.label} note={perReader.note} group={perReader.group} closesAt={perReader.closesAt} asks={askCtx?.asks.length ?? 0} />
                    ) : perReader?.note ? (
                      <p data-for-reader className="mx-auto mt-6 mb-0 max-w-2xl px-6 text-lg">{`For ${perReader.label}: ${perReader.note}`}</p>
                    ) : null}
                    <LanguageSwitch a={a} brand={brand} />
                    {header}
                    {a.cover ? (
                      <div className="mx-auto max-w-2xl px-6 pb-8">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img data-artifact-image src={a.cover} alt="" className="w-full rounded-xl border border-[color:var(--a-line)]" />
                      </div>
                    ) : null}
                  </>
                }
              >
                <ArtifactMarkdown ownHost={ownHost} lang={a.lang} format={a.format}
                  markdown={drawn}
                  captions={captions}
                  definitions={a.definitions}
                  notes={config.state && a.state ? { artifactId: a.id, accent: brand.accent } : undefined}
                  // Ticks are kept in the reader's browser on any host; Send needs one that keeps answers.
                  checklist={{ artifactId: a.id, send: !!config.state && !!a.state && Object.hasOwn(a.state.slots, CHECKLIST_SLOT), owner, accent: brand.accent }}
                  Section={pack.Section}
                  figure={pack.figure}
                  embeds={embeds}
                  asks={askCtx}
                />
              </Framed>
            )
          })()}
          {askCtx ? <YourAnswers ctx={askCtx} /> : null}
        </div>
        <CommentLayer lang={a.lang}
          artifactId={a.id}
          rootId="artifact-narration-root"
          ownerName={owner}
          comments={mode}
          canShare={mode !== 'off' && (reader !== null || (effectiveWriters(a.state!, a.access, COMMENTS_SLOT) === 'anyone' && !(perReader && signInToAct(a, perReader))))}
          signedIn={reader !== null}
          isOwner={isAdmin(reader)}
          version={a.version ?? (a.versions?.length ?? 0) + 1}
          accent={brand.accent}
          ground={brand.ground}
          signIn={signInOrigin ? signInUrl(signInOrigin, pageUrl(a.id)) : null}
          closesAt={perReader && !perReader.owner ? perReader.closesAt : null}
          requireName={a.commentName === 'required' && perReader?.group === true}
          knownName={a.commentName === 'required' && perReader && !perReader.group && !perReader.owner ? perReader.label : null}
        />
        {/* A reader's own link reports that it was looked at; the owner's opens never do. */}
        {perReader && !perReader.owner ? <QuietView id={a.id} rid={perReader.rid} sig={perReader.sig} token={perReader.token} deck={a.slides ? { version: a.version ?? (a.versions?.length ?? 0) + 1, whole: true } : undefined} /> : null}
        {await Analytics(a, { reader, perReader, untracked })}
        {a.narration && words.length > 0 ? (
          <ArtifactReader
            src={a.narration}
            words={words}
            rootId="artifact-narration-root"
            accent={brand.accent}
            ground={brand.ground}
            translation={translationsOf(a)[0] ?? null}
          />
        ) : null /* No recorded narration: no player. Never the browser's own voice (the operator,
          2026-09-29: "NEVER PUT DEFAULT SAFARI VOICE DICTATION"); the audio is Kokoro or ElevenLabs,
          recorded at publish, or there is none. */}
      </>
    )
  }

  /** The page's analytics, or nothing (analytics-plan.ts has the rules). `untracked` is the owner or
   *  an admin previewing as a reader, who arrives here with no reader at all. */
  async function Analytics(a: Rec, { reader, perReader, untracked, bot }: { reader: Reader | null; perReader?: { rid: string; label: string; owner: boolean }; untracked: boolean; bot?: boolean }) {
    if (!config.analytics?.posthogKey) return null
    const ua = bot === undefined ? await (config.readHeader ?? defaultReadHeader)('user-agent').catch(() => undefined) : undefined
    const plan = analyticsPlan({
      config: config.analytics,
      pageId: a.id,
      kind: perReader ? 'per-reader' : a.access ? 'gated' : a.password ? 'password' : 'public',
      owner: untracked || isAdmin(reader) || !!perReader?.owner,
      bot: bot ?? (ua !== undefined && isUnfurlAgent(ua)),
      deck: isDeck(a) || !!a.slides,
      reader: a.access ? reader : null,
      recipient: perReader ? { rid: perReader.rid, label: perReader.label } : null,
    })
    return plan ? <PageAnalytics plan={plan} /> : null
  }

  const cookieLine = (value: string, maxAge: number) =>
    `${GRANT_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`

  /** GET /api/reader/enter?pass=<pass>&to=/<id>: where the sign-in authority sends a signed-in
   *  reader. Swaps the five-minute pass for this host's grant and lands them on the page, with
   *  the pass gone from the address bar. A bad pass lands them on the page's door again. */
  async function ENTER(request: NextRequest) {
    const to = safeReturnPath(request.nextUrl.searchParams.get('to'), prefix)
    if (!to) return NextResponse.json({ error: 'to must be a page on this host' }, { status: 400 })
    const secret = readerSecret()
    const reader = verifyPass(secret, request.nextUrl.searchParams.get('pass'))
    const toNotes = isAdmin(reader) && to === pagePath(request.cookies.get(NOTES_BACK_COOKIE)?.value ?? '')
    const res = NextResponse.redirect(`${siteUrl}${to}${toNotes ? '?notes=1' : ''}`, 303)
    res.headers.set('cache-control', 'no-store')
    if (toNotes) res.headers.append('set-cookie', `${NOTES_BACK_COOKIE}=; Path=/api/reader; Max-Age=0; SameSite=Lax; Secure`)
    if (reader && secret) res.headers.append('set-cookie', cookieLine(mintGrant(secret, reader), GRANT_TTL_SECONDS))
    return res
  }

  /** GET /api/reader/leave?to=/<id>[&switch=1]: sign out of this host's pages. With switch=1 it
   *  goes on to the authority's account chooser, which is the only way the account changes. */
  async function LEAVE(request: NextRequest) {
    const to = safeReturnPath(request.nextUrl.searchParams.get('to'), prefix) ?? '/'
    const switching = request.nextUrl.searchParams.get('switch') === '1' && !!signInOrigin && to !== '/'
    const res = NextResponse.redirect(switching ? signInUrl(signInOrigin!, `${siteUrl}${to}`, { switchAccount: true }) : `${siteUrl}${to}`, 303)
    res.headers.set('cache-control', 'no-store')
    res.headers.append('set-cookie', cookieLine('', 0))
    return res
  }

  /** Whether this visitor already asked for access to this page. A failed read reads as not asked. */
  async function hasAsked(id: string, email: string): Promise<boolean> {
    if (!config.readers) return false
    try {
      return (await config.readers.flags(id)).some((f) => f.kind === 'asked' && same(f.email, email))
    } catch {
      return false
    }
  }

  /** POST /api/reader/ask: a signed-in visitor turned away at a private page's door asks the
   *  publisher for access, with an optional note. A plain form post from AskForAccess. Recorded as
   *  an `asked` flag and told to the host as an `asked` reader event (its read alerts), once per
   *  visitor per page. Anyone the page already opens to, or a page that is not private, records
   *  nothing. Always lands back on the page, whose door then says the request was passed on. */
  async function ASK(request: NextRequest) {
    const form = await request.formData().catch(() => null)
    const id = String(form?.get('id') ?? '')
    if (!ARTIFACT_ID.test(id)) return NextResponse.json({ error: 'no page' }, { status: 400 })
    const back = NextResponse.redirect(`${siteUrl}${pagePath(id)}`, 303)
    back.headers.set('cache-control', 'no-store')
    if (!config.readers) return back
    const reader = verifyGrant(readerSecret(), request.cookies.get(GRANT_COOKIE)?.value)
    if (!reader || isAdmin(reader)) return back
    const a = await store.get(id)
    if (!a) return back
    if (a.access) {
      if (decide(a.access, reader, await config.readers.allowList(id), false).open) return back
    } else if (a.links !== 'per-reader') return back
    if (await hasAsked(id, reader.email)) return back
    const note = String(form?.get('note') ?? '').trim().slice(0, ASK_NOTE_MAX) || null
    const ok = await config.readers.flag({ artifactId: id, reader, kind: 'asked', ...(note ? { detail: note } : {}), country: request.headers.get('x-vercel-ip-country') ?? undefined }).then(() => true, () => false)
    if (ok) await emitReaderEvent({ kind: 'asked', note, reader: { email: reader.email, name: reader.name }, summary: null, entry: null }, a)
    return back
  }

  /** POST /api/reader/ack: the reader agrees to keep the page confidential. A plain form post
   *  from AckDoor; records the exact wording and lands them on the page. Only a reader the page
   *  is open to can agree, and only with the box ticked. */
  async function ACK(request: NextRequest) {
    const form = await request.formData().catch(() => null)
    const id = String(form?.get('id') ?? '')
    if (!ARTIFACT_ID.test(id)) return NextResponse.json({ error: 'no page' }, { status: 400 })
    const back = NextResponse.redirect(`${siteUrl}${pagePath(id)}`, 303)
    if (!config.readers || form?.get('agree') !== 'yes') return back
    const reader = verifyGrant(readerSecret(), request.cookies.get(GRANT_COOKIE)?.value)
    const a = await store.get(id)
    if (!reader || !a?.access) return back
    if (!decide(a.access, reader, await config.readers.allowList(id), isAdmin(reader)).open) return back
    await config.readers.acknowledge({ artifactId: id, reader, text: ackText(owner), country: request.headers.get('x-vercel-ip-country') ?? undefined })
    return back
  }

  /** POST /api/reader/track: the reading heartbeat and the flags, from ReaderWatch. Recorded
   *  only for a reader the page is open to right now, so the record cannot be written into by
   *  anyone the page would refuse. */
  async function TRACK(request: NextRequest) {
    if (!config.readers) return new NextResponse(null, { status: 204 })
    const reader = verifyGrant(readerSecret(), request.cookies.get(GRANT_COOKIE)?.value)
    if (!reader) return new NextResponse(null, { status: 401 })
    const raw = await request.text()
    if (raw.length > 2048) return new NextResponse(null, { status: 413 })
    let b: Record<string, unknown>
    try { b = JSON.parse(raw) } catch { return new NextResponse(null, { status: 400 }) }
    const id = String(b.id ?? '')
    const session = String(b.session ?? '')
    if (!ARTIFACT_ID.test(id) || !/^[A-Za-z0-9-]{8,64}$/.test(session)) return new NextResponse(null, { status: 400 })
    const a = await store.get(id)
    if (!a?.access) return new NextResponse(null, { status: 404 })
    const allow = await config.readers.allowList(id)
    if (!decide(a.access, reader, allow, isAdmin(reader)).open) return new NextResponse(null, { status: 403 })
    const country = request.headers.get('x-vercel-ip-country') ?? undefined
    if (b.kind === 'beat') {
      const add = Math.max(0, Math.min(60, Math.round(Number(b.active) || 0)))
      const scroll = Math.max(0, Math.min(100, Math.round(Number(b.scroll) || 0)))
      const device = /Mobi|Android|iPhone|iPad/i.test(request.headers.get('user-agent') ?? '') ? 'mobile' : 'desktop'
      await config.readers.touchSession({ artifactId: id, session, reader, addSeconds: add, scroll, device, country })
      if (config.onReaderEvent) {
        const summary = await readerSummary(id, reader.email).catch(() => null)
        const entry = allow.find((e) => same(e.email, reader.email)) ?? null
        await emitReaderEvent({ kind: 'visit', reader: { email: reader.email, name: reader.name }, summary, entry }, a)
      }
      return new NextResponse(null, { status: 204 })
    }
    if (b.kind === 'flag' && FLAG_KINDS.includes(b.flag as FlagKind) && b.flag !== 'refused') {
      const detail = typeof b.detail === 'string' ? b.detail.slice(0, 80) : undefined
      await config.readers.flag({ artifactId: id, reader, kind: b.flag as FlagKind, detail, country })
      return new NextResponse(null, { status: 204 })
    }
    return new NextResponse(null, { status: 400 })
  }

  /** GET|POST /api/artifacts/<id>/access, publish key: the page's level and its list.
   *  POST body: { access?: 'freedom'|'invite'|'public', add?: [{ email, name?, reason? }], remove?: [email] }. */
  async function ACCESS(request: NextRequest, { params }: Params) {
    if (!authed(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!config.readers) return NextResponse.json({ error: 'this host keeps no reader record' }, { status: 501 })
    const { id } = await params
    const a = ARTIFACT_ID.test(id) ? await store.get(id) : null
    if (!a) return NextResponse.json({ error: `no artifact with id ${id}` }, { status: 404 })
    if (request.method === 'GET') return NextResponse.json({ id, access: a.access ?? null, readers: await config.readers.allowList(id) })
    const b = (await request.json().catch(() => null)) as { add?: unknown; remove?: unknown; access?: unknown } | null
    if (a.links === 'per-reader' && b?.access !== undefined) return NextResponse.json({ error: 'a per-reader page opens only from its own links, so its access and password cannot be changed' }, { status: 409 })
    if (a.links === 'tracked' && b?.access !== undefined) return NextResponse.json({ error: 'a tracked page is open at its address and counts readers by their own links, so its access cannot be changed: publish it with links: open first' }, { status: 409 })
    let access = a.access ?? null
    if (b?.access !== undefined) {
      if (b.access !== 'public' && !ACCESS_LEVELS.includes(b.access as Access))
        return NextResponse.json({ error: `access must be one of: public, ${ACCESS_LEVELS.join(', ')}` }, { status: 400 })
      if (!store.setAccess) return NextResponse.json({ error: 'this store cannot change access' }, { status: 501 })
      await store.setAccess(id, b.access as Access | 'public')
      access = b.access === 'public' ? null : (b.access as Access)
    }
    const add = Array.isArray(b?.add) ? b!.add : []
    const remove = Array.isArray(b?.remove) ? b!.remove : []
    const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    for (const e of add) {
      if (!e || typeof e !== 'object' || typeof (e as { email?: unknown }).email !== 'string' || !EMAIL.test((e as { email: string }).email.trim()))
        return NextResponse.json({ error: 'each add needs a valid email' }, { status: 400 })
    }
    if (!remove.every((e) => typeof e === 'string')) return NextResponse.json({ error: 'remove is a list of emails' }, { status: 400 })
    const readers = await config.readers.allow(id, add as { email: string; name?: string; reason?: string }[], remove as string[])
    return NextResponse.json({ id, access, readers })
  }

  /** GET|POST /api/artifacts/<id>/settings: the page menu's Share settings and Comment settings
   *  (0.31.0). Signed in as the owner or an admin of this host, by the reader grant; nobody else,
   *  and never the publish key, which belongs to a session rather than a person on the page.
   *  Everyone else is refused before the page is even looked up, so a refusal says nothing about
   *  it. A POST must come from this host's own pages (Origin, Sec-Fetch-Site) as JSON, which a
   *  cross-site form cannot send. Body, every field optional:
   *  { access: 'public'|'freedom'|'invite', password: 'on'|'off', comments: 'off'|'anyone'|'signed-in',
   *    commentsVisible: 'owner'|'readers', add: [{ email, name? }], remove: [email] }.
   *  Answers with the settings as the sheet shows them. */
  async function SETTINGS(request: NextRequest, { params }: Params) {
    const no = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'cache-control': 'no-store' } })
    const reader = verifyGrant(readerSecret(), request.cookies.get(GRANT_COOKIE)?.value)
    if (!reader) return no('sign in to change this page', 401)
    if (!isAdmin(reader)) return no('only the owner and this hub\'s admins change a page\'s settings', 403)
    if (!store.setSettings) return no('this store cannot change settings', 501)
    const { id } = await params
    const a = ARTIFACT_ID.test(id) ? await store.get(id) : null
    if (!a) return no(`no artifact with id ${id}`, 404)
    const view = async (rec: Rec) => NextResponse.json(await settingsFor(rec, reader), { headers: { 'cache-control': 'no-store' } })
    if (request.method === 'GET') return view(a)
    const origin = request.headers.get('origin')
    const site = request.headers.get('sec-fetch-site')
    if ((origin !== null && origin !== new URL(siteUrl).origin) || (site !== null && site !== 'same-origin')) return no('wrong origin', 403)
    if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) return no('send JSON', 415)
    const raw = await request.text()
    if (raw.length > 8192) return no('too long', 413)
    let b: Record<string, unknown>
    try { b = JSON.parse(raw) } catch { return no('the body is not JSON', 400) }
    if (!b || typeof b !== 'object' || Array.isArray(b)) return no('the body is an object', 400)
    if (a.links === 'per-reader' && (b.access !== undefined || b.password !== undefined)) return no('a per-reader page opens only from its own links, so its access and password cannot be changed', 409)
    if (a.links === 'tracked' && (b.access !== undefined || b.password !== undefined)) return no('a tracked page is open at its address and counts readers by their own links, so its access and password cannot be changed: publish it with links: open first', 409)
    const KEYS = ['access', 'password', 'comments', 'commentsVisible', 'add', 'remove']
    const unknown = Object.keys(b).filter((k) => !KEYS.includes(k))
    if (unknown.length) return no(`unknown setting: ${unknown.join(', ')}`, 400)
    const patch: SettingsPatch = {}
    if (b.access !== undefined) {
      if (b.access !== 'public' && !ACCESS_LEVELS.includes(b.access as Access)) return no(`access must be one of: public, ${ACCESS_LEVELS.join(', ')}`, 400)
      // Without a reader record a gated page is shut to everyone; the sheet never offers it.
      if (b.access !== 'public' && !config.readers) return no('this host keeps no reader list, so a page here is public or has a password', 400)
      patch.access = b.access as Access | 'public'
    }
    if (b.password !== undefined) {
      if (b.password !== 'on' && b.password !== 'off') return no('password is on or off', 400)
      patch.password = b.password === 'off' ? null : (a.password ?? newPageKey())
    }
    if (b.comments !== undefined) {
      if (!COMMENTS_MODES.includes(b.comments as CommentsMode)) return no(`comments must be one of: ${COMMENTS_MODES.join(', ')}`, 400)
      patch.comments = b.comments as CommentsMode
    }
    if (b.commentsVisible !== undefined) {
      if (b.commentsVisible !== 'owner' && b.commentsVisible !== 'readers') return no('commentsVisible is owner or readers', 400)
      patch.commentsVisible = b.commentsVisible
    }
    if ((patch.comments !== undefined || patch.commentsVisible !== undefined) && !config.state) return no('this host keeps no comments', 400)
    const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    const add = b.add === undefined ? [] : b.add
    const remove = b.remove === undefined ? [] : b.remove
    if (!Array.isArray(add) || add.length > 50 || !add.every((e) => !!e && typeof e === 'object' && typeof (e as { email?: unknown }).email === 'string'
      && EMAIL.test((e as { email: string }).email.trim()) && (e as { email: string }).email.length <= 254
      && ((e as { name?: unknown }).name === undefined || (typeof (e as { name?: unknown }).name === 'string' && ((e as { name: string }).name).length <= 120))))
      return no('add is a list of { email, name? } with a valid email', 400)
    if (!Array.isArray(remove) || remove.length > 50 || !remove.every((e) => typeof e === 'string' && e.length <= 254)) return no('remove is a list of emails', 400)
    if ((add.length || remove.length) && !config.readers) return no('this host keeps no reader list', 400)
    let rec: Rec | null = a
    if (Object.keys(patch).length) {
      try {
        rec = await store.setSettings(id, patch)
      } catch (e) {
        return no(e instanceof Error ? e.message : 'could not change the settings', 409)
      }
      if (!rec) return no(`no artifact with id ${id}`, 404)
    }
    if (add.length || remove.length) {
      await config.readers!.allow(id, (add as { email: string; name?: string }[]).map((e) => ({ email: e.email.trim(), ...(e.name ? { name: e.name.trim() } : {}) })), remove as string[])
    }
    revalidatePath(pagePath(id))
    return view(rec)
  }

  /** GET /api/artifacts/<id>/reads, publish key: who read it, for how long, how far, and every
   *  attempt to take it away or to open it without being let in. */
  async function READS(request: NextRequest, { params }: Params) {
    const refused = keyOrOwner(request, ownerAuth)
    if (refused) return refused
    if (!config.readers) return NextResponse.json({ error: 'this host keeps no reader record' }, { status: 501 })
    const { id } = await params
    const a = ARTIFACT_ID.test(id) ? await store.get(id) : null
    if (!a) return NextResponse.json({ error: `no artifact with id ${id}` }, { status: 404 })
    const [sessions, flags, acks] = await Promise.all([config.readers.sessions(id), config.readers.flags(id), config.readers.acks(id)])
    return NextResponse.json({ id, title: a.title, access: a.access ?? null, views: a.views, ...summarize(sessions, flags), acks: acks.map((k) => ({ email: k.email, name: k.name, at: k.at })) }, { headers: { 'cache-control': 'no-store' } })
  }

  /** Whether this host can store and serve private media: both halves come from a private bucket. */
  const keepsPrivateMedia = () => Boolean(config.assets?.putPrivate && config.assets.privateUrl)

  async function POST(request: NextRequest) {
    // Unpublishing is one of the owner panel's buttons, so it also takes the owner signed in (from
    // this host's own pages); publishing a body stays the publish key's alone.
    if (request.nextUrl.searchParams.get('unpublish') === '1') {
      const refused = keyOrOwner(request, ownerAuth, { write: true })
      if (refused) return refused
    } else if (!authed(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    // `?unpublish=1`: take the page off the web and keep everything. On the publish route rather
    // than a route of its own so no host has a file to add, and so a host older than 0.48.0 refuses
    // the empty body with a 400 instead of doing anything at all: it can never be mistaken for a delete.
    if (request.nextUrl.searchParams.get('unpublish') === '1') {
      const id = request.nextUrl.searchParams.get('id')
      if (!id || !ARTIFACT_ID.test(id)) return NextResponse.json({ error: 'unpublish needs ?id=<page id>' }, { status: 400 })
      if (!kept.setUnpublished) return NextResponse.json({ error: 'this store cannot keep a page unpublished; nothing was changed' }, { status: 501 })
      const at = new Date().toISOString()
      if (!(await kept.get(id)) || !(await kept.setUnpublished(id, at))) return NextResponse.json({ error: `no artifact with id ${id}` }, { status: 404 })
      revalidatePath(pagePath(id))
      return NextResponse.json({ id, unpublished: true, at })
    }
    const text = await request.text()
    let parsed = parseArtifactSource(text)
    // A voice eCard is sticky too (0.74.0): a republish that leaves `template:` out is read as one, so
    // its own lines (from:, audio: ...) parse instead of being refused as lines of a document.
    const askedId = request.nextUrl.searchParams.get('id') ?? (parsed.ok ? parsed.meta.id : undefined)
    if (askedId && ARTIFACT_ID.test(askedId) && (!parsed.ok || parsed.meta.template === 'document') && !/^template:/m.test(text.split(/\n---/)[0] ?? '')) {
      const stored = await kept.get(askedId)
      if (stored && kindOf(stored) === 'voice-ecard') parsed = parseArtifactSource(text, { defaultKind: 'voice-ecard' })
    }
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
    if (parsed.meta.format === 'deck' && config.decks !== true)
      return NextResponse.json({ error: 'this hub does not show decks yet: turn them on (decks: true) or update it' }, { status: 400 })
    const id = request.nextUrl.searchParams.get('id') ?? parsed.meta.id ?? undefined
    // The kind is sticky, like `links:`: a republish of a broadcast that leaves `template:` out is
    // still a broadcast, and one that says `document` is refused rather than quietly changed.
    if (id && parsed.meta.template === 'document') {
      const stored = await kept.get(id)
      if (stored && kindOf(stored) === 'broadcast') {
        const again = parseArtifactSource(text, { defaultKind: 'broadcast' })
        if (!again.ok) return NextResponse.json({ error: again.error }, { status: 400 })
        if (again.meta.template !== 'broadcast') return NextResponse.json({ error: 'this page is a broadcast and stays one: drop template: document, or publish the document as a new page' }, { status: 409 })
        parsed = again
      }
    }
    // A file page stays a file page and a page stays a page: the bytes and the markdown are different
    // things, and changing one into the other at the same link would hand readers something else.
    if (id) {
      const stored = await kept.get(id)
      if (stored && (kindOf(stored) === 'file') !== (parsed.meta.template === 'file'))
        return NextResponse.json({ error: kindOf(stored) === 'file' ? 'this page is a file page and stays one: publish the file again, or the markdown as a new page' : 'this page is not a file page: publish the file as a new page' }, { status: 409 })
      if (stored && (kindOf(stored) === 'voice-ecard') !== (parsed.meta.template === 'voice-ecard'))
        return NextResponse.json({ error: kindOf(stored) === 'voice-ecard' ? 'this page is a voice eCard and stays one: drop template, or publish the page as a new one' : 'this page is not a voice eCard: publish the voice eCard as a new page' }, { status: 409 })
    }
    // Fail closed: private media needs a private store. Without one the media would have to sit in
    // the public bucket, which may carry a bucket-wide public read grant, so nothing is saved.
    // `media:` is sticky, so a stored page that already keeps private media counts too.
    if (!keepsPrivateMedia() && (parsed.meta.privateMedia || (id && (await kept.get(id))?.privateMedia)))
      return NextResponse.json({ error: NO_PRIVATE_STORE }, { status: 501 })
    // Opening a page that keeps private media would leave its media unreachable at the open
    // address (private media is signed only for a reader's own link), and `media:` is sticky, so
    // the move is refused in words rather than half-made.
    if (id && (parsed.meta.links === 'tracked' || parsed.meta.links === 'open') && (await kept.get(id))?.privateMedia)
      return NextResponse.json({ error: `this page keeps private media, which only a reader's own link can play, so it cannot be made links: ${parsed.meta.links}: publish it as a new page with public media` }, { status: 409 })
    if (id && parsed.meta.state) {
      const existing = await kept.get(id)
      const changed = shapeChanges(existing?.state, parsed.meta.state)
      if (changed.length) return NextResponse.json({ error: changed.join('; ') }, { status: 400 })
      // The declared shape can be dodged by republishing once with `state` omitted (which clears
      // it) and then again with the slot's shape flipped: `existing.state` reads as undefined at
      // that final publish, so the check above sees nothing to compare against. The ANSWERS
      // never went anywhere, so the truth is in what is actually stored, not in the file.
      if (config.state) {
        const shapeOf = new Map<string, string>()
        for (const e of await config.state.entries(id)) if (!shapeOf.has(e.slot)) shapeOf.set(e.slot, e.shape)
        const dodged: string[] = []
        for (const [name, def] of Object.entries(parsed.meta.state.slots)) {
          const was = shapeOf.get(name)
          if (was && was !== def.shape) dodged.push(`slot "${name}" changed shape from ${was} to ${def.shape}; rename the slot instead`)
        }
        if (dodged.length) return NextResponse.json({ error: dodged.join('; ') }, { status: 400 })
      }
    }
    // What changed, in the author's words: `?note=` from the publisher, else the file's `change:`.
    // `?amend=1` is the publisher finishing the publish it started (image URLs, then narration).
    const note = cleanNote(request.nextUrl.searchParams.get('note')) ?? parsed.meta.change
    const amend = request.nextUrl.searchParams.get('amend') === '1'
    // A private page whose recording was public until now: once the page names the private one, the public files go, or
    // their address would keep reading the page aloud to anyone who has it (supersuit-artifacts#30).
    const wasPublic = id && parsed.meta.privateMedia && PRIVATE_REF.test(parsed.meta.narration ?? '') && config.assets?.deletePublicFile ? await kept.get(id) : null
    const result = await kept.save({ id, meta: parsed.meta, markdown: parsed.body, note, amend })
    if ('notFound' in result) return NextResponse.json({ error: `no artifact with id ${id}` }, { status: 404 })
    for (const url of [wasPublic?.narration, wasPublic?.timings]) if (url && !PRIVATE_REF.test(url)) await config.assets!.deletePublicFile!(result.id, url)
    // A broadcast with no date gets one: 90 days from now. A date already set (by the sender, or
    // by an earlier publish) stands, and Keep (expireAt null, keep true) is never undone.
    let expireAt: string | null | undefined
    if (parsed.meta.template === 'broadcast' && config.recipients) {
      const rec = await config.recipients.get(result.id)
      if (rec?.keep) expireAt = null
      else if (rec?.expireAt) expireAt = rec.expireAt
      else {
        expireAt = new Date(Date.now() + BROADCAST_TTL_MS).toISOString()
        await config.recipients.setExpiry(result.id, expireAt)
      }
    }
    revalidatePath(pagePath(result.id))
    return NextResponse.json(
      {
        id: result.id, url: pageUrl(result.id), version: result.version,
        ...(expireAt !== undefined ? { expireAt } : {}),
        ...(parsed.meta.state && !config.state ? { warning: 'this host keeps no answers; state: is stored but inert' } : {}),
      },
      { status: result.created ? 201 : 200 },
    )
  }

  async function GET(request: NextRequest, { params }: Params) {
    if (!authed(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { id } = await params
    const a = await kept.get(id)
    if (!a) return NextResponse.json({ error: `no artifact with id ${id}` }, { status: 404 })
    // `text` is the narration (lists and headings without their items read badly aloud, so it
    // drops them); `markdown` is the page as written, which is what an agent reading the page
    // needs. Never the password or any reader data.
    return NextResponse.json({
      id,
      text: narrationText({ title: a.title, subtitle: a.subtitle, summary: a.summary, markdown: a.markdown }),
      title: a.title, ...(a.subtitle ? { subtitle: a.subtitle } : {}), summary: a.summary, ...(a.to ? { to: a.to } : {}),
      markdown: a.markdown, version: a.version ?? 1, updatedAt: a.updatedAt,
      // The recording of this page belongs in the private store, and this host can play it from there (0.92.1). A
      // publisher that sees no such line uploads it the old way, because an older host could not play a private one.
      ...(a.privateMedia && keepsPrivateMedia() ? { privateNarration: true } : {}),
      // What a send of the page is for (issue #12): the goal each reader's outcome is measured by.
      goal: a.goal ?? 'read',
      // What a link to this page lets its reader do (0.57.0), so a sender can say so before the
      // reader's link exists: the send card is approved before anything is minted.
      share: {
        links: a.links === 'per-reader' || a.links === 'tracked' ? a.links : 'open',
        forward: a.forward ?? 'off',
        comments: a.comments ?? 'off',
        expires: (a.links === 'per-reader' || a.links === 'tracked') && config.recipients ? (await config.recipients.get(id))?.expireAt ?? null : null,
      },
    })
  }

  /** THE SECOND RULE (any-file artifacts, 2026-11-11). `?file=1` is the body of a `template: file`
   *  page: any type, stored with its own, in the private store only. Every other upload keeps the
   *  nine page-asset types. Returns the content type, or the refusal. */
  function typeForUpload(request: NextRequest, page: Rec, name: string, priv: boolean): { type: string } | { refused: NextResponse } {
    if (request.nextUrl.searchParams.get('file') !== '1') {
      const type = contentTypeFor(name)
      return type ? { type } : { refused: NextResponse.json({ error: 'asset type not allowed; use webp, png, jpg, gif, mp3, mp4, vtt or json' }, { status: 415 }) }
    }
    if (kindOf(page) !== 'file') return { refused: NextResponse.json({ error: 'file=1 is only for the body of a file page' }, { status: 409 }) }
    if (!priv) return { refused: NextResponse.json({ error: 'the body of a file page is stored privately: add private=1' }, { status: 400 }) }
    return { type: fileTypeFor(name) }
  }

  /** PUT /api/artifacts/<id>/assets/<name>: raw bytes in, public URL out. 16 MiB cap. */
  async function PUT_ASSET(request: NextRequest, { params }: { params: Promise<{ id: string; name: string }> }) {
    if (!authed(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!config.assets) return NextResponse.json({ error: 'this host does not store assets' }, { status: 501 })
    const priv = request.nextUrl.searchParams.get('private') === '1'
    if (priv && !config.assets.putPrivate) return NextResponse.json({ error: NO_PRIVATE_STORE }, { status: 501 })
    const { id, name } = await params
    if (!ARTIFACT_ID.test(id)) return NextResponse.json({ error: `no artifact with id ${id}` }, { status: 404 })
    const page = await kept.get(id)
    if (!page) return NextResponse.json({ error: `no artifact with id ${id}` }, { status: 404 })
    if (!ASSET_NAME.test(name)) return NextResponse.json({ error: 'asset name must be one path segment: letters, digits, dot, dash, underscore' }, { status: 400 })
    const t = typeForUpload(request, page, name, priv)
    if ('refused' in t) return t.refused
    const type = t.type
    const bytes = Buffer.from(await request.arrayBuffer())
    if (bytes.length === 0) return NextResponse.json({ error: 'empty body' }, { status: 400 })
    if (bytes.length > 16 * 1024 * 1024) return NextResponse.json({ error: 'asset over 16 MiB' }, { status: 413 })
    const url = priv ? await config.assets.putPrivate!(id, name, bytes, type) : await config.assets.put(id, name, bytes, type)
    return NextResponse.json({ id, name, url, type }, { status: 201 })
  }

  /**
   * POST /api/artifacts/<id>/uploads/<name> with `{ digest }`: a signed URL to PUT a big file to
   * directly, because a route handler cannot take one (Vercel caps a body at 4.5 MB). Then the
   * same call with `{ digest, done: true }` makes it readable and returns its URL; 409 when the
   * bytes never arrived. 501 on a host whose assets cannot sign, so the publisher falls back.
   */
  async function UPLOAD(request: NextRequest, { params }: { params: Promise<{ id: string; name: string }> }) {
    const raw = await request.text().catch(() => '')
    let body: { digest?: unknown; done?: unknown; audio?: unknown } = {}
    try {
      const parsed: unknown = raw.length <= 4096 ? JSON.parse(raw) : null
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as typeof body
    } catch {
      body = {}
    }
    // A reader's voice memo: the reader's own doors, never the publish key (voice-routes.ts).
    if (body.audio !== undefined) {
      const { id, name } = await params
      return voiceRoutes.readerUpload(request, id, name, body)
    }
    if (!authed(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const assets = config.assets
    const priv = request.nextUrl.searchParams.get('private') === '1'
    if (priv) {
      if (!assets?.signPrivateUpload || !assets.finishPrivateUpload) return NextResponse.json({ error: NO_PRIVATE_STORE }, { status: 501 })
    } else if (!assets?.signUpload || !assets.finishUpload) return NextResponse.json({ error: 'this host does not take direct uploads' }, { status: 501 })
    const { id, name } = await params
    if (!ARTIFACT_ID.test(id)) return NextResponse.json({ error: `no artifact with id ${id}` }, { status: 404 })
    const page = await kept.get(id)
    if (!page) return NextResponse.json({ error: `no artifact with id ${id}` }, { status: 404 })
    if (!ASSET_NAME.test(name)) return NextResponse.json({ error: 'asset name must be one path segment: letters, digits, dot, dash, underscore' }, { status: 400 })
    const t = typeForUpload(request, page, name, priv)
    if ('refused' in t) return t.refused
    const type = t.type
    const digest = typeof body.digest === 'string' ? body.digest : ''
    if (!ASSET_DIGEST.test(digest)) return NextResponse.json({ error: 'digest must be the first 8 hex of the sha256 of the bytes' }, { status: 400 })
    if (body.done === true) {
      const url = priv ? await assets!.finishPrivateUpload!(id, name, digest) : await assets!.finishUpload!(id, name, digest)
      if (!url) return NextResponse.json({ error: 'nothing was uploaded to that url' }, { status: 409 })
      return NextResponse.json({ id, name, url, type }, { status: 201 })
    }
    const signed = priv ? await assets!.signPrivateUpload!(id, name, digest, type) : await assets!.signUpload!(id, name, digest, type)
    return NextResponse.json({ id, name, type, ...signed }, { status: 201 })
  }

  /** GET /<id>/share.png: the page's title card. 404 when the pack draws none, so a
   *  tenant on the static default never serves a half-styled card. */
  async function SHARE_IMAGE(_request: NextRequest, { params }: Params) {
    const { id } = await params
    const a = ARTIFACT_ID.test(id) ? await store.get(id) : null
    const look = a ? lookOf(a) : { pack, brand }
    // A voice eCard draws its own share image on every host, with the bundled font when the pack
    // has none. It is PUBLIC on purpose, per-reader or not: an unfurl fetcher holds no link, and the
    // image carries only what the unfurl's own title already does (the page's to:, its from:, and
    // its art). Nothing from a reader's link (a label, a greeting) is ever read here.
    if (a && kindOf(a) === 'voice-ecard' && a.voiceEcard) return renderCardShare(look.pack, cardShareInput(a, look))
    if (!look.brand.share) return new NextResponse('no share card for this host', { status: 404 })
    if (!a) return new NextResponse(`no artifact with id ${id}`, { status: 404 })
    return renderShareCard(look.pack, a.title, { to: a.to, lang: a.lang })
  }

  /** GET|POST /api/artifacts/<id>/versions, publish key: the history, and a note written onto one
   *  version after the fact. POST body: { version: number, note: string | null }. */
  async function VERSIONS(request: NextRequest, { params }: Params) {
    const refused = keyOrOwner(request, ownerAuth, { write: request.method !== 'GET', json: true })
    if (refused) return refused
    const { id } = await params
    if (!store.history || !store.setNote) return NextResponse.json({ error: 'this store keeps no history' }, { status: 501 })
    const history = ARTIFACT_ID.test(id) ? await store.history(id) : null
    if (!history) return NextResponse.json({ error: `no artifact with id ${id}` }, { status: 404 })
    if (request.method === 'GET') return NextResponse.json({ id, current: history[0]?.version, versions: history }, { headers: { 'cache-control': 'no-store' } })
    const b = (await request.json().catch(() => null)) as { version?: unknown; note?: unknown } | null
    if (!b || !Number.isInteger(b.version) || (b.note !== null && typeof b.note !== 'string'))
      return NextResponse.json({ error: 'body is { version: <number>, note: <one line, or null to clear> }' }, { status: 400 })
    if (!(await store.setNote(id, b.version as number, b.note as string | null)))
      return NextResponse.json({ error: `no version ${String(b.version)} of ${id}` }, { status: 404 })
    revalidatePath(pagePath(id))
    return NextResponse.json({ id, versions: await store.history(id) })
  }

  /** DELETE /api/artifacts/<id>, publish key: the page and every file stored under it, public and
   *  private. The files go first, so a bucket that fails leaves the record to delete again rather
   *  than media nobody can find. The id is checked before anything is touched: a path-shaped id
   *  would widen the bucket prefix past one page. */
  async function DELETE(request: NextRequest, { params }: Params) {
    const refused = keyOrOwner(request, ownerAuth, { write: true })
    if (refused) return refused
    const { id } = await params
    if (!ARTIFACT_ID.test(id) || !(await kept.get(id))) return NextResponse.json({ error: `no artifact with id ${id}` }, { status: 404 })
    let files = 0
    if (config.assets?.deletePage) {
      try {
        files = await config.assets.deletePage(id)
      } catch (e) {
        return NextResponse.json({ error: `the page's files could not be removed, so the page was kept; delete it again: ${e instanceof Error ? e.message : String(e)}` }, { status: 502 })
      }
    }
    // Nothing of the page outlives it: readers, their notes and views, and every comment, kept or not.
    try {
      await recipientsRoutes.forgetReaders(id)
    } catch (e) {
      return NextResponse.json({ error: `the page's readers could not be forgotten, so the page was kept; delete it again: ${e instanceof Error ? e.message : String(e)}` }, { status: 502 })
    }
    const ok = await kept.delete(id)
    if (!ok) return NextResponse.json({ error: `no artifact with id ${id}` }, { status: 404 })
    revalidatePath(pagePath(id))
    return NextResponse.json({ deleted: true, files })
  }

  /** The hub's home for its owner or an admin signed in: the Artifacts tile (`../owner`) over the whole hub, read
   *  from this host's own stores (the analytics rules, the same numbers GET /views and /api/activity answer with),
   *  with every page listed under it. Null for anyone else, so the host draws its own plain front page. `?p=`,
   *  `?who=` and the filters live on the home's own address. */
  async function HubHome({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
    const readCookie = config.readCookie ?? defaultReadCookie
    const me = readerSecret() ? verifyGrant(readerSecret(), await readCookie(GRANT_COOKIE).catch(() => undefined)) : null
    if (!isAdmin(me) || !store.list) return null
    const sp = (await searchParams) ?? {}
    const query: Record<string, string | undefined> = {}
    for (const [k, v] of Object.entries(sp)) query[k] = Array.isArray(v) ? v[0] : v
    const recipients: Pick<RecipientsStore, 'get' | 'views'> = config.recipients ?? { get: async () => null, views: async () => [] }
    const [data, items] = await Promise.all([
      fetchSends({ site: siteUrl, pagePrefix: prefix, quietDays: config.ownerQuietDays ?? 3 }, { pages: store, recipients, state: config.state ?? null }, undefined, { page: query.p, person: query.who }),
      Promise.all(ARTIFACT_KINDS.map(async (k) => (await store.list!(k)).map((p) => ({ ...p, kind: k })))),
    ])
    const pages: HubPage[] = await Promise.all(items.flat().map(async (p) => {
      const rec = await recipients.get(p.id)
      const live = rec ? Object.values(rec.recipients).filter((r) => !r.owner && !r.revokedAt).length : 0
      return { id: p.id, title: p.title, url: pageUrl(p.id), kind: p.kind, updatedAt: p.updatedAt, readerLinks: live, ...(p.kind === 'broadcast' ? {} : { views: p.views }) }
    }))
    return (
      <BrandGround pack={pack}>
        <div className="mx-auto flex min-h-screen max-w-6xl flex-col pt-20">
          <ArtifactsTile data={data} query={query} title={`${owner}'s pages`} theme={themeFromPageVars(pack.type.display)} pages={pages}
            basePath="/" homeHref="/" notFound={notFound}
            back={(href) => (href === '/' && !query.p && !query.who ? null : <a data-back href={href} className={`mb-2 text-sm underline ${query.p && data.decks?.[query.p] ? 'inline-flex min-h-11 min-w-11 items-center' : 'inline-block'}`} style={{ color: 'var(--a-muted)' }}>Back</a>)} />
        </div>
      </BrandGround>
    )
  }

  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  /** The shelves one reader sees: every page of every kind, each decided by decide() as its door decides it. */
  async function readerShelves(reader: Reader) {
    const pages = (await Promise.all(ARTIFACT_KINDS.map(async (k) => (await store.list!(k)).map((p) => ({ ...p, kind: k }))))).flat()
    const readers = config.readers!
    return shelvesFor(reader, { pages, allowList: (id) => readers.allowList(id), sessions: (id) => readers.sessions(id), shelves: config.shelves, pageUrl })
  }
  /** Who `?as=<email>[&member=1]` names, for the owner's preview and GET /api/shelves; null when it names nobody. */
  const asReader = (as: string | null | undefined, member: string | null | undefined): Reader | null =>
    typeof as === 'string' && EMAIL.test(as.trim()) ? { uid: `as:${as.trim().toLowerCase()}`, email: as.trim().toLowerCase(), name: null, member: member === '1' } : null

  /** The hub's home for a signed-in reader who is not the owner or an admin (issue #15): "Shared with you", the
   *  pages this hub would open for them, on the hub's shelves, newest first. Null for a visitor signed out (the
   *  host keeps its door) and for the owner and admins, unless they pass `?as=<email>` (and `&member=1` for a
   *  Supersuit user) to see exactly what that reader sees. Null on a host that signs nobody in. */
  async function ReaderHome({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
    if (!config.readers || !store.list || !readerSecret()) return null
    const readCookie = config.readCookie ?? defaultReadCookie
    const me = verifyGrant(readerSecret(), await readCookie(GRANT_COOKIE).catch(() => undefined))
    if (!me) return null
    let reader: Reader = me
    if (isAdmin(me)) {
      const sp = (await searchParams) ?? {}
      const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
      const as = asReader(one(sp.as), one(sp.member))
      if (!as) return null
      reader = as
    }
    return <ReaderShelves pack={pack} owner={owner} reader={reader} shelves={await readerShelves(reader)} viewingAs={reader !== me} />
  }

  /** GET /api/shelves?as=<email>[&member=1]: the shelves that reader sees on their home, as JSON. The publish key,
   *  or the owner or an admin signed in. */
  async function SHELVES(request: NextRequest) {
    const refused = keyOrOwner(request, ownerAuth)
    if (refused) return refused
    const no = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'cache-control': 'no-store' } })
    const q = request.nextUrl.searchParams
    const reader = asReader(q.get('as'), q.get('member'))
    if (!reader) return no('as must be the email of the reader whose shelves to show', 400)
    if (!config.readers || !store.list) return no('this host signs no readers in, so it has no shelves', 501)
    return NextResponse.json({ as: reader.email, member: reader.member, shelves: await readerShelves(reader) }, { headers: { 'cache-control': 'no-store' } })
  }

  /** GET /api/artifacts?kind=document|broadcast: the owner's list of one kind, newest first, with
   *  no bodies. Documents and broadcasts are separate lists; `kind` defaults to document, so a
   *  documents list never carries a broadcast. A broadcast's line adds its expiry, whether it is
   *  kept, how many people still hold a live link (`readers`) and how many were revoked. The publish key, or the owner or an admin signed in. */
  async function LIST(request: NextRequest) {
    const no = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'cache-control': 'no-store' } })
    const me = verifyGrant(readerSecret(), request.cookies.get(GRANT_COOKIE)?.value)
    if (!authed(request) && !isAdmin(me)) return no('Unauthorized', 401)
    const kind = request.nextUrl.searchParams.get('kind') ?? 'document'
    if (!ARTIFACT_KINDS.includes(kind as ArtifactKind)) return no(`kind must be one of: ${ARTIFACT_KINDS.join(', ')}`, 400)
    if (!store.list) return no('this store cannot list its pages', 501)
    const items = await store.list(kind as ArtifactKind)
    const pages = await Promise.all(items.map(async (p) => {
      // A store that fails fails the list: a blank line would read as "kept, sent to nobody".
      const rec = config.recipients ? await config.recipients.get(p.id) : null
      const people = rec ? Object.values(rec.recipients).filter((r) => !r.owner) : []
      // `readerLinks`: how many people hold a live link of their own (never the owner's), on every
      // kind, so the owner's list can say which pages were sent to someone.
      const line = { id: p.id, title: p.title, summary: p.summary, url: pageUrl(p.id), createdAt: p.createdAt, updatedAt: p.updatedAt, readerLinks: people.filter((r) => !r.revokedAt).length,
        ...(p.source ? { source: p.source, file: p.file } : {}) }
      if (kind !== 'broadcast') return { ...line, views: p.views }
      return { ...line, expireAt: rec?.expireAt ?? null, keep: rec?.keep ?? false, readers: people.filter((r) => !r.revokedAt).length, revoked: people.filter((r) => r.revokedAt).length }
    }))
    return NextResponse.json({ kind, pages }, { headers: { 'cache-control': 'no-store' } })
  }

  /** GET /api/activity?since=<ISO>[&limit=<n>][&cursor=<c>]: every page's opens, button clicks and
   *  comments after `since`, newest first, in one call (the owner's dashboard feed; before this it
   *  was one /views call per page). At most ACTIVITY_MAX events (or `limit`); when there are more,
   *  `more` is true and `cursor` continues from the last event given. Documents and broadcasts both.
   *  Opens and clicks follow summarizeViews (never the owner's own link, never a render before the
   *  send). The publish key, or the owner or an admin signed in. */
  async function ACTIVITY(request: NextRequest) {
    const refused = keyOrOwner(request, ownerAuth)
    if (refused) return refused
    const no = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'cache-control': 'no-store' } })
    const q = request.nextUrl.searchParams
    const since = q.get('since') ?? ''
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(since) || Number.isNaN(Date.parse(since)))
      return no('since must be an ISO 8601 time with a zone, like 2026-11-01T00:00:00Z', 400)
    const l = q.get('limit')
    if (l !== null && (!/^\d{1,4}$/.test(l) || Number(l) < 1 || Number(l) > ACTIVITY_MAX)) return no(`limit is 1 to ${ACTIVITY_MAX}`, 400)
    const c = q.get('cursor')
    const cursor = c === null ? null : decodeCursor(c)
    if (c !== null && !cursor) return no('cursor is not one this host gave', 400)
    if (!store.list) return no('this store cannot list its pages', 501)
    const items = (await Promise.all(ARTIFACT_KINDS.map((k) => store.list!(k)))).flat()
    const pages = await Promise.all(items.map(async (p) => {
      const recipients = config.recipients ? await config.recipients.get(p.id) : null
      const hasReaders = !!recipients && Object.keys(recipients.recipients).length > 0
      const [views, entries] = await Promise.all([
        hasReaders ? config.recipients!.views(p.id) : Promise.resolve([]),
        config.state ? config.state.entries(p.id) : Promise.resolve([]),
      ])
      return { id: p.id, title: p.title, url: pageUrl(p.id), recipients, views, entries }
    }))
    const out = activityOf(pages, since, { limit: l === null ? ACTIVITY_MAX : Number(l), cursor })
    return NextResponse.json({ since, now: new Date().toISOString(), ...out }, { headers: { 'cache-control': 'no-store' } })
  }

  /** For a host's proxy, ahead of the page: a per-reader page whose link was revoked or whose date
   *  passed answers 410 Gone with the same quiet words the page shows, so a crawler or a preview
   *  service drops it. Null for everything else (no link at all, a valid link, a document, the
   *  owner signed in, any other path), which the proxy passes on untouched. Reads nothing unless
   *  the request carries a reader's link or its cookie. */
  async function shutPageResponse(request: NextRequest): Promise<Response | null> {
    const path = request.nextUrl.pathname
    if (!path.startsWith(prefix)) return null
    const id = path.slice(prefix.length)
    if (!ARTIFACT_ID.test(id)) return null
    const param = request.nextUrl.searchParams.get('r') ?? undefined
    const cookie = request.cookies.get(ridCookieName(id))?.value
    if (!param && !cookie) return null
    const secret = usableSecret(config.recipientSecret?.())
    if (!secret || !config.recipients) return null
    if (isAdmin(verifyGrant(readerSecret(), request.cookies.get(GRANT_COOKIE)?.value))) return null
    const a = await store.get(id)
    if (!a || a.access || !(a.links === 'per-reader' || kindOf(a) === 'broadcast')) return null
    const g = await perReaderGate({ id, param, cookie, secret, recipients: config.recipients })
    if (g.state !== 'shut' || (g.why !== 'revoked' && g.why !== 'expired')) return null
    const look = lookOf(a).pack
    const colour = (c: string, fallback: string) => (SAFE_COLOUR.test(c) ? c : fallback)
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${UNAVAILABLE}</title></head>`
      + `<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:${colour(look.ground, '#0e0f13')};color:${colour(look.ink, '#ece7dc')};font-family:system-ui,sans-serif">`
      + `<p data-per-reader-shut style="max-width:36rem;padding:0 1.5rem;text-align:center;font-size:1.125rem;opacity:.8">${UNAVAILABLE}</p></body></html>`
    return new Response(html, { status: 410, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } })
  }

  return guardRouteTable({ Page, HubHome, ReaderHome, SHELVES, RecordPage, ...recordRoutes, generateMetadata, VersionPage, generateVersionMetadata, VERSIONS, POST, GET, DELETE, LIST, ACTIVITY, shutPageResponse, PUT_ASSET, UPLOAD, SHARE_IMAGE, ENTER, LEAVE, TRACK, ACK, ASK, ACCESS, SETTINGS, READS, sweepReaders, TRANSCRIBE: voiceRoutes.TRANSCRIBE, ...stateRoutes, ...personalRoutes, ...recipientsRoutes, dynamic: 'force-dynamic' as const, maxDuration: 30 })
}
