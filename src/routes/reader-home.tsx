// "Shared with you" (issue #15, a client's report): a signed-in reader who is not the hub's owner
// landed on the plain "Pages <owner> shares by link" front page, even when pages were shared with
// them by name, so they had to keep every link they were sent. Their home now lists the pages this
// hub would open for them, on the shelves the hub names, newest first.
//
// THE RULE IS decide() ITSELF, never a copy: each page is decided exactly as its door decides it,
// with staff off (an owner's `?as=` preview must show what that reader sees, not what staff see), so
// the list can never drift from the door. Never listed, for anyone: a password page (the key is the
// share, and a name on a list is not), a per-reader page or a broadcast (each opens only from its own
// link), an unpublished page, and a public page (it is shared with everyone, so listing it would put
// one reader's shelf in front of another).
import type { ArtifactListItem } from '../artifacts/store.js'
import type { ArtifactKind } from '../artifacts/front-matter.js'
import { decide, type AllowEntry, type Reader } from '../artifacts/reader.js'
import type { SessionDoc } from '../artifacts/readers-store.js'
import { BrandGround } from '../brand/wrapper.js'
import type { BrandPack } from '../brand/pack.js'

/** A page updated in the last NEW_DAYS days, and not opened by this reader since, is marked NEW. */
export const NEW_DAYS = 14
/** The shelf a page goes on when it names none. */
export const OTHER_SHELF = 'Other pages'

/** One shelf the hub names: `name` is what a page's `shelf:` says, `title` what readers see. */
export type ShelfConfig = { name: string; title: string }

export type ShelfPage = { id: string; title: string; summary: string; url: string; updatedAt: string; new: boolean }
export type Shelf = { name: string | null; title: string; pages: ShelfPage[] }

export type ShelvesDeps = {
  /** Every page of every kind, with its kind. */
  pages: (ArtifactListItem & { kind: ArtifactKind })[]
  allowList: (id: string) => Promise<AllowEntry[]>
  /** The page's reading sessions; with none, nothing is ever NEW for want of a record. */
  sessions?: (id: string) => Promise<SessionDoc[]>
  shelves?: ShelfConfig[]
  pageUrl: (id: string) => string
  now?: number
}

/** Whether a page may be listed on anyone's shelves at all, before asking who is reading. */
export function shelvable(p: ArtifactListItem & { kind: ArtifactKind }): boolean {
  return !!p.access && !p.locked && !p.unpublished && p.links !== 'per-reader' && p.kind !== 'broadcast'
}

const titleOf = (name: string) => (name.charAt(0).toUpperCase() + name.slice(1)).replace(/-/g, ' ')

/** The shelves this reader sees: the hub's named shelves first, in its order, then any other shelf
 *  a page names, then the pages that name none. Empty shelves are left out; pages newest first. */
export async function shelvesFor(reader: Reader, deps: ShelvesDeps): Promise<Shelf[]> {
  const now = deps.now ?? Date.now()
  const since = now - NEW_DAYS * 86_400_000
  const open = (await Promise.all(deps.pages.filter(shelvable).map(async (p) => {
    const d = decide(p.access!, reader, await deps.allowList(p.id), false)
    if (!d.open) return null
    let fresh = false
    if (Date.parse(p.updatedAt) >= since) {
      const mine = deps.sessions ? (await deps.sessions(p.id)).filter((s) => s.email.trim().toLowerCase() === reader.email) : []
      const last = mine.reduce((m, s) => (s.lastAt > m ? s.lastAt : m), '')
      fresh = !last || Date.parse(last) < Date.parse(p.updatedAt)
    }
    return { p, page: { id: p.id, title: p.title, summary: p.summary, url: deps.pageUrl(p.id), updatedAt: p.updatedAt, new: fresh } }
  }))).filter((x): x is NonNullable<typeof x> => x !== null)
  open.sort((x, y) => y.p.updatedAt.localeCompare(x.p.updatedAt) || x.p.id.localeCompare(y.p.id))
  const named = deps.shelves ?? []
  const order = [...named.map((s) => s.name), ...[...new Set(open.map((o) => o.p.shelf).filter((s): s is string => !!s && !named.some((n) => n.name === s)))].sort()]
  const out: Shelf[] = order.map((name) => ({ name, title: named.find((n) => n.name === name)?.title ?? titleOf(name), pages: open.filter((o) => o.p.shelf === name).map((o) => o.page) }))
  out.push({ name: null, title: OTHER_SHELF, pages: open.filter((o) => !o.p.shelf).map((o) => o.page) })
  return out.filter((s) => s.pages.length > 0)
}

/** The reader's home: their shelves in the hub's pack, or a plain line when nothing is shared. */
export function ReaderShelves({ pack, owner, reader, shelves, viewingAs }: { pack: BrandPack; owner: string; reader: Reader; shelves: Shelf[]; viewingAs?: boolean }) {
  return (
    <BrandGround pack={pack}>
      <div data-reader-home className="mx-auto max-w-2xl px-6 pt-24 pb-24">
        {viewingAs ? (
          <p data-viewing-as className="mb-6 text-center font-sans text-xs opacity-70">Viewing as {reader.email} · <a href="/" className="underline">Back to your view</a></p>
        ) : null}
        <p className="text-[11px] uppercase tracking-[0.3em]" style={{ color: pack.accent }}>{pack.kicker}</p>
        <h1 className="mt-4 text-3xl" style={{ fontFamily: pack.type.display }}>Shared with you</h1>
        <p className="mt-2 opacity-70">Pages {owner} shared with {reader.email}.</p>
        {shelves.length === 0 ? (
          <p data-shelves-empty className="mt-10 opacity-80">Nothing here is shared with you yet. If you were sent a link, it still takes you straight to its page.</p>
        ) : shelves.map((s) => (
          <section key={s.name ?? ''} data-shelf={s.name ?? ''} className="mt-10">
            <h2 className="text-xl" style={{ fontFamily: pack.type.display }}>{s.title}</h2>
            <ul className="mt-3 list-none space-y-3 p-0">
              {s.pages.map((p) => (
                <li key={p.id} data-shelf-page={p.id}>
                  <a href={p.url} className="block rounded-xl border border-[color:var(--a-line)] px-4 py-3 no-underline">
                    <span className="font-medium">{p.title}</span>
                    {p.new ? <span data-new className="ml-2 rounded-full px-2 py-0.5 font-sans text-[10px] uppercase tracking-wider" style={{ background: pack.accent, color: pack.ground }}>New</span> : null}
                    {p.summary ? <span className="mt-1 block text-sm opacity-70">{p.summary}</span> : null}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </BrandGround>
  )
}
