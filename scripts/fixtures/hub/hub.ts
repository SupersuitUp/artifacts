// A hub that keeps everything in memory, for scripts/deck-hub.mjs. It has the package's own Firestore store over
// a few lines that stand in for Firestore, so a page is published, kept and read as on a real one.
import { createHmac } from 'node:crypto'
import type { Firestore } from 'firebase-admin/firestore'
import { createArtifactRoutes, createArtifactStore, createMemoryStateStore, freedomDefault, memoryRecipientsStore, type ArtifactAssets } from '@supersuit/artifacts'

type Doc = Record<string, unknown>
const { HUB_SITE, HUB_MEDIA, HUB_SECRET, HUB_DECKS } = process.env

/** What a write leaves: a field that is to be deleted is gone, and a counter goes up. */
function written(was: Doc, now: Doc): Doc {
  const out = { ...was }
  for (const [k, v] of Object.entries(now)) {
    const kind = (v as object | null)?.constructor?.name
    if (kind === 'DeleteTransform') delete out[k]
    else if (kind === 'NumericIncrementTransform') out[k] = Number(out[k] ?? 0) + (v as { operand: number }).operand
    else out[k] = v
  }
  return out
}
function memoryFirestore(docs: Map<string, Doc>): Firestore {
  const collection = (path: string) => {
    const under = () => [...docs].filter(([k]) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/')).map(([k, d]) => ({ id: k.slice(path.length + 1), data: () => structuredClone(d) }))
    const get = async () => ({ docs: under(), empty: !under().length })
    return { get, select: () => ({ get }), doc: (id: string) => doc(`${path}/${id}`) }
  }
  const doc = (path: string): Doc => ({
    collection: (name: string) => collection(`${path}/${name}`),
    get: async () => ({ id: path.split('/').at(-1), exists: docs.has(path), data: () => structuredClone(docs.get(path)) }),
    set: async (d: Doc) => { docs.set(path, written({}, d)) },
    update: async (d: Doc) => { docs.set(path, written(docs.get(path) ?? {}, d)) },
    delete: async () => { docs.delete(path) },
  })
  return { collection } as unknown as Firestore
}

/** A private file's address works for an hour, and only with its signature: the site that has the files checks it. */
const signed = (id: string, stored: string) => {
  const until = Date.now() + 3_600_000
  return `${HUB_MEDIA}/${id}/${stored}?until=${until}&sig=${createHmac('sha256', HUB_SECRET!).update(`${id}/${stored}/${until}`).digest('hex')}`
}

// Next makes a bundle of each route, and all of them must see one memory.
const kept = ((globalThis as { __hub?: { docs: Map<string, Doc>; state: ReturnType<typeof createMemoryStateStore>; recipients: ReturnType<typeof memoryRecipientsStore> } }).__hub ??=
  { docs: new Map(), state: createMemoryStateStore(), recipients: memoryRecipientsStore() })

export const hub = createArtifactRoutes({
  store: createArtifactStore(memoryFirestore(kept.docs)),
  state: kept.state,
  recipients: kept.recipients,
  recipientSecret: () => HUB_SECRET,
  readerSecret: () => HUB_SECRET,
  publishKey: () => HUB_SECRET,
  assets: { privateUrl: async (id: string, stored: string) => signed(id, stored), putPrivate: async (_id: string, name: string) => `private:${name}` } as unknown as ArtifactAssets,
  brand: freedomDefault,
  siteUrl: HUB_SITE!,
  signInOrigin: 'https://accounts.example.com',
  ownerEmail: 'dana@example.com',
  owner: 'Dana',
  decks: HUB_DECKS === 'on',
})
