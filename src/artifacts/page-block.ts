// The `page` block: a whole web page behind a claim, live in a frame or as a dated picture of it.
//
//   ```page
//   url: https://example.com/numbers
//   caption: Dana's numbers
//   ```
//
// A person writes those two. The publisher tries the address in an empty browser and adds what it found:
// `live: yes|no`, and `picture:` with `taken: YYYY-MM-DD`. For a page whose address no reader may have it
// sends no `url:`, and the picture is all there is. Pure and server-safe; web-page.tsx draws it.
export const PAGE_LANG = 'page'

/** What the frame lets a page of somebody else do. The publisher tries each address by the same words
 *  (`web-pages.mjs`), so a change here is a change there. It may not move the page around it, and learns
 *  that page's origin only: a reader's own link is in the rest of the address. */
export const FRAME_RULES = {
  sandbox: 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation',
  referrerPolicy: 'strict-origin',
  allow: 'fullscreen; encrypted-media; picture-in-picture',
} as const

export type PageBlock = {
  /** Null when the reader gets only the picture. */
  url: string | null
  caption: string
  live: boolean
  picture: string | null
  /** The day of the picture, `YYYY-MM-DD`. */
  taken: string | null
}

const KEYS = ['url', 'caption', 'live', 'picture', 'taken', 'saved']

/** Why this cannot be the address, or null. It is never repeated: it may hold a secret. */
function badAddress(value: string): string | null {
  const u = URL.canParse(value) ? new URL(value) : null
  if (u?.protocol !== 'https:') return 'url: takes a whole address that starts with https://'
  if (u.username || u.password) return 'the address holds a sign-in, which every reader would get'
  if (u.searchParams.has('r')) return "the address is one person's own link (r=), which would open as theirs for every reader"
  return null
}
/** An address of a picture: on the web, on this host, or the name of a private file. */
const isPicture = (value: string) => /^\S+$/.test(value) && (!/^[^/?#]*:/.test(value) || /^(?:https?:\/\/|private:)/i.test(value))
const isDay = (value: string) => {
  const day = /^\d{4}-\d\d-\d\d$/.test(value) ? new Date(`${value}T00:00:00Z`) : null
  return !!day && !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value)
}
const hostOf = (host: string) => host.toLowerCase().replace(/\.$/, '')

/** Parses a page fence's body. `line` is the line the fence opens on in the file, so every error names
 *  the line the author sees in their editor. A page of `ownHost`, the hub's own, is never live: in a frame
 *  it would be the same site as the page around it, with power over it. */
export function parsePageFence(value: string, line: number, ownHost?: string): { ok: true; block: PageBlock } | { ok: false; error: string } {
  const got: Record<string, string> = {}
  const rows = value.split('\n')
  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i].trim()
    // A hidden comment taken out of the block leaves an empty line.
    if (!raw) continue
    const no = (why: string) => ({ ok: false as const, error: `line ${line + 1 + i}: ${why}` })
    const m = /^([A-Za-z_-]+)\s*:\s*(.*)$/.exec(raw)
    if (!m) return no('the page block takes lines like "caption: What this page shows"')
    const [, key, said] = m
    if (!KEYS.includes(key)) return no(`the page block has an unknown key: ${key}`)
    if (Object.hasOwn(got, key)) return no(`the page block says ${key}: twice`)
    const bad = key === 'url' ? badAddress(said)
      : key === 'live' && said !== 'yes' && said !== 'no' ? 'live: takes yes or no'
      : key === 'saved' && said !== 'only' ? 'write saved: only, or leave the line out'
      : key === 'picture' && !isPicture(said) ? 'picture: takes the address of a picture'
      : key === 'taken' && !isDay(said) ? 'taken: takes a day, like YYYY-MM-DD'
      : null
    if (bad) return no(bad)
    got[key] = said
  }
  const pictureOnly = got.saved === 'only'
  if (!got.caption) return { ok: false, error: `line ${line}: a page block needs a caption` }
  // The publisher says `live: no` where it took the address out, so this is somebody who forgot it.
  if (!got.url && !pictureOnly && got.live !== 'no') return { ok: false, error: `line ${line}: a page block needs a url` }
  const url = pictureOnly ? null : got.url ?? null
  const isOurs = !!url && !!ownHost && hostOf(new URL(url).hostname) === hostOf(ownHost)
  return { ok: true, block: { url, caption: got.caption, live: got.live === 'yes' && !!url && !isOurs, picture: got.picture ?? null, taken: got.taken ?? null } }
}

// The bar stays in sight while the page under it is read, and the page is never taller than what is left
// of an open claim (`cqh`; outside a deck that is the screen). A page with no ground of its own is drawn on
// white, as in a tab.
const BOX = '[data-web-page]'
export const WEB_PAGE_CSS: string =
  `${BOX}{margin:1.5rem 0;border:1px solid var(--a-line);border-radius:14px;overflow:hidden;overflow:clip;background:var(--a-ground);color:var(--a-ink);font-size:15px;line-height:1.4}` +
  `${BOX}>[data-web-words]{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:8px 8px 8px 14px}` +
  `${BOX}>[data-web-words]>div{padding:4px 0}` +
  `${BOX}>[data-web-words]:has(+[data-web-bar]){padding-bottom:0}` +
  `${BOX} [data-web-words] b{display:block;font-weight:600;overflow-wrap:anywhere}` +
  `${BOX} [data-web-words] span{display:block;font-size:14px;overflow-wrap:anywhere;color:color-mix(in srgb,var(--a-ink) 70%,var(--a-ground))}` +
  `${BOX}>[data-web-bar]{position:sticky;top:0;z-index:1;display:flex;gap:10px;align-items:center;justify-content:space-between;padding:0 8px 8px 14px;background:var(--a-ground)}` +
  `${BOX} button{min-width:44px;min-height:44px;margin:0;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;text-decoration:underline;text-underline-offset:3px;cursor:pointer}` +
  `${BOX}>div a{flex:none;display:inline-flex;align-items:center;min-height:44px;padding:0 13px;border-radius:9px;background:var(--a-ink);color:var(--a-ground);font-weight:600;text-decoration:none}` +
  `${BOX} :is(button,a,figure):focus-visible{outline:3px solid var(--a-accent);outline-offset:-3px}` +
  `${BOX}>iframe{display:block;width:100%;height:max(200px,min(72vh,680px,100cqh - 62px));border:0;background:#fff;color-scheme:light}` +
  `${BOX}>figure{margin:0;height:max(200px,min(62vh,560px,100cqh - 62px));overflow:auto;overscroll-behavior:contain;background:#fff}` +
  // Twice more than it needs, to stand over a deck's own rule for the pictures of a claim.
  `${BOX}${BOX}${BOX}>figure img{display:block;width:100%;height:auto;max-width:none;margin:0;border:0;border-radius:0}` +
  `@media print{${BOX}{overflow:visible}${BOX}>figure{height:auto;overflow:visible}${BOX}>div :is(a,button){display:none}}`
