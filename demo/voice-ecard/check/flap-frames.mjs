// Frame-exact stills of the envelope flap opening (or closing), from the browser's own animation clock.
// node flap-frames.mjs <url> <out-prefix> <width> <height> <open|close> <ms,ms,ms...>
// It adds .is-open to the envelope, pauses every transition that starts, and sets them all to each
// time in turn. A slow Mac cannot blur or skip a frame this way.
import { writeFileSync } from 'node:fs'
const [url, out, w, h, dir, times] = process.argv.slice(2)
const port = process.env.CDP_PORT ?? 9333
const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
const ws = new WebSocket(t.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
let id = 0; const wait = new Map()
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { const { r, j } = wait.get(d.id); wait.delete(d.id); d.error ? j(new Error(JSON.stringify(d.error))) : r(d.result) } }
const send = (method, params = {}) => new Promise((r, j) => { const n = ++id; wait.set(n, { r, j }); ws.send(JSON.stringify({ id: n, method, params })) })
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 2, mobile: +w < 768 })
if (+w < 768) await send('Emulation.setTouchEmulationEnabled', { enabled: true })
await send('Page.navigate', { url })
for (let i = 0; i < 240; i++) { if (await ev(`!!document.querySelector('.ve-li') && [...document.images].every((i) => i.complete)`).catch(() => false)) break; await sleep(500) }
await sleep(1500)
// Everything that plays on arrival is finished, and the float is held still.
await ev(`document.getAnimations().forEach((a) => { const n = a.animationName; if (n === 've-float' || n === 've-sheen') { a.pause(); a.currentTime = 0 } else if (n) { try { a.finish() } catch {} } })`)
const set = (on) => `document.querySelector('.ve-li').classList.toggle('is-open', ${on}); document.querySelector('.ve-hover').classList.toggle('is-open', ${on}); getComputedStyle(document.querySelector('.ve-li')).opacity;`
if (dir === 'close') await ev(`${set(true)} document.getAnimations().filter((a) => a instanceof CSSTransition).forEach((a) => a.finish())`)
const list = await ev(`(() => { ${set(dir !== 'close')} window.__t = document.getAnimations().filter((a) => a instanceof CSSTransition); window.__t.forEach((a) => a.pause()); return window.__t.map((a) => (a.effect.target.className.baseVal ?? a.effect.target.className) + (a.effect.pseudoElement ?? '') + ' ' + a.transitionProperty + ' ' + JSON.stringify((({ delay, duration }) => ({ delay, duration }))(a.effect.getTiming()))) })()`)
console.log(list.join('\n'))
for (const ms of times.split(',').map(Number)) {
  await ev(`new Promise((r) => { window.__t.forEach((a) => { a.currentTime = ${ms} }); requestAnimationFrame(() => requestAnimationFrame(r)) })`)
  const shot = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${out}-${dir}-${String(ms).padStart(4, '0')}.png`, Buffer.from(shot.data, 'base64'))
}
await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`)
ws.close()
