'use client'
// The presenter's notes as a page mounts them. A bundler puts what the routes import into every page of a
// host, so the notes themselves (deck-notes.tsx) are loaded here, and only on the page that shows them.
import { lazy, Suspense } from 'react'
import type { Place } from '../artifacts/deck.js'

const NotLoaded = () => <p style={{ padding: 24 }}>The notes did not load. Load this page again.</p>
const Notes = lazy(() => import('./deck-notes.js').then((m) => ({ default: m.DeckNotes }), () => ({ default: NotLoaded })))

export function DeckNotesWindow(props: { pageId: string; places: Place[] }) {
  return <Suspense fallback={null}><Notes {...props} /></Suspense>
}
