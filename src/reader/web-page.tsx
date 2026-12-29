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
import { PLACE_EVENT } from './page-bridge.js'

const dayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export function WebPage({ block }: { block: PageBlock }) {
  const { url, caption, picture } = block
  const box = useRef<HTMLDivElement>(null)
  /** In a claim that is open in a deck, where a live page comes by itself. */
  const [opened, setOpened] = useState(false)
  /** What the reader chose, until the claim closes or the slide is left. */
  const [chosen, setChosen] = useState<'live' | 'saved' | null>(null)
  // The server knows this too, unless the host has a second name.
  const [isOurs, setIsOurs] = useState(false)
  const can = block.live && !isOurs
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
  // For whoever counts the time a reader spends here: a page in a frame says nothing of being read.
  useEffect(() => {
    const claim = box.current!.closest('[data-claim-page]')
    if (!claim || !live) return
    claim.setAttribute('data-live', '')
    return () => { claim.toggleAttribute('data-live', !!claim.querySelector('[data-web-page] > iframe')) }
  }, [live])

  const saved = picture && !live && block.taken ? `saved ${dayOf(block.taken)}` : null
  const about = [url ? new URL(url).hostname.replace(/^www\./, '') : null, saved].filter(Boolean).join(' · ')
  const toggle = can && (picture || !live)
  const open = url ? <a href={url} target="_blank" rel="noreferrer noopener">Open the page</a> : null
  return (
    // data-nospeak: the narration skips every fenced block (narration.ts), so none of it is a read-along word.
    <div ref={box} data-web-page="" data-nospeak="">
      <div data-web-words="">
        <div>
          <b>{caption}</b>
          {about ? <span>{about}</span> : null}
        </div>
        {toggle ? null : open}
      </div>
      {toggle ? (
        <div data-web-bar="">
          <button type="button" onClick={() => setChosen(live ? 'saved' : 'live')}>
            {live ? 'See the saved copy' : chosen ? 'Go back to the live page' : 'See the live page'}
          </button>
          {open}
        </div>
      ) : null}
      {live ? <EmbedFrame strict src={url!} title={caption} /> : picture ? (
        // It scrolls in itself, from the keyboard too.
        <figure tabIndex={0} aria-label={saved ? `A picture of the page, ${saved}` : 'A picture of the page'}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={picture} alt={caption} loading="lazy" />
        </figure>
      ) : null}
    </div>
  )
}
