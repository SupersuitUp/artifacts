// The deck that scripts/deck-browser.mjs looks at, as a host draws it, and the same tree started in the
// browser over that markup.
import { createRoot, hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server.browser'
import { outlineOf, placesOf } from '../../src/artifacts/deck.js'
import { DeckView } from '../../src/artifacts/deck-view.js'
import { readerMarkdown } from '../../src/artifacts/hidden-comments.js'
import { ArtifactMarkdown } from '../../src/artifacts/render.js'
import { freedomDefault } from '../../src/brand/pack.js'
import { themedPack } from '../../src/brand/theme.js'
import { BrandGround } from '../../src/brand/wrapper.js'
import { DeckBar } from '../../src/reader/deck-bar.js'
import { DeckNotesWindow } from '../../src/reader/deck-notes-window.js'
import type { DeckAsk } from '../../src/reader/deck-questions.js'
import { QuietView } from '../../src/reader/quiet-view.js'

type Given = { mode: 'light' | 'dark'; player: boolean; title: string; cover?: string; md: string; captions?: Record<string, string>; notes?: boolean; reader?: boolean; asks?: Partial<DeckAsk> }

const asks = [{ id: 'headline', type: 'pick-one' as const, question: 'Which headline?', hash: '0123456789ab', options: [{ label: 'Your own AI', because: 'It says what is different.', recommended: true }, { label: 'Less work', because: 'It names the pain.', recommended: false }] }]

const ask: DeckAsk = { ownerName: 'Dana', version: 8, who: { name: 'ana', is: 'link' }, comments: 'anyone', canSend: true, known: true, requireName: false, own: false, everyoneSees: false, signIn: null, closesAt: null }

function App({ mode, player, title, cover, md, captions, notes, reader, asks: theirs }: Given) {
  const brand = themedPack(freedomDefault)
  const page = { id: 'abcd2345', title, summary: 'Tap any number to see what is behind the claim.', cover, lang: 'en' }
  const places = placesOf(md, page)
  if (notes) return <BrandGround pack={freedomDefault} mode={mode}><DeckNotesWindow pageId={page.id} places={places} /></BrandGround>
  const over = <>
    <a data-page-mark="" href="/"><svg width={96} height={32} aria-label="Example Co"><circle cx={16} cy={16} r={16} fill="#a8834f" /></svg></a>
    <p data-to="">For Ana</p>
  </>
  const under = <><p data-for-reader="">For Ana: Read it twice.</p><p data-feedback-left="">Feedback is open: 3 days left.</p></>
  return (
    <BrandGround pack={freedomDefault} mode={mode}>
      <DeckView page={page} places={places} brand={brand} player={player ? <DeckBar pageId={page.id} places={outlineOf(places)} ask={{ ...ask, ...theirs }} privateFilms={{ rid: 'r0r0r0r0r0r0', sig: '0'.repeat(16) }} /> : null}>
        <ArtifactMarkdown markdown={readerMarkdown(md)} format="deck" places={places} deck={{ ...page, over, under }} lang="en" captions={captions}
          definitions={[{ term: 'Margin', text: 'What is left after costs.' }, { term: 'Ledger', text: 'The list of what was paid.' }]}
          checklist={{ artifactId: page.id, send: false, owner: 'Dana', accent: brand.accent }}
          asks={{ artifactId: page.id, asks, owner: 'Dana', reader: null, requireName: false, display: brand.type.display } as never} />
      </DeckView>
      {reader ? <QuietView id={page.id} rid="r0r0r0r0r0r0" sig={'0'.repeat(16)} token="t" deck={{ version: 8 }} /> : null}
    </BrandGround>
  )
}

/** The notes are loaded on their own, so here only the browser draws them. */
export const draw = (given: Given): string => given.notes ? '' : renderToString(<App {...given} />)

const given = typeof document === 'undefined' ? null : document.getElementById('given')
if (given) {
  const props = JSON.parse(given.textContent!) as Given
  const app = document.getElementById('app')!
  if (props.notes) createRoot(app).render(<App {...props} />)
  else hydrateRoot(app, <App {...props} />)
}
