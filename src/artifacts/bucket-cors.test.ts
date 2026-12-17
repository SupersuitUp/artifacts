import { describe, it, expect } from 'vitest'
import { ensurePrivateBucketCors, mergePrivateCors, privateBucketCorsRule, ruleCovers, hubOriginsOf, isPermissionDenied, probePrivateBucketCors } from './bucket-cors.js'

const fakeBucket = (cors?: unknown[]) => {
  const writes: unknown[] = []
  return {
    name: 'tenant-artifacts-private',
    writes,
    getMetadata: async () => [{ cors }] as never,
    setCorsConfiguration: async (rules: unknown) => { writes.push(rules); return [{}] as never },
  }
}

describe('a tenant private bucket CORS rule (supersuit-dev#2519)', () => {
  it('is the same shape the hub setup writes', () => {
    expect(privateBucketCorsRule(['artifacts.example.com'])).toEqual({
      origin: ['https://artifacts.example.com'],
      method: ['GET', 'HEAD', 'PUT'],
      responseHeader: ['Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges', 'cache-control', 'x-goog-content-length-range'],
      maxAgeSeconds: 3600,
    })
  })

  it('takes bare hosts and full origins, once each', () => {
    expect(hubOriginsOf(['a.example.com', 'https://a.example.com/', 'https://b.example.com'])).toEqual(['https://a.example.com', 'https://b.example.com'])
  })

  it('sets the rule on a bucket that has none', async () => {
    const b = fakeBucket(undefined)
    const r = await ensurePrivateBucketCors(b, ['artifacts.example.com', 'artifacts.example.org'])
    expect(r.changed).toBe(true)
    expect(b.writes).toEqual([[privateBucketCorsRule(['artifacts.example.com', 'artifacts.example.org'])]])
  })

  it('writes nothing when a rule already covers every address', async () => {
    const b = fakeBucket([privateBucketCorsRule(['artifacts.example.com'])])
    const r = await ensurePrivateBucketCors(b, ['artifacts.example.com'])
    expect(r.changed).toBe(false)
    expect(b.writes).toEqual([])
  })

  it('widens a rule that names the hub but lacks PUT, and keeps other rules', async () => {
    const other = { origin: ['https://elsewhere.example'], method: ['GET'], maxAgeSeconds: 60 }
    const b = fakeBucket([other, { origin: ['https://artifacts.example.com'], method: ['GET'], responseHeader: ['Content-Type'] }])
    const r = await ensurePrivateBucketCors(b, ['artifacts.example.com'])
    expect(r.changed).toBe(true)
    const written = b.writes[0] as never[]
    expect(written[0]).toEqual(other)
    expect(ruleCovers(written[1], ['artifacts.example.com'])).toBe(true)
  })

  it('a dry run reports and writes nothing', async () => {
    const b = fakeBucket([])
    const r = await ensurePrivateBucketCors(b, ['artifacts.example.com'], { dryRun: true })
    expect(r.changed).toBe(true)
    expect(b.writes).toEqual([])
  })

  it('refuses an empty address list', async () => {
    await expect(ensurePrivateBucketCors(fakeBucket([]), [])).rejects.toThrow(/no hub address/)
  })

  it('a rule missing a header the browser sends does not count as covering', () => {
    const r = { ...privateBucketCorsRule(['a.example.com']), responseHeader: ['Content-Type'] }
    expect(ruleCovers(r, ['a.example.com'])).toBe(false)
    expect(mergePrivateCors([r], ['a.example.com'])[0].responseHeader).toContain('x-goog-content-length-range')
  })
})

// SupersuitUp/artifacts#27: update-artifacts ended in an error when the signed-in account could not read the bucket
// (403, no storage.buckets.get) although the bucket's rule was in place. A refusal is now told apart from a failure,
// and the rule is checked the way a browser checks it, with a preflight that needs no permission at all.
describe('when the bucket cannot be read (SupersuitUp/artifacts#27)', () => {
  it('tells a permission refusal from any other failure', () => {
    expect(isPermissionDenied(new Error('403 someone does not have storage.buckets.get access to the Google Cloud Storage bucket.'))).toBe(true)
    expect(isPermissionDenied(Object.assign(new Error('Forbidden'), { code: 403 }))).toBe(true)
    expect(isPermissionDenied(new Error('gs://b: 401 Invalid Credentials'))).toBe(true)
    expect(isPermissionDenied(new Error('404 The specified bucket does not exist.'))).toBe(false)
    expect(isPermissionDenied(new Error('getaddrinfo ENOTFOUND storage.googleapis.com'))).toBe(false)
    expect(isPermissionDenied(undefined)).toBe(false)
  })

  it('checks each hub address with the preflight a reader\'s browser sends, and needs no credentials', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = []
    const fetcher = async (url: string, init: RequestInit = {}) => {
      calls.push({ url, init })
      const origin = (init.headers as Record<string, string>).origin
      return new Response(null, { status: 200, headers: origin === 'https://a.example.com' ? { 'access-control-allow-origin': origin } : {} })
    }
    const r = await probePrivateBucketCors('tenant-artifacts-private', ['a.example.com', 'https://b.example.com'], { fetcher: fetcher as unknown as typeof fetch })
    expect(r).toEqual({ bucket: 'tenant-artifacts-private', covered: ['https://a.example.com'], missing: ['https://b.example.com'], unknown: [] })
    expect(calls).toHaveLength(2)
    for (const c of calls) {
      expect(c.url).toMatch(/^https:\/\/storage\.googleapis\.com\/tenant-artifacts-private\//)
      expect(c.init.method).toBe('OPTIONS')
      const h = c.init.headers as Record<string, string>
      expect(h['access-control-request-method']).toBe('PUT')
      expect(h.authorization).toBeUndefined()
    }
  })

  it('reports an address it could not check as unknown, never as covered or missing', async () => {
    const fetcher = async () => { throw new Error('ECONNRESET') }
    const r = await probePrivateBucketCors('b', ['a.example.com'], { fetcher: fetcher as unknown as typeof fetch })
    expect(r).toEqual({ bucket: 'b', covered: [], missing: [], unknown: ['https://a.example.com'] })
  })
})
