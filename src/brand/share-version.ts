// The ?v= on a share image's URL. Every unfurler and the CDN cache share.png by URL for a year, so
// the URL has to change whenever the image would. The page's updatedAt is not enough: it moves only
// when the page's markdown changes, so a republish that changes only front matter (new card art, a
// new envelope, a new title or to:) kept the old ?v= and the old image (issue #25). The hash covers
// exactly what the image draws, so it moves with any of it and with nothing else.
import { createHash } from 'node:crypto'

export function shareVersion(updatedAt: string, drawn: unknown): string {
  return `${updatedAt}.${createHash('sha256').update(JSON.stringify(drawn)).digest('hex').slice(0, 10)}`
}
