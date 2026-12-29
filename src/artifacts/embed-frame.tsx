'use client'
// The frame an embed block plays in. It opens at the block's height and, when its embed page
// reports how tall the player is (simulator.ts, "A frame that fits"), takes that height, so a
// short device has no empty band under it and a tall one is not cut off.
//
// `strict` holds a page of somebody else instead (page-block.ts): by FRAME_RULES, at the height the page
// around it gives it, and nothing it says is heard.
import { useEffect, useRef, useState } from 'react'
import { FRAME_RULES } from './page-block.js'
import { fitFrom } from './simulator.js'

type Given = { src: string; title: string } & ({ height: string; strict?: false } | { strict: true; height?: undefined })

export function EmbedFrame({ src, title, height, strict }: Given) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [fit, setFit] = useState<number | null>(null)
  useEffect(() => {
    if (strict) return
    const onMessage = (e: MessageEvent) => {
      if (!ref.current || e.source !== ref.current.contentWindow) return
      const h = fitFrom(e.data, e.origin, src)
      if (h != null) setFit(h)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [src, strict])
  // The rules come before the address: a frame keeps those it had when it began to load.
  if (strict) return <iframe {...FRAME_RULES} src={src} title={title} />
  return (
    <iframe ref={ref} src={src} title={title} loading="lazy" allow="microphone; autoplay; fullscreen"
      className="block w-full rounded-xl border border-[color:var(--a-line)]" style={{ height: fit != null ? `${fit}px` : height, border: 0 }} />
  )
}
