// Looks at a deck in real browsers, for what no test of its text can see: where things land.
//
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core npm run test:deck
//   ... npm run test:deck -- --browser webkit --out /tmp/deck --css /tmp/tailwind.css
//
// It draws scripts/fixtures/deck.md with this package's own source, as a host does, starts the same tree in
// the browser (scripts/fixtures/deck-app.tsx), and opens it in the Chromium and WebKit that
// playwright-core has downloaded. It walks every slide and opens and closes every claim. playwright-core is never a dependency of this
// package, so say where one is. `--out` writes a picture of every slide; `--css` adds a host's
// stylesheet and fonts to it. `--serve <port>` only serves the pages, for a phone or a simulator. Exits 1 naming each failure, 2 when it cannot run.
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { build, createServer } from 'vite'

const root = resolve(import.meta.dirname, '..')
const stop = (msg) => { console.error(`deck-browser: ${msg}`); process.exit(2) }
const { values: opts } = parseArgs({ options: { browser: { type: 'string', default: 'chromium,webkit' }, serve: { type: 'string' }, fits: { type: 'boolean' }, out: { type: 'string' }, css: { type: 'string', multiple: true, default: [] } } })
const where = process.env.PLAYWRIGHT_CORE
if (!where || !existsSync(join(where, 'package.json'))) stop('set PLAYWRIGHT_CORE to an installed playwright-core folder')
const playwright = createRequire(import.meta.url)(resolve(where))
if (opts.out) mkdirSync(opts.out, { recursive: true })

// What a host's Tailwind writes for the classes these checks are about, and its reset.
const HOST_CSS = `*,::before,::after{box-sizing:border-box;border:0 solid}body,h1,h2,h3,h4,p,blockquote{margin:0}ul,ol{margin:0;padding:0;list-style:none}img,video{display:block;max-width:100%;height:auto}button,input,textarea{font:inherit}a{color:inherit}
.m-0{margin:0}.p-0{padding:0}.px-4{padding-inline:1rem}.py-3{padding-block:.75rem}.my-6{margin-block:1.5rem}.list-none{list-style:none}.list-disc{list-style:disc}.pl-6{padding-left:1.5rem}.text-\\[11px\\]{font-size:11px;line-height:1.5}.text-sm{font-size:14px}.block{display:block}.grid{display:grid}.flex{display:flex}.flex-col{flex-direction:column}.items-start{align-items:flex-start}.w-full{width:100%}.min-w-0{min-width:0}.flex-1{flex:1}.shrink-0{flex-shrink:0}.h-11{height:2.75rem}.w-11{width:2.75rem}.border{border-width:1px}.rounded-lg{border-radius:8px}`

// ---- the pages ----
const settings = { root, configFile: false, logLevel: 'error', esbuild: { jsx: 'automatic' } }
// The brand pack says where its font files are on a server; in the browser nothing reads that.
const noPath = { name: 'no-path', enforce: 'pre', resolveId: (id) => (/^(node:)?path$/.test(id) ? '\0path' : null), load: (id) => (id === '\0path' ? 'export const join = (...parts) => parts.join("/")' : null) }
const APP = (await build({ ...settings, define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}', 'process.cwd': 'String' }, plugins: [noPath], build: { write: false, lib: { entry: join(root, 'scripts/fixtures/deck-app.tsx'), formats: ['iife'], name: 'deckApp' } } }))[0].output[0].code
const vite = await createServer({ ...settings, appType: 'custom', server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true } })
const { draw } = await vite.ssrLoadModule('/scripts/fixtures/deck-app.tsx')
const markdown = readFileSync(join(root, 'scripts/fixtures/deck.md'), 'utf8')
const css = opts.css.length ? opts.css.map((f) => readFileSync(f, 'utf8')).join('\n') : HOST_CSS
const LONG = 'A title that is so long that it climbs all the way up a phone, over the brightest part of the picture behind it, and still has to be read by everyone in the room'

function deck({ mode, player, title = 'What is it, and how can you benefit?', cover, md = markdown }) {
  const given = { mode, player, title, cover, md }
  const start = player ? `<script type="application/json" id="given">${JSON.stringify(given).replaceAll('<', '\\u003c')}</script><script src="app.js"></script>` : ''
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="app">${draw(given)}</div>${start}</body></html>`
}
const PAGES = {}
for (const mode of ['light', 'dark']) for (const player of [true, false]) PAGES[`${mode}-${player ? 'on' : 'off'}`] = deck({ mode, player, cover: 'room.svg' })
for (const player of [true, false]) PAGES[`white-${player ? 'on' : 'off'}`] = deck({ mode: 'light', player, title: LONG, cover: 'white.svg', md: 'Words of its own.\n\n## Next one\n' })
const svg = (fill) => `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="1600" height="1000" fill="${fill}"/></svg>`
await vite.close()

if (opts.serve) {
  const { createServer: listen } = await import('node:http')
  listen((req, res) => {
    const file = new URL(req.url, 'http://x').pathname.slice(1)
    const found = file === 'app.js' ? ['text/javascript', APP] : PAGES[file] ? ['text/html', PAGES[file]] : file.endsWith('.svg') ? ['image/svg+xml', svg('#8a7a66')] : null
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

// ---- the checks ----
const failed = []
let done = 0
const check = (name, faults) => { done++; if (faults.length) failed.push(`${name}: ${faults.join('; ')}`) }

for (const name of opts.browser.split(',')) {
  const browser = await playwright[name].launch().catch((e) => stop(`${name} does not start: ${e.message.split('\n')[0]}`))
  const open = async (page, width, height, media = 'screen', reducedMotion = 'reduce') => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion })
    await ctx.route('**/*', (r) => {
      const file = new URL(r.request().url()).pathname.slice(1)
      if (file === 'app.js') return r.fulfill({ contentType: 'text/javascript', body: APP })
      if (PAGES[file]) return r.fulfill({ contentType: 'text/html', body: PAGES[file] })
      if (file === 'white.svg' || file === 'room.svg') return r.fulfill({ contentType: 'image/svg+xml', body: svg(file === 'white.svg' ? '#fff' : '#8a7a66') })
      return r.fulfill({ status: 404, body: '' })
    })
    const tab = await ctx.newPage()
    await tab.emulateMedia({ media, reducedMotion })
    await tab.goto(`http://deck.test/${page}`)
    if (page.includes("-on")) await tab.waitForFunction(() => window.__deckFit)
    return tab
  }
  const picture = async (tab, label, fullPage = false) => { if (opts.out) await tab.screenshot({ path: join(opts.out, `${name}-${label}.png`), fullPage }) }

  for (const [w, height] of [[320, 568], [375, 667], [390, 660], [1280, 800]]) {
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

  for (const [w, height] of SIZES) {
    const at = (what) => `${name} ${w}x${height}, ${what}`
    const tab = await open('light-on', w, height)
    const errors = []
    tab.on('pageerror', (e) => errors.push(e.message))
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

  for (const mode of ['light-on', 'dark-on']) {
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
