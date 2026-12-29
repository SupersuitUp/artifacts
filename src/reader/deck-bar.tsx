'use client'
// The deck's one bar. The server draws it, and it is all of the player that an ordinary page carries: a
// bundler puts what this file imports into every page of a host, so the player itself (deck-player.tsx)
// is loaded here, once a deck is on the screen. Until it is there the first slide and the bar can be
// read, a tap on a claim follows its link, which the player then opens, and a tap on the bar waits.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { DeckOutline } from '../artifacts/deck.js'
import type { SignedLink } from './deck-films.js'
import type { Deck } from './deck-player.js'
import type { DeckAsk } from './deck-questions.js'
import { ASK_EVENT } from './page-bridge.js'

type Player = typeof import('./deck-player.js')
const ON = 'data-deck-on'

/** Shows the whole deck in order, at the address, for a reader whose browser could not get the player. */
function showWhole() {
  document.documentElement.removeAttribute(ON)
  document.getElementById(location.hash.slice(1))?.scrollIntoView?.()
}

/** A direct child of `[data-deck]`. With `ask`, a question can be asked, and it says who gets it. `privateFilms`
 *  is there on a page whose films are private, and says who asks for a fresh address when one is old. */
export function DeckBar({ pageId, places, ask, privateFilms }: { pageId: string; places: DeckOutline[]; ask: DeckAsk | false; privateFilms?: SignedLink }) {
  // A host's app may hand over the same places again, and that must not start the deck again.
  const said = JSON.stringify(places)
  const list = useMemo(() => places, [said])
  const signed = useMemo(() => privateFilms, [!!privateFilms, privateFilms?.rid, privateFilms?.sig])
  const bar = useRef<HTMLElement>(null)
  const deck = useRef<Deck | null>(null)
  const early = useRef<HTMLElement[]>([])
  const [player, setPlayer] = useState<Player | null>(null)
  /** The slide that was on the screen when Contents opened, and null while it is closed. */
  const [listed, setListed] = useState<string | null>(null)

  useEffect(() => {
    let gone = false
    // A host's app can arrive here with no page load, and then the server's own script never ran.
    const html = document.documentElement
    const name = location.hash.slice(1).split('/')[0]
    if (!html.hasAttribute(ON)) html.setAttribute(ON, (list.find((p) => p.id === name) ?? list[0]).id)
    import('./deck-player.js').then((loaded) => { if (!gone) setPlayer(loaded) }, () => { if (!gone) showWhole() })
    return () => {
      gone = true
      html.removeAttribute(ON)
    }
  }, [])
  useEffect(() => {
    if (!player) return
    const started = player.startDeck(bar.current!.closest<HTMLElement>('[data-deck]')!, list, pageId, signed)
    if (!started) return showWhole()
    deck.current = started
    for (const button of early.current.splice(0)) button.click()
    return () => {
      deck.current = null
      started.stop()
    }
  }, [player, list, pageId, signed])

  // deck.js writes the count and moves the bar's parts, so React draws them once and never again.
  return (
    <>
      <footer ref={bar} onClick={(e) => {
        const button = deck.current ? null : (e.target as Element).closest('button')
        if (button) early.current.push(button)
      }}>
        <button type="button" id="prev" aria-label="Back">←</button>
        <button type="button" id="next" aria-label="Next">→</button>
        <span id="no">{`1 / ${list.length}`}</span>
        <span data-deck-said="" aria-live="polite" />
        <div id="scrub" role="slider" tabIndex={0} aria-label="Slide" aria-valuemin={1} aria-valuemax={list.length} aria-valuenow={1}>
          <span className="fill" /><b className="thumb" /><span className="pill" />
        </div>
        <button type="button" data-deck-contents="" aria-haspopup="dialog" onClick={() => setListed(deck.current?.slide() ?? null)}>Contents</button>
        {ask ? (
          <button type="button" data-deck-ask="" aria-haspopup="dialog" onClick={() => {
            if (deck.current) document.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: { page: pageId, at: deck.current.at() } }))
          }}>Ask<span> a question</span></button>
        ) : null}
      </footer>
      {player ? <player.DeckContents places={list} listed={listed} onClose={() => setListed(null)} onPick={(slide, claim) => deck.current?.visit(slide, claim)} /> : null}
      {player && ask ? <player.DeckQuestions pageId={pageId} places={list} ask={ask} onDrawn={() => deck.current?.refit()} onOpen={(back) => deck.current?.cover(back)} /> : null}
    </>
  )
}
