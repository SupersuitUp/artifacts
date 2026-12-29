'use client'
// A web page behind a claim (page-block.ts): live in a frame, or a dated picture of it.
//
// In a deck the page loads when its claim opens, and is taken off when the claim closes: nobody can tell a
// page of another site to stop its sound. The frame is made anew each time and never given another
// address, so that opening a claim adds nothing to the browser's history but the claim's own step.
// Everywhere else it is the picture, and live only after a tap. A page that turns out blank cannot be
// seen from out here, so the way to its picture is always in sight above it.
import { useEffect, useRef, useState } from 'react'
import { EmbedFrame } from '../artifacts/embed-frame.js'
import type { PageBlock } from '../artifacts/page-block.js'
import { keepFocus, watchReader } from './frame-focus.js'
import { PLACE_EVENT } from './page-bridge.js'

const dayOf = (iso: string, month: 'long' | 'short' = 'long') => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month, year: 'numeric', timeZone: 'UTC' })

/** A private picture's address works for an hour. A deck gets a new one for a picture that fails
 *  (deck-films.ts), so there the reader is told only when that has not helped. */
const DECK_TRIES_MS = 4000

export function WebPage({ block }: { block: PageBlock }) {
  const { url, caption, picture } = block
  const box = useRef<HTMLDivElement>(null)
  /** In a claim that is open in a deck, where a live page comes by itself. */
  const [opened, setOpened] = useState(false)
  /** What the reader chose, until the claim closes or the slide is left. */
  const [chosen, setChosen] = useState<'live' | 'saved' | null>(null)
  // The server knows this too, unless the host has a second name, or the frame went on to a page of the host.
  const [isOurs, setIsOurs] = useState(false)
  const can = block.live && !isOurs
  const [isLost, setIsLost] = useState(false)
  const losing = useRef<ReturnType<typeof setTimeout>>(undefined)
  const lose = () => {
    clearTimeout(losing.current)
    if (box.current!.closest('[data-deck]')) losing.current = setTimeout(setIsLost, DECK_TRIES_MS, true)
    else setIsLost(true)
  }
  const live = can && (chosen ?? (opened ? 'live' : 'saved')) === 'live'

  useEffect(() => {
    if (url && new URL(url).hostname === location.hostname) setIsOurs(true)
    if (!box.current!.closest('[data-deck]')) return
    const look = () => {
      const claim = box.current!.closest('[data-claim-page]')
      const isHere = claim ? claim.hasAttribute('data-open') : !!box.current!.closest('section.s.on')
      setOpened(!!claim && isHere)
      if (!isHere) setChosen(null)
    }
    look()
    document.addEventListener(PLACE_EVENT, look)
    return () => document.removeEventListener(PLACE_EVENT, look)
  }, [url])
  useEffect(() => {
    // It failed before this page was awake.
    const img = box.current!.querySelector<HTMLImageElement>(':scope > figure img')
    if (img?.complete && !img.naturalWidth) lose()
    return () => { clearTimeout(losing.current); setIsLost(false) }
  }, [live])
  useEffect(() => (block.live ? watchReader() : undefined), [block.live])
  useEffect(() => {
    const frame = box.current!.querySelector<HTMLIFrameElement>(':scope > iframe')
    if (!live || !frame) return
    // It can be led to a page of this very host, by its own address or by a link the reader follows in it.
    // Such a page could reach the page around it, so it is taken off. Only its document can be read from here.
    const look = () => {
      const at = frame.contentDocument?.URL
      if (at && at !== 'about:blank') setIsOurs(true)
    }
    frame.addEventListener('load', look)
    const release = keepFocus(frame)
    return () => { frame.removeEventListener('load', look); release() }
  }, [live])
  // For whoever counts the time a reader spends here: a page in a frame says nothing of being read.
  useEffect(() => {
    const claim = box.current!.closest('[data-claim-page]')
    if (!claim || !live) return
    claim.setAttribute('data-live', '')
    return () => { claim.toggleAttribute('data-live', !!claim.querySelector('[data-web-page] > iframe')) }
  }, [live])

  const saved = picture && !live && block.taken ? `saved ${dayOf(block.taken)}` : null
  const at = url ? new URL(url).hostname.replace(/^www\./, '') : null
  const toggle = can && (picture || !live)
  const words = live ? 'See the saved copy' : chosen ? 'Go back to the live page' : 'See the live page'
  return (
    // data-nospeak: the narration skips every fenced block (narration.ts), so none of it is a read-along word.
    <div ref={box} data-web-page="" data-nospeak="">
      <div data-web-head="">
        <div>
          <b>{caption}</b>
          {/* The day first, because a phone cuts the end off. */}
          {saved || at ? <span>{saved ? <i data-short={`saved ${dayOf(block.taken!, 'short')}`}>{saved}</i> : null}{saved && at ? ' · ' : null}{at}</span> : null}
        </div>
        {/* On a phone each control shows its short words, and is still called by the whole ones. */}
        {toggle ? <button type="button" aria-label={words} data-short={live ? 'Saved copy' : 'Live page'} onClick={() => setChosen(live ? 'saved' : 'live')}>{words}</button> : null}
        {url ? <a href={url} target="_blank" rel="noreferrer noopener" aria-label="Open the page" data-short={toggle ? 'Open' : undefined}>Open the page</a> : null}
      </div>
      {live ? <EmbedFrame strict src={url!} title={caption} /> : picture ? (
        <>
          {isLost ? <p role="status">This picture did not load. Load this page again to see it.</p> : null}
          {/* It scrolls in itself, from the keyboard too. */}
          <figure tabIndex={0} aria-label={saved ? `A picture of the page, ${saved}` : 'A picture of the page'}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={picture} alt={caption} loading="lazy" onError={lose} onLoad={() => { clearTimeout(losing.current); setIsLost(false) }} />
          </figure>
        </>
      ) : null}
    </div>
  )
}
