// HUB_TENANT's sign-in fields: which doors the hub opens, and the Microsoft client id that lets it
// trust a work email whose domain the tenant verified.
import { describe, it, expect } from 'vitest'
import { parseHubEnv } from '../template/hub/src/lib/hub-env-parse'

const base = { host: 'artifacts.example.com', owner: 'An Operator', firebase: { apiKey: 'k', appId: 'a', authDomain: 'artifacts.example.com', projectId: 'p' } }
const parse = (extra: Record<string, unknown>) => parseHubEnv(JSON.stringify({ ...base, ...extra }))

describe('HUB_TENANT signIn', () => {
  it('takes google, microsoft and email, once each', () => {
    expect(parse({ signIn: ['google', 'email', 'google'] })?.signIn).toEqual(['google', 'email'])
    expect(parse({ signIn: ['email'] })?.signIn).toEqual(['email'])
    expect(parse({})?.signIn).toBeUndefined()
  })
  it('refuses anything else, in words that list the allowed values', () => {
    for (const signIn of [[], ['apple'], 'google', [1]]) {
      expect(() => parse({ signIn })).toThrow('HUB_TENANT signIn must be a non-empty list of "google", "microsoft" and "email"')
    }
  })
})

describe('HUB_TENANT microsoft', () => {
  it('carries the Microsoft client id, trimmed', () => {
    expect(parse({ microsoft: { clientId: ' 11111111-2222-3333-4444-555555555555 ' } })?.microsoft).toEqual({ clientId: '11111111-2222-3333-4444-555555555555' })
    expect(parse({})?.microsoft).toBeUndefined()
  })
  it('refuses a block with no client id, or not an object', () => {
    for (const microsoft of [{}, { clientId: '' }, { clientId: 7 }, 'id', null, []]) {
      expect(() => parse({ microsoft })).toThrow(/HUB_TENANT microsoft/)
    }
    expect(() => parse({ microsoft: {} })).toThrow('HUB_TENANT microsoft.clientId must be a non-empty string')
  })
})

describe('HUB_TENANT shelves', () => {
  it('carries the shelves a reader\'s home groups pages on, in order, titles trimmed', () => {
    expect(parse({ shelves: [{ name: 'proposals', title: ' Proposals ' }, { name: 'board-papers', title: 'Board papers' }] })?.shelves)
      .toEqual([{ name: 'proposals', title: 'Proposals' }, { name: 'board-papers', title: 'Board papers' }])
    expect(parse({})?.shelves).toBeUndefined()
  })
  it('refuses a shelf with a bad name, no title, or a name used twice', () => {
    for (const shelves of ['proposals', [{ name: 'Proposals', title: 'P' }], [{ name: 'p' }], [{ name: 'p', title: 'P' }, { name: 'p', title: 'Q' }]]) {
      expect(() => parse({ shelves })).toThrow(/HUB_TENANT shelves/)
    }
  })
})

// supersuit-dev#5056: the hub skill writes the page logo size as pack.mark.pageHeight (from the
// workspace's artifacts.markHeight). The tenant hands it to the package as the pack's markHeight.
describe('HUB_TENANT pack.mark.pageHeight', () => {
  const pack = { ground: '#101010', text: '#f0f0f0', accent: '#c08040' }
  const mark = { src: 'https://cdn.example.com/mark.svg', width: 120, height: 40 }
  it('carries the page logo height when given, and leaves it out when not', () => {
    expect(parse({ pack: { ...pack, mark: { ...mark, pageHeight: 56 } } })?.pack?.mark?.pageHeight).toBe(56)
    expect(parse({ pack: { ...pack, mark } })?.pack?.mark).toEqual(mark)
  })
  it('refuses a height that is not a positive number', () => {
    for (const pageHeight of [0, -1, '56', null]) {
      expect(() => parse({ pack: { ...pack, mark: { ...mark, pageHeight } } })).toThrow('HUB_TENANT pack.mark.pageHeight must be a positive number')
    }
  })
  it('the tenant gives it to the package as markHeight; absent, the pack has none', async () => {
    const { tenantFromConfig } = await import('../template/hub/src/tenant')
    const withH = tenantFromConfig(parse({ pack: { ...pack, mark: { ...mark, pageHeight: 56 } } }))
    expect(withH.pack.markHeight).toBe(56)
    const without = tenantFromConfig(parse({ pack: { ...pack, mark } }))
    expect(without.pack.markHeight).toBeUndefined()
  })
})
