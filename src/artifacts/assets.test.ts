import { describe, it, expect, vi } from 'vitest'
import { PRIVATE_REF, PRIVATE_READ_TTL_MS, ASSET_NAME, contentTypeFor, createArtifactAssets, hashedName, storedName, fileTypeFor, showsInline, contentDisposition, INLINE_TYPES } from './assets.js'

describe('artifact assets', () => {
  it('accepts sane names and refuses paths', () => {
    expect(ASSET_NAME.test('cover.webp')).toBe(true)
    expect(ASSET_NAME.test('narration-1789.mp3')).toBe(true)
    expect(ASSET_NAME.test('../x.png')).toBe(false)
    expect(ASSET_NAME.test('a/b.png')).toBe(false)
    expect(ASSET_NAME.test('.hidden')).toBe(false)
  })
  it('maps extensions to content types and refuses unknown ones', () => {
    expect(contentTypeFor('a.webp')).toBe('image/webp')
    expect(contentTypeFor('n.mp3')).toBe('audio/mpeg')
    expect(contentTypeFor('d.mp4')).toBe('video/mp4')
    expect(contentTypeFor('x.exe')).toBeUndefined()
  })
  it('takes captions, as a type that no browser runs, and shows one in place on no file page', () => {
    expect(contentTypeFor('film.vtt')).toBe('text/vtt')
    expect(showsInline(fileTypeFor('film.vtt'))).toBe(false)
  })
  it('keeps the captions of a private page in the private bucket, read through a signed address only', async () => {
    const save = vi.fn(async (_b: Buffer, _o: Record<string, unknown>) => {}), makePublic = vi.fn()
    const getSignedUrl = vi.fn(async (_o: Record<string, unknown>) => ['https://signed.example/film.vtt'])
    const bucket = (name: string) => ({ name, file: vi.fn(() => ({ save, makePublic, getSignedUrl })) }) as unknown as import('@google-cloud/storage').Bucket
    const open = bucket('b'), shut = bucket('p')
    const assets = createArtifactAssets(open, 'tenants/t/artifacts', { privateBucket: shut })
    const ref = await assets.putPrivate!('abc23456', 'film.vtt', Buffer.from('WEBVTT'), contentTypeFor('film.vtt')!)
    expect(ref).toMatch(/^private:film\.[0-9a-f]{8}\.vtt$/)
    expect(save.mock.calls[0][1]).toMatchObject({ contentType: 'text/vtt', metadata: { cacheControl: 'private, max-age=3600' } })
    expect(await assets.privateUrl!('abc23456', PRIVATE_REF.exec(ref)![1])).toBe('https://signed.example/film.vtt')
    expect(getSignedUrl.mock.calls[0][0]).toMatchObject({ action: 'read', version: 'v4' })
    expect(makePublic).not.toHaveBeenCalled()
    expect(open.file).not.toHaveBeenCalled()
  })
  it('says where its public files are, so that the host can tell its own address from another', async () => {
    const file = { save: async () => {}, makePublic: async () => {} }
    const assets = createArtifactAssets({ name: 'b', file: () => file } as unknown as import('@google-cloud/storage').Bucket, '/tenants/t/artifacts/')
    expect(assets.publicBase).toBe('https://storage.googleapis.com/b/tenants/t/artifacts/')
    expect((await assets.put('abc23456', 'film.vtt', Buffer.from('WEBVTT'), 'text/vtt')).startsWith(assets.publicBase!)).toBe(true)
  })
  // `immutable` with a stable filename is the defect this replaces: a reader who loaded a page
  // once kept that version for a year while republishing silently overwrote the object, and every
  // check from the publisher's machine reported the host correct, because it was.
  it('puts a hash of the bytes in the stored name, so changed bytes get a new url', () => {
    const one = hashedName('21-the-fork.png', Buffer.from('first render'))
    const two = hashedName('21-the-fork.png', Buffer.from('second render'))
    expect(one).toMatch(/^21-the-fork\.[0-9a-f]{8}\.png$/)
    expect(two).not.toBe(one)
    expect(hashedName('21-the-fork.png', Buffer.from('first render'))).toBe(one)
  })
  it('handles a name with no extension rather than corrupting it', () => {
    expect(hashedName('narration', Buffer.from('x'))).toMatch(/^narration\.[0-9a-f]{8}$/)
  })
  it('writes under prefix/id/name and returns the public url', async () => {
    const save = vi.fn(async () => {})
    const makePublic = vi.fn(async () => {})
    const bucket = { name: 'b', file: vi.fn(() => ({ save, makePublic })) } as unknown as import('@google-cloud/storage').Bucket
    const assets = createArtifactAssets(bucket, '/tenants/t/artifacts/')
    const url = await assets.put('abc23456', 'cover.webp', Buffer.from('x'), 'image/webp')
    const stored = hashedName('cover.webp', Buffer.from('x'))
    expect(url).toBe(`https://storage.googleapis.com/b/tenants/t/artifacts/abc23456/${stored}`)
    expect((bucket.file as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(`tenants/t/artifacts/abc23456/${stored}`)
    expect(save).toHaveBeenCalled()
  })
  it('deletes one public file of the page it is asked about, and nothing that is not that page\'s own', async () => {
    const del = vi.fn(async () => {}), exists = vi.fn(async () => [true])
    const file = vi.fn(() => ({ exists, delete: del }))
    const assets = createArtifactAssets({ name: 'b', file } as never, 'tenants/t/artifacts')
    const at = 'https://storage.googleapis.com/b/tenants/t/artifacts'
    expect(await assets.deletePublicFile!('abc23456', `${at}/abc23456/narration-1.1234abcd.mp3`)).toBe(true)
    expect(file).toHaveBeenCalledWith('tenants/t/artifacts/abc23456/narration-1.1234abcd.mp3')
    for (const url of [`${at}/zzz23456/narration-1.mp3`, `${at}/abc23456/`, `${at}/abc23456/a/b.mp3`, `${at}/abc23456/../zzz23456/x.mp3`, 'https://example.com/x.mp3'])
      expect(await assets.deletePublicFile!('abc23456', url), url).toBe(false)
    expect(del).toHaveBeenCalledOnce()
  })
  // A route handler cannot take a body over 4.5 MB on Vercel, so an hour of narration (~55 MB)
  // died with FUNCTION_PAYLOAD_TOO_LARGE. Big files go straight to the bucket on a signed URL.
  it('signs a direct upload to the same hashed key put() would use, with the same cache header', async () => {
    const getSignedUrl = vi.fn(async () => ['https://signed.example/put'])
    const bucket = { name: 'b', file: vi.fn(() => ({ getSignedUrl })) } as unknown as import('@google-cloud/storage').Bucket
    const assets = createArtifactAssets(bucket, 'tenants/t/artifacts')
    const digest = hashedName('n.mp3', Buffer.from('audio')).split('.')[1]
    const out = await assets.signUpload!('abc23456', 'n.mp3', digest, 'audio/mpeg')
    expect(out.uploadUrl).toBe('https://signed.example/put')
    expect(out.url).toBe(`https://storage.googleapis.com/b/tenants/t/artifacts/abc23456/${hashedName('n.mp3', Buffer.from('audio'))}`)
    expect(out.headers['content-type']).toBe('audio/mpeg')
    expect(out.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    const opts = (getSignedUrl.mock.calls[0] as unknown[])[0] as Record<string, unknown>
    expect(opts.action).toBe('write')
    expect(opts.version).toBe('v4')
    expect(opts.contentType).toBe('audio/mpeg')
  })
  // supersuit-dev#2951: a page could not hold a normal short video (about 100 MB), because every file was held to the
  // direct PUT's 16 MiB. A big file goes by these signed uploads, and neither may carry a size cap: a range header in
  // the signature makes the bucket refuse anything over it, the old limit back in a new place. The reader's voice memo
  // keeps its cap; that is a reader's upload, not the publisher's.
  it('signs a page file\'s direct upload, public or private, with no size cap, so a 100 MB video goes', async () => {
    const signed: Record<string, unknown>[] = []
    const getSignedUrl = vi.fn(async (o: Record<string, unknown>) => { signed.push(o); return ['https://signed.example/put'] })
    const bucket = (name: string) => ({ name, file: vi.fn(() => ({ getSignedUrl })) }) as unknown as import('@google-cloud/storage').Bucket
    const assets = createArtifactAssets(bucket('b'), 'tenants/t/artifacts', { privateBucket: bucket('p') })
    const outs = [
      await assets.signUpload!('abc23456', 'cut.mp4', '0123abcd', 'video/mp4'),
      await assets.signPrivateUpload!('abc23456', 'cut.mp4', '0123abcd', 'video/mp4'),
    ]
    expect(signed).toHaveLength(2)
    for (const o of signed) {
      const headers = Object.keys((o.extensionHeaders ?? {}) as Record<string, string>).map((h) => h.toLowerCase())
      expect(headers).not.toContain('x-goog-content-length-range')
    }
    for (const out of outs) expect(Object.keys(out.headers).map((h) => h.toLowerCase())).not.toContain('x-goog-content-length-range')
  })
  it('finishes an upload only when the object arrived', async () => {
    const makePublic = vi.fn(async () => {})
    let there = true
    const exists = vi.fn(async () => [there])
    const bucket = { name: 'b', file: vi.fn(() => ({ exists, makePublic })) } as unknown as import('@google-cloud/storage').Bucket
    const assets = createArtifactAssets(bucket, 'p')
    expect(await assets.finishUpload!('abc23456', 'n.mp3', 'deadbeef')).toBe('https://storage.googleapis.com/b/p/abc23456/n.deadbeef.mp3')
    expect(makePublic).toHaveBeenCalled()
    there = false
    expect(await assets.finishUpload!('abc23456', 'n.mp3', 'deadbeef')).toBeNull()
  })
  it('storedName is what hashedName produces', () => {
    expect(storedName('a.png', '0123abcd')).toBe('a.0123abcd.png')
    expect(storedName('narration', '0123abcd')).toBe('narration.0123abcd')
  })

  // A memo in the PUBLIC bucket was readable unsigned by anyone holding its path, because that bucket
  // carries a bucket-wide public read grant (found 2026-10-12). Memos live in the private bucket.
  function memoBuckets() {
    const make = (name: string, present: Set<string>) => {
      const calls: { key: string; op: string; action?: string }[] = []
      const file = vi.fn((key: string) => ({
        getSignedUrl: vi.fn(async (o: { action: string }) => { calls.push({ key, op: 'sign', action: o.action }); return [`https://signed.example.com/${name}/${o.action}`] }),
        makePublic: vi.fn(async () => { calls.push({ key, op: 'makePublic' }) }),
        exists: vi.fn(async () => [present.has(key)]),
        getMetadata: vi.fn(async () => [{ size: '1234' }]),
        download: vi.fn(async () => [Buffer.from(`audio from ${name}`)]),
      }))
      return { bucket: { name, file } as unknown as import('@google-cloud/storage').Bucket, file, calls, present }
    }
    return { pub: make('public-example', new Set()), priv: make('private-example', new Set()) }
  }
  const KEY = 'tenants/t/artifacts/abc23456/comments/Zq3xY7abcDEF12345.m4a'

  it('reader recordings sign a capped upload to the PRIVATE bucket, are never made public, and play through a signed read', async () => {
    const { pub, priv } = memoBuckets()
    const assets = createArtifactAssets(pub.bucket, 'tenants/t/artifacts', { privateBucket: priv.bucket })
    const up = await assets.signAudioUpload!('abc23456', 'comments/Zq3xY7abcDEF12345.m4a', 'audio/mp4')
    expect(priv.file.mock.calls[0]).toEqual([KEY])
    expect(pub.file).not.toHaveBeenCalled()
    expect(up.headers['content-type']).toBe('audio/mp4')
    expect(up.headers['x-goog-content-length-range']).toBe('0,4194304')
    expect(priv.calls[0]).toEqual({ key: KEY, op: 'sign', action: 'write' })
    priv.present.add(KEY)
    expect(await assets.audioSize!('abc23456', 'comments/Zq3xY7abcDEF12345.m4a')).toBe(1234)
    expect((await assets.readAudio!('abc23456', 'comments/Zq3xY7abcDEF12345.m4a'))!.toString()).toBe('audio from private-example')
    expect(await assets.audioUrl!('abc23456', 'comments/Zq3xY7abcDEF12345.m4a')).toBe('https://signed.example.com/private-example/read')
    expect([...pub.calls, ...priv.calls].some((c) => c.op === 'makePublic')).toBe(false)
    expect(await assets.audioSize!('abc23456', 'comments/none.webm')).toBeNull()
    expect(await assets.readAudio!('abc23456', 'comments/none.webm')).toBeNull()
  })

  it('a memo recorded before the move is still read from the public bucket until it is migrated', async () => {
    const { pub, priv } = memoBuckets()
    pub.present.add(KEY)
    const assets = createArtifactAssets(pub.bucket, 'tenants/t/artifacts', { privateBucket: priv.bucket })
    expect((await assets.readAudio!('abc23456', 'comments/Zq3xY7abcDEF12345.m4a'))!.toString()).toBe('audio from public-example')
    expect(await assets.audioUrl!('abc23456', 'comments/Zq3xY7abcDEF12345.m4a')).toBe('https://signed.example.com/public-example/read')
    priv.present.add(KEY)
    expect(await assets.audioUrl!('abc23456', 'comments/Zq3xY7abcDEF12345.m4a')).toBe('https://signed.example.com/private-example/read')
  })

  it('a host with no private bucket keeps memos on the reader\'s device: no memo method is defined', () => {
    const { pub } = memoBuckets()
    const assets = createArtifactAssets(pub.bucket, 'tenants/t/artifacts')
    expect(assets.signAudioUpload).toBeUndefined()
    expect(assets.audioSize).toBeUndefined()
    expect(assets.readAudio).toBeUndefined()
    expect(assets.audioUrl).toBeUndefined()
  })
})

function fakeBucket(name = 'bucket-example') {
  const calls: { op: string; key: string; action?: string; expiresIn?: number }[] = []
  const keys = new Set<string>()
  const bucket = {
    name,
    file: (key: string) => ({
      save: async () => { calls.push({ op: 'save', key }); keys.add(key) },
      makePublic: async () => { calls.push({ op: 'makePublic', key }) },
      exists: async () => [keys.has(key)],
      getSignedUrl: async (o: { action: string; expires: number }) => { calls.push({ op: 'getSignedUrl', key, action: o.action, expiresIn: o.expires - Date.now() }); return [`https://storage.example.com/${key}?signed=1`] },
    }),
    getFiles: async ({ prefix }: { prefix: string }) => [[...keys].filter((k) => k.startsWith(prefix)).map((k) => ({ name: k, delete: async () => { keys.delete(k) } }))],
  }
  return { bucket, calls }
}

describe('private media', () => {
  // The public bucket can carry a bucket-wide public read grant, so "never made public" means
  // nothing there: private media lives in its own bucket, and with no such bucket there is none.
  const both = () => {
    const pub = fakeBucket('public-example')
    const priv = fakeBucket('private-example')
    const a = createArtifactAssets(pub.bucket as never, 'artifacts', { privateBucket: priv.bucket as never })
    return { pub, priv, a }
  }
  it('without a private bucket there are no private methods, so private media cannot land in the public bucket', () => {
    const { bucket } = fakeBucket()
    const a = createArtifactAssets(bucket as never, 'artifacts')
    expect(a.putPrivate).toBeUndefined()
    expect(a.signPrivateUpload).toBeUndefined()
    expect(a.finishPrivateUpload).toBeUndefined()
    expect(a.privateUrl).toBeUndefined()
    expect(typeof a.deletePage).toBe('function')
  })
  it('refuses the public bucket passed again as the private one', () => {
    const { bucket } = fakeBucket('same-example')
    const again = fakeBucket('same-example').bucket
    expect(() => createArtifactAssets(bucket as never, 'artifacts', { privateBucket: again as never })).toThrow(/private bucket/)
  })
  it('putPrivate writes to the private bucket under private/, never the public one, never public, and answers a private: ref', async () => {
    const { pub, priv, a } = both()
    const ref = await a.putPrivate!('abcd2345', 'river.mp4', Buffer.from('v'), 'video/mp4')
    expect(ref).toMatch(/^private:river\.[0-9a-f]{8}\.mp4$/)
    expect(PRIVATE_REF.test(ref)).toBe(true)
    expect(priv.calls.some((c) => c.op === 'save' && c.key.startsWith('artifacts/abcd2345/private/'))).toBe(true)
    expect(pub.calls).toHaveLength(0)
    expect(priv.calls.some((c) => c.op === 'makePublic')).toBe(false)
  })
  it('public assets stay on the public bucket when a private one is configured', async () => {
    const { pub, priv, a } = both()
    const url = await a.put('abcd2345', 'cover.webp', Buffer.from('c'), 'image/webp')
    expect(url).toContain('https://storage.googleapis.com/public-example/artifacts/abcd2345/')
    expect(pub.calls.some((c) => c.op === 'save')).toBe(true)
    expect(priv.calls).toHaveLength(0)
  })
  it('signs a private upload to the private bucket and finishes only when it arrived there, never public', async () => {
    const { pub, priv, a } = both()
    const out = await a.signPrivateUpload!('abcd2345', 'river.mp4', '0123abcd', 'video/mp4')
    expect(out.url).toBe('private:river.0123abcd.mp4')
    expect(priv.calls.find((c) => c.op === 'getSignedUrl')!.key).toBe('artifacts/abcd2345/private/river.0123abcd.mp4')
    expect(await a.finishPrivateUpload!('abcd2345', 'river.mp4', '0123abcd')).toBeNull()
    await pub.bucket.file('artifacts/abcd2345/private/river.0123abcd.mp4').save()
    expect(await a.finishPrivateUpload!('abcd2345', 'river.mp4', '0123abcd')).toBeNull()
    await priv.bucket.file('artifacts/abcd2345/private/river.0123abcd.mp4').save()
    expect(await a.finishPrivateUpload!('abcd2345', 'river.mp4', '0123abcd')).toBe('private:river.0123abcd.mp4')
    expect(priv.calls.some((c) => c.op === 'makePublic')).toBe(false)
  })
  it('privateUrl signs a V4 read on the private bucket for PRIVATE_READ_TTL_MS (one hour), fresh on every call, and refuses a path-shaped name', async () => {
    expect(PRIVATE_READ_TTL_MS).toBe(60 * 60 * 1000)
    const { pub, priv, a } = both()
    const ref = await a.putPrivate!('abcd2345', 'note.m4a', Buffer.from('a'), 'audio/mp4')
    const url = await a.privateUrl!('abcd2345', ref.slice('private:'.length))
    expect(url).toContain('signed')
    await a.privateUrl!('abcd2345', ref.slice('private:'.length))
    const reads = priv.calls.filter((c) => c.op === 'getSignedUrl')
    expect(reads).toHaveLength(2)
    expect(reads[0].action).toBe('read')
    expect(reads[0].key).toBe(`artifacts/abcd2345/private/${ref.slice('private:'.length)}`)
    expect(reads[0].expiresIn).toBeLessThanOrEqual(PRIVATE_READ_TTL_MS)
    expect(reads[0].expiresIn).toBeGreaterThan(PRIVATE_READ_TTL_MS - 5_000)
    expect(pub.calls.filter((c) => c.op === 'getSignedUrl')).toHaveLength(0)
    await expect(a.privateUrl!('abcd2345', '../x')).rejects.toThrow()
  })
  it('deletePage removes the page from both buckets, leaves a sibling page alone, and refuses a bad id', async () => {
    const { pub, priv, a } = both()
    await a.putPrivate!('abcd2345', 'one.mp4', Buffer.from('1'), 'video/mp4')
    await a.put('abcd2345', 'cover.webp', Buffer.from('c'), 'image/webp')
    await a.putPrivate!('efgh2345', 'two.mp4', Buffer.from('2'), 'video/mp4')
    expect(await a.deletePage!('abcd2345')).toBe(2)
    expect((await pub.bucket.getFiles({ prefix: 'artifacts/abcd2345/' }))[0]).toHaveLength(0)
    expect((await priv.bucket.getFiles({ prefix: 'artifacts/abcd2345/' }))[0]).toHaveLength(0)
    expect((await priv.bucket.getFiles({ prefix: 'artifacts/efgh2345/' }))[0]).toHaveLength(1)
    for (const bad of ['', '..', 'abcd2345/../x', 'ABCD2345', 'abc']) await expect(a.deletePage!(bad)).rejects.toThrow()
    expect((await priv.bucket.getFiles({ prefix: 'artifacts/' }))[0]).toHaveLength(1)
  })
  it('deletePage with no private bucket still removes the public files', async () => {
    const { bucket } = fakeBucket()
    const a = createArtifactAssets(bucket as never, 'artifacts')
    await a.put('abcd2345', 'cover.webp', Buffer.from('c'), 'image/webp')
    expect(await a.deletePage!('abcd2345')).toBe(1)
  })
  // A deleted page once left every reader's voice memo in the bucket for good, unreachable by any
  // route (PR #1).deletePage takes the whole page prefix, so the recordings go with it:
  // comments/ and personal/ in the private bucket, and a legacy memo still in the public one.
  it('deletePage removes the page\'s reader recordings in both buckets, and only this page\'s', async () => {
    const { pub, priv, a } = both()
    await priv.bucket.file('artifacts/abcd2345/comments/Zq3xY7abcDEF12345.webm').save()
    await priv.bucket.file('artifacts/abcd2345/personal/h1/n1.m4a').save()
    await pub.bucket.file('artifacts/abcd2345/comments/old.webm').save()
    await priv.bucket.file('artifacts/abcd23456/comments/sibling.webm').save()
    expect(await a.deletePage!('abcd2345')).toBe(3)
    expect((await priv.bucket.getFiles({ prefix: 'artifacts/abcd2345/' }))[0]).toHaveLength(0)
    expect((await pub.bucket.getFiles({ prefix: 'artifacts/abcd2345/' }))[0]).toHaveLength(0)
    expect((await priv.bucket.getFiles({ prefix: 'artifacts/abcd23456/' }))[0]).toHaveLength(1)
  })
})

describe('file types (any-file artifacts)', () => {
  it('names the common office, archive and web types, and anything else is octet-stream', () => {
    expect(fileTypeFor('Pricing Model.PDF')).toBe('application/pdf')
    expect(fileTypeFor('model.xlsx')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    expect(fileTypeFor('notes.docx')).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    expect(fileTypeFor('a.zip')).toBe('application/zip')
    expect(fileTypeFor('page.html')).toBe('text/html')
    expect(fileTypeFor('mark.svg')).toBe('image/svg+xml')
    expect(fileTypeFor('photo.png')).toBe('image/png')
    expect(fileTypeFor('thing.weird')).toBe('application/octet-stream')
    expect(fileTypeFor('noextension')).toBe('application/octet-stream')
    for (const n of ['x.constructor', 'x.toString', 'x.valueOf']) expect(fileTypeFor(n), n).toBe('application/octet-stream')
  })
  it('shows in place only the safe list; HTML and SVG never', () => {
    for (const t of ['application/pdf', 'image/png', 'video/mp4', 'audio/mpeg']) expect(showsInline(t), t).toBe(true)
    for (const t of ['text/html', 'image/svg+xml', 'application/zip', 'application/octet-stream', 'text/csv']) expect(showsInline(t), t).toBe(false)
    expect([...INLINE_TYPES]).toHaveLength(10)
  })
  it('says attachment, with an ASCII name and the real name in UTF-8', () => {
    expect(contentDisposition('Prix été.pdf')).toBe(`attachment; filename="Prix ete.pdf"; filename*=UTF-8''Prix%20%C3%A9t%C3%A9.pdf`)
    expect(contentDisposition('a"b\\c.txt')).toBe(`attachment; filename="abc.txt"; filename*=UTF-8''a%22b%5Cc.txt`)
  })
  it('leaves the nine page-asset types as they were', () => {
    expect(contentTypeFor('deck.pdf')).toBeUndefined()
    expect(contentTypeFor('a.png')).toBe('image/png')
    for (const n of ['x.constructor', 'x.toString', 'x.valueOf']) expect(contentTypeFor(n), n).toBeUndefined()
  })
})

describe('privateUrl with download', () => {
  const signed: unknown[] = []
  const bucket = (name: string) => ({ name, file: (key: string) => ({ getSignedUrl: async (cfg: unknown) => { signed.push({ key, cfg }); return [`https://storage.example.com/${key}`] } }) })
  it('signs response-content-disposition: attachment when asked, and nothing extra otherwise', async () => {
    const a = createArtifactAssets(bucket('pub') as never, 'artifacts', { privateBucket: bucket('priv') as never })
    await a.privateUrl!('fkpg2345', 'model.0123abcd.xlsx', { download: 'Pricing model.xlsx' })
    await a.privateUrl!('fkpg2345', 'deck.0123abcd.pdf')
    const [dl, open] = signed as { cfg: Record<string, unknown> }[]
    expect(dl.cfg.responseDisposition).toBe(`attachment; filename="Pricing model.xlsx"; filename*=UTF-8''Pricing%20model.xlsx`)
    expect(open.cfg.responseDisposition).toBeUndefined()
  })
})
