'use client'
// The voice eCard's gift (`gift:`): a slip pocket on the open card's inside-left page (under
// the one page on a portrait phone) with a gift card's top edge peeking out of it. A tap, Enter or
// Space lifts the card out of the pocket, then turns it over to its face, centred and enlarged over
// a dimmed card; a tap outside, the close button or Esc puts it back the same way. Reduced motion
// fades the face in and out instead, with no flight and no turn.
//
// The card's own state machine (VoiceEcard) owns the phase, so Esc can put the gift back before it
// closes the card; this file draws the pocket, the flyer and the face from that phase. The face is
// the page's own card palette (paper, navy ink, foil, the letter's face): no vendor's logo or look.
// Everything a reader sees here is text the template draws, so nothing from the file is ever markup.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { REF_POCKET, giftFaceBox, type Box, type GiftPhase, type ViewportSize, type VoiceEcardGift } from '../artifacts/voice-ecard.js'

/** Where the peeking card sits inside the pocket, on the reference pocket. */
const PEEK = { left: 30, top: 0, w: 240 } as const
/** Where the pocket's front starts (its mouth), on the reference pocket. */
const MOUTH = 56

export type GiftFlight = { from: Box; covered: number }

/** A wallet-card stack drawn in code for the "Add to Apple Wallet" badge: four cards in Wallet's
 *  colour bands tucked into a pocket. Our own drawing, recognisable, never Apple's artwork file. */
function WalletGlyph() {
  return (
    <svg className="ve-wallet-glyph" width="34" height="27" viewBox="0 0 34 27" aria-hidden="true" focusable="false">
      <rect x="2" y="1" width="30" height="20" rx="3.5" fill="#2f9bf0" />
      <rect x="2" y="4.5" width="30" height="20" rx="3.5" fill="#f3b72e" />
      <rect x="2" y="8" width="30" height="18" rx="3.5" fill="#f2803a" />
      <rect x="2" y="11.5" width="30" height="14.5" rx="3.5" fill="#e8495a" />
      <path d="M2 15.5h9.2c1.4 0 2.2.9 2.9 2.1.8 1.3 1.6 2.1 2.9 2.1s2.1-.8 2.9-2.1c.7-1.2 1.5-2.1 2.9-2.1H32v7a3.5 3.5 0 0 1-3.5 3.5h-23A3.5 3.5 0 0 1 2 22.5z" fill="#d8d8dc" />
    </svg>
  )
}

function CloseIcon() { return <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg> }

/** The decorated side of the gift card: what peeks out of the pocket, and what turns over. */
function GiftFront({ size }: { size: number }) {
  return (
    <div className="ve-gift-front" style={{ fontSize: size / 22 }} aria-hidden>
      <div className="ve-gift-front-rule" />
      <p className="ve-gift-front-word">A gift for you</p>
      <div className="ve-gift-front-knot"><i /><i /></div>
    </div>
  )
}

/** The pocket on the open card, holding the peeking card: a real button. */
export function GiftPocket(p: { spot: { top: number; left: number; scale: number }; glint: boolean; hidden: boolean; onOpen: (f: GiftFlight) => void; buttonRef: React.RefObject<HTMLButtonElement | null> }) {
  const peek = useRef<HTMLDivElement>(null)
  const front = useRef<HTMLDivElement>(null)
  const open = () => {
    const r = peek.current?.getBoundingClientRect()
    const m = front.current?.getBoundingClientRect()
    const from = r ? { top: r.top, left: r.left, width: r.width, height: r.height } : { top: p.spot.top, left: p.spot.left, width: PEEK.w * p.spot.scale, height: (PEEK.w / 1.45) * p.spot.scale }
    const covered = r && m ? Math.max(0, r.bottom - m.top) : from.height - MOUTH * p.spot.scale
    p.onOpen({ from, covered })
  }
  const style: CSSProperties = { top: p.spot.top, left: p.spot.left, width: REF_POCKET.w, height: REF_POCKET.h, transform: `scale(${p.spot.scale})` }
  return (
    <button type="button" ref={p.buttonRef} className="ve-gift-pocket" style={style} onClick={open} aria-label="Open your gift"
      data-gift-pocket {...(p.glint ? { 'data-glint': '' } : {})}>
      <div ref={peek} className="ve-gift-peek" style={{ left: PEEK.left, top: PEEK.top, width: PEEK.w, height: PEEK.w / 1.45, visibility: p.hidden ? 'hidden' : undefined }}>
        <GiftFront size={PEEK.w} />
      </div>
      <div className="ve-gift-sleeve">
        <div ref={front} className="ve-gift-slip" style={{ top: MOUTH }}>
          <div className="ve-gift-stitch" />
        </div>
      </div>
    </button>
  )
}

/** The lifted card, from the pocket to the middle of the screen and back, and its face. */
export function GiftFlyer(p: {
  gift: VoiceEcardGift; from: string; phase: GiftPhase; flight: GiftFlight; viewport: ViewportSize; calm: boolean; onClose: () => void
}) {
  const box = giftFaceBox(p.viewport)
  const [flown, setFlown] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)
  // One frame in the pocket, then fly (the card's own rule for its flight).
  useLayoutEffect(() => {
    if (p.phase !== 'lifting') return
    setFlown(false)
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setFlown(true)))
    return () => cancelAnimationFrame(raf)
  }, [p.phase])
  useEffect(() => { if (p.phase === 'shown') closeRef.current?.focus() }, [p.phase])

  const { from, covered } = p.flight
  const k = from.width / box.width
  const at = (dy: number) => `translate(${from.left - box.left}px, ${from.top + dy - box.top}px) scale(${k})`
  const lifted = at(-covered - 6 * k)
  const inPocket = { transform: at(0), clipPath: `inset(0 0 ${covered / k}px 0)` }
  const out = { transform: lifted, clipPath: 'inset(0 0 0px 0)' }
  const middle = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0 0 0px 0)' }
  const where: CSSProperties = p.calm ? middle
    : p.phase === 'lifting' ? (flown ? out : inPocket)
    : p.phase === 'returning' ? out
    : p.phase === 'sinking' ? inPocket
    : middle
  const turned = p.calm || p.phase === 'turning' || p.phase === 'shown'
  const dim = p.phase === 'turning' || p.phase === 'shown'
  const link = p.gift.link
  const wallet = p.gift.link_style === 'apple-wallet'
  return (
    <>
      <div className={`ve-gift-dim${dim ? ' is-on' : ''}${p.calm ? ' ve-gift-calm' : ''}`} data-gift-dim onClick={p.onClose} />
      <div className={`ve-gift-flyer ve-gift-${p.phase}${p.calm ? ' ve-gift-calm' : ''}`} data-gift-flyer data-gift-phase={p.phase}
        role="dialog" aria-modal="true" aria-label="Your gift"
        style={{ top: box.top, left: box.left, width: box.width, height: box.height, ...where }}>
        {/* The flyer clips and flies; the stage inside it holds the 3D. WebKit flattens a 3D context
            on any element that also clips, so the clip and the perspective never share one. */}
        <div className="ve-gift-stage">
        <div className={`ve-gift-turn${turned ? ' is-turned' : ''}`}>
          <div className="ve-gift-side ve-gift-side-front"><GiftFront size={box.width} /></div>
          <div className="ve-gift-side ve-gift-face" style={{ fontSize: box.width / 22 }}>
            <div className="ve-gift-frame" aria-hidden><i /><i /><i /><i /></div>
            <p className="ve-gift-kicker">{`A gift from ${p.from}`}</p>
            <p className="ve-gift-title">{p.gift.title}</p>
            {p.gift.amount ? <p className="ve-gift-amount">{p.gift.amount}</p> : null}
            {p.gift.note ? <p className="ve-gift-note">{p.gift.note}</p> : null}
            {p.gift.how || link ? (
              <div className={`ve-gift-foot${link && wallet ? ' has-wallet' : ''}`}>
                {p.gift.how ? <p className="ve-gift-how">{p.gift.how}</p> : <span />}
                {link && wallet ? (
                  // Same tab on purpose: Safari hands a .pkpass to Wallet only on a top-level navigation.
                  <a className="ve-gift-link ve-gift-wallet" href={link} aria-label="Add to Apple Wallet" data-gift-link>
                    <WalletGlyph />
                    <span className="ve-wallet-words" aria-hidden="true"><span className="ve-wallet-small">Add to</span><span className="ve-wallet-big">Apple Wallet</span></span>
                  </a>
                ) : link ? <a className="ve-gift-link" href={link} target="_blank" rel="noopener noreferrer" data-gift-link>{p.gift.link_label ?? 'Open'}</a> : null}
              </div>
            ) : null}
            <button type="button" ref={closeRef} className="ve-gift-close" aria-label="Put the gift back" data-gift-close onClick={p.onClose}><CloseIcon /></button>
          </div>
        </div>
        </div>
      </div>
    </>
  )
}
