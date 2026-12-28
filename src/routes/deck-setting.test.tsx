// Decks are off until a host turns them on (ArtifactRoutesConfig.decks), and the host says which it is.
import { describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
import { createArtifactRoutes, type ArtifactRoutesConfig } from './artifacts.js'
import { memoryArtifactStore, testConfig } from './test-config.js'

const deck = '---\ntitle: X\nsummary: Y\nformat: deck\n---\n## A {#a}\n\nHi.\n'

function host(over: Partial<ArtifactRoutesConfig> = {}) {
  const save = vi.fn(async () => ({ id: 'dcka2345', version: 1, created: true }))
  const store = { ...memoryArtifactStore(), save }
  const routes = createArtifactRoutes(testConfig({ store, ...over }))
  const post = (body: string) => routes.POST(new NextRequest('https://artifacts.example.com/api/artifacts', { method: 'POST', headers: { authorization: 'Bearer test-key' }, body }))
  const health = async () => (await routes.HEALTH(new NextRequest('https://artifacts.example.com/api/health'))).json()
  return { save, post, health }
}

describe('the decks setting', () => {
  it('off, a deck is refused and nothing is saved, and an ordinary page still publishes', async () => {
    const h = host()
    const res = await h.post(deck)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'this hub does not show decks yet: turn them on (decks: true) or update it' })
    expect(h.save).not.toHaveBeenCalled()
    expect((await h.post(deck.replace('format: deck\n', ''))).status).toBe(201)
  })
  it('on, a deck is saved as one', async () => {
    const h = host({ decks: true })
    expect((await h.post(deck)).status).toBe(201)
    expect(h.save).toHaveBeenCalledWith(expect.objectContaining({ meta: expect.objectContaining({ format: 'deck' }) }))
  })
  it('the health answer says whether this host can', async () => {
    expect(await host().health()).toMatchObject({ ok: true, can: [] })
    expect(await host({ decks: true }).health()).toMatchObject({ ok: true, can: ['decks'] })
  })
})
