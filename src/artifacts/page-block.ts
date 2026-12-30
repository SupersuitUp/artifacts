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
  /** Whole, as `new URL` writes it. Null when the reader gets only the picture. */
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
  // `new URL` reads a host in `https:x` and in `https:\\x`. A browser on an https page reads a page of its own.
  const u = /^https:\/\/[^/\\]/i.test(value) && !value.includes('\\') && URL.canParse(value) ? new URL(value) : null
  if (!u) return 'url: takes a whole address that starts with https://'
  if (u.username || u.password) return 'the address holds a sign-in, which every reader would get'
  if (u.searchParams.has('r')) return "the address is one person's own link (r=), which would open as theirs for every reader"
  return null
}
/** An address of a picture: on the web, on this host, or the name of a private file. */
const isPicture = (value: string) => /^\S+$/.test(value) && (!/^[^/?#]*:/.test(value) || /^(?:https:\/\/|private:)/i.test(value))
const isDay = (value: string) => {
  const day = /^\d{4}-\d\d-\d\d$/.test(value) ? new Date(`${value}T00:00:00Z`) : null
  return !!day && !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value)
}
const hostOf = (host: string) => host.toLowerCase().replace(/\.$/, '')
/** Whether a host is on the web, and not on the reader's own computer or network. As `new URL` writes it. */
function isOnTheWeb(host: string): boolean {
  if (host.startsWith('[')) return /^\[[23][0-9a-f]{3}:/.test(host)
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host)
  if (!v4) return host.includes('.') && !/\.(?:localhost|local|internal|intranet|lan|home|corp|private|home\.arpa)$/.test(host)
  const [a, b] = [Number(v4[1]), Number(v4[2])]
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168))
}

/** Parses a page fence's body. `line` is the line the fence opens on in the file, so every error names
 *  the line the author sees in their editor. A page of `ownHost`, the hub's own, is never live: in a frame
 *  it would be the same site as the page around it, with power over it. Nor is one of the reader's own network. */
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
  const at = pictureOnly || !got.url ? null : new URL(got.url)
  const host = at && hostOf(at.hostname)
  const mayBeLive = !!host && isOnTheWeb(host) && !(ownHost && host === hostOf(ownHost))
  return { ok: true, block: { url: at?.href ?? null, caption: got.caption, live: got.live === 'yes' && mayBeLive, picture: got.picture ?? null, taken: got.taken ?? null } }
}

// The head stays in sight while the page under it is read, and the page is never taller than what is left
// of an open claim (`cqh`; outside a deck that is the screen). A page with no ground of its own is drawn on
// white, as in a tab. In a narrow place the head is one row of 48px, and its controls say less
// (`data-short`). Narrow is the screen's width, or the claim's own: beside a slide that is half a tablet. The
// page then takes the space under a claim's last line too. Where even that leaves the caption no room
// (`TINY`), it has a row of its own.
const BOX = '[data-web-page]'
const HEAD = `${BOX}>[data-web-head]`
const CONTROL = `${HEAD}>:is(a,button)`
const SHORT =
  `${HEAD}{gap:6px;padding:2px 4px 2px 8px;line-height:1.25}${HEAD} b{display:block;white-space:nowrap;text-overflow:ellipsis}${HEAD} span{font-size:13px}${HEAD}>a{padding:0 11px}` +
  `${HEAD} i{font-size:0}${HEAD} i::after{content:attr(data-short);content:attr(data-short)/"";font-size:13px}${CONTROL}[data-short]{font-size:0}${CONTROL}[data-short]::after{content:attr(data-short);font-size:14px;text-decoration:inherit}`
/** How high the page is, when this much of its place is the head's. */
const high = (head: number) => `${BOX}>iframe{height:max(200px,min(72vh,680px,100cqh - ${head}px))}${BOX}>figure{height:max(200px,min(62vh,560px,100cqh - ${head}px))}`
const TINY = `${HEAD}{flex-wrap:wrap}${HEAD}>div{flex:1 0 100%}${high(70)}`
export const WEB_PAGE_CSS: string =
  `${BOX}{margin:1.5rem 0;border:1px solid var(--a-line);border-radius:14px;overflow:hidden;overflow:clip;background:var(--a-ground);color:var(--a-ink);font-size:15px;line-height:1.35}` +
  `${HEAD}{position:sticky;top:0;z-index:1;display:flex;gap:14px;align-items:center;padding:8px 8px 8px 14px;background:var(--a-ground)}` +
  `${HEAD}>div{flex:1;min-width:0}` +
  `${HEAD} b{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-weight:600;overflow-wrap:anywhere}` +
  `${HEAD} span{display:block;overflow:hidden;font-size:14px;text-overflow:ellipsis;white-space:nowrap;color:color-mix(in srgb,var(--a-ink) 70%,var(--a-ground))}` +
  `${HEAD} i{font-style:normal}` +
  `${CONTROL}{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;margin:0;border:0;font:inherit;white-space:nowrap;cursor:pointer}` +
  `${HEAD}>button{padding:0;background:none;color:inherit;text-decoration:underline;text-underline-offset:3px}` +
  `${HEAD}>a{padding:0 13px;border-radius:9px;background:var(--a-ink);color:var(--a-ground);font-weight:600;text-decoration:none}` +
  `${BOX} :is(button,a,figure):focus-visible{outline:3px solid var(--a-accent);outline-offset:-3px}` +
  `${BOX}>p{margin:0;padding:4px 14px 12px}` +
  `${BOX}>iframe{display:block;width:100%;height:max(200px,min(72vh,680px,100cqh - 62px));border:0;background:#fff;color-scheme:light}` +
  `${BOX}>figure{margin:0;height:max(200px,min(62vh,560px,100cqh - 62px));overflow:auto;background:#fff}` +
  `[data-deck] ${BOX}>figure{overscroll-behavior:contain}` +
  // Twice more than it needs, to stand over a deck's own rule for the pictures of a claim.
  `${BOX}${BOX}${BOX}>figure img{display:block;width:100%;height:auto;max-width:none;margin:0;border:0;border-radius:0}` +
  `@container (max-width:480px){${SHORT}${high(22)}}@media (max-width:480px){${SHORT}${high(22)}}` +
  `@container (max-width:270px){${TINY}}@media (max-width:300px){${TINY}}` +
  `@media print{${BOX}{overflow:visible}${BOX}>figure{height:auto;overflow:visible}${CONTROL}{display:none}}`
