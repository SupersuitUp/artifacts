import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FilmCaptions } from './film-captions.js'

const TEXT = 'WEBVTT\n\n00:00.000 --> 00:02.000\n<b>Hello</b>\n'
let blobs: Map<string, Blob>
let roots: Root[]
const film = (text?: string) => {
  const v = document.body.appendChild(document.createElement('video'))
  if (text !== undefined) v.dataset.captions = text
  return v
}
const mount = (el: React.ReactElement) => {
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  roots.push(root)
  act(() => root.render(el))
  return root
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  document.body.innerHTML = ''
  roots = []
  blobs = new Map()
  URL.createObjectURL = vi.fn((b: Blob) => { const u = `blob:${blobs.size}`; blobs.set(u, b); return u })
  URL.revokeObjectURL = vi.fn((u: string) => { blobs.delete(u) })
})
afterEach(() => { for (const r of roots) act(() => r.unmount()) })

describe('FilmCaptions', () => {
  it('gives each film that has captions one track, holding its own text', async () => {
    const a = film(TEXT), b = film('WEBVTT\n'), plain = film()
    mount(<StrictMode><FilmCaptions lang="es" /></StrictMode>)
    mount(<FilmCaptions lang="es" />)
    for (const [v, text] of [[a, TEXT], [b, 'WEBVTT\n']] as const) {
      const tracks = v.querySelectorAll('track')
      expect(tracks).toHaveLength(1)
      const [t] = tracks
      expect([t.kind, t.srclang, t.default]).toEqual(['captions', 'es', true])
      expect(t.getAttribute('src')).toMatch(/^blob:/)
      const blob = blobs.get(t.getAttribute('src')!)!
      expect(blob.type).toBe('text/vtt')
      expect(blob.size).toBe(text.length)
      expect(v.textContent).toBe('')
    }
    expect(plain.children).toHaveLength(0)
  })
  it('is in English when the page does not say its language', () => {
    const v = film(TEXT)
    mount(<FilmCaptions />)
    expect(v.querySelector('track')!.srclang).toBe('en')
  })
  it('gives back what it took when the page leaves', () => {
    const v = film(TEXT)
    const root = mount(<FilmCaptions />)
    act(() => root.unmount())
    roots = []
    expect(v.querySelector('track')).toBeNull()
    expect(blobs.size).toBe(0)
  })
})
