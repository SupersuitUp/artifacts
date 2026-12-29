// A whole deck, drawn on the server. Its slides are read in order, with what is behind each claim after
// them, wherever scripts do not run: on paper, by a preview, on a phone that has them off. Where they
// run and there is a player, `data-deck-on` on <html> shows one slide at a time (deck-css.ts).
//
// What the player finds here: `#stage > section.s` with each slide's address as its id, which it marks
// `on`; `[data-deck-room]`, marked `data-deep` while a claim is open; each `[data-claim-page]`, marked
// `data-open`, with its words in `[data-claim-head]` and the rest in `[data-claim-body]`.
import type { CSSProperties, ReactNode } from 'react'
import type { Components } from 'react-markdown'
import type { BrandPack } from '../brand/pack.js'
import { COVER, type Place } from './deck.js'
import { DECK_CSS } from './deck-css.js'

export type DeckPage = {
  id: string
  title: string
  subtitle?: string
  summary: string
  /** The cover's picture. */
  cover?: string
  lang?: string
}

const propOf = (node: unknown, name: string) => (node as { properties?: Record<string, unknown> } | undefined)?.properties?.[name]

/** The parts of a page that a deck draws its own way; every other part is `base`'s. `over` is drawn
 *  before the title on the first slide, and `under` after the summary. */
export function deckComponents(base: Components, page: Omit<DeckPage, 'id'>, { over, under }: { over?: ReactNode; under?: ReactNode } = {}): Components {
  const or = (tag: 'p' | 'div' | 'blockquote' | 'td' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6') => base[tag] as (props: Record<string, unknown>) => ReactNode
  const P = or('p'), Div = or('div'), Quote = or('blockquote'), Td = or('td'), H2 = or('h2')
  return {
    ...base,
    section: ({ node, children, ...props }) => {
      const picture = propOf(node, 'dataSlide') === COVER ? page.cover : undefined
      return (
        <section {...props} {...(picture ? { 'data-picture': '' } : {})}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {picture ? <div data-deck-picture=""><img src={picture} alt="" /></div> : null}
          {children}
        </section>
      )
    },
    div: ({ node, ...props }) => propOf(node, 'dataDeckTitle') === undefined ? <Div node={node} {...props} /> : (
      <>
        {over}
        <h1>{page.title}</h1>
        {page.subtitle ? <p className="sub">{page.subtitle}</p> : null}
        <p className="lead">{page.summary}</p>
        {under}
      </>
    ),
    h2: ({ node, children, ...props }) =>
      propOf(node, 'dataKicker') !== undefined ? <h2 data-kicker="">{children}</h2>
      : propOf(node, 'dataSlideTitle') !== undefined ? <h2>{children}</h2>
      : <H2 node={node} {...props}>{children}</H2>,
    p: ({ node, children, ...props }) =>
      propOf(node, 'dataKicker') !== undefined ? <p data-kicker="">{children}</p>
      : propOf(node, 'dataPaperTop') !== undefined ? <p data-paper-top="">{children}</p>
      : props.className === 'who' ? <p className="who">{children}</p>
      : <P node={node} {...props}>{children}</P>,
    blockquote: ({ node, children, ...props }) =>
      propOf(node, 'dataQuote') !== undefined ? <blockquote data-quote="">{children}</blockquote>
      : props.className === 'paper' ? <blockquote className="paper">{children}</blockquote>
      : <Quote node={node} {...props}>{children}</Quote>,
    td: ({ node, children, ...props }) => {
      const label = propOf(node, 'dataLabel')
      return label === undefined ? <Td node={node} {...props}>{children}</Td> : <td data-label={String(label)}>{children}</td>
    },
  }
}

/** Says the deck is on, before a slide is read, so a long page never flashes by. It says which slide the
 *  address names too, so that one is the first thing seen, before the player starts. */
const startScript = (names: string[]) =>
  `(function(){var s=location.hash.slice(1).split("/")[0];document.documentElement.setAttribute("data-deck-on",${JSON.stringify(names)}.indexOf(s)<0?"${COVER}":s)})()`
const firstSlideCss = (names: string[]) =>
  `@media screen{${names.map((n) => `html[data-deck-on="${n}"] #stage:not(:has(>.s.on))>[data-slide="${n}"]`).join(',')}{display:flex}}`

/** `children` is the body as `ArtifactMarkdown` draws it with its `deck` prop. Without a `player` nothing
 *  could turn a slide, so the whole deck is shown in order. `notice` is what a reader must see on every
 *  slide, marked `data-deck-notice`: one thin line above the stage. */
export function DeckView({ page, places, children, player, brand, notice }: { page: DeckPage; places: Place[]; children: ReactNode; player: ReactNode; brand: BrandPack; notice?: ReactNode }) {
  const names = places.map((p) => p.id)
  return (
    <div data-deck={page.id} lang={page.lang} style={{ '--display': brand.type.display, '--body': brand.type.body } as CSSProperties}>
      {player ? <script dangerouslySetInnerHTML={{ __html: startScript(names) }} /> : null}
      <style dangerouslySetInnerHTML={{ __html: DECK_CSS + (player ? firstSlideCss(names) : '') }} />
      {notice}
      <div data-deck-room="">{children}</div>
      {player}
    </div>
  )
}
