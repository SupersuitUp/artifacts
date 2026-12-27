// Real touches on a voice eCard's envelope: one tap, a fast double tap, a late triple tap, and one tap with motion turned off.
// CDP_PORT=9333 node taps.mjs <url> <out-prefix>
// Each line prints what the envelope did after the taps, and saves a picture of where it ended. One tap leaves the
// envelope open; more end on the open card; nothing may end on a closed envelope or print an error.
import { writeFileSync } from 'node:fs'
const [url, out] = process.argv.slice(2); const port = process.env.CDP_PORT ?? 9333
const run = async (name, reduced, act) => {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
  let id = 0; const wait = new Map(); const errs = []
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.text); if (d.id && wait.has(d.id)) { wait.get(d.id)(d.result ?? d.error); wait.delete(d.id) } }
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; wait.set(n, r); ws.send(JSON.stringify({ id: n, method, params })) })
  const ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  await send('Page.enable'); await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await send('Emulation.setTouchEmulationEnabled', { enabled: true }); if (reduced) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await send('Page.navigate', { url })
  for (let i = 0; i < 240; i++) { if (await ev(`!!document.querySelector('.ve-li') && [...document.images].every((i) => i.complete)`)) break; await sleep(250) }
  await sleep(2500)
  const state = () => ev(`JSON.stringify({ open: !!document.querySelector('.ve-li.is-open'), cards: document.querySelectorAll('.ve-card3d').length, running: document.getAnimations().filter((a) => a instanceof CSSTransition && a.playState === 'running').length })`)
  const tap = async () => { const [x, y] = JSON.parse(await ev(`(() => { const r = document.querySelector('.ve-left-fold').getBoundingClientRect(); return JSON.stringify([r.left + r.width / 2, r.top + r.height * 0.7]) })()`)); await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); return 'tap' }
  const log = await act({ tap, state, sleep })
  const shot = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${out}-${name}.png`, Buffer.from(shot.data, 'base64'))
  console.log(name, log.join(' | '), 'errors', errs.length); ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`)
}
await run('reduced-open', true, async ({ tap, state, sleep }) => { const l = [await state(), await tap()]; await sleep(120); l.push(await state()); await sleep(1500); l.push(await state()); return l })
await run('double-tap', false, async ({ tap, state, sleep }) => { const l = [await tap()]; await sleep(180); await tap(); l.push(await state()); await sleep(4500); l.push(await state()); return l })
await run('triple-late', false, async ({ tap, state, sleep }) => { const l = [await tap()]; await sleep(700); await tap(); await sleep(90); await tap(); l.push(await state()); await sleep(5000); l.push(await state()); return l })
await run('single', false, async ({ tap, state, sleep }) => { const l = [await tap()]; for (const w of [300, 900, 1500, 3000]) { await sleep(w); l.push(await state()) } return l })
