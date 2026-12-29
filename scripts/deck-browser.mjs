// Looks at a deck in real browsers, for what no test of its text can see: where things land.
//
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core npm run test:deck
//   ... npm run test:deck -- --browser webkit --out /tmp/deck --css /tmp/tailwind.css
//
// It draws scripts/fixtures/deck.md with this package's own source, as a host does, starts the same tree in
// the browser (scripts/fixtures/deck-app.tsx), and opens it in the Chromium and WebKit that
// playwright-core has downloaded. It walks every slide and opens and closes every claim. playwright-core is never a dependency of this
// package, so say where one is. `--out` writes a picture of every slide; `--css` adds a host's
// stylesheet and fonts to it. `--web` looks only at the web page behind a claim, `--notes` only at the presenter's notes, `--visit` only at what a reader's own link reports, and `--ask` only at asking a question. On a busy computer the whole takes long: `--walk 320,390` takes every slide and claim at those widths and nothing else, and `--rest` all but that and the hub.
// `--hub` is the deck on a hub that is really served (deck-hub.mjs): a Next app is built from this package and started, and
// people visit it. It needs `openssl` for a certificate, installs nothing, calls nobody outside this computer, and stops all it started. `--serve <port>` only serves the pages, for a phone or a simulator. Exits 1 naming each failure, 2 when it cannot run.
//
// The web page behind a claim is of another site, `framed.test`, which this script answers for. With `--serve` nobody does, so
// the claim holds https://example.com there.
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { build, createServer } from 'vite'
import { startHub } from './deck-hub.mjs'
import { walkHub } from './deck-hub-walk.mjs'

const root = resolve(import.meta.dirname, '..')
const stop = (msg) => { console.error(`deck-browser: ${msg}`); process.exit(2) }
const { values: opts } = parseArgs({ options: { browser: { type: 'string', default: 'chromium,webkit' }, serve: { type: 'string' }, fits: { type: 'boolean' }, web: { type: 'boolean' }, notes: { type: 'boolean' }, visit: { type: 'boolean' }, ask: { type: 'boolean' }, walk: { type: 'string' }, rest: { type: 'boolean' }, hub: { type: 'boolean' }, out: { type: 'string' }, css: { type: 'string', multiple: true, default: [] } } })
const where = process.env.PLAYWRIGHT_CORE
if (!where || !existsSync(join(where, 'package.json'))) stop('set PLAYWRIGHT_CORE to an installed playwright-core folder')
const playwright = createRequire(import.meta.url)(resolve(where))
if (opts.out) mkdirSync(opts.out, { recursive: true })

// What a host's Tailwind writes for the classes these checks are about, and its reset.
const HOST_CSS = `*,::before,::after{box-sizing:border-box;border:0 solid}body,h1,h2,h3,h4,p,blockquote{margin:0}ul,ol{margin:0;padding:0;list-style:none}img,video{display:block;max-width:100%;height:auto}button,input,textarea{font:inherit}a{color:inherit}
.m-0{margin:0}.p-0{padding:0}.px-4{padding-inline:1rem}.py-3{padding-block:.75rem}.my-6{margin-block:1.5rem}.list-none{list-style:none}.list-disc{list-style:disc}.pl-6{padding-left:1.5rem}.text-\\[11px\\]{font-size:11px;line-height:1.5}.text-sm{font-size:14px}.block{display:block}.grid{display:grid}.flex{display:flex}.flex-col{flex-direction:column}.items-start{align-items:flex-start}.w-full{width:100%}.min-w-0{min-width:0}.flex-1{flex:1}.shrink-0{flex-shrink:0}.h-11{height:2.75rem}.w-11{width:2.75rem}.border{border-width:1px}.rounded-lg{border-radius:8px}`

// ---- somebody else's page ----
// It tries all that a page in a frame could do to the deck, then says in its own title that it has.
const THEIRS = (name) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${name}</title><style>body{margin:0;font:18px/1.5 Georgia,serif;color:#10231c;background:#f3faf6}header{padding:28px 22px;background:#0d5c46;color:#fff;font-size:30px}p,a{display:block;margin:0;padding:16px 22px;border-bottom:1px solid #0d5c4633}</style></head><body><header>${name}</header><a href="/second">The second page</a>${Array.from({ length: 30 }, (_, i) => `<p>Week ${i + 1}: ${40 + i * 3} calls answered</p>`).join('')}
<script>
  const tried = []
  const attempt = (what, run) => { try { tried.push(what + ' ' + String(run())) } catch (e) { tried.push(what + ' refused') } }
  attempt('address', () => { top.location = 'https://example.com/taken'; return 'set' })
  if (location.pathname === '/numbers') attempt('window', () => window.open('/popup'))
  attempt('reads', () => top.location.href)
  for (const height of [20, 4000]) parent.postMessage({ type: 'embed:fit', height }, '*')
  document.documentElement.dataset.tried = tried.join(', ')
  document.documentElement.dataset.told = document.referrer
</script></body></html>`
/** It takes the keys as it loads, and again and again after that. */
const GRABS = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>A page that wants the keys</title></head><body style="margin:0;font:18px/1.5 Georgia,serif"><input aria-label="Your name" style="display:block;margin:20px;font-size:18px">
<script>
  let n = 0, mine = false
  addEventListener('focus', () => { mine = true })
  addEventListener('blur', () => { mine = false })
  const take = () => { if (mine) return; n++; document.documentElement.dataset.tried = n; window.focus(); document.querySelector('input').focus() }
  take(); setTimeout(take, 200); setInterval(take, 400)
</script></body></html>`
// The deck shows no page of this computer live, so that page has a name of its own, which only these browsers know.
const THEIR_SITE = 'https://framed.test'
const asked = []
const theirs = (path) => {
  asked.push(path)
  const title = { '/numbers': "Dana's numbers", '/second': 'The second page' }[path]
  return { contentType: 'text/html', status: 200, body: title ? THEIRS(title) : path === '/grabs' ? GRABS : 'A window nobody asked for' }
}

/** One part was asked for, so the rest is left out. */
const ONE_PART = opts.web || opts.notes || opts.visit || opts.ask || opts.walk || opts.hub

// ---- the pages ----
const settings = { root, configFile: false, logLevel: 'error', esbuild: { jsx: 'automatic' } }
// The brand pack says where its font files are on a server; in the browser nothing reads that.
const noPath = { name: 'no-path', enforce: 'pre', resolveId: (id) => (/^(node:)?path$/.test(id) ? '\0path' : null), load: (id) => (id === '\0path' ? 'export const join = (...parts) => parts.join("/")' : null) }
// As a host builds it: the page's own script, and the player in a file of its own.
const BUILT = (await build({ ...settings, define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}', 'process.cwd': 'String' }, plugins: [noPath], build: { write: false, lib: { entry: join(root, 'scripts/fixtures/deck-app.tsx'), formats: ['es'], fileName: () => 'app.js' } } }))[0].output
const APP = Object.fromEntries(BUILT.map((o) => [o.isEntry ? 'app.js' : o.fileName, o.code]))
const PLAYER = Object.keys(APP).filter((f) => f.startsWith('deck-player'))
if (PLAYER.length !== 1 || APP['app.js'].includes('DeckNavigator')) stop(`the player should be one file of its own, and the build has: ${Object.keys(APP).join(', ')}`)
const holdsNotes = Object.keys(APP).filter((f) => APP[f].includes('data-notes-say'))
if (holdsNotes.length !== 1 || !holdsNotes[0].startsWith('deck-notes')) stop(`the presenter's notes should be in one file of their own, and they are in: ${holdsNotes.join(', ')}`)
const VISIT = Object.keys(APP).filter((f) => f.startsWith('deck-visit'))
if (VISIT.length !== 1) stop(`the clock of a visit should be one file of its own, and the build has: ${Object.keys(APP).join(', ')}`)
const vite = await createServer({ ...settings, appType: 'custom', server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
const { draw } = await vite.ssrLoadModule('/scripts/fixtures/deck-app.tsx')
const markdown = readFileSync(join(root, 'scripts/fixtures/deck.md'), 'utf8').replaceAll(`${THEIR_SITE}/numbers`, opts.serve ? 'https://example.com/' : `${THEIR_SITE}/numbers`)
const captions = { 'film.vtt': readFileSync(join(root, 'scripts/fixtures/film.vtt'), 'utf8') }
const css = opts.css.length ? opts.css.map((f) => readFileSync(f, 'utf8')).join('\n') : HOST_CSS
const LONG = 'A title that is so long that it climbs all the way up a phone, over the brightest part of the picture behind it, and still has to be read by everyone in the room'

function deck({ mode, player, title = 'What is it, and how can you benefit?', cover, md = markdown, notes, reader, asks }) {
  const given = { mode, player, title, cover, md, captions, notes, reader, asks }
  const start = player ? `<script type="application/json" id="given">${JSON.stringify(given).replaceAll('<', '\\u003c')}</script><script type="module" src="app.js"></script>` : ''
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="app">${draw(given)}</div>${start}</body></html>`
}
const PAGES = {}
for (const mode of ['light', 'dark']) for (const player of [true, false]) PAGES[`${mode}-${player ? 'on' : 'off'}`] = deck({ mode, player, cover: 'room.svg' })
// The two longest things the box can say of who reads a question.
PAGES['named-on'] = deck({ mode: 'light', player: true, asks: { known: false, requireName: true, everyoneSees: true } })
PAGES['signs-on'] = deck({ mode: 'light', player: true, asks: { who: { name: '', is: 'unsigned' }, comments: 'signed-in', known: false, canSend: false, everyoneSees: true, signIn: 'https://accounts.example.com/sign-in' } })
PAGES['reader-on'] = deck({ mode: 'light', player: true, reader: true })
for (const player of [true, false]) PAGES[`white-${player ? 'on' : 'off'}`] = deck({ mode: 'light', player, title: LONG, cover: 'white.svg', md: 'Words of its own.\n\n## Next one\n' })
// A deck with a presenter: what they say is in the comments.
const TALK = `<!-- Hello. Let them read the title first.

Then ask who has used one. -->

## What an [AI that knows you][^knows] does, and who [says yes][^yes] {#what}

<!-- Say that most tools forget you. This one keeps what you tell it, on your own computer. -->

## You can stop at any time {#stop}

[^knows]:
    <!-- Only when somebody asks: show the list of calls. -->
    It learns from your calls.
[^yes]: Nothing goes out before you say so.
`
for (const mode of ['light', 'dark']) {
  PAGES[`talk-${mode}-on`] = deck({ mode, player: true, md: TALK })
  PAGES[`notes-${mode}`] = deck({ mode, player: true, md: TALK, notes: true })
}
const svg = (fill) => `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="1600" height="1000" fill="${fill}"/></svg>`
// The picture of that page, tall as such a picture is.
const NUMBERS = `<svg xmlns="http://www.w3.org/2000/svg" width="780" height="3400" font-family="Georgia,serif" font-size="36"><rect width="780" height="3400" fill="#f3faf6"/><rect width="780" height="150" fill="#0d5c46"/><text x="44" y="94" font-size="56" fill="#fff">Dana's numbers</text>${Array.from({ length: 30 }, (_, i) => `<text x="44" y="${230 + i * 104}" fill="#10231c">Week ${i + 1}: ${40 + i * 3} calls answered</text>`).join('')}</svg>`
const PICTURES = { 'white.svg': svg('#fff'), 'room.svg': svg('#8a7a66'), 'numbers.svg': NUMBERS }
await vite.close()
// Safari plays only what it can ask for in parts, as a host's store gives it.
const FILM = readFileSync(join(root, 'scripts/fixtures/film.mp4'))
const filmPart = (range = '') => {
  const m = /bytes=(\d+)-(\d*)/.exec(range)
  if (!m) return { status: 200, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes' }, body: FILM }
  const from = Number(m[1]), to = Math.min(m[2] ? Number(m[2]) : Infinity, FILM.length - 1)
  return { status: 206, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${FILM.length}` }, body: FILM.subarray(from, to + 1) }
}
const FILMS = ['film.mp4', 'film-new.mp4']

if (opts.serve) {
  const { createServer: listen } = await import('node:http')
  listen((req, res) => {
    const file = new URL(req.url, 'http://x').pathname.slice(1)
    if (FILMS.includes(file)) { const f = filmPart(req.headers.range); return res.writeHead(f.status, f.headers).end(f.body) }
    const found = APP[file] ? ['text/javascript', APP[file]] : PAGES[file] ? ['text/html', PAGES[file]] : PICTURES[file] ? ['image/svg+xml', PICTURES[file]] : null
    res.writeHead(found ? 200 : 404, { 'content-type': found?.[0] ?? 'text/plain' }).end(found?.[1])
  }).listen(Number(opts.serve), '127.0.0.1', () => console.log(`http://127.0.0.1:${opts.serve}/light-on`))
  await new Promise(() => {})
}

// ---- in the page ----
const SHOW = async (id) => {
  if (document.querySelector('section.s.on')?.id !== id) location.hash = id
  while (document.querySelector('section.s.on')?.id !== id) await new Promise(requestAnimationFrame)
}

/** What on this slide runs past its edge, and what takes focus but cannot be seen or tapped. */
const FAULTS = (id) => {
  const s = document.getElementById(id)
  const out = []
  if (document.documentElement.scrollWidth > innerWidth) out.push(`the page is ${document.documentElement.scrollWidth} wide`)
  if (s.scrollWidth > s.clientWidth + 1) out.push(`the slide is ${s.scrollWidth} wide in ${s.clientWidth}`)
  for (const el of s.querySelectorAll('.in *')) {
    const r = el.getBoundingClientRect()
    if (r.width && r.right > innerWidth + 1 && !el.closest('div:has(>table)')) { out.push(`<${el.tagName.toLowerCase()}> ends at ${Math.round(r.right)}`); break }
  }
  for (const el of s.querySelectorAll('a[href],button:not(:disabled),input,textarea,summary,audio[controls],video[controls],[tabindex]:not([tabindex="-1"])')) {
    el.scrollIntoView({ block: 'center', inline: 'center' })
    const said = `${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').slice(0, 24)}"`
    const box = [...el.getClientRects()].find((r) => r.width > 3 && r.height > 3)
    if (!box) { out.push(`${said} has no size`); continue }
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    if (!el.contains(hit) && !el.closest('label')?.contains(hit)) out.push(`${said} is under ${hit ? `<${hit.tagName.toLowerCase()} class="${hit.className}">` : 'nothing'}`)
  }
  return out
}

/** The text on a slide: where each line is, and its color. The caller hides it to see what is behind. */
const LINES = (sel) => [...document.querySelectorAll(sel)].filter((el) => el.textContent.trim()).flatMap((el) => {
  const range = document.createRange()
  range.selectNodeContents(el)
  const color = getComputedStyle(el).color
  // Where a slide scrolls, only the lines now in sight.
  const box = getComputedStyle(el.closest('.s')).overflowY === 'auto' ? el.closest('.s').getBoundingClientRect() : { top: -Infinity, bottom: Infinity }
  return [...range.getClientRects()].filter((r) => r.top >= box.top && r.bottom <= box.bottom).map((r) => ({ x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height, color, text: el.textContent.slice(0, 20), large: parseFloat(getComputedStyle(el).fontSize) >= 24 }))
})
const WORST = async ({ png, lines }) => {
  const img = new Image()
  img.src = `data:image/png;base64,${png}`
  await img.decode()
  const c = document.createElement('canvas')
  c.width = img.width; c.height = img.height
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0)
  const rgb = (color) => { const p = document.createElement('canvas').getContext('2d'); p.fillStyle = color; p.fillRect(0, 0, 1, 1); return p.getImageData(0, 0, 1, 1).data }
  const light = (d) => { const [r, gr, b] = [d[0], d[1], d[2]].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * gr + 0.0722 * b }
  return lines.map((l) => {
    const ink = light(rgb(l.color))
    let worst = 21
    for (let i = 1; i < 12; i++) for (let j = 1; j < 6; j++) {
      const x = l.x + (l.w * i) / 12, y = l.y + (l.h * j) / 6
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue
      const back = light(g.getImageData(x, y, 1, 1).data)
      worst = Math.min(worst, (Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05))
    }
    return { ...l, worst }
  })
}
const contrastOnWhite = `(color) => { const p = document.createElement('canvas').getContext('2d'); p.fillStyle = color; p.fillRect(0, 0, 1, 1); const [r, g, b] = [...p.getImageData(0, 0, 1, 1).data].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) }`

/** What is wrong with the deck as it stands: something wider or taller than the screen, a control too
 *  small for a thumb or under something else. `sel` holds the controls to look at. */
const STANDING = (sel) => {
  const out = []
  const doc = document.documentElement
  if (doc.scrollWidth > innerWidth) out.push(`the page is ${doc.scrollWidth} wide`)
  if (doc.scrollHeight !== doc.clientHeight) out.push(`the page is ${doc.scrollHeight} high in ${doc.clientHeight}`)
  for (const el of document.querySelectorAll('[data-claim-page][data-open] [data-claim-body], [data-deck-list]')) if (el.scrollWidth > el.clientWidth + 1) out.push(`the open page is ${el.scrollWidth} wide in ${el.clientWidth}`)
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect()
    if (!r.width && !r.height) continue
    const said = `"${(el.getAttribute('aria-label') ?? el.textContent).slice(0, 24)}"`
    if (r.width < 43.9 || r.height < 43.9) out.push(`${said} is ${Math.round(r.width)} by ${Math.round(r.height)}`)
    if (r.left < -1 || r.right > innerWidth + 1) out.push(`${said} runs off the side`)
    if (el.closest('[data-deck-list]')) continue
    if (r.bottom > innerHeight + 1) out.push(`${said} runs off the bottom`)
    if (!el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) out.push(`${said} is under something`)
  }
  return out
}
const STATE = () => ({
  slide: document.querySelector('section.s.on').id,
  open: [...document.querySelectorAll('[data-claim-page][data-open]')].map((p) => p.dataset.claimPage).join(),
  top: document.querySelector('section.s.on').scrollTop,
  hash: location.hash,
  // What a phone would draw around it. Safari does, after a tap too, when a script moved the focus.
  ring: (({ outlineStyle, outlineWidth }) => outlineStyle !== 'none' && outlineWidth !== '0px')(getComputedStyle(document.activeElement)),
  focus: document.activeElement.getAttribute('href') ?? (document.activeElement.hasAttribute('data-claim-close') ? 'the X' : document.activeElement.tagName),
})
const SWIPE_DOWN = () => {
  const head = document.querySelector('[data-open] [data-claim-head]')
  for (const [type, y] of [['touchstart', 100], ['touchmove', 180], ['touchend', 180]]) {
    const at = [{ clientX: 100, clientY: y }]
    head.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches: type === 'touchend' ? [] : at, changedTouches: at }))
  }
}
const SIZES = [[320, 568], [375, 667], [390, 844], [430, 932], [844, 390], [768, 1024], [1280, 800], [1920, 1080]]

/** Keeps what broke. WebKit writes down each time that a rule between two sites held: as it stops the page in a
 *  frame, and as the deck asks whether the page in there is one of its own (web-page.tsx). That is no fault. */
const HELD = /'allow-top-navigation(?:-by-user-activation)?' flag is not set|from accessing a (?:cross-origin )?frame/
const hears = (errors) => (e) => { if (!HELD.test(e.message)) errors.push(e.message) }
/** Windows are blocked as people have it, which the smaller headless shell cannot do. */
const CHROMIUM = { channel: 'chromium', ignoreDefaultArgs: ['--disable-popup-blocking'] }
/** Where a web page behind a claim is looked at. */
const FRAMED = [320, 390, 844, 1280]

// ---- the checks ----
const failed = []
let done = 0
const check = (name, faults) => { done++; if (faults.length) failed.push(`${name}: ${faults.join('; ')}`) }

if (opts.hub || (!ONE_PART && !opts.rest)) {
  const hub = await startHub(css).catch((e) => stop(e.message))
  try {
    await Promise.all(opts.browser.split(',').map(async (name) => {
      const browser = await playwright[name].launch({ ...(name === 'chromium' ? CHROMIUM : {}), proxy: hub.proxy }).catch((e) => stop(`${name} does not start: ${e.message.split('\n')[0]}`))
      const picture = async (tab, label, fullPage = false) => { if (opts.out) await tab.screenshot({ path: join(opts.out, `${name}-hub-${label}.png`), fullPage }) }
      await walkHub({ hub, browser, name, check, picture, hears, swipeDown: SWIPE_DOWN, note: (said) => console.log(`note: ${said}`) }).catch((e) => check(`${name}, a served hub, the walk ends`, [e.message.split('\n').slice(0, 3).join(' ')]))
      await browser.close()
    }))
    check('the served hub calls nobody outside', [...new Set(hub.refusedByHub())])
    // What a browser asks its own maker is no part of any page. It was refused too.
    const own = [...new Set(hub.refused.map((h) => (h.startsWith('http') ? new URL(h).host : h)))].sort()
    console.log(`note: refused to the browsers themselves: ${own.join(', ') || 'nothing'}`)
  } finally { hub.stop() }
}

for (const name of opts.hub ? [] : opts.browser.split(',')) {
  const browser = await playwright[name].launch(name === 'chromium' ? CHROMIUM : {}).catch((e) => stop(`${name} does not start: ${e.message.split('\n')[0]}`))
  // As people have it: a window opens after a tap, and not before.
  const open = async (page, width, height, media = 'screen', reducedMotion = 'reduce', { before, player } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion })
    await ctx.route(`${THEIR_SITE}/**`, (r) => r.fulfill(theirs(new URL(r.request().url()).pathname)))
    // Not the captions' `blob:` address: WebKit hands that over too, and it has no server.
    await ctx.route('http://deck.test/**', async (r) => {
      const file = new URL(r.request().url()).pathname.slice(1)
      if (PLAYER.includes(file) && player && await player() === false) return r.abort()
      if (APP[file]) return r.fulfill({ contentType: 'text/javascript', body: APP[file] })
      if (FILMS.includes(file)) return r.fulfill(filmPart(r.request().headers().range))
      if (PAGES[file]) return r.fulfill({ contentType: 'text/html', body: PAGES[file] })
      if (PICTURES[file]) return r.fulfill({ contentType: 'image/svg+xml', body: PICTURES[file] })
      return r.fulfill({ status: 404, body: '' })
    })
    const tab = await ctx.newPage()
    await tab.emulateMedia({ media, reducedMotion })
    if (before) await tab.goto(`http://deck.test/${before}`)
    // WebKit can count a player that is held back as part of the page, and `load` would wait for it for ever.
    await tab.goto(`http://deck.test/${page}`, { waitUntil: player ? 'domcontentloaded' : 'load' })
    if (page.includes('-on') && !player) await tab.waitForFunction(() => window.__deckFit)
    return tab
  }
  const picture = async (tab, label, fullPage = false) => { if (opts.out) await tab.screenshot({ path: join(opts.out, `${name}-${label}.png`), fullPage }) }

  const asking = async (w, height) => {
    const at = (what) => `${name} ${w}x${height}, a question, ${what}`
    const same = (what, got, want) => (JSON.stringify(got) === JSON.stringify(want) ? [] : [`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`])
    const errors = [], rows = []
    let online = false
    const tab = await open('light-off', w, height)
    tab.on('pageerror', hears(errors))
    await tab.context().route('**/api/artifacts/abcd2345/state', (r) => {
      if (!online) return r.abort()
      if (r.request().method() === 'POST') rows.push({ id: `row${rows.length}`, at: '2026-12-29T10:00:00.000Z', value: r.request().postDataJSON().value })
      return r.fulfill({ json: { slots: { comments: { mine: rows } } } })
    })
    // A window whose part in sight can be made smaller, as a phone's keyboard does.
    await tab.addInitScript(() => {
      const seen = Object.assign(new EventTarget(), { scale: 1, offsetTop: 0, height: innerHeight })
      Object.defineProperty(window, 'visualViewport', { value: seen })
      window.__keyboard = (left, top = 0) => { Object.assign(seen, { height: left, offsetTop: top }); seen.dispatchEvent(new Event('resize')) }
    })
    // As the box closes, the player takes its step out of the browser's history, which stops a page that is asked for in
    // the same moment.
    const go = async (page) => { await tab.waitForTimeout(500); await tab.goto('about:blank'); await tab.goto(`http://deck.test/${page}`); await tab.waitForFunction(() => window.__deckFit) }
    const BOX = '[data-deck-question]'
    const words = () => tab.inputValue(`${BOX} textarea`)
    const said = () => tab.textContent(`${BOX} [role=status]`)
    const controls = `${BOX} :is(button, textarea, input)`
    const kept = () => tab.evaluate(() => JSON.parse(localStorage.getItem('artifact_questions:abcd2345') ?? '[]'))
    /** What of the box is not in the part in sight, between `top` and `top + room`. */
    const inSight = ([sel, top, room]) => [`${sel} header`, `${sel} textarea`, `${sel} [type=submit]`].flatMap((x) => {
      const r = document.querySelector(x).getBoundingClientRect()
      const cut = document.querySelector(`${sel} [data-ask-words]`).getBoundingClientRect()
      const from = x.endsWith('textarea') ? Math.max(r.top, cut.top) : r.top, to = x.endsWith('textarea') ? Math.min(r.bottom, cut.bottom) : r.bottom
      return from < top - 1 || to > top + room + 1 || to - from < 40 ? [`${x} is in sight from ${Math.round(from)} to ${Math.round(to)}, of ${top} to ${top + room}`] : []
    }).concat([...document.querySelectorAll(`${sel} :is([data-ask-who], [data-ask-short])`)].some((p) => {
      const r = p.getBoundingClientRect(), cut = (p.closest('[data-ask-words]') ?? p.closest('form')).getBoundingClientRect()
      return r.height > 0 && r.top >= Math.max(top, cut.top) - 1 && r.bottom <= Math.min(top + room, cut.bottom) + 1
    }) ? [] : ['who reads it is not in sight'])

    await go('light-on#words')
    const before = await tab.evaluate(STATE)
    await tab.click('[data-deck-ask]')
    check(at('the box stands right'), [...await tab.evaluate(STANDING, controls), ...await tab.evaluate(inSight, [BOX, 0, height]),
      ...await tab.evaluate((sel) => { const t = document.querySelector(`${sel} textarea`); return [...(document.activeElement === t ? [] : ['the field has no focus']), ...(parseFloat(getComputedStyle(t).fontSize) >= 17 ? [] : ['the field is under 17 px'])] }, BOX)])
    await tab.keyboard.type('Does it 1 b n ? ')
    for (const k of ['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp', 'Home', 'End']) await tab.keyboard.press(k)
    await tab.waitForTimeout(700)
    check(at('its keys stay in it'), [...same('words', await words(), 'Does it 1 b n ? '), ...same('slide', (await tab.evaluate(STATE)).hash, '#words')])
    // A phone's keyboard: the box and its button stay over it, and the deck does not move.
    if (w < 600) {
      const deckAt = () => tab.evaluate(() => JSON.stringify([scrollX, scrollY, document.querySelector('section.s.on').scrollTop, document.querySelector('section.s.on').getBoundingClientRect(), document.querySelector('section.s.on h2').getBoundingClientRect()]))
      const was = await deckAt()
      for (const [top, room] of [[0, Math.round(height * 0.47)], [0, height === 568 ? 230 : 300], [30, 300]]) {
        await tab.evaluate(([l, t]) => window.__keyboard(l, t), [room, top])
        check(at(`the keyboard leaves ${room} from ${top}`), [...await tab.evaluate(inSight, [BOX, top, room]), ...same('the deck', await deckAt(), was)])
        await picture(tab, `${w}-keyboard-${room}-${top}`)
      }
      await tab.evaluate((h) => window.__keyboard(h), height)
    }
    await tab.keyboard.press('Escape')
    const after = await tab.evaluate(STATE)
    check(at('Escape closes it only'), [...same('box', await tab.isVisible(BOX), false), ...same('slide', [after.hash, after.top], [before.hash, before.top])])

    // A phone's back button, on a slide and over an open claim.
    const goBack = async () => { await tab.evaluate(() => history.back()); await tab.waitForTimeout(300) }
    await tab.click('[data-deck-ask]')
    await goBack()
    const backed = await tab.evaluate(STATE)
    check(at('the back button closes it only'), [...same('box', await tab.isVisible(BOX), false), ...same('slide', [backed.hash, backed.top], [before.hash, before.top])])
    await go('light-on#five')
    await tab.locator('#five a.artifact-claim[href$="/helps"]').first().click()
    await tab.click('[data-deck-ask]')
    await goBack()
    const claim = await tab.evaluate(STATE)
    await goBack()
    const closed = await tab.evaluate(STATE)
    check(at('the back button closes it, and then the claim'), [...same('first', [claim.open, claim.hash], ['helps', '#five/helps']), ...same('then', [closed.open, closed.hash], ['', '#five'])])
    await go('light-on#words')

    // Typed words stay, over a slide and a reload.
    await tab.click('#next')
    await tab.click('[data-deck-ask]')
    check(at('its words stay'), [...same('words', await words(), 'Does it 1 b n ? '), ...(/^Slide 2, /.test(await tab.textContent('[data-ask-about]')) ? [] : [await tab.textContent('[data-ask-about]')]), ...await tab.evaluate(STANDING, controls)])
    await picture(tab, `${w}-other-slide`)
    await tab.mouse.click(4, height - 4)
    if (w > 600) check(at('a click beside it closes it'), same('box', await tab.isVisible(BOX), false))
    await go('light-on#words')
    await tab.click('[data-deck-ask]')
    check(at('its words stay over a reload'), same('words', await words(), 'Does it 1 b n ? '))

    // Not online: kept, and said so.
    await tab.fill(`${BOX} textarea`, 'Does it work without the internet?')
    await tab.click(`${BOX} [type=submit]`)
    await tab.waitForFunction((sel) => /back online/.test(document.querySelector(`${sel} [role=status]`).textContent), BOX, { timeout: 5000 }).catch(() => {})
    check(at('waits with no network'), [...(/^Kept on this device\. It will be sent when you are back online\./.test(await said()) ? [] : [await said()]), ...same('kept', (await kept()).map((q) => [q.text, q.sent]), [['Does it work without the internet?', false]]), ...await tab.evaluate(STANDING, controls)])
    await picture(tab, `${w}-offline`)
    online = true
    await tab.click(`${BOX} [role=status] button`)
    await tab.waitForFunction((sel) => /^Sent to Dana/.test(document.querySelector(`${sel} [role=status]`).textContent), BOX, { timeout: 5000 }).catch(() => {})
    check(at('is sent once'), [...same('said', await said(), 'Sent to Dana.'), ...same('rows', rows.map((r) => [r.value.body, r.value.version, r.value.anchor.kind]), [['Does it work without the internet?', 8, 'text']])])

    // From a claim, and back to it.
    await go('light-on#five/helps')
    await tab.click('[data-deck-ask]')
    await tab.keyboard.type('Who does it help?')
    const about = await tab.textContent('[data-ask-about]')
    await tab.evaluate((sel) => { const b = document.querySelector(`${sel} [type=submit]`); b.click(); b.click() }, BOX)
    await tab.waitForFunction((sel) => /^Sent/.test(document.querySelector(`${sel} [role=status]`).textContent), BOX, { timeout: 5000 }).catch(() => {})
    await picture(tab, `${w}-sent`)
    await tab.keyboard.press('Escape')
    const back = await tab.evaluate(STATE)
    check(at('from a claim'), [...(about.startsWith('“') ? [] : [about]), ...same('open', [back.open, back.hash], ['helps', '#five/helps']), ...same('rows', rows.length, 2), ...same('place', (await kept()).at(-1).place, 'five/helps')])

    // The last slide has them all, oldest first.
    const last = await tab.evaluate(() => [...document.querySelectorAll('section.s')].at(-1).id)
    await go(`light-on#${last}`)
    const list = `#${last} [data-deck-asked]`
    await tab.waitForSelector(list)
    check(at('the last slide lists them'), [...same('list', await tab.$$eval(`${list} li p`, (all) => all.map((p) => p.textContent)), ['Does it work without the internet?', 'Who does it help?']), ...await tab.evaluate(FAULTS, last),
      ...await tab.evaluate((sel) => [...document.querySelectorAll(`${sel} button`)].flatMap((b) => { const r = b.getBoundingClientRect(); return r.width < 43.9 || r.height < 43.9 ? [`"${b.textContent}" is ${r.width} by ${r.height}`] : [] }), list)])
    // The clipboard is refused here, as it is on a page with no https: the text is there to select.
    await tab.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('refused')) } }) })
    await tab.click(`${list} [data-asked-copy]`)
    await tab.waitForSelector(`${list} textarea`)
    check(at('Copy, refused'), [...await tab.evaluate((sel) => { const t = document.querySelector(`${sel} textarea`); return document.activeElement === t && t.selectionStart === 0 && t.selectionEnd === t.value.length && t.value.includes('Who does it help?') ? [] : ['its text is not selected'] }, list), ...await tab.evaluate(FAULTS, last)])
    await tab.evaluate((sel) => document.querySelector(`${sel} textarea`).scrollIntoView({ block: 'center' }), list)
    await picture(tab, `${w}-copy-refused`)
    await tab.reload()
    await tab.waitForSelector(list)
    await tab.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t } } }) })
    await tab.click(`${list} [data-asked-copy]`)
    await tab.waitForFunction(() => window.__copied)
    check(at('Copy'), (await tab.evaluate(() => window.__copied)).split('\n\n').length === 2 ? [] : ['not both'])

    // It asks for a name where the page does, with room for it over a keyboard.
    await tab.evaluate(() => localStorage.clear())
    await go('named-on#words')
    await tab.click('[data-deck-ask]')
    await tab.keyboard.type('Who keeps it?')
    await tab.click(`${BOX} [type=submit]`)
    check(at('a name'), [...same('said', await said(), 'Add your first name first.'), ...await tab.evaluate(STANDING, controls)])
    if (w < 600) {
      await tab.evaluate((l) => window.__keyboard(l), height === 568 ? 230 : 300)
      await tab.focus(`${BOX} input`)
      check(at('a name over a keyboard'), await tab.evaluate((sel) => {
        const r = document.querySelector(`${sel} input`).getBoundingClientRect(), b = document.querySelector(`${sel} [type=submit]`).getBoundingClientRect(), cut = document.querySelector(`${sel} [data-ask-words]`).getBoundingClientRect()
        return Math.min(r.bottom, cut.bottom) - Math.max(r.top, cut.top) < 40 || b.bottom > visualViewport.height + 1 ? [`the field ends at ${r.bottom} in ${cut.bottom}, the button at ${b.bottom}`] : []
      }, BOX))
    }
    await picture(tab, `${w}-name`)
    for (const page of w < 600 ? ['named-on', 'signs-on'] : []) for (const words of ['', 'Who keeps it, and can Ben see what I wrote?']) {
      await tab.evaluate(() => localStorage.clear())
      await go(`${page}#words`)
      await tab.click('[data-deck-ask]')
      for (const room of [Math.round(height * 0.47), height === 568 ? 230 : 300]) {
        await tab.evaluate((l) => window.__keyboard(l), room)
        if (words) await tab.fill(`${BOX} textarea`, words)
        check(at(`${page}, the keyboard leaves ${room}, ${words ? 'typed' : 'empty'}`), [...await tab.evaluate(inSight, [BOX, 0, room]), ...await tab.evaluate(STANDING, `${BOX} [data-ask-send] :is(button, a)`)])
        await picture(tab, `${w}-${page}-keyboard-${room}-${words ? 'typed' : 'empty'}`)
      }
    }

    // Somebody comes back who is not signed in, and a question here waits for a sign-in: one line says so.
    await tab.evaluate(() => localStorage.setItem('artifact_questions:abcd2345', JSON.stringify([{ id: 'a', at: '', place: 'what', slide: 2, title: '', text: 'Nobody reads this', sent: false, version: 8, whose: 'somebody', signs: true }])))
    await go('signs-on#words')
    await tab.click('[data-deck-ask]')
    if (w < 600) await tab.evaluate((l) => window.__keyboard(l), height === 568 ? 230 : 300)
    const line = await tab.evaluate((sel) => { const p = document.querySelector(`${sel} [data-ask-other]`); p?.scrollIntoView({ block: 'end' }); const r = p?.getBoundingClientRect(), all = p?.closest('[data-ask-words]').getBoundingClientRect(); return r ? { toItsEnd: r.bottom <= all.bottom + 1 && all.height > 40, over: document.documentElement.scrollWidth - innerWidth } : null }, BOX)
    check(at('a line for one that waits, in the box'), [...same('the line', line, { toItsEnd: true, over: 0 }), ...await tab.evaluate(STANDING, `${BOX} [data-ask-send] :is(button, a)`)])
    await picture(tab, `${w}-other-box`)
    await tab.keyboard.press('Escape')
    if (w < 600) await tab.evaluate((h) => window.__keyboard(h), height)
    await tab.keyboard.press('End')
    await tab.locator('section.s.on [data-deck-asked] a').scrollIntoViewIfNeeded()
    const slide = await tab.evaluate(() => ({ list: !!document.querySelector('[data-deck-asked] li'), words: document.body.textContent.includes('Nobody reads this'), over: document.documentElement.scrollWidth - innerWidth }))
    check(at('and on the last slide'), [...same('it has', slide, { list: false, words: false, over: 0 }), ...await tab.evaluate(STANDING, 'section.s.on [data-deck-asked] a')])
    await picture(tab, `${w}-other-slide`)

    // An ordinary slide in each look, for the pictures.
    if (opts.out) for (const mode of ['light', 'dark']) {
      const look = await open(`talk-${mode}-on#what`, w, height)
      await look.click('[data-deck-ask]')
      await picture(look, `${w}-box-${mode}`)
      await look.keyboard.press('Escape')
      await look.evaluate(() => { localStorage.setItem('artifact_questions:abcd2345', JSON.stringify([
        { id: 'a', at: '', place: 'what', slide: 2, title: '', text: 'Does it work without the internet?', sent: true, version: 8, whose: 'ana' }, { id: 'b', at: '', place: 'what/knows', slide: 2, title: '', claim: 'AI that knows you', text: 'Who keeps the list of what was paid, and can Ben see it?', sent: true, version: 8, whose: 'ana' }, { id: 'c', at: '', place: 'stop', slide: 3, title: '', text: 'What happens when we stop?', sent: true, version: 8, whose: 'ana' }])) })
      // The step back of the box that just closed may still be on its way, and it stops whatever starts then.
      const last = `http://deck.test/talk-${mode}-on#stop`
      await look.waitForTimeout(500)
      await look.goto('about:blank')
      await look.goto(last).catch(() => look.goto(last))
      await look.waitForSelector('#stop [data-deck-asked]')
      await look.waitForTimeout(500)
      await picture(look, `${w}-last-${mode}`)
      await look.context().close()
    }
    check(at('nothing broke'), errors)
    await tab.context().close()
  }

  for (const [w, height] of ONE_PART ? [] : [[320, 568], [375, 667], [390, 660], [1280, 800]]) {
    const at = (what) => `${name} ${w}, ${what}`
    const tab = await open('light-on', w, height)
    for (const id of await tab.$$eval('section.s', (all) => all.map((s) => s.id))) {
      await tab.evaluate(SHOW, id)
      check(at(`#${id}`), await tab.evaluate(FAULTS, id))
      await tab.evaluate((x) => { document.getElementById(x).scrollTop = 0 }, id)
      await picture(tab, `${w}-${id}`)
    }
    if (w < 600) check(at('a table on a phone says what every column is'), await tab.evaluate(() => {
      const label = (td) => getComputedStyle(td, '::before').content
      const seen = (id) => { for (const s of document.querySelectorAll('section.s')) s.classList.toggle('on', s.id === id); return [...document.querySelectorAll(`#${id} td`)] }
      return [['table', ['Plan', 'Price', 'What is in it', 'Plan', 'Price', 'What is in it']], ['one', ['Cities', 'Cities']], ['term', ['Plan', 'Margin']], ['boxed', ['Plan', 'Price']]].flatMap(([id, names]) => seen(id).flatMap((td, i) => (label(td) === `"${names[i]}"` ? [] : [`#${id} cell ${i + 1} says ${label(td)}, not ${names[i]}`])))
    }))
    check(at('widgets keep their own look, and the slide its own'), await tab.evaluate(() => {
      const out = []
      const style = (el) => getComputedStyle(el)
      const each = (sel, test, says) => { const all = [...document.querySelectorAll(sel)]; if (!all.length) out.push(`no ${sel}`); if (all.some((el) => !test(el))) out.push(`${sel} ${says}`) }
      each('#checklist [data-artifact-checklist] li, #links [data-artifact-links] li, li:has(>input)', (el) => style(el).listStyleType === 'none', 'has a bullet')
      each('#checklist .in > ul:not(:has(input)) > li', (el) => style(el).listStyleType === 'disc', 'has no bullet')
      each('.s [class*="text-[11px]"]', (el) => style(el).fontSize === '11px', 'is not 11 px')
      each('#words .in > p:not([data-kicker])', (el) => parseFloat(style(el).fontSize) >= 18, 'is too small')
      return out
    }))
    const off = await open('light-off', w, height)
    check(at('no player'), await off.evaluate(() => (document.documentElement.scrollWidth > innerWidth ? [`the page is ${document.documentElement.scrollWidth} wide`] : [])))
    await picture(off, `${w}-off`, true)

    for (const [page, media] of [['white-on', 'screen'], ['white-off', 'screen'], ['white-on', 'print']]) {
      const t = await open(page, w, height, media)
      await picture(t, `${w}-${page}-${media}`)
      const poor = []
      for (const end of [false, true]) {
        await t.evaluate((bottom) => { const s = document.getElementById('cover'); s.scrollTop = bottom ? s.scrollHeight : 0 }, end)
        const lines = await t.evaluate(LINES, '#cover .in > *')
        if (!lines.length) poor.push({ text: 'nothing', worst: 0 })
        const hide = await t.addStyleTag({ content: '#cover .in *{color:#0000!important}' })
        const png = (await t.screenshot({ fullPage: true })).toString('base64')
        poor.push(...(await t.evaluate(WORST, { png, lines })).filter((l) => l.worst < (l.large ? 3 : 4.5)))
        await hide.evaluate((el) => el.remove())
      }
      check(at(`the words on a white cover, ${page}, ${media}`), poor.slice(0, 2).map((l) => `"${l.text}" is ${l.worst.toFixed(2)} to 1`))
      await t.context().close()
    }
    await tab.context().close()
    await off.context().close()
  }

  const is = async (tab, want, says) => {
    const seen = (x) => { const s = { page: location.pathname.slice(1), hash: location.hash, slide: document.querySelector('section.s.on')?.id, open: [...document.querySelectorAll('[data-claim-page][data-open]')].map((p) => p.dataset.claimPage).join() }; return Object.keys(x).every((k) => s[k] === x[k]) || (x.tell ? s : false) }
    return tab.waitForFunction(seen, want, { timeout: 3000 }).then(() => [], async () => [`${says}: ${JSON.stringify(await tab.evaluate(seen, { ...want, tell: true }).catch((e) => e.message))}, not ${JSON.stringify(want)}`])
  }
  const FIVE = { page: 'light-on', hash: '#five/five', slide: 'five', open: 'five' }
  const SLIDE = { page: 'light-on', hash: '#five', slide: 'five', open: '' }

  /** Someone opens a link to a claim, from another page. */
  const byAddress = async (at, w, height) => {
    const tab = await open('light-on#five/five', w, height, 'screen', 'reduce', { before: 'light-off' })
    const word = tab.locator('[data-open] [data-defined-term]').first()
    const meant = (open) => tab.waitForFunction((x) => (document.querySelector('[data-open] [data-defined-term]').getAttribute('aria-expanded') === 'true') === x && Boolean(document.querySelector('[data-definition-sheet]')) === x, open, { timeout: 3000 }).then(() => [], () => [`the definition is ${open ? 'not open after a tap' : 'still open after Escape'}`])
    await word.click()
    const faults = await meant(true)
    // It listens for the key just after it is drawn, sooner than a person can press one.
    await tab.waitForTimeout(300)
    await tab.keyboard.press('Escape')
    faults.push(...await meant(false))
    faults.push(...await is(tab, FIVE, 'after Escape on a definition'))
    check(at('a definition in a claim that a link opened'), faults)

    const steps = []
    const entries = () => tab.evaluate(() => history.length)
    const had = await entries()
    await tab.goBack(); steps.push(...await is(tab, SLIDE, 'back'))
    await tab.goForward(); steps.push(...await is(tab, FIVE, 'forward'))
    await tab.click('[data-open] [data-claim-close]'); steps.push(...await is(tab, SLIDE, 'the X after forward'))
    await tab.goForward(); steps.push(...await is(tab, FIVE, 'forward again'))
    await tab.reload(); await tab.waitForFunction(() => window.__deckFit); steps.push(...await is(tab, FIVE, 'a reload'))
    if (await entries() !== had) steps.push(`${await entries()} entries, not ${had}`)
    await tab.goBack(); steps.push(...await is(tab, SLIDE, 'back after the reload'))
    await tab.goBack(); steps.push(...await is(tab, { page: 'light-off' }, 'back from the slide'))
    check(at('back and forward around a claim that a link opened'), steps)
    await tab.context().close()
  }

  /** The arrows scroll what is too long; the keys of a clicker turn the slide. */
  const byKeys = async (at, w, height) => {
    // Short enough that the claim is longer than the screen on a tablet too.
    const tab = await open('light-on#five', w, Math.min(height, 800))
    await tab.evaluate(() => document.querySelector('section.s.on a[href$="/five"]').click())
    const faults = await is(tab, FIVE, 'opened')
    const body = () => tab.evaluate(() => { const b = document.querySelector('[data-open] [data-claim-body]'); return b && { top: b.scrollTop, more: b.scrollHeight - b.clientHeight } })
    const { more } = await body()
    if (more < 2) faults.push('the long claim is not longer than the screen')
    for (const [key, want] of [['ArrowDown', (t) => t > 0 && t <= more], ['End', (t) => t > more - 2], ['ArrowUp', (t) => t < more - 2], ['Home', (t) => t === 0]]) {
      await tab.keyboard.press(key)
      await tab.waitForTimeout(30)
      const now = await body()
      if (!now || !want(now.top)) faults.push(`${key}: the claim is at ${now?.top} of ${more}`)
    }
    faults.push(...await is(tab, FIVE, 'after the arrows'))
    await tab.keyboard.press('PageDown'); faults.push(...await is(tab, { slide: 'split', open: '' }, 'PageDown'))
    check(at('the keys in a long claim'), faults)

    // The step back over the claim's entry lands first.
    await tab.waitForTimeout(500)
    await tab.evaluate(SHOW, 'long')
    const long = await tab.evaluate(async () => { const s = document.getElementById('long'); return s.scrollHeight - s.clientHeight })
    const turned = []
    if (long > 1) {
      await tab.keyboard.press('ArrowDown')
      const top = await tab.evaluate(() => document.getElementById('long').scrollTop)
      if (!(top > 0)) turned.push('the arrow did not scroll the slide')
      await tab.keyboard.press('ArrowUp'); await tab.keyboard.press('ArrowUp')
    } else await tab.keyboard.press('ArrowUp')
    turned.push(...await is(tab, { slide: 'web' }, 'ArrowUp at the top'))
    check(at('the arrows on the long slide'), turned)
    await tab.context().close()
  }

  /** On a wide screen the reader can scroll the slide while a claim is open beside it. */
  const besideAClaim = async (at, w, height) => {
    if (w <= 820) return
    const tab = await open('light-on#long', w, Math.min(height, 520), 'screen', 'no-preference')
    await tab.waitForTimeout(600)
    await tab.locator('section.s.on a.artifact-claim .artifact-claim-n').click()
    await tab.waitForTimeout(700)
    await tab.mouse.move(120, 200)
    await tab.mouse.wheel(0, 90)
    await tab.waitForTimeout(300)
    const top = () => tab.evaluate(() => document.getElementById('long').scrollTop)
    const left = await top()
    await tab.click('[data-open] [data-claim-close]')
    await tab.waitForTimeout(900)
    const now = await top()
    check(at('a slide the reader scrolled beside a claim'), [...(left > 20 ? [] : [`the wheel moved it to ${left}`]), ...(Math.abs(now - left) > 1 ? [`it is at ${now}, not ${left}`] : [])])
    await tab.context().close()
  }

  /** The player comes in a file of its own, so it can be late, or never come. */
  const beforeThePlayer = async (at, w, height) => {
    let come
    const late = new Promise((r) => { come = r })
    const tab = await open('light-on#words', w, height, 'screen', 'reduce', { player: () => late })
    await tab.waitForTimeout(150)
    const seen = await tab.evaluate(() => ['#words', '[data-deck]>footer'].filter((s) => !document.querySelector(s).getBoundingClientRect().height))
    const faults = seen.map((s) => `${s} is not on the screen`)
    // Forced: WebKit, with a script held back, does not always tell playwright that the page stands still.
    await tab.locator('#words a.artifact-claim .artifact-claim-n').first().click({ force: true })
    await tab.waitForTimeout(100)
    if (await tab.evaluate(() => Boolean(window.__deckFit))) faults.push('the player was not late')
    faults.push(...await tab.evaluate(() => ['[data-deck-room]', '#stage', '#words', 'html', 'body'].filter((s) => document.querySelector(s).scrollTop || document.querySelector(s).scrollLeft).map((s) => `the tap scrolled ${s}`)))
    come()
    faults.push(...await is(tab, { hash: '#words/own', slide: 'words', open: 'own' }, 'a tap before the player'))
    await tab.goBack(); faults.push(...await is(tab, { slide: 'words', open: '' }, 'back'))
    check(at('a player that is late'), faults)
    await tab.context().close()

    const never = await open('light-on#words', w, height, 'screen', 'reduce', { player: async () => false })
    await never.waitForFunction(() => !document.documentElement.hasAttribute('data-deck-on'), null, { timeout: 3000 }).catch(() => {})
    check(at('a player that never comes'), await never.evaluate(() => {
      const out = [...document.querySelectorAll('section.s, [data-claim-page]')].filter((s) => !s.getBoundingClientRect().height).map((s) => `#${s.id} is not shown`)
      if (document.documentElement.scrollHeight <= innerHeight || getComputedStyle(document.documentElement).overflowY === 'hidden') out.push('the page does not scroll')
      if (Math.abs(document.getElementById('words').getBoundingClientRect().top) > innerHeight) out.push('it is not at the slide of the address')
      return out
    }))
    await never.context().close()
  }

  /** A film in a claim: its captions, how it stops and goes on, and a fresh address for an old one. */
  const inAClaim = async (at, w, height) => {
    const tab = await open('light-on#five', w, height)
    const asked = []
    await tab.route('**/api/artifacts/abcd2345/seen', (r) => { asked.push(r.request().postDataJSON()); return r.fulfill({ json: { url: 'film-new.mp4?sig=new' } }) })
    const film = () => tab.evaluate(() => { const v = document.querySelector('[data-claim-page="four"] video'); return { src: v.getAttribute('src'), at: v.currentTime, paused: v.paused, tracks: v.querySelectorAll('track').length, mode: v.textTracks[0]?.mode, cue: v.textTracks[0]?.activeCues?.[0]?.getCueAsHTML().textContent } })
    const until = (test, says, faults) => tab.waitForFunction(`(() => { const v = document.querySelector('[data-claim-page="four"] video'); return ${test} })()`, null, { timeout: 6000 }).catch(async () => { faults.push(`${says}: ${JSON.stringify(await film())}`) })
    const tapMark = () => tab.locator('#five a[href$="/four"] .artifact-claim-n').click()
    const close = () => tab.click('[data-open] [data-claim-close]')

    const shown = []
    await tapMark()
    await tab.evaluate(() => { const v = document.querySelector('[data-open] video'); document.querySelector('[data-open] [data-claim-head]').addEventListener('click', () => v.play(), { once: true }) })
    await tab.click('[data-open] [data-claim-words]')
    await until('!v.paused && v.currentTime > 1', 'it does not play', shown)
    const now = await film()
    if (now.tracks !== 1 || now.mode !== 'showing' || now.cue !== 'These are the first words.') shown.push(`the captions are ${JSON.stringify(now)}`)
    // The same frame with the captions and without: the words are really drawn.
    await tab.evaluate(() => { const v = document.querySelector('[data-open] video'); v.pause(); v.controls = false; v.scrollIntoView({ block: 'center' }) })
    await tab.waitForTimeout(200)
    const box = tab.locator('[data-open] video')
    const [withWords, same] = [await box.screenshot(), await box.screenshot()]
    await picture(tab, `${w}x${height}-film`)
    await tab.evaluate(() => { document.querySelector('[data-open] video').textTracks[0].mode = 'hidden' })
    await tab.waitForTimeout(200)
    if (!withWords.equals(same)) shown.push('two pictures of the same frame differ, so nothing can be said of the words')
    if (withWords.equals(await box.screenshot())) shown.push('the words are not on the film')
    check(at('the captions of a film'), shown)

    const goes = []
    await tab.evaluate(async () => { const v = document.querySelector('[data-open] video'); v.textTracks[0].mode = 'showing'; v.controls = true; await v.play() })
    await until('!v.paused && v.currentTime > 2', 'it does not go on', goes)
    await close()
    const left = await film()
    await tab.waitForTimeout(500)
    const later = await film()
    if (!later.paused || later.at !== left.at) goes.push(`after the claim closed it is ${JSON.stringify(later)}, and it was at ${left.at}`)
    await tapMark()
    await until(`!v.paused && v.currentTime > ${left.at} && v.currentTime < ${left.at} + 3`, `it does not go on from ${left.at}`, goes)
    if (asked.length) goes.push('it asked for an address that still worked')
    check(at('a film stops with its claim, and goes on'), goes)

    const under = []
    await tab.click('[data-deck-contents]')
    await until('v.paused', 'it plays on', under)
    // WebKit says the second it stopped at a moment after it says that it stopped.
    await tab.waitForTimeout(400)
    const hid = await film()
    await tab.waitForTimeout(400)
    if (!hid.paused || (await film()).at !== hid.at) under.push(`under Contents it is ${JSON.stringify(await film())}, and it was at ${hid.at}`)
    await tab.click('dialog[open] [aria-label="Close"]')
    await until(`!v.paused && v.currentTime > ${hid.at}`, 'it does not go on after Contents', under)
    check(at('a film stops under Contents, and goes on'), under)

    const old = []
    await close()
    const kept = (await film()).at
    await tab.evaluate(() => { document.querySelector('[data-claim-page="four"] video').playbackRate = 1.25 })
    await tab.evaluate(() => { const real = Date.now; Date.now = () => real() + 3_600_000 })
    await tapMark()
    await until(`!v.paused && v.src.includes('film-new.mp4?sig=new') && v.currentTime > ${kept} - 0.1 && v.currentTime < ${kept} + 4`, `with a fresh address it does not go on from ${kept}`, old)
    await until(`v.textTracks[0].mode === 'showing' && v.textTracks[0].activeCues.length === 1`, 'the captions did not stay', old)
    await until('v.playbackRate === 1.25', 'it lost its speed', old)
    if (asked.length !== 1 || asked[0].media !== 'film.mp4' || asked[0].event !== 'media') old.push(`it asked ${JSON.stringify(asked)}`)
    check(at('a film whose address is old'), old)

    // The address ran out while the deck stood here: the reader presses play, and the store says no.
    const lost = []
    await tab.evaluate(() => { const real = Date.now; Date.now = () => real() + 3_600_000; const v = document.querySelector('[data-open] video'); v.src = 'gone.mp4'; v.play().catch(() => {}) })
    await until(`!v.paused && v.currentTime > 0.3 && v.src.includes('film-new.mp4')`, 'it does not come back', lost)
    if (asked.length !== 2) lost.push(`it asked ${asked.length} times`)
    check(at('a film whose address no longer works'), lost)

    const big = []
    const whole = (test, says) => tab.waitForFunction(`(() => { const v = document.querySelector('[data-artifact-viewer] video'); return v && ${test} })()`, null, { timeout: 6000 }).catch(async () => { big.push(`${says}: ${await tab.evaluate(() => { const v = document.querySelector('[data-artifact-viewer] video'); return v ? JSON.stringify([v.src, v.currentTime, v.paused, v.error?.code, v.textTracks[0]?.mode]) : 'it is not open' })}`) })
    await tab.click('[data-open] [data-artifact-expand]')
    await whole(`!v.paused && v.currentTime > 0.3 && v.textTracks[0].mode === 'showing'`, 'it does not play with its captions')
    await tab.evaluate(() => { const v = document.querySelector('[data-artifact-viewer] video'); v.src = 'gone.mp4' })
    await whole(`!v.paused && v.currentTime > 0.3 && v.src.includes('film-new.mp4')`, 'it does not come back')
    if (asked.length !== 3) big.push(`it asked ${asked.length} times`)
    check(at('the same film on the full screen'), big)
    await tab.context().close()
  }

  // Chromium answers for a key once the frame that had the focus has. When Escape takes that frame away, the answer
  // is sometimes never sent (about once in twelve). What the deck did is looked at all the same.
  const escape = (tab) => Promise.race([tab.keyboard.press('Escape'), new Promise((r) => setTimeout(r, 3000))])
  /** A page that takes the keys: they come back to a presenter who never touched it, and stay with a reader who did. */
  const inFocus = async (at, w, height) => {
    const GRAB = { page: 'light-on', hash: '#web/grabs', slide: 'web', open: 'grabs' }
    const HOME = { page: 'light-on', hash: '#web', slide: 'web', open: '' }
    const mine = (tab) => tab.evaluate(() => document.activeElement.tagName === 'IFRAME')
    const tab = await open('light-on#web', w, height)
    const frame = () => tab.frames().find((f) => f !== tab.mainFrame() && f.url().endsWith('/grabs'))
    const faults = []
    // Playwright's own questions count as a press by the reader (`userGesture`). So the page counts by itself, and
    // nothing is asked of it from the presenter's key to their Escape.
    await tab.evaluate(() => {
      const kept = window.__keys = { tries: 0, seen: 0, away: 0 }
      addEventListener('blur', () => kept.tries++)
      setInterval(() => { if (!document.querySelector('[data-open] iframe')) return; kept.seen++; if (document.activeElement.tagName === 'IFRAME') kept.away++ }, 37)
    })
    await tab.waitForTimeout(5500)
    // As a presenter opens it, with the mouse at rest elsewhere.
    await tab.mouse.move(2, 2)
    await tab.keyboard.press('4')
    // Longer than the ten seconds in which a first try is answered.
    await tab.waitForTimeout(13_000)
    // It tries again every 400 ms, and each time the keys are gone for a tenth of a second at most. A key can fall
    // in that time. The next one does not.
    for (let i = 0; i < 4; i++) { await escape(tab); await tab.waitForTimeout(150) }
    const counted = await tab.evaluate(() => window.__keys)
    // WebKit does not let such a page take them at all.
    if (!(counted.seen > 20 && (name === 'webkit' || counted.tries > 2))) faults.push(`it took them ${counted.tries} times in ${counted.seen} looks, so nothing was looked at`)
    if (!(counted.away < counted.seen * 0.6)) faults.push(`it had the keys ${counted.away} times of ${counted.seen}`)
    faults.push(...await is(tab, HOME, 'Escape'))
    check(at('a page that takes the keys gives them back'), faults)

    const kept = []
    for (const how of ['press', 'Tab']) {
      await tab.keyboard.press('4')
      kept.push(...await is(tab, GRAB, 'opened again'))
      // Playwright's Chromium does not tell the deck that its mouse went into a frame of another site, as Chrome itself
      // does, so there the press comes once the browser has forgotten the key that opened the claim.
      const box = await tab.locator('[data-open] iframe').boundingBox()
      await tab.waitForTimeout(name === 'chromium' && how === 'press' ? 5500 : 1300)
      if (how === 'press') await tab.mouse.click(box.x + 60, box.y + 34)
      // The page may try once more just before the key, and then that Tab is its own.
      else for (let i = 0; i < 3 && !(i && await mine(tab)); i++) {
        await tab.evaluate(() => document.querySelector('[data-open] [data-web-head] a').focus())
        await tab.keyboard.press('Tab')
        await tab.waitForTimeout(700)
      }
      await tab.waitForTimeout(700)
      await tab.keyboard.type('Ana')
      await tab.waitForTimeout(5600)
      await tab.keyboard.type(' B')
      if (!await mine(tab)) kept.push(`after a ${how}, the keys were taken from the reader`)
      const typed = await frame()?.evaluate(() => document.querySelector('input').value)
      if (typed !== 'Ana B') kept.push(`after a ${how}, the reader's words are "${typed}"`)
      if (kept.length) break
      await tab.click('[data-open] [data-claim-close]')
      kept.push(...await is(tab, HOME, 'the X'))
    }
    check(at('a reader who went into the page keeps the keys'), kept)
    await tab.context().close()
  }

  /** A page of another site in a claim: when it loads and goes, what it cannot do, and the ways out. */
  const inAFrame = async (at, w, height) => {
    const tab = await open('light-on#web', w, height, 'screen', 'reduce', { before: 'light-off' })
    const windows = []
    tab.on('popup', (p) => { windows.push(p.url()); void p.close() })
    const errors = []
    tab.on('pageerror', hears(errors))
    const LIVE = { page: 'light-on', hash: '#web/live', slide: 'web', open: 'live' }
    const HOME = { page: 'light-on', hash: '#web', slide: 'web', open: '' }
    const tapMark = (claim) => tab.locator(`#web a[href$="/${claim}"] .artifact-claim-n`).click()
    const press = (words) => tab.getByRole('button', { name: words, exact: true }).click()
    /** The page in the frame, once its own script has run. */
    const theirPage = async (title, faults) => {
      const has = async () => { for (const f of tab.frames()) if (f !== tab.mainFrame() && await f.evaluate((t) => document.title === t && Boolean(document.documentElement.dataset.tried), title).catch(() => false)) return f }
      for (let i = 0; i < 80; i++) { const f = await has(); if (f) return f; await tab.waitForTimeout(100) }
      faults.push(`"${title}" is not in the frame: ${tab.frames().map((f) => f.url()).join(' ')}`)
    }
    const gone = async (says) => {
      await tab.waitForTimeout(150)
      const n = await tab.evaluate(() => document.querySelectorAll('iframe').length)
      return n || tab.frames().length > 1 ? [`${says}, the page is still there`] : []
    }

    const loads = []
    asked.length = 0
    await tab.waitForTimeout(200)
    if (asked.length) loads.push(`before the claim opened it asked for ${asked}`)
    await tapMark('live')
    const first = await theirPage("Dana's numbers", loads)
    if (asked.filter((u) => u === '/numbers').length !== 1) loads.push(`it asked for ${asked}`)
    check(at('a live page loads when its claim opens'), loads)

    const tries = await is(tab, LIVE, 'after its tries')
    await tab.waitForTimeout(300)
    const said = await first?.evaluate(() => ({ ...document.documentElement.dataset }))
    if (!said?.tried.includes('reads refused') || said.told !== 'http://deck.test/') tries.push(`it says ${JSON.stringify(said)}`)
    // Playwright's WebKit lets every page open windows; Safari itself does not.
    if (name !== 'webkit' && (windows.length || asked.includes('/popup'))) tries.push(`it opened a window: ${windows}`)
    const box = await tab.evaluate(() => { const r = document.querySelector('[data-open] iframe').getBoundingClientRect(); return [r.top, r.height, innerHeight] })
    if (box[1] < 199 || box[1] > 681) tries.push(`its frame is ${box[1]} high`)
    // As much of the page as this screen can show, under a head of one row.
    const [head, seen] = await tab.evaluate(() => { const b = document.querySelector('[data-open] [data-claim-body]').getBoundingClientRect(), h = document.querySelector('[data-open] [data-web-head]').getBoundingClientRect(); return [h.height, b.bottom - b.top - h.height] })
    if (w <= 480 && head > 48.5) tries.push(`its head is ${head} high`)
    if (w === 320 && Math.min(seen, box[1]) < 245) tries.push(`only ${Math.min(seen, box[1])} of the page is seen`)
    check(at('a page in a frame changes nothing'), tries)

    const WAYS_OUT = '[data-open] :is([data-claim-close], [data-claim-done], [data-web-head] button, [data-web-page] a)'
    const out = await tab.evaluate(STANDING, WAYS_OUT)
    if (w <= 820 && !await tab.locator('[data-open] [data-claim-done]').isVisible()) out.push('there is no "Back to the slide"')
    // With the claim scrolled to its end and a finger in the page, they are still there.
    await tab.evaluate(() => { const b = document.querySelector('[data-open] [data-claim-body]'); b.scrollTop = document.querySelector('[data-open] iframe').offsetTop })
    // On its heading, which is no link.
    await tab.locator('[data-open] iframe').click({ position: { x: 60, y: 40 } })
    out.push(...(await tab.evaluate(STANDING, WAYS_OUT)).map((f) => `in the page, ${f}`))
    const strip = await tab.evaluate(() => { const b = document.querySelector('[data-open] [data-claim-body]'), t = b.getBoundingClientRect().top; const el = document.elementFromPoint(b.getBoundingClientRect().left + b.clientWidth / 2, t + 2); return el.tagName === 'IFRAME' ? 'the page shows above its head' : null })
    if (strip) out.push(strip)
    check(at('the ways out of a live page'), out)
    await picture(tab, `${w}x${height}-live`)

    const copy = []
    await press('See the saved copy')
    copy.push(...await gone('with the saved copy'))
    const shown = await tab.waitForFunction(() => { const i = document.querySelector('[data-open] figure img'); return i?.complete && i.naturalWidth > 0 && document.querySelector('[data-open] [data-web-head]').textContent }, null, { timeout: 4000 }).then((h) => h.jsonValue(), () => null)
    if (!shown?.includes('saved 28 December 2026')) copy.push(`the picture says ${shown}`)
    copy.push(...await tab.evaluate(STANDING, WAYS_OUT))
    await picture(tab, `${w}x${height}-saved`)
    await press('Go back to the live page')
    const second = await theirPage("Dana's numbers", copy)
    check(at('the saved copy, and back'), copy)

    // One step in the page is one step back in it, and the next step back is the claim's.
    const steps = []
    const follow = async (frame) => { await frame.evaluate(() => scrollTo(0, 0)); await tab.waitForTimeout(400); await frame.click('a'); return theirPage('The second page', steps) }
    if (second && await follow(second)) {
      steps.push(...await is(tab, LIVE, 'after a link in the page'))
      await tab.evaluate(() => history.back())
      await theirPage("Dana's numbers", steps)
      steps.push(...await is(tab, LIVE, 'back in the page'))
      await tab.evaluate(() => history.back())
      steps.push(...await is(tab, HOME, 'back from the claim'), ...await gone('after back'))
    }
    check(at('back after a link in the page'), steps)

    // From the start, so that nothing above decides this.
    await tab.goto('http://deck.test/light-off')
    await tab.goto('http://deck.test/light-on#web')
    await tab.waitForTimeout(500)
    const x = []
    await tapMark('live')
    const third = await theirPage("Dana's numbers", x)
    if (third && await follow(third)) {
      await tab.click('[data-open] [data-claim-close]')
      x.push(...await is(tab, HOME, 'the X'), ...await gone('after the X'))
      await tab.waitForTimeout(500)
      await tab.evaluate(() => history.back())
      x.push(...await is(tab, { page: 'light-off' }, 'back after the X'))
    }
    check(at('the X after a link in the page, and back from there'), x)
    check(at('a live page breaks nothing'), errors)
    await tab.context().close()
    await inFocus(at, w, height)

    if (!opts.out) return
    for (const mode of ['light', 'dark']) for (const claim of ['live', 'saved', 'shot', 'bare']) {
      const look = await open(`${mode}-on#web`, w, height)
      await look.locator(`#web a[href$="/${claim === 'saved' ? 'live' : claim}"] .artifact-claim-n`).click()
      if (claim === 'saved') await look.locator('[data-open] [data-web-head] button').click()
      await look.waitForTimeout(700)
      await picture(look, `${w}x${height}-web-${mode}-${claim}`)
      await look.context().close()
    }
  }

  /** The head of a web page, in a panel that is narrower than the screen: its caption can be read, and its link is whole. */
  for (const [w, height] of ONE_PART && !opts.web ? [] : [[280, 653], [320, 568], [834, 1194], [844, 390], [932, 430], [1024, 768]]) {
    const tab = await open('light-on#web', w, height)
    await tab.locator('#web a[href$="/live"] .artifact-claim-n').click()
    for (const shown of ['live', 'saved']) {
      if (shown === 'saved') await tab.locator('[data-open] [data-web-head] button').click()
      await tab.waitForTimeout(900)
      const [caption, over, tall] = await tab.evaluate(() => {
        const box = (sel) => document.querySelector(`[data-open] ${sel}`).getBoundingClientRect(), head = box('[data-web-head]')
        return [box('[data-web-head] b').width, box('[data-web-head] a').right - head.right, head.height + box('[data-web-page] > :is(iframe, figure)').height - box('[data-claim-body]').height]
      })
      const faults = []
      if (opts.fits) console.log(`${name} ${w}x${height} ${shown}`, caption, over, tall)
      if (caption < 120) faults.push(`its caption has ${caption}`)
      if (over > 0) faults.push(`"Open the page" is cut off by ${over}`)
      if (tall > 0 && height > 500) faults.push(`it is ${tall} higher than the claim`)
      check(`${name} ${w}x${height}, the head of a web page, ${shown}`, faults)
      if (opts.out) await picture(tab, `${w}x${height}-head-${shown}`)
    }
    await tab.context().close()
  }

  /** The presenter's notes in a second window: the two find each other, and each moves the other. */
  for (const [w, height] of ONE_PART && !opts.notes ? [] : [[320, 568], [390, 844], [1280, 800]]) {
    const at = (what) => `${name} ${w}x${height}, the presenter's notes, ${what}`
    const errors = []
    const talk = await open('talk-light-on#what', w, height)
    const ctx = talk.context()
    let deckNow = talk
    // Each in a window of its own, as people have them: Chromium hardly runs a tab that is behind another.
    const windowOf = async (from, page) => {
      const [tab] = await Promise.all([ctx.waitForEvent('page'), from.evaluate(([url, size]) => { window.open(url, '', `noopener,${size}`) }, [`http://deck.test/${page}`, `width=${w},height=${height}`])])
      tab.on('pageerror', hears(errors))
      await tab.waitForLoadState()
      return tab
    }
    const openNotes = async (mode = 'light') => {
      const tab = await windowOf(deckNow, `notes-${mode}`)
      await tab.waitForSelector('[data-deck-notes]')
      return tab
    }
    talk.on('pageerror', hears(errors))
    const until = (tab, see, want, says) => tab.waitForFunction(({ see, want }) => JSON.stringify(new Function(`return ${see}`)()) === JSON.stringify(want), { see, want }, { timeout: 12000, polling: 100 })
      .then(() => [], async () => [`${says}: ${JSON.stringify(await tab.evaluate((x) => new Function(`return ${x}`)(), see))}, not ${JSON.stringify(want)}`])
    const deckIs = (hash, says) => until(talk, 'location.hash', hash, says)
    const notesAre = (tab, count, open, says) => until(tab, `[document.querySelector('[data-notes-count]').textContent, document.querySelector('[aria-pressed="true"] span')?.textContent ?? '']`, [count, open], says)
    const alone = (tab, yes, says) => until(tab, "!!document.querySelector('[data-notes-alone]')", yes, says)

    let notes = await openNotes()
    check(at('join the deck where it is'), [...await notesAre(notes, '2 / 3', '', 'joined'), ...await alone(notes, false, 'joined')])
    const moves = []
    await notes.keyboard.press('ArrowRight'); moves.push(...await deckIs('#stop', 'the right arrow key'))
    await notes.keyboard.press('ArrowLeft'); moves.push(...await deckIs('#what', 'the left arrow key'))
    await notes.locator('[data-notes-claims] button').first().click(); moves.push(...await deckIs('#what/knows', 'a claim'), ...await notesAre(notes, '2 / 3', 'AI that knows you', 'a claim'))
    await notes.locator('[data-notes-claims] button').first().click(); moves.push(...await deckIs('#what', 'the claim again'), ...await notesAre(notes, '2 / 3', '', 'the claim again'))
    await notes.click('[data-notes-claims] li:nth-child(2) button'); moves.push(...await deckIs('#what/yes', 'the other claim'))
    await notes.click('[aria-label="Next"]'); moves.push(...await deckIs('#stop', 'Next over a claim'), ...await notesAre(notes, '3 / 3', '', 'Next over a claim'))
    check(at('move the deck'), moves)
    const follows = []
    await talk.keyboard.press('ArrowLeft'); follows.push(...await notesAre(notes, '2 / 3', '', 'the deck went back'))
    await talk.locator('section.s.on a.artifact-claim .artifact-claim-n').first().click(); follows.push(...await notesAre(notes, '2 / 3', 'AI that knows you', 'a claim opened on the deck'))
    await talk.click('[data-open] [data-claim-close]'); follows.push(...await notesAre(notes, '2 / 3', '', 'and closed'))
    check(at('follow the deck'), follows)
    if (w === 1280) {
      // The same deck in a window that somebody forgot.
      const forgotten = await windowOf(talk, 'talk-light-on')
      await forgotten.waitForFunction(() => '__deckFit' in window)
      await notes.waitForTimeout(3500)
      const twice = await notesAre(notes, '2 / 3', '', 'beside a forgotten one')
      await notes.keyboard.press('ArrowRight'); twice.push(...await deckIs('#stop', 'the deck they hold'), ...await until(forgotten, "document.querySelector('section.s.on').id", 'cover', 'the forgotten one'))
      await forgotten.evaluate(() => document.querySelector('#next').click()); twice.push(...await notesAre(notes, '2 / 3', '', 'the other one was moved'))
      await forgotten.close()
      await talk.keyboard.press('ArrowLeft'); twice.push(...await notesAre(notes, '2 / 3', '', 'back to the first'))
      check(at('hold to one deck of two'), twice)
    }
    if ((await talk.content()).includes('data-notes')) check(at('are not on the deck'), ['the deck holds them'])

    // A question asked on the deck shows here with no reload.
    await talk.evaluate(() => localStorage.setItem('artifact_questions:abcd2345', JSON.stringify([{ id: 'q', at: '2026-12-28T10:00:00.000Z', place: 'what', slide: 2, title: 'What it does', text: 'Who else can read it?', sent: false }])))
    check(at('a question from the deck'), await until(notes, "document.querySelector('[data-notes-questions] li')?.firstChild.textContent ?? ''", 'Who else can read it?', 'asked'))

    const fits = await notes.evaluate(() => {
      const out = [], doc = document.documentElement
      if (doc.scrollWidth > innerWidth) out.push(`the page is ${doc.scrollWidth} wide`)
      for (const b of document.querySelectorAll('button')) { const r = b.getBoundingClientRect(); if (r.width < 43.9 || r.height < 43.9) out.push(`"${b.textContent}" is ${r.width} by ${r.height}`) }
      for (const b of document.querySelectorAll('[data-notes-go] button')) { const r = b.getBoundingClientRect(); if (r.bottom > innerHeight + 1 || !b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) out.push(`"${b.textContent}" cannot be tapped`) }
      if (document.querySelector('[aria-live], [role="status"], [role="alert"]')) out.push('something is announced')
      return out
    })
    check(at('fit the window'), fits)

    const goes = []
    await notes.close()
    await talk.keyboard.press('ArrowRight'); goes.push(...await deckIs('#stop', 'the deck with its notes closed'))
    notes = await openNotes()
    goes.push(...await notesAre(notes, '3 / 3', '', 'opened again'))
    await talk.close()
    goes.push(...await alone(notes, true, 'the deck closed'))
    await notes.keyboard.press('ArrowLeft'); goes.push(...await notesAre(notes, '2 / 3', '', 'on their own'))
    const again = deckNow = await windowOf(notes, 'talk-light-on')
    goes.push(...await notesAre(notes, '1 / 3', '', 'a deck opened after them'), ...await alone(notes, false, 'a deck opened after them'))
    check(at('one window closed leaves the other working'), goes)
    check(at('nothing broke'), errors)
    if (opts.out && w !== 320) for (const mode of ['light', 'dark']) {
      await again.goto('http://deck.test/light-off')
      await again.goto(`http://deck.test/talk-${mode}-on#what`)
      const look = await openNotes(mode)
      await notesAre(look, '2 / 3', '', 'for a picture')
      await look.keyboard.press('ArrowRight'); await notesAre(look, '3 / 3', '', 'for a picture')
      await look.keyboard.press('ArrowLeft'); await notesAre(look, '2 / 3', '', 'for a picture')
      await look.waitForTimeout(2100)
      await picture(look, `notes-${w}-${mode}`)
      await look.close()
    }
    await ctx.close()
  }

  /** What a deck opened by a reader's own link reports of a walk through it. The host is this script. */
  for (const [w, height] of ONE_PART && !opts.visit ? [] : [[390, 844], [1280, 800]]) {
    const at = (what) => `${name} ${w}x${height}, a reader's visit, ${what}`
    const visitOf = async (page) => {
      const tab = await open('light-off', w, height)
      const sent = [], loaded = [], errors = []
      tab.on('pageerror', hears(errors))
      tab.on('request', (r) => { loaded.push(new URL(r.url()).pathname.slice(1)) })
      await tab.route('**/api/artifacts/abcd2345/seen', (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ json: { beat: 'b'.repeat(16) } }) })
      // What is sent as the reader leaves cannot be read from outside in every browser.
      await tab.addInitScript(() => { window.__left = []; navigator.sendBeacon = (_, body) => { window.__left.push(body.text()); return true } })
      await tab.goto(`http://deck.test/${page}`)
      await tab.waitForFunction(() => window.__deckFit)
      const begun = Date.now()
      const leave = async () => {
        for (const until = Date.now() + 40_000; !sent.some((b) => b.event === 'beat') && Date.now() < until;) await tab.waitForTimeout(250)
        await tab.evaluate(() => { window.dispatchEvent(new Event('pagehide')) })
        const beats = [...sent.filter((b) => b.event === 'beat'), ...(await tab.evaluate(() => Promise.all(window.__left))).map((b) => JSON.parse(b))]
        const sum = (key) => beats.reduce((all, b) => { for (const [p, n] of Object.entries(b[key])) all[p] = (all[p] ?? 0) + n; return all }, {})
        return { beats, places: sum('places'), live: sum('live'), opened: beats.flatMap((b) => b.opened.map((o) => `${o.place} ${o.how}`)), last: beats.at(-1)?.at, whole: (Date.now() - begun) / 1000 }
      }
      return { tab, loaded, errors, leave }
    }
    const same = (what, got, want) => (JSON.stringify(got) === JSON.stringify(want) ? [] : [`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`])
    const walk = async () => {
      const { tab, loaded, errors, leave } = await visitOf('reader-on')
      const faults = []
      await tab.waitForTimeout(1200)
      await tab.click('#next')
      await tab.waitForTimeout(1200)
      await tab.locator('#words a[href$="/own"] .artifact-claim-n').click()
      await tab.waitForTimeout(2200)
      await tab.click('[data-open] [data-claim-close]')
      await tab.click('#next')
      await tab.waitForFunction(() => document.querySelector('section.s.on').id === 'five')
      await tab.keyboard.press('3')
      await tab.waitForFunction(() => document.querySelector('[data-claim-page][data-open]')?.dataset.claimPage === 'helps')
      await tab.click('[data-open] [data-claim-close]')
      await tab.click('[data-deck-contents]')
      await tab.fill('dialog input', 'their own page')
      await tab.locator('dialog [data-of-claim]').first().click()
      await tab.waitForSelector('[data-claim-page="live"][data-open][data-live] iframe')
      await tab.waitForTimeout(3200)
      const got = await leave()
      faults.push(...same('places', Object.keys(got.places).sort(), ['cover', 'five', 'five/helps', 'web', 'web/live', 'words', 'words/own']))
      faults.push(...same('opened', got.opened, ['words/own tap', 'five/helps key', 'web/live search']), ...same('live', Object.keys(got.live), ['web/live']), ...same('last', got.last, 'web/live'))
      if (!(got.places['words/own'] >= 2 && got.places.cover >= 1 && got.live['web/live'] >= 3)) faults.push(`too little: ${JSON.stringify([got.places, got.live])}`)
      const total = [...Object.values(got.places), ...Object.values(got.live)].reduce((a, b) => a + b, 0)
      if (total > got.whole + 1) faults.push(`${total} seconds in ${got.whole}`)
      for (const b of got.beats) faults.push(...same('a beat', Object.keys(b).sort(), ['at', 'beat', 'device', 'event', 'live', 'opened', 'places', 'report', 'rid', 'seconds', 'session', 'sig', 'version']))
      if (!loaded.includes(VISIT[0])) faults.push('the clock was not loaded')
      if (opts.fits) console.log(at(JSON.stringify(got)))
      check(at('names the right places'), [...faults, ...errors])
      // The same deck with nobody's own link.
      loaded.length = 0
      await tab.goto('http://deck.test/light-on')
      await tab.waitForFunction(() => window.__deckFit)
      check(at('is not there for anybody else'), loaded.includes(VISIT[0]) ? ['the clock was loaded'] : [])
      await tab.context().close()
    }
    const arrival = async () => {
      const { tab, errors, leave } = await visitOf('reader-on#five/helps')
      const got = await leave()
      check(at('opened at a claim'), [...same('opened', got.opened, ['five/helps link']), ...same('last', got.last, 'five/helps'), ...(got.places['five/helps'] >= 10 ? [] : [JSON.stringify(got.places)]), ...errors])
      await tab.context().close()
    }
    await Promise.all([walk(), arrival()])
  }

  /** A question asked from a slide and from a claim. The page it goes to is this script. */
  for (const [w, height] of ONE_PART && !opts.ask ? [] : [[320, 568], [390, 844], [1280, 800]]) await asking(w, height)

  for (const [w, height] of SIZES) {
    const at = (what) => `${name} ${w}x${height}, ${what}`
    if (opts.notes || opts.visit || opts.ask || opts.rest || opts.hub || (opts.walk && !opts.walk.split(',').includes(String(w)))) continue
    if (opts.web) {
      if (FRAMED.includes(w)) await inAFrame(at, w, height)
      continue
    }
    const tab = await open('light-on', w, height)
    const errors = []
    tab.on('pageerror', hears(errors))
    const until = (want) => tab.waitForFunction((x) => location.hash === x.hash && [...document.querySelectorAll('[data-claim-page][data-open]')].map((p) => p.dataset.claimPage).join() === x.open, want, { timeout: 3000 }).then(() => [], async () => [`${JSON.stringify(await tab.evaluate(STATE))}, not ${JSON.stringify(want)}`])
    const fits = await tab.evaluate(() => window.__deckFit())
    // A slide that is too long scrolls in itself. On a big screen, only the long one may.
    check(at('every slide fits'), fits.filter((f) => f.scale < 0.8 || (f.overflows && height >= 600 && w >= 768 && f.id !== 'long')).map((f) => JSON.stringify(f)))
    if (opts.fits) console.log(at(fits.filter((f) => f.overflows).map((f) => f.id).join(' ')))
    let way = 0
    for (const { id } of fits) {
      await tab.evaluate(SHOW, id)
      check(at(`#${id}, the bar`), await tab.evaluate(STANDING, '[data-deck]>footer :is(button, #scrub)'))
      const claims = await tab.$$eval('section.s.on a.artifact-claim', (all) => all.map((a) => a.getAttribute('href')))
      for (const [i, href] of claims.entries()) {
        // Its page takes the keys on purpose: `inFocus` looks at it.
        if (href.endsWith('/grabs')) continue
        const mark = tab.locator('section.s.on a.artifact-claim').nth(i)
        await mark.scrollIntoViewIfNeeded()
        const before = await tab.evaluate(STATE)
        const claim = href.split('/')[1]
        await mark.locator('.artifact-claim-n').click()
        const faults = await until({ hash: href, open: claim })
        faults.push(...await tab.evaluate(STANDING, '[data-open] :is([data-claim-close], [data-claim-done]), [data-deck]>footer :is(button, #scrub)'))
        const sheet = await tab.evaluate(STATE)
        if (sheet.focus !== 'the X') faults.push(`the focus is on ${sheet.focus}`)
        if (opts.out && ['words', 'five'].includes(id)) await picture(tab, `${w}x${height}-${id}-${claim}`)
        const done = await tab.locator('[data-open] [data-claim-done]').isVisible()
        const ways = { X: () => tab.click('[data-open] [data-claim-close]'), Escape: () => tab.keyboard.press('Escape'), back: () => tab.evaluate(() => history.back()), swipe: () => tab.evaluate(SWIPE_DOWN), ...(done ? { done: () => tab.click('[data-open] [data-claim-done]') } : {}) }
        const by = Object.keys(ways)[way++ % Object.keys(ways).length]
        await ways[by]()
        faults.push(...await until({ hash: `#${id}`, open: '' }))
        await tab.waitForTimeout(20)
        const after = await tab.evaluate(STATE)
        if (after.slide !== before.slide || Math.abs(after.top - before.top) > 1) faults.push(`closed by ${by} it is at ${after.slide} ${after.top}, not ${before.slide} ${before.top}`)
        if (after.focus !== href) faults.push(`closed by ${by} the focus is on ${after.focus}`)
        if (after.ring !== (by === 'Escape')) faults.push(`closed by ${by} there is ${after.ring ? 'a' : 'no'} ring around it`)
        check(at(`#${id}, claim ${claim}, closed by ${by}`), faults)
      }
    }
    await tab.evaluate(SHOW, 'five')
    await tab.keyboard.press('3')
    check(at('a claim by its key'), await until({ hash: '#five/helps', open: 'helps' }))
    await tab.click('[data-deck-contents]')
    check(at('Contents'), await tab.evaluate(STANDING, 'dialog[open] :is(button, a, input)'))
    await picture(tab, `${w}x${height}-contents`)
    await tab.keyboard.press('Escape')
    check(at('Escape closes Contents and leaves the claim'), await until({ hash: '#five/helps', open: 'helps' }))
    await tab.click('[data-deck-contents]')
    await tab.fill('dialog input', 'internationalisation')
    await tab.click('dialog [data-of-claim]')
    check(at('a claim found in Contents'), await until({ hash: '#long/own', open: 'own' }))
    const linked = await open('light-on#five/four', w, height)
    check(at('a claim by its link'), await linked.evaluate(STATE).then((s) => (s.slide === 'five' && s.open === 'four' ? [] : [JSON.stringify(s)])))
    await linked.context().close()
    await byAddress(at, w, height)
    await byKeys(at, w, height)
    await besideAClaim(at, w, height)
    await beforeThePlayer(at, w, height)
    if ([390, 1280].includes(w)) await inAClaim(at, w, height)
    if (FRAMED.includes(w)) await inAFrame(at, w, height)
    check(at('nothing broke'), errors)
    await tab.context().close()

    // With motion, the slide gets its width back slowly, and must still end where it was.
    const slow = await open('light-on', w, height, 'screen', 'no-preference')
    await slow.evaluate(SHOW, 'long')
    await slow.waitForTimeout(600)
    const top = await slow.evaluate(() => { const s = document.getElementById('long'); s.scrollTop = 60; return s.scrollTop })
    await slow.evaluate(() => document.querySelector('#long a.artifact-claim').click())
    await slow.waitForTimeout(700)
    await picture(slow, `${w}x${height}-long-open`)
    await slow.keyboard.press('Escape')
    await slow.waitForTimeout(800)
    const end = await slow.evaluate(() => document.getElementById('long').scrollTop)
    check(at('the long slide with motion'), Math.abs(end - top) > 1 ? [`it is at ${end}, not ${top}`] : [])
    await slow.context().close()
  }

  for (const mode of ONE_PART ? [] : ['light-on', 'dark-on']) {
    // As wide as the words on a sheet of paper.
    const tab = await open(mode, 720, 1000, 'print')
    check(`${name}, ${mode} on paper`, await tab.evaluate(`(() => {
      const contrast = ${contrastOnWhite}
      const out = []
      for (const sel of ['#cover h1', '#words h2', '#words .in > p', '.chat .me', '.chat p:not(.me)', '.artifact-claim-n', '[data-claim-words]', '[data-kicker]', '#checklist label']) {
        const el = document.querySelector(sel)
        // A printer leaves backgrounds out, so every word must read on white.
        const c = contrast(getComputedStyle(el, sel === '.artifact-claim-n' ? '::after' : null).color)
        if (c < 4.5) out.push(sel + ' is ' + c.toFixed(2) + ' to 1 on white')
      }
      const box = document.querySelector('#wide div:has(>table)')
      if (getComputedStyle(box).overflowX !== 'visible') out.push('a wide table is cut: overflow is ' + getComputedStyle(box).overflowX)
      if (box.scrollWidth > box.clientWidth + 1) out.push('a wide table is ' + box.scrollWidth + ' wide in ' + box.clientWidth)
      const shown = [...document.querySelectorAll('section.s,[data-claim-page]')].filter((s) => !s.getBoundingClientRect().height)
      if (shown.length) out.push(shown.length + ' slides or pages are missing')
      return out
    })()`))
    await picture(tab, `${mode}-print`, true)
    await tab.context().close()
  }
  await browser.close()
}
for (const f of failed) console.error(`FAIL ${f}`)
console.log(`deck-browser: ${done - failed.length} of ${done} checks passed`)
process.exit(failed.length ? 1 : 0)
