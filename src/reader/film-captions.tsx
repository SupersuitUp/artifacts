'use client'
// Turns the caption text that the server put on a film (`data-captions`) into the film's track. The track
// is an address made here, in the page: one in the host's store would be from another site, and the
// browser would refuse it. The text goes to the browser's own caption reader, and never into the page.
import { useEffect } from 'react'

export function FilmCaptions({ lang }: { lang?: string }) {
  useEffect(() => {
    const made = [...document.querySelectorAll<HTMLVideoElement>('video[data-captions]')].flatMap((film) => {
      if (film.querySelector('track')) return []
      const track = document.createElement('track')
      track.kind = 'captions'
      track.srclang = lang || 'en'
      track.default = true
      track.src = URL.createObjectURL(new Blob([film.dataset.captions!], { type: 'text/vtt' }))
      film.append(track)
      return [track]
    })
    return () => {
      for (const track of made) {
        track.remove()
        URL.revokeObjectURL(track.src)
      }
    }
  }, [lang])
  return null
}
