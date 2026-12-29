import { describe, expect, it } from 'vitest'
import { cleanAddress } from './clean-address.js'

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
    // Many in one text.
    [`a:attr__href="${P}?key=zebra"nth="1";b:href="${P}?x=1&r=q"`, `a:attr__href="${P}"nth="1";b:href="${P}?x=1"`],
  ])('%s', (from, to) => { expect(cleanAddress(from)).toBe(to) })

  it.each([
    'https://video.example.com/w?t=90&reader=ana', `${P}?view=page&utm_source=a%20b&gclid=1#k`, `${P}?monkey=1&rr=2&passing=3&key`, 'Why? key=1 is a word', `${P}?a=%E0%A4%A&b=1`, `${P}?q=a+b&&c`, '', 'a?',
  ])('leaves %s as it is', (same) => { expect(cleanAddress(same)).toBe(same) })
})
