// Where an artifact's files live (cover, images, narration audio and timings). The shell
// only knows the interface; the instance hands in a bucket. Before this existed the
// publisher shelled out to gsutil against the maintainer's bucket, which no other operator
// could do, so every operator gets the same door: PUT bytes with their key, get a URL back.
import { createHash } from 'node:crypto'
import type { Bucket } from '@google-cloud/storage'
import { MAX_AUDIO_BYTES } from './audio.js'
import { ARTIFACT_ID_RE } from '../routes/ids.js'

export interface ArtifactAssets {
  /** What the address of every public file here begins with. The host's server reads a film's captions
   *  only from there, from its own site and from an address it signed. Without it, not from there. */
  publicBase?: string
  /** Store `bytes` for artifact `id` under `name`; return the public URL. */
  put(id: string, name: string, bytes: Buffer, contentType: string): Promise<string>
  /**
   * A signed URL the publisher PUTs a big file to directly, skipping the route handler.
   * `digest` is the first 8 hex of the bytes' sha256, so the key is the one put() would use.
   * Optional: a host without it answers 501 and the publisher falls back to put().
   */
  signUpload?(id: string, name: string, digest: string, contentType: string): Promise<{ uploadUrl: string; headers: Record<string, string>; url: string }>
  /** After a signed upload: make it readable and return its URL, or null if nothing arrived. */
  finishUpload?(id: string, name: string, digest: string): Promise<string | null>

  // READERS' VOICE MEMOS. Stored in the PRIVATE bucket and never made public: every read is a
  // short-lived signed URL, issued only where the route already shows the comment or note the
  // recording belongs to. `path` is under the page (`comments/<memo>.webm`,
  // `personal/<dir>/<memo>.m4a`), checked by the route first. All four are defined only when the
  // host gives a private bucket; a host without one keeps memos on the reader's device.
  /** A signed URL a reader PUTs one recording to, at most MAX_AUDIO_BYTES. */
  signAudioUpload?(id: string, path: string, contentType: string): Promise<{ uploadUrl: string; headers: Record<string, string> }>
  /** After the PUT: the stored size, or null if nothing arrived. */
  audioSize?(id: string, path: string): Promise<number | null>
  /** The recording's bytes, for the transcriber; null when there is none. */
  readAudio?(id: string, path: string): Promise<Buffer | null>
  /** A signed URL to play the recording, valid for about an hour. */
  audioUrl?(id: string, path: string): Promise<string>

  // PRIVATE MEDIA. A page with `media: private` keeps its body media in a SEPARATE private bucket,
  // under `<prefix>/<id>/private/`; the page renders signed read URLs (PRIVATE_READ_TTL_MS) for an
  // allowed reader only. Every method is optional, and createArtifactAssets defines them only when
  // it is given a private bucket, so a host without one refuses private media (501) rather than
  // putting it in a bucket that may carry a bucket-wide public read grant.
  /** Store bytes privately; return `private:<stored name>`. */
  putPrivate?(id: string, name: string, bytes: Buffer, contentType: string): Promise<string>
  /** Like signUpload, to the private key; `url` is `private:<stored name>`. */
  signPrivateUpload?(id: string, name: string, digest: string, contentType: string): Promise<{ uploadUrl: string; headers: Record<string, string>; url: string }>
  /** After a signed private upload: `private:<stored name>`, or null if nothing arrived. */
  finishPrivateUpload?(id: string, name: string, digest: string): Promise<string | null>
  /** A V4 signed read URL for a stored private name, valid PRIVATE_READ_TTL_MS (one hour). */
  privateUrl?(id: string, stored: string, opts?: { download?: string }): Promise<string>
  /** Delete ONE public file of this page by the URL `put` gave it, true when it was there. A URL that is not this
   *  page's own public file is left alone and answers false. */
  deletePublicFile?(id: string, url: string): Promise<boolean>
  /** Delete every object under `<prefix>/<id>/`, in the public bucket and the private one; returns how many. */
  deletePage?(id: string): Promise<number>
}

/** A reference to a private file as it appears in a page: `private:<stored name>`. */
export const PRIVATE_REF = /^private:([A-Za-z0-9][A-Za-z0-9._-]{0,140})$/

/** The digest half of a stored name: the first 8 hex of the bytes' sha256. */
export const ASSET_DIGEST = /^[0-9a-f]{8}$/

const CACHE_CONTROL = 'public, max-age=31536000, immutable'

/** How long a signed read URL for private media stays valid: one hour. A reader revoked after a
 *  render can keep loading a URL already handed to them for at most this long. */
export const PRIVATE_READ_TTL_MS = 60 * 60 * 1000

export interface ArtifactAssetsOptions {
  /**
   * The bucket private media lives in. It must be a different bucket from the public one, with
   * uniform access, public access prevention enforced, and object access granted only to the
   * host's own service account. Without it the private methods are not defined at all, so a
   * `media: private` page is refused instead of being stored where anyone could read it by URL.
   */
  privateBucket?: Bucket
}


/** Names are one path segment: letters, digits, dot, dash, underscore. */
export const ASSET_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/

export const ASSET_TYPES: Record<string, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'video/mp4',
  // A film's captions. The page's server reads them; no browser runs a script in one.
  vtt: 'text/vtt',
  json: 'application/json',
}

export function contentTypeFor(name: string): string | undefined {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  return Object.hasOwn(ASSET_TYPES, ext) ? ASSET_TYPES[ext] : undefined
}

/** What the body of a `template: file` page is stored as (any-file artifacts, 2026-11-11). It is
 *  NOT the page-asset gate: ASSET_TYPES still guards every markdown page's assets, and UPLOAD and
 *  PUT_ASSET use this table only for a file page's body (`?file=1`). A name not here is stored as
 *  application/octet-stream, which no browser runs. */
export const FILE_TYPES: Record<string, string> = {
  ...ASSET_TYPES,
  pdf: 'application/pdf',
  csv: 'text/csv',
  txt: 'text/plain',
  md: 'text/markdown',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  mov: 'video/quicktime',
  webm: 'video/webm',
  wav: 'audio/wav',
  heic: 'image/heic',
  svg: 'image/svg+xml',
  html: 'text/html',
  htm: 'text/html',
}

export function fileTypeFor(name: string): string {
  const dot = name.lastIndexOf('.')
  const ext = dot <= 0 ? '' : name.slice(dot + 1).toLowerCase()
  return Object.hasOwn(FILE_TYPES, ext) ? FILE_TYPES[ext] : 'application/octet-stream'
}

/** The only types a reader's browser may show in place. Everything else is a download, so no file
 *  (HTML and SVG included) can run as a page. */
export const INLINE_TYPES: ReadonlySet<string> = new Set([
  'application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp',
  'video/mp4', 'video/webm', 'audio/mpeg', 'audio/mp4', 'audio/wav',
])
export const showsInline = (type: string): boolean => INLINE_TYPES.has(type)

/** `attachment`, with an ASCII fallback name (RFC 6266) and the real name in UTF-8 (RFC 5987). */
export function contentDisposition(name: string): string {
  const ascii = name.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '') || 'file'
  const utf8 = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`
}

/**
 * The stored name carries a hash of the bytes: `21-the-fork.9f3c1a22.png`.
 *
 * WITHOUT THIS, `immutable` IS A LIE AND THE READER PAYS FOR IT. Assets are served
 * `public, max-age=31536000, immutable`, which instructs every browser and cache never to
 * revalidate for a year, and republishing an artifact overwrote the object under the SAME
 * filename. So a reader who opened a page once kept the first version they ever loaded,
 * permanently, while the publisher's own `curl` fetched fresh bytes and reported everything fine.
 * Measured 2026-09-23: an operator kept seeing a retired diagram on his phone after four
 * republishes, and every check from this machine said the host was correct. It was. His copy was
 * the one nobody could see.
 *
 * Hashing the bytes into the name is what `immutable` is designed for: changed bytes get a new
 * URL, so nothing has to be invalidated and nothing can go stale. Unchanged bytes keep the same
 * URL and stay cached, which is the whole benefit.
 */
export function hashedName(name: string, bytes: Buffer): string {
  return storedName(name, createHash('sha256').update(bytes).digest('hex').slice(0, 8))
}

/** `name` with `digest` spliced in before the extension, the way hashedName stores it. */
export function storedName(name: string, digest: string): string {
  const dot = name.lastIndexOf('.')
  // A name with no extension is legal here, so append rather than assume there is a dot.
  return dot <= 0 ? `${name}.${digest}` : `${name.slice(0, dot)}.${digest}${name.slice(dot)}`
}

export function createArtifactAssets(bucket: Bucket, prefix: string, options: ArtifactAssetsOptions = {}): ArtifactAssets {
  const clean = prefix.replace(/^\/+|\/+$/g, '')
  const priv = options.privateBucket
  // The same bucket twice would put "private" media back where a public read grant reaches it.
  if (priv && priv.name === bucket.name) throw new Error('the private bucket must be a different bucket from the public one')
  const publicBase = `https://storage.googleapis.com/${bucket.name}/${clean}/`
  const assets: ArtifactAssets = {
    publicBase,
    async put(id, name, bytes, contentType) {
      const key = `${clean}/${id}/${hashedName(name, bytes)}`
      const file = bucket.file(key)
      await file.save(bytes, {
        contentType,
        resumable: false,
        metadata: { cacheControl: CACHE_CONTROL },
      })
      try {
        await file.makePublic()
      } catch {
        // A bucket with uniform public access has nothing to make public; the URL below still serves.
      }
      return `https://storage.googleapis.com/${bucket.name}/${key}`
    },
    // A route handler on Vercel refuses a body over 4.5 MB (FUNCTION_PAYLOAD_TOO_LARGE), which is
    // about five minutes of narration. An hour-long paper's audio (~55 MB) could never publish.
    // So a big file goes to the bucket directly, on a URL signed with the host's own service
    // account, to the same hashed key and with the same cache header put() writes.
    async signUpload(id, name, digest, contentType) {
      const key = `${clean}/${id}/${storedName(name, digest)}`
      const headers = { 'content-type': contentType, 'cache-control': CACHE_CONTROL }
      const [uploadUrl] = await bucket.file(key).getSignedUrl({
        version: 'v4',
        action: 'write',
        expires: Date.now() + 15 * 60 * 1000,
        contentType,
        extensionHeaders: { 'cache-control': CACHE_CONTROL },
      })
      return { uploadUrl, headers, url: `https://storage.googleapis.com/${bucket.name}/${key}` }
    },
    async finishUpload(id, name, digest) {
      const key = `${clean}/${id}/${storedName(name, digest)}`
      const file = bucket.file(key)
      const [there] = await file.exists()
      if (!there) return null
      try {
        await file.makePublic()
      } catch {
        // uniform bucket access: already public
      }
      return `https://storage.googleapis.com/${bucket.name}/${key}`
    },
    async deletePublicFile(id, url) {
      const own = `https://storage.googleapis.com/${bucket.name}/${clean}/${id}/`
      const name = url.startsWith(own) ? url.slice(own.length) : ''
      if (!ARTIFACT_ID_RE.test(id) || !ASSET_NAME.test(name)) return false
      const file = bucket.file(`${clean}/${id}/${name}`)
      const [there] = await file.exists()
      if (there) await file.delete()
      return there
    },
    async deletePage(id) {
      // An empty or path-shaped id would make the prefix wider than one page.
      if (!ARTIFACT_ID_RE.test(id)) throw new Error('not an artifact id')
      let n = 0
      for (const b of priv ? [bucket, priv] : [bucket]) {
        const [files] = await b.getFiles({ prefix: `${clean}/${id}/` })
        for (const f of files) await f.delete()
        n += files.length
      }
      return n
    },
  }
  if (!priv) return assets
  const privateFile = (id: string, stored: string) => priv.file(`${clean}/${id}/private/${stored}`)
  // READERS' VOICE MEMOS LIVE IN THE PRIVATE BUCKET (0.38.0). Until then they went to the public
  // bucket, unlisted and read through signed URLs, but a bucket-wide public read grant served any
  // memo to anyone holding its path, unsigned. A memo recorded before 0.38.0 is still read from the
  // public bucket until scripts/migrate-memos-private.mjs moves it; nothing new is written there.
  const memo = (id: string, path: string) => priv.file(`${clean}/${id}/${path}`)
  const legacyMemo = (id: string, path: string) => bucket.file(`${clean}/${id}/${path}`)
  const memoFile = async (id: string, path: string) => {
    const f = memo(id, path)
    if ((await f.exists())[0]) return f
    const old = legacyMemo(id, path)
    return (await old.exists())[0] ? old : null
  }
  return {
    ...assets,
    // The size cap rides in the signature (`x-goog-content-length-range`), so the bucket itself
    // refuses an oversize body; the browser must send the returned headers verbatim.
    async signAudioUpload(id, path, contentType) {
      const range = `0,${MAX_AUDIO_BYTES}`
      const headers = { 'content-type': contentType, 'cache-control': 'private, max-age=3600', 'x-goog-content-length-range': range }
      const [uploadUrl] = await memo(id, path).getSignedUrl({
        version: 'v4',
        action: 'write',
        expires: Date.now() + 15 * 60 * 1000,
        contentType,
        extensionHeaders: { 'cache-control': headers['cache-control'], 'x-goog-content-length-range': range },
      })
      return { uploadUrl, headers }
    },
    async audioSize(id, path) {
      const file = await memoFile(id, path)
      if (!file) return null
      const [meta] = await file.getMetadata()
      return Number(meta.size ?? 0)
    },
    async readAudio(id, path) {
      const file = await memoFile(id, path)
      if (!file) return null
      const [bytes] = await file.download()
      return bytes
    },
    async audioUrl(id, path) {
      const file = (await memoFile(id, path)) ?? memo(id, path)
      const [url] = await file.getSignedUrl({ version: 'v4', action: 'read', expires: Date.now() + 60 * 60 * 1000 })
      return url
    },
    async putPrivate(id, name, bytes, contentType) {
      const stored = hashedName(name, bytes)
      await privateFile(id, stored).save(bytes, { contentType, resumable: false, metadata: { cacheControl: 'private, max-age=3600' } })
      return `private:${stored}`
    },
    async signPrivateUpload(id, name, digest, contentType) {
      const stored = storedName(name, digest)
      const headers = { 'content-type': contentType, 'cache-control': 'private, max-age=3600' }
      const [uploadUrl] = await privateFile(id, stored).getSignedUrl({ version: 'v4', action: 'write', expires: Date.now() + 15 * 60 * 1000, contentType, extensionHeaders: { 'cache-control': headers['cache-control'] } })
      return { uploadUrl, headers, url: `private:${stored}` }
    },
    async finishPrivateUpload(id, name, digest) {
      const stored = storedName(name, digest)
      const [there] = await privateFile(id, stored).exists()
      return there ? `private:${stored}` : null
    },
    async privateUrl(id, stored, opts = {}) {
      if (!PRIVATE_REF.test(`private:${stored}`)) throw new Error('not a private file name')
      const [url] = await privateFile(id, stored).getSignedUrl({ version: 'v4', action: 'read', expires: Date.now() + PRIVATE_READ_TTL_MS,
        // A download is signed as one: the bucket answers it with `Content-Disposition: attachment`,
        // so no file a reader fetches this way can run as a page (any-file artifacts, 2026-11-11).
        ...(opts.download ? { responseDisposition: contentDisposition(opts.download) } : {}) })
      return url
    },
  }
}
