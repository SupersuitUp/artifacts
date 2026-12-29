// A deck on a hub that is really served: the part of scripts/deck-browser.mjs that `--hub` runs alone.
//
// It copies scripts/fixtures/hub (a small Next app) to test/.deck-hub-<process>/, compiles this package into it,
// runs `next build` once, and starts it twice: with decks on, and with decks off. Each browser gets the hub and
// the other sites under names of their own (`https://hub.test`), from a proxy of this script. That proxy
// answers for those names and refuses every other one, so no reader's page can call the outside; the hub's own
// build and server are held to this computer by scripts/fixtures/hub/no-network.cjs. Both write down what they
// refused, and a check reads it. Everything started here is stopped again when it ends, fails or is interrupted.
//
// A forced kill (`kill -9`) lets nothing be tidied. It leaves the folder test/.deck-hub-<process>/, with the key
// made for that run, and the two `next start` processes that serve from it (or the `next build`), each the head of
// a group of its own; the browsers end by themselves. To tidy: `lsof -t +D test/.deck-hub-<process>` names those
// processes, and after them the folder can go.
import { execFileSync, spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer, request as ask } from 'node:http'
import { createServer as createSecureServer } from 'node:https'
import { connect } from 'node:net'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const fixture = join(root, 'scripts/fixtures/hub')
const HUB = 'https://hub.test', OFF = 'https://off.test', MEDIA = 'https://media.test'
const SITES = ['allows.test', 'refuses.test', 'moves.test', 'member.test', 'loops.test']
const NAMES = ['hub.test', 'off.test', 'media.test', ...SITES]
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/** Starts it all. What it gives back has `stop`, which may be called twice. */
export async function startHub(css) {
  const app = join(root, `test/.deck-hub-${process.pid}`)
  const undo = []
  let stopped = false
  const stop = () => {
    if (stopped) return
    stopped = true
    for (const one of undo.reverse()) try { one() } catch { /* it is gone already */ }
  }
  const onSignal = () => { stop(); process.exit(130) }
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(s, onSignal)
  process.once('exit', stop)
  try {
    undo.push(() => rmSync(app, { recursive: true, force: true }))
    cpSync(fixture, app, { recursive: true })
    // What else a host's Tailwind has, for the comments: their marks stand at their words.
    writeFileSync(join(app, 'app/globals.css'), `${css}\n.relative{position:relative}.absolute{position:absolute}.fixed{position:fixed}.z-30{z-index:30}.z-40{z-index:40}.z-50{z-index:50}`)
    const pkg = join(app, 'node_modules/@supersuit/artifacts')
    mkdirSync(pkg, { recursive: true })
    execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', root, '--outDir', join(pkg, 'lib')], { stdio: 'inherit' })
    cpSync(join(root, 'package.json'), join(pkg, 'package.json'))
    for (const d of ['fonts', 'vendor']) if (existsSync(join(root, d))) symlinkSync(join(root, d), join(pkg, d))

    // ---- the hub, built once and served twice ----
    const refusedByHub = join(app, 'refused.txt')
    writeFileSync(refusedByHub, '')
    const secret = randomBytes(24).toString('hex')
    const env = {
      PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR ?? '/tmp', NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
      NODE_OPTIONS: `--require ${JSON.stringify(join(app, 'no-network.cjs'))}`, HUB_REFUSED: refusedByHub, HUB_SECRET: secret, HUB_MEDIA: MEDIA, HUB_SITE: HUB, HUB_DECKS: 'on',
    }
    const next = join(root, 'node_modules/next/dist/bin/next')
    const run = (args, more = {}) => {
      const child = spawn(process.execPath, [next, ...args], { cwd: app, env: { ...env, ...more }, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
      let said = ''
      for (const from of [child.stdout, child.stderr]) from.on('data', (d) => { said = (said + d).slice(-6000) })
      // The whole group, for Next starts others. It is this script's own: `detached` made it.
      const kill = () => process.kill(-child.pid, 'SIGKILL')
      undo.push(kill)
      // Once all of it has ended, its number can be given to somebody else's process.
      const over = new Promise((r) => child.once('close', (code) => { if (undo.includes(kill)) undo.splice(undo.indexOf(kill), 1); r(code) }))
      return { over, said: () => said }
    }
    const build = run(['build'])
    if (await build.over !== 0) throw new Error(`the hub does not build:\n${build.said()}`)
    const serve = async (more) => {
      const s = run(['start', '-p', '0', '-H', '127.0.0.1'], more)
      for (const until = Date.now() + 60_000; Date.now() < until; await wait(100)) {
        const port = /http:\/\/127\.0\.0\.1:(\d+)/.exec(s.said())?.[1]
        if (port && port !== '0' && await fetch(`http://127.0.0.1:${port}/api/artifacts/none/views`).then(() => true, () => false)) return { port: Number(port), said: s.said }
      }
      throw new Error(`the hub does not start:\n${s.said()}`)
    }
    const [on, off] = await Promise.all([serve({}), serve({ HUB_SITE: OFF, HUB_DECKS: 'off' })])

    // ---- the other sites ----
    const heard = []
    /** What the hub itself was asked, by address. */
    const calls = []
    const film = readFileSync(join(root, 'scripts/fixtures/film.mp4'))
    const picture = (fill, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="780" height="${h}"><rect width="780" height="${h}" fill="${fill}"/><text x="40" y="90" font-size="50" fill="#fff">A picture</text></svg>`
    const page = (title, body, script = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body style="margin:0;font:18px/1.5 Georgia,serif;background:#f3faf6"><h1>${title}</h1>${body}<script>
      const tried = []
      const attempt = (what, run) => { try { run(); tried.push(what + ' allowed') } catch { tried.push(what + ' refused') } }
      attempt('reads', () => { if (!top.location.href) throw 0 })
      attempt('storage', () => { if (top === self || !top.localStorage) throw 0 })
      const told = { referrer: document.referrer, name: window.name, above: [...(location.ancestorOrigins ?? [])], tried }
      if (top !== self) navigator.sendBeacon('/told', JSON.stringify(told))
      ${script}</script></body></html>`
    const media = (url, req, res) => {
      if (url.pathname === '/room.svg') return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end(picture('#5a6b62', 500))
      if (url.pathname === '/numbers.svg') return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end(picture('#0d5c46', 3400))
      const [, id, stored] = url.pathname.split('/')
      const until = url.searchParams.get('until')
      const good = Number(until) > Date.now() && url.searchParams.get('sig') === createHmac('sha256', secret).update(`${id}/${stored}/${until}`).digest('hex')
      if (!good) return res.writeHead(403).end()
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '')
      const from = m ? Number(m[1]) : 0, to = m?.[2] ? Math.min(Number(m[2]), film.length - 1) : film.length - 1
      res.writeHead(m ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': to - from + 1, ...(m ? { 'content-range': `bytes ${from}-${to}/${film.length}` } : {}) }).end(film.subarray(from, to + 1))
    }
    const site = (host, url, req, res) => {
      const html = (body, headers = {}) => res.writeHead(200, { 'content-type': 'text/html', ...headers }).end(body)
      if (host === 'refuses.test') return html(page('A page that will not be framed', '<p>Prices</p>'), { 'x-frame-options': 'DENY' })
      if (host === 'moves.test') return url.pathname === '/start'
        // It goes on to a second page by itself. That one tries to take the deck along by itself, which a browser
        // stops, and again once the reader has pressed in it, which only the frame's own rules stop.
        ? html(page('A page that moves', '<p>One moment</p>', "setTimeout(() => { location.href = '/second' }, 400)"))
        : html(page('The second page', '<p>You are somewhere else</p>', `const take = () => { try { top.location.href = 'https://moves.test/taken' } catch {} }
          take()
          addEventListener('click', () => { navigator.sendBeacon('/pressed'); take() })`))
      // Both lead to a page of the hub: one by itself, and one by a link that the reader follows in the frame.
      if (host === 'loops.test') return url.pathname.startsWith('/to/')
        ? res.writeHead(302, { location: `${HUB}/${url.pathname.slice(4)}` }).end()
        : html(page('A page with a way back', `<p><a href="${HUB}/${url.pathname.slice(6)}" style="display:block;height:900px">Go to the hub</a></p>`))
      if (host === 'member.test') {
        if (url.pathname === '/sign-in') return html(page('Signed in', ''), { 'set-cookie': 'member=ana; Path=/; Secure; HttpOnly; SameSite=None' })
        return html(page(/member=ana/.test(req.headers.cookie ?? '') ? 'Welcome back, Ana' : 'Everybody sees this', ''))
      }
      return html(page("Dana's numbers", Array.from({ length: 30 }, (_, i) => `<p>Week ${i + 1}: ${40 + i * 3} calls answered</p>`).join('')))
    }

    // One server with a certificate made for this run, behind a proxy that knows these names alone.
    const conf = join(app, 'names.cnf')
    writeFileSync(conf, `[req]\ndistinguished_name=n\nx509_extensions=e\nprompt=no\n[n]\nCN=hub.test\n[e]\nsubjectAltName=${NAMES.map((n) => `DNS:${n}`).join(',')}\n`)
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-config', conf, '-keyout', join(app, 'key.pem'), '-out', join(app, 'cert.pem')], { stdio: 'ignore' })
    const secure = createSecureServer({ key: readFileSync(join(app, 'key.pem')), cert: readFileSync(join(app, 'cert.pem')) }, (req, res) => {
      const host = (req.headers.host ?? '').split(':')[0]
      const url = new URL(req.url, `https://${host}`)
      const to = host === 'hub.test' ? on.port : host === 'off.test' ? off.port : null
      if (to) {
        calls.push(`${req.method} ${req.url}`)
        const up = ask({ host: '127.0.0.1', port: to, method: req.method, path: req.url, headers: { ...req.headers, 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.7' } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res) })
        up.on('error', () => res.destroy())
        // What a closed tab has sent still arrives, as it does behind a host's own proxy.
        res.on('close', () => { if (req.method === 'GET') up.destroy() })
        return req.pipe(up)
      }
      let body = ''
      req.on('data', (d) => { body += d })
      req.on('end', () => {
        // Everything another site is told by a reader's browser.
        heard.push({ host, path: req.url, agent: req.headers['user-agent'] ?? '', headers: { ...req.headers }, body })
        if (req.method === 'POST') return res.writeHead(204).end()
        return host === 'media.test' ? media(url, req, res) : site(host, url, req, res)
      })
    })
    secure.on('tlsClientError', () => {})
    const listen = (s) => new Promise((r, no) => { s.once('error', no); s.listen(0, '127.0.0.1', () => r(s.address().port)) })
    const securePort = await listen(secure)
    const refused = []
    const open = new Set()
    const proxy = createServer((req, res) => { refused.push(req.url); res.writeHead(403).end() })
    proxy.on('connect', (req, socket) => {
      const [host, port] = req.url.split(':')
      open.add(socket)
      socket.on('close', () => open.delete(socket)).on('error', () => {})
      if (!NAMES.includes(host) || port !== '443') { refused.push(host); return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n') }
      const to = connect(securePort, '127.0.0.1', () => { socket.write('HTTP/1.1 200 OK\r\n\r\n'); to.pipe(socket); socket.pipe(to) })
      to.on('error', () => socket.destroy())
      socket.on('close', () => to.destroy())
    })
    const proxyPort = await listen(proxy)
    undo.push(() => { for (const s of open) s.destroy(); proxy.close(); secure.close(); secure.closeAllConnections() })

    // ---- what the owner's computer does ----
    const { mintGrant, GRANT_COOKIE } = await import(pathToFileURL(join(pkg, 'lib/artifacts/reader.js')).href)
    const api = async (port, method, path, body) => {
      const r = await fetch(`http://127.0.0.1:${port}/api/artifacts${path}`, { method, headers: { authorization: `Bearer ${secret}`, ...(body && typeof body !== 'string' ? { 'content-type': 'application/json' } : {}) }, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) })
      return { status: r.status, body: await r.json().catch(() => null) }
    }
    const grant = (email, name) => ({ name: GRANT_COOKIE, value: mintGrant(secret, { uid: name.toLowerCase(), email, name, member: true }), domain: 'hub.test', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' })
    return {
      stop, heard, calls, refused, grant,
      proxy: { server: `http://127.0.0.1:${proxyPort}` },
      refusedByHub: () => readFileSync(refusedByHub, 'utf8').split('\n').filter(Boolean),
      api: (...a) => api(on.port, ...a), offApi: (...a) => api(off.port, ...a),
      said: () => on.said(),
    }
  } catch (e) { stop(); throw e }
}
export { HUB, OFF, MEDIA, NAMES, SITES }
