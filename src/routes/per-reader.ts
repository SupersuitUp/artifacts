// Who is reading a `links: per-reader` page, decided before anything of the page is rendered.
// Every refusal is the same quiet page; a revoked or expired reader learns only that it is gone.
import { createHash } from 'node:crypto'
import { parseRidParam, verifyRid } from '../artifacts/recipients.js'
import type { RecipientsStore } from '../artifacts/recipients-store.js'
import { PRIVATE_REF } from '../artifacts/assets.js'
import { effectiveWriters, type StateConfig } from '../artifacts/state.js'

export type PerReaderOpen = { state: 'open'; rid: string; sig: string; label: string; note: string | null; owner: boolean; group: boolean; closesAt: string | null; fromLink: boolean; forwarded: boolean }
export type PerReaderShut = { state: 'shut'; why: 'no-link' | 'revoked' | 'expired' | 'closed' }
/** Superlinks (0.56.0): a link shared by several people, or passed on by a reader, says who nobody
 *  is, so acting through it needs sign-in, at the moment of acting. Only on a forward link, or a
 *  page that turned forwarding on: a page without the line keeps its old rule, and
 *  `comment_name: required` keeps its typed name. One rule for the page and the state API. */
export function signInToAct(page: { forward?: string; commentName?: string }, link: { group: boolean; forwarded?: boolean }): boolean {
  return link.group && page.commentName !== 'required' && (!!link.forwarded || (!!page.forward && page.forward !== 'off'))
}

/** Who a writer is, in a name that says nothing: a browser can keep it beside what they wrote. Empty for
 *  somebody with no link and no account. */
export function askerOf(id: string, o: { rid?: string | null; uid?: string | null }): string {
  const who = [...(o.rid ? [`r:${o.rid}`] : []), ...(o.uid ? [`u:${o.uid}`] : [])]
  return who.length ? createHash('sha256').update([id, ...who].join('\n')).digest('hex').slice(0, 16) : ''
}
/** `link`: written as the holder of a link. `account`: as who is signed in. `unsigned`: as neither yet, so a
 *  sign-in can still say who they are. */
export type Whose = { name: string; is: 'link' | 'account' | 'unsigned' }
/** Under whom something written on this page goes, and whether it is taken now. One rule for the page, which
 *  says so, and the state API, which does so. `link` is a reader's link on a `links: per-reader` page, and
 *  nothing on any other. An owner or an admin who is signed in writes as themself (`admin`). */
export function whoWrites(page: { id: string; state?: StateConfig; access?: string; forward?: string; commentName?: string }, slot: string,
  o: { reader: { uid: string } | null; admin: boolean; link: { rid: string; group: boolean; forwarded?: boolean } | null }): Whose & { may: boolean } {
  const link = o.admin ? null : o.link
  if (link && !signInToAct(page, link)) return { name: askerOf(page.id, link), is: 'link', may: true }
  const name = askerOf(page.id, { rid: link?.rid, uid: o.reader?.uid })
  if (o.reader) return { name, is: 'account', may: true }
  return { name, is: 'unsigned', may: !link && !!page.state && effectiveWriters(page.state, page.access, slot) === 'anyone' }
}
export const UNAVAILABLE = 'This page is no longer available.'
/** The no-link door's headline. Until 0.62.0 it was the whole door ("This page opens from the
 *  link it was sent with."), which told a visitor neither what kind of page this was nor what to do. */
export const NO_LINK = 'This page was shared with specific people.'

export async function perReaderGate(o: { id: string; param: string | undefined; cookie: string | undefined; secret: string | undefined; recipients: RecipientsStore | undefined; now?: number }): Promise<PerReaderOpen | PerReaderShut> {
  // An unset or empty secret verifies nothing: fail closed before any signature is compared.
  if (!o.secret || !o.recipients) return { state: 'shut', why: 'closed' }
  const fromParam = parseRidParam(o.param)
  const fromCookie = parseRidParam(o.cookie)
  const pick = fromParam && verifyRid(o.secret, o.id, fromParam.rid, fromParam.sig) ? { ...fromParam, fromLink: true }
    : fromCookie && verifyRid(o.secret, o.id, fromCookie.rid, fromCookie.sig) ? { ...fromCookie, fromLink: false } : null
  if (!pick) return { state: 'shut', why: 'no-link' }
  const rec = await o.recipients.get(o.id)
  const r = rec?.recipients[pick.rid]
  if (!rec || !r) return { state: 'shut', why: 'no-link' }
  // A forward never outlives the link it came from: any revoked link up its chain shuts it.
  const seen = new Set<string>()
  for (let at: typeof r | undefined = r; at; at = at.parent ? rec.recipients[at.parent] : undefined) {
    if (at.revokedAt || seen.has(at.rid)) return { state: 'shut', why: 'revoked' }
    seen.add(at.rid)
  }
  // A malformed expireAt parses to NaN: treat it as expired, never as no expiry.
  if (rec.expireAt && !(Date.parse(rec.expireAt) > (o.now ?? Date.now()))) return { state: 'shut', why: 'expired' }
  return { state: 'open', rid: pick.rid, sig: pick.sig, label: r.label, note: r.note ?? null, owner: r.owner === true, group: r.group === true, closesAt: r.closesAt ?? null, fromLink: pick.fromLink, forwarded: !!r.parent }
}

// A private ref is the link target of an image (`](private:x)`), with or without a title after it, or
// the `poster:` or `captions:` named in that title (`"poster: private:x.jpg captions: private:x.vtt"`),
// the shape the publisher writes for a video with a preview image. Matching only `](ref)` left such a
// video unsigned (2026-12-15). It is also the `picture:` line of a page block.
const REF_IN_MD = /(\]\(|(?:poster|captions):\s*|^[ \t>]*picture:[ \t]*)(private:[A-Za-z0-9][A-Za-z0-9._-]{0,140})(?=[\s)"])/gim

/** The read-aloud audio and its word timings for a reader who is let in: a private one becomes a signed address, and
 *  one that cannot be signed is left out, so the page shows no player rather than a broken one. */
export async function withPrivateNarration<T extends { narration?: string; timings?: string }>(a: T, id: string, privateUrl: ((id: string, stored: string) => Promise<string>) | undefined): Promise<T> {
  const open = async (v: string | undefined) => {
    const stored = v ? PRIVATE_REF.exec(v)?.[1] : undefined
    return !stored ? v : privateUrl ? privateUrl(id, stored) : undefined
  }
  if (![a.narration, a.timings].some((v) => v && PRIVATE_REF.test(v))) return a
  const [narration, timings] = await Promise.all([open(a.narration), open(a.timings)])
  return { ...a, narration, timings }
}

/** The stored name of every private file that a page shows. */
export const privateNamesIn = (markdown: string): string[] =>
  [...new Set([...markdown.matchAll(REF_IN_MD)].flatMap((m) => PRIVATE_REF.exec(m[2])?.[1] ?? []))]

/** The page with an address signed for each private file in it. `signed` is given which file each one is. */
export async function withPrivateUrls(markdown: string, id: string, privateUrl: ((id: string, stored: string) => Promise<string>) | undefined, signed?: Map<string, string>): Promise<string> {
  const urls = new Map<string, string>()
  if (privateUrl) for (const stored of privateNamesIn(markdown)) {
    const url = await privateUrl(id, stored)
    urls.set(`private:${stored}`, url)
    signed?.set(url, `${id}/${stored}`)
  }
  return markdown.replace(REF_IN_MD, (_m, lead: string, ref: string) => `${lead}${urls.get(ref) ?? '#'}`)
}
