// Firestore store for published artifacts. One document per id; the current
// body lives on the document and every previous body is kept in its `versions`
// SUBCOLLECTION, one document per version, so a re-publish is an in-place update with
// history rather than a new URL.
//
// History used to be an array ON the page document. Firestore caps a document at 1 MiB, and
// a 55 KB paper republished about 25 times crossed it: every publish after that failed with a
// 500 and the live page silently stayed on the old version (the lightpaper, 2026-09-24). The
// first save of a page still carrying the array moves it into the subcollection.
import { randomInt } from 'node:crypto'
import { FieldValue, type Firestore } from 'firebase-admin/firestore'
import type { ArtifactKind, ArtifactMeta, ForwardMode } from './front-matter.js'
import type { ArtifactGoal } from './goal.js'
import type { Access } from './reader.js'
import type { StateConfig } from './state.js'
import type { ThemeMode } from '../brand/theme.js'
import type { Definition } from './definitions.js'
import type { FileBody } from './file-page.js'
import type { CommentsMode, CommentsVisible } from './comments.js'
import type { AskData } from './asks.js'
import type { VoiceEcardSpec } from './voice-ecard.js'
import { applySettingsPatch, settleOnPublish, type DeclaredSettings, type SettingsPatch } from './settings.js'

export type ArtifactRecord = {
  id: string
  title: string
  summary: string
  /** The page kind; see ArtifactMeta.template. Pages saved before kinds existed carry `document`. */
  template: ArtifactKind
  /** `deck`: shown as slides; see ArtifactMeta.format. */
  format?: 'deck'
  subtitle?: string
  /** Who the page is for; see ArtifactMeta.to. */
  to?: string
  audience?: string
  cover?: string
  voice?: string
  narration?: string
  timings?: string
  narrationHash?: string
  password?: string
  access?: Access
  /** `per-reader`: opens only through a link made for one reader. `tracked`: opens for anyone, and
   *  counts a reader who came through their own link. Never `open`: that clears the field. */
  links?: 'per-reader' | 'tracked'
  /** Body media are stored unlisted and served only to a valid reader. */
  privateMedia?: true
  file?: FileBody
  state?: StateConfig
  theme?: ThemeMode
  /** The brand pack the page asked for by name; see ArtifactMeta.pack. */
  pack?: string
  toc?: boolean
  /** The shelf a signed-in reader's home lists the page on; see ArtifactMeta.shelf. */
  shelf?: string
  commentName?: 'required'
  /** Questions to readers (front-matter `asks:`), answered in the `asks` state slot. */
  asks?: AskData[]
  /** Whether a reader may make a forward link (front-matter `forward:`); absent is off. */
  forward?: ForwardMode
  /** What a send of this page is for (front-matter `goal:`); absent is `read`. */
  goal?: ArtifactGoal
  /** `mark: none`: the page leaves out the pack's mark; see ArtifactMeta.mark. */
  mark?: 'none'
  /** `template: voice-ecard`: the envelope, the art, the voice and the timed letter (voice-ecard.ts). Content: a
   *  republish replaces it whole. */
  voiceEcard?: VoiceEcardSpec
  /** The page's language and its translations by page id; see ArtifactMeta.lang/translations. */
  lang?: string
  translations?: Record<string, string>
  /** The page's own `history:` line; absent, the host's setting decides. */
  history?: 'admins' | 'everyone'
  definitions?: Definition[]
  /** Who may leave shared comments; absent is off. Personal notes need nothing. */
  comments?: CommentsMode
  commentsVisible?: CommentsVisible
  /** What the file said about access, password and comments at its last publish (0.31.0), so a
   *  republish changes a setting only when the file's line changed: settings changed on the page
   *  win (artifacts/settings.ts). Absent on pages last published before 0.31.0. */
  declared?: DeclaredSettings
  markdown: string
  createdAt: string
  updatedAt: string
  /** The current version number. Absent on pages saved before history moved out. */
  version?: number
  /** LEGACY: history as an array on the document. Moved to the subcollection on next save. */
  versions?: { markdown: string; at: string }[]
  /** The one-line change note the current version was published with. Absent when none was
   *  given: a version is never described by anything its author did not write. */
  note?: string
  views: number
  /** When the page was taken off the web (0.48.0). The record, every version, every comment and
   *  every file are KEPT: an unpublished page is served to no reader, and a republish to its id
   *  puts it back. DELETE is the separate act that destroys. */
  unpublishedAt?: string
}

/** One line of a page's history. `at` is when that version went live. */
export type VersionEntry = { version: number; at: string; note?: string; current?: true }
/** One version, readable: its body and the title it carried (absent on versions filed before
 *  0.7.0, which kept only the body; the page's current title stands in). */
export type VersionRecord = VersionEntry & { markdown: string; title?: string; subtitle?: string; to?: string; summary?: string }

/** A change note is one line: whitespace collapsed, capped, empty means none. */
export const MAX_CHANGE_NOTE_CHARS = 280
export function cleanNote(note: unknown): string | undefined {
  if (typeof note !== 'string') return undefined
  const one = note.replace(/\s+/g, ' ').trim()
  return one ? one.slice(0, MAX_CHANGE_NOTE_CHARS) : undefined
}

// No 0/o, 1/l/i: an id read aloud or retyped from a screenshot must survive it.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
export function newArtifactId(): string {
  let s = ''
  for (let i = 0; i < 8; i++) s += ALPHABET[randomInt(ALPHABET.length)]
  return s
}

/** One line of the owner's list of pages: no body. The few settings a reader's shelves decide by
 *  (`access`, `links`, `shelf`, and whether the page is `locked` by a password or `unpublished`)
 *  ride along; the password itself never does. */
export type ArtifactListItem = { id: string; title: string; summary: string; template: ArtifactKind; createdAt: string; updatedAt: string; views: number; source?: string; file?: { name: string; type: string; bytes: number }
  access?: Access; links?: 'per-reader' | 'tracked'; shelf?: string; locked?: true; unpublished?: true }

/** The kind a stored page is: anything not saved as a broadcast is a document, so pages saved
 *  before kinds existed list where they always would have. */
export const kindOf = (a: { template?: string }): ArtifactKind => (a.template === 'broadcast' || a.template === 'file' || a.template === 'voice-ecard' ? a.template : 'document')

/** The owner's list of one kind, newest first: the same rule every store applies. */
export function listOfKind(pages: Iterable<Partial<ArtifactRecord> & { id: string }>, kind: ArtifactKind): ArtifactListItem[] {
  return [...pages]
    .filter((p) => kindOf(p) === kind)
    .map((p) => ({ id: p.id, title: p.title ?? '', summary: p.summary ?? '', template: kind, createdAt: p.createdAt ?? '', updatedAt: p.updatedAt ?? '', views: p.views ?? 0,
      ...(p.file ? { source: p.file.source, file: { name: p.file.name, type: p.file.type, bytes: p.file.bytes } } : {}),
      ...(p.access ? { access: p.access } : {}), ...(p.links ? { links: p.links } : {}), ...(p.shelf ? { shelf: p.shelf } : {}),
      ...(p.password ? { locked: true as const } : {}), ...(p.unpublishedAt ? { unpublished: true as const } : {}) }))
    .sort((x, y) => y.updatedAt.localeCompare(x.updatedAt) || x.id.localeCompare(y.id))
}

export type SaveResult = { id: string; version: number; created: boolean } | { notFound: true }

export type SaveInput = {
  id?: string
  meta: ArtifactMeta
  markdown: string
  /** What changed in this version, in the author's words. Falls back to the front matter's `change:`. */
  note?: string
  /** Finish the SAME publish rather than start a new version: the publisher's second and third
   *  POSTs (uploaded image URLs, then narration) amend the version its first POST created. */
  amend?: boolean
}

export interface ArtifactStore {
  get(id: string): Promise<ArtifactRecord | null>
  save(input: SaveInput): Promise<SaveResult>
  delete(id: string): Promise<boolean>
  bumpViews(id: string): Promise<void>
  /** Set who may read a page without republishing it; 'public' opens it. False if no such page. */
  setAccess?(id: string, access: Access | 'public'): Promise<boolean>
  /** Change a page's share and comment settings from the page, without a new version. Null when
   *  no such page; throws an Error whose message a person can read when the change cannot apply. */
  setSettings?(id: string, patch: SettingsPatch): Promise<ArtifactRecord | null>
  /** Every version, newest first, current included, without bodies. Null when no such page. */
  history?(id: string): Promise<VersionEntry[] | null>
  /** One version by number, current included. Null when the page or the version does not exist. */
  version?(id: string, n: number): Promise<VersionRecord | null>
  /** Write (or, with null, clear) the change note on one version after the fact. */
  setNote?(id: string, n: number, note: string | null): Promise<boolean>
  /** Take a page off the web keeping everything (an ISO time), or put it back (null). False when
   *  no such page. A store without it can only destroy, and the host refuses to unpublish. */
  setUnpublished?(id: string, at: string | null): Promise<boolean>
  /** Every page of one kind, newest first, without bodies (0.37.0): the owner's documents and the
   *  owner's broadcasts are two lists. */
  list?(kind: ArtifactKind): Promise<ArtifactListItem[]>
}

/** The Firestore-backed store. The instance hands in its own Firestore, so the shell
 *  never knows which project it is writing to; a hosted tenant passes a namespaced one. */
export function createArtifactStore(db: Firestore, collection = 'artifacts'): ArtifactStore {
  const col = () => db.collection(collection)
  return {
    get: (id) => getArtifact(col, id),
    save: (input) => saveArtifact(col, input),
    delete: (id) => deleteArtifact(col, id),
    bumpViews: (id) => bumpViews(col, id),
    setAccess: async (id, access) => {
      const ref = col().doc(id)
      if (!(await ref.get()).exists) return false
      await ref.update({ access: access === 'public' ? FieldValue.delete() : access })
      return true
    },
    setSettings: async (id, patch) => {
      const a = await getArtifact(col, id)
      if (!a) return null
      const r = applySettingsPatch(a, patch)
      if (!r.ok) throw new Error(r.error)
      const v = r.live
      const or = <T,>(x: T | undefined) => (x === undefined ? FieldValue.delete() : x)
      await col().doc(id).update({
        access: or(v.access), password: or(v.password), comments: or(v.comments), commentsVisible: or(v.commentsVisible), state: or(v.state),
      })
      return getArtifact(col, id)
    },
    history: (id) => historyOf(col, id),
    version: (id, n) => versionOf(col, id, n),
    setNote: (id, n, note) => setNote(col, id, n, note),
    setUnpublished: async (id, at) => {
      const ref = col().doc(id)
      if (!(await ref.get()).exists) return false
      await ref.update({ unpublishedAt: at ?? FieldValue.delete() })
      return true
    },
    list: async (kind) => {
      // `select` keeps every body out of the listing; a tenant's pages number in the hundreds.
      const snap = await col().select('title', 'summary', 'template', 'createdAt', 'updatedAt', 'views', 'file', 'access', 'links', 'shelf', 'password', 'unpublishedAt').get()
      return listOfKind(snap.docs.map((d) => ({ ...(d.data() as Partial<ArtifactRecord>), id: d.id })), kind)
    },
  }
}

const vid = (n: number) => String(n).padStart(6, '0')
const currentOf = (a: ArtifactRecord) => a.version ?? (a.versions?.length ?? 0) + 1

async function historyOf(col: Col, id: string): Promise<VersionEntry[] | null> {
  const a = await getArtifact(col, id)
  if (!a) return null
  const current: VersionEntry = { version: currentOf(a), at: a.updatedAt, ...(a.note ? { note: a.note } : {}), current: true }
  let past: VersionEntry[]
  if (a.versions) {
    past = a.versions.map((v, i) => ({ version: i + 1, at: v.at }))
  } else {
    // `select` keeps the bodies out: a 55 KB page republished 40 times is 2 MB of history.
    const snap = await col().doc(id).collection('versions').select('version', 'at', 'note').get()
    past = snap.docs.map((d) => {
      const v = d.data() as { version: number; at: string; note?: string }
      return { version: v.version, at: v.at, ...(v.note ? { note: v.note } : {}) }
    })
  }
  return [current, ...past.filter((v) => v.version < current.version).sort((x, y) => y.version - x.version)]
}

async function versionOf(col: Col, id: string, n: number): Promise<VersionRecord | null> {
  if (!Number.isInteger(n) || n < 1) return null
  const a = await getArtifact(col, id)
  if (!a) return null
  const cur = currentOf(a)
  if (n === cur) {
    return { version: n, at: a.updatedAt, markdown: a.markdown, title: a.title, summary: a.summary, current: true,
      ...(a.subtitle ? { subtitle: a.subtitle } : {}), ...(a.to ? { to: a.to } : {}), ...(a.note ? { note: a.note } : {}) }
  }
  if (n > cur) return null
  if (a.versions) {
    const v = a.versions[n - 1]
    return v ? { version: n, at: v.at, markdown: v.markdown } : null
  }
  const snap = await col().doc(id).collection('versions').doc(vid(n)).get()
  if (!snap.exists) return null
  const v = snap.data() as VersionRecord
  return { ...v, version: n }
}

async function setNote(col: Col, id: string, n: number, note: string | null): Promise<boolean> {
  const a = await getArtifact(col, id)
  if (!a || !Number.isInteger(n) || n < 1) return false
  const clean = note === null ? undefined : cleanNote(note)
  const value = clean ?? FieldValue.delete()
  if (n === currentOf(a)) {
    await col().doc(id).update({ note: value })
    return true
  }
  // A legacy array is moved out on the next save; notes go on the moved docs, so move it first.
  if (a.versions) return false
  const ref = col().doc(id).collection('versions').doc(vid(n))
  if (!(await ref.get()).exists) return false
  await ref.update({ note: value })
  return true
}

type Col = () => FirebaseFirestore.CollectionReference

async function getArtifact(col: Col, id: string): Promise<ArtifactRecord | null> {
  const snap = await col().doc(id).get()
  if (!snap.exists) return null
  return snap.data() as ArtifactRecord
}

async function saveArtifact(col: Col, input: SaveInput): Promise<SaveResult> {
  const now = new Date().toISOString()
  const note = cleanNote(input.note) ?? cleanNote(input.meta.change)
  const fields = {
    title: input.meta.title,
    summary: input.meta.summary,
    template: input.meta.template,
    ...(input.meta.subtitle ? { subtitle: input.meta.subtitle } : {}),
    ...(input.meta.to ? { to: input.meta.to } : {}),
    ...(input.meta.audience ? { audience: input.meta.audience } : {}),
    ...(input.meta.cover ? { cover: input.meta.cover } : {}),
    ...(input.meta.voice && input.meta.voice !== 'none' ? { voice: input.meta.voice } : {}),
    ...(input.meta.narration ? { narration: input.meta.narration } : {}),
    ...(input.meta.timings ? { timings: input.meta.timings } : {}),
    ...(input.meta.narrationHash ? { narrationHash: input.meta.narrationHash } : {}),
    ...(input.meta.format ? { format: input.meta.format } : {}),
    ...(input.meta.theme ? { theme: input.meta.theme } : {}),
    ...(input.meta.pack ? { pack: input.meta.pack } : {}),
    ...(input.meta.toc !== undefined ? { toc: input.meta.toc } : {}),
    ...(input.meta.shelf ? { shelf: input.meta.shelf } : {}),
    ...(input.meta.commentName ? { commentName: input.meta.commentName } : {}),
    ...(input.meta.asks?.length ? { asks: input.meta.asks } : {}),
    ...(input.meta.forward ? { forward: input.meta.forward } : {}),
    ...(input.meta.goal ? { goal: input.meta.goal } : {}),
    ...(input.meta.mark ? { mark: input.meta.mark } : {}),
    ...(input.meta.lang ? { lang: input.meta.lang } : {}),
    ...(input.meta.translations ? { translations: input.meta.translations } : {}),
    ...(input.meta.history ? { history: input.meta.history } : {}),
    ...(input.meta.definitions?.length ? { definitions: input.meta.definitions } : {}),
    ...(input.meta.file ? { file: input.meta.file } : {}),
    ...(input.meta.voiceEcard ? { voiceEcard: input.meta.voiceEcard } : {}),
  }
  if (input.id) {
    const existing = await getArtifact(col, input.id)
    if (!existing) return { notFound: true }
    const ref = col().doc(input.id)
    const history = ref.collection('versions')
    const legacy = existing.versions ?? []
    const current = existing.version ?? legacy.length + 1
    // Move any legacy array out first, whatever else this save does.
    for (let i = 0; i < legacy.length; i++) await history.doc(vid(i + 1)).set({ version: i + 1, ...legacy[i] })
    // Three ways a save is NOT a new version: the publisher finishing the publish it started
    // (amend), and a republish whose body is unchanged with nothing to say about it (narration
    // attached by an older publisher, a metadata-only fix). Either way the version and its note
    // stand, and only the fields move.
    const same = input.markdown === existing.markdown && !note
    const fresh = !input.amend && !same
    // A note the file still carries from the version it replaces is a stale line, not news.
    const nextNote = fresh ? (note && note !== existing.note ? note : undefined) : (note ?? existing.note)
    if (fresh) {
      await history.doc(vid(current)).set({
        version: current, markdown: existing.markdown, at: existing.updatedAt,
        title: existing.title, summary: existing.summary,
        ...(existing.subtitle ? { subtitle: existing.subtitle } : {}), ...(existing.to ? { to: existing.to } : {}), ...(existing.note ? { note: existing.note } : {}),
      })
    }
    const next = fresh ? current + 1 : current
    // Access, the password and the comment settings: the file's line stands only where it changed
    // since the last publish, so a setting changed on the page is never undone by a republish of
    // an unchanged file (settings.ts). An update merges, so anything that settles to absent is
    // cleared on purpose: removing the password line takes the door down, `access: public` opens.
    const live = settleOnPublish(existing, input.meta)
    const or = <T,>(x: T | undefined) => (x === undefined ? FieldValue.delete() : x)
    const settings = {
      access: or(live.access), password: or(live.password), state: or(live.state),
      comments: or(live.comments), commentsVisible: or(live.commentsVisible), declared: live.declared,
    }
    // A subtitle the file no longer carries is gone from the page, like any other content.
    const subtitle = input.meta.subtitle ? {} : { subtitle: FieldValue.delete() }
    // Who it is for is a label on the content, never an access control: absent clears it.
    const to = input.meta.to ? {} : { to: FieldValue.delete() }
    // The cover is content too: a file that drops `cover:` loses the image under the title, and
    // the link preview falls back to the share card instead of the old cover (#14).
    const cover = input.meta.cover ? {} : { cover: FieldValue.delete() }
    // How the page looks is content too: a line the file no longer carries goes back to the default.
    const look = {
      // Who may open the page is a door, not content: like `access`, a file that leaves these lines
      // out changes nothing, so a publisher that strips unknown keys can never reopen the page.
      // `open` is the one word that clears it, so a page set per-reader by mistake can be set back.
      ...(input.meta.links === 'open' ? { links: FieldValue.delete() } : input.meta.links ? { links: input.meta.links } : {}),
      ...(input.meta.privateMedia ? { privateMedia: true } : {}),
      ...(input.meta.format ? {} : { format: FieldValue.delete() }),
      ...(input.meta.theme ? {} : { theme: FieldValue.delete() }),
      ...(input.meta.pack ? {} : { pack: FieldValue.delete() }),
      ...(input.meta.toc !== undefined ? {} : { toc: FieldValue.delete() }),
      ...(input.meta.shelf ? {} : { shelf: FieldValue.delete() }),
      ...(input.meta.commentName ? {} : { commentName: FieldValue.delete() }),
      asks: input.meta.asks ?? FieldValue.delete(),
      ...(input.meta.history ? {} : { history: FieldValue.delete() }),
      ...(input.meta.goal ? {} : { goal: FieldValue.delete() }),
      ...(input.meta.mark ? {} : { mark: FieldValue.delete() }),
      ...(input.meta.lang ? {} : { lang: FieldValue.delete() }),
      // A whole map replaces the stored one (update merges nested maps otherwise), or clears it.
      translations: input.meta.translations ?? FieldValue.delete(),
      ...(input.meta.definitions?.length ? {} : { definitions: FieldValue.delete() }),
      ...(input.meta.file ? {} : { file: FieldValue.delete() }),
      // A voice eCard is content: the whole spec replaces the stored one (an update would merge a nested
      // map, keeping words or art the file no longer has), and a page that is no voice eCard has none.
      voiceEcard: input.meta.voiceEcard ?? FieldValue.delete(),
    }
    // `voice: none` is the page declaring it has no audio. An update merges, so the recording it
    // had would otherwise survive every republish; clear it on purpose, and the player goes with it.
    const audio = input.meta.voice === 'none'
      ? { voice: FieldValue.delete(), narration: FieldValue.delete(), timings: FieldValue.delete(), narrationHash: FieldValue.delete() }
      : {}
    await ref.update({
      ...fields, ...settings, ...subtitle, ...to, ...cover, ...look, ...audio, markdown: input.markdown, version: next,
      // `updatedAt` is when this version went live; finishing its own publish does not move it.
      ...(fresh || input.markdown !== existing.markdown ? { updatedAt: now } : {}),
      note: nextNote ?? FieldValue.delete(),
      // A republish is the page going back up: an unpublished page is live again at the same link.
      unpublishedAt: FieldValue.delete(),
      ...(existing.versions ? { versions: FieldValue.delete() } : {}),
    })
    return { id: input.id, version: next, created: false }
  }
  const id = newArtifactId()
  const live = settleOnPublish(null, input.meta)
  const rec: ArtifactRecord = {
    id,
    ...fields,
    ...(live.access ? { access: live.access } : {}),
    ...(live.password ? { password: live.password } : {}),
    ...(input.meta.links && input.meta.links !== 'open' ? { links: input.meta.links } : {}),
    ...(input.meta.privateMedia ? { privateMedia: true } : {}),
    ...(live.state ? { state: live.state } : {}),
    ...(live.comments ? { comments: live.comments } : {}),
    ...(live.commentsVisible ? { commentsVisible: live.commentsVisible } : {}),
    declared: live.declared,
    markdown: input.markdown,
    createdAt: now,
    updatedAt: now,
    version: 1,
    ...(note ? { note } : {}),
    views: 0,
  }
  await col().doc(id).set(rec)
  return { id, version: 1, created: true }
}

async function deleteArtifact(col: Col, id: string): Promise<boolean> {
  const ref = col().doc(id)
  const snap = await ref.get()
  if (!snap.exists) return false
  // Every prior body lives in the versions subcollection and outlives the page doc unless it goes too.
  const past = await ref.collection('versions').get()
  await Promise.all(past.docs.map((d) => ref.collection('versions').doc(d.id).delete()))
  await ref.delete()
  return true
}

async function bumpViews(col: Col, id: string): Promise<void> {
  await col()
    .doc(id)
    .update({ views: FieldValue.increment(1) })
    .catch(() => {})
}
