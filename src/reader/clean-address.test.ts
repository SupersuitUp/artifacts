import { describe, expect, it } from 'vitest'
import { cleanAddress } from './clean-address.js'

const HUB = 'https://hub.example.com'
const P = 'https://hub.example.com/abcd2345'
describe('an address without what opens it', () => {
  it.each([
    [`${P}?key=zebra`, P],
    [`${P}?key=zebra&view=page#why`, `${P}?view=page#why`],
    [`${P}?a=1&r=rid.sig&b=2`, `${P}?a=1&b=2`],
    [`${P}?a=1&amp;r=rid.sig&amp;b=2`, `${P}?a=1&amp;b=2`],
    [`${P}?key=a&key=b`, P],
    [`${P}?k%65y=zebra`, P],
    [`${P}?key=it's(zebra)%26more`, P],
    [`/abcd2345?key=zebra`, '/abcd2345'],
    [`?r=rid.sig`, ''],
    ['https://hub.example.com/api/reader/enter?pass=a1.x.y&to=/abcd2345', 'https://hub.example.com/api/reader/enter?to=/abcd2345'],
    ['https://f.example.com/x.mp4?X-Goog-Expires=9&X-Goog-Signature=abc&X-Goog-Credential=me', 'https://f.example.com/x.mp4?X-Goog-Expires=9'],
    [`https://hub.example.com/stop?t=abc23456.${'a'.repeat(24)}.${'b'.repeat(32)}`, 'https://hub.example.com/stop'],
    ['/api/artifacts/x/responses?reader=u%3Aabc', '/api/artifacts/x/responses'],
    // An address in another's query, once and twice over.
    [`https://hub.example.com/artifact/sign-in?to=${encodeURIComponent(`${P}?key=zebra&view=page`)}&switch=1`, `https://hub.example.com/artifact/sign-in?to=${encodeURIComponent(`${P}?view=page`)}&switch=1`],
    [`/a?to=${encodeURIComponent(`/b?to=${encodeURIComponent('/c?key=zebra')}`)}`, `/a?to=${encodeURIComponent(`/b?to=${encodeURIComponent('/c')}`)}`],
    [`/a?to=/c?key=zebra`, '/a?to=/c'],
    // One that is no plain name=value, one in a path, one in a message, one broken at its end.
    [`https://o.example.com/?${P}?key=zebra`, `https://o.example.com/?${P}`],
    [`https://o.example.com/?${encodeURIComponent(`${P}?key=zebra`)}&a=1`, `https://o.example.com/?${encodeURIComponent(P)}&a=1`],
    [`https://o.example.com/go/${encodeURIComponent(`${P}?key=zebra`)}/x`, `https://o.example.com/go/${encodeURIComponent(P)}/x`],
    [`sms:&body=${encodeURIComponent(`Read ${P}?key=zebra`)}`, `sms:&body=${encodeURIComponent(`Read ${P}`)}`],
    [`/a?to=${encodeURIComponent(encodeURIComponent(`${P}?key=zebra`))}`, `/a?to=${encodeURIComponent(encodeURIComponent(P))}`],
    [`/a?to=https%3A%2F%2Fhub.example.com%3Fkey=zebra`, `/a?to=${encodeURIComponent(HUB)}`],
    [`/a?to=${encodeURIComponent(`${P}?b=1&key=zebra`)}%&c=1`, `/a?to=${encodeURIComponent(`${P}?b=1`)}&c=1`],
    [`/go/${encodeURIComponent(encodeURIComponent(`${P}?r=zebra.1`))}%E0%A4`, `/go/${encodeURIComponent(encodeURIComponent(P))}`],
    // A browser keeps a backslash as it is.
    [`${P}?key=ab\\zebra&a=1`, `${P}?a=1`],
    // Many in one text.
    [`a:attr__href="${P}?key=ab zebra&a=1"nth="1"`, `a:attr__href="${P}?a=1"nth="1"`],
    [String.raw`{"u":"{\"v\":\"${P}?key=zebra\"}"}`, String.raw`{"u":"{\"v\":\"${P}\"}"}`],
    [`a:attr__href="${P}?key=zebra"nth="1";b:href="${P}?x=1&r=q"`, `a:attr__href="${P}"nth="1";b:href="${P}?x=1"`],
  ])('%s', (from, to) => { expect(cleanAddress(from)).toBe(to) })

  it.each([
    'https://video.example.com/w?t=90&reader=ana', `${P}?view=page&utm_source=a%20b&gclid=1#k`, `${P}?monkey=1&rr=2&passing=3&key`, 'Why? key=1 is a word', `${P}?a=%E0%A4%A&b=1`, `${P}?q=a+b&&c`, `/go/${encodeURIComponent(`${P}?a=1`)}?b=50%`, '100%3F of it%', '', 'a?',
  ])('leaves %s as it is', (same) => { expect(cleanAddress(same)).toBe(same) })

  it('takes a space and a quote as part of an address that stands alone', () => {
    expect(cleanAddress(`${P}?key=ab zebra "quoted" <x>&a=1#why`, true)).toBe(`${P}?a=1#why`)
    expect(cleanAddress('Why? Read a=1 "now"', true)).toBe('Why? Read a=1 "now"')
  })
  it('is quick on an address that was encoded many times over', () => {
    const deep = `/a?to=%${'25'.repeat(4000)}3Fkey%${'25'.repeat(4000)}3Dzebra`
    const from = performance.now()
    expect(cleanAddress(deep)).not.toContain('zebra')
    expect(performance.now() - from).toBeLessThan(2000)
  })
})
