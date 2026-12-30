// What a person does on a hub that is really served (deck-hub.mjs starts it): Ana reads a deck by her own link,
// Dana, who owns it, presents it and reads who read it, and others come by phone, with a password, with no scripts, or by a
// link that is shut. Each browser gets decks of its own, so two can walk at once.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { HUB, MEDIA, NAMES as KNOWN, OFF, SITES } from './deck-hub.mjs'

const fixture = resolve(import.meta.dirname, 'fixtures/hub')
const read = (f) => readFileSync(join(fixture, f), 'utf8')
const DECK = read('deck.md'), PAGE = read('page.md')
const PASSWORD = 'maple-river-42'
const NAMES = ['cover', 'what', 'three', 'sees', 'others', 'long', 'end']
/** The claims in the order of their marks: a claim that is made on two slides has two numbers. */
const MARKS = ['knows', 'asks', 'costs', 'knows', 'stop', 'numbers', 'refuses', 'moves', 'member', 'stop']
const QUESTION = 'Can Dana keep the old files?'
/** Words that only the presenter may have, and names that only the scripts of a deck in use hold. The bar's few lines
 *  are in every page of a host (deck-bar.tsx), as was decided: a bundler puts them there. */
const SECRET_WORDS = /let them read the title|show the list of calls/
const PLAYER_CODE = ['data-claim-done', 'data-deck-question'], DECK_CODE = [...PLAYER_CODE, 'data-notes-say', 'data-deck-numbers']
const inWords = (n) => (n < 60 ? `${n} s` : n % 60 ? `${Math.floor(n / 60)} min ${n % 60} s` : `${n / 60} min`)
/** Whether the words have that time whole: 3 s is not in 13 s, nor in 1 min 3 s. */
const hasTime = (words, n) => new RegExp(`(?<!\\d|\\d min )${inWords(n)}(?! \\d+ s|\\w)`).test(words ?? '')

const same = (what, got, want) => (JSON.stringify(got) === JSON.stringify(want) ? [] : [`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`])
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(what, ms = 8000) {
  for (const end = Date.now() + ms; ; await wait(100)) { const got = await what(); if (got || Date.now() > end) return got }
}

export async function walkHub({ hub, browser, name, check, picture, hears, swipeDown, note = () => {} }) {
  const at = (what) => `${name}, a served hub, ${what}`
  const publish = async (md) => { const r = await hub.api('POST', '', md); if (r.status !== 201) throw new Error(`publishing answers ${r.status}: ${JSON.stringify(r.body)}`); return r.body.id }
  let id
  const page = await publish(PAGE)
  const locked = await publish(DECK.replace('links: per-reader\nmedia: private\n', `password: ${PASSWORD}\n`).replace(/\n *!\[sound: [^\n]*\n/, '\n'))
  const linkFor = async (label, more = {}) => (await hub.api('POST', `/${id}/recipients`, { add: [{ label, ...more }] })).body.added[0].url
  const views = async () => (await hub.api('GET', `/${id}/views`)).body
  const rowOf = (v, who) => v.recipients.find((r) => r.label === who)

  const asked = new Set(), errors = [], contexts = []
  const open = async ({ width = 1280, height = 800, phone = false, owner = false, ...more } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', ignoreHTTPSErrors: true, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), ...more })
    contexts.push(ctx)
    ctx.on('request', (r) => { if (/^https?:/.test(r.url())) asked.add(new URL(r.url()).host) })
    if (owner) await ctx.addCookies([hub.grant('dana@example.com', 'Dana')])
    return ctx
  }
  const plays = 'html[data-deck-on] section.s.on'
  /** The player takes the claim's step out of the browser's history as a claim closes, and that stops whatever starts in the same moment. */
  const move = async (tab, url) => { await tab.waitForTimeout(500); await tab.goto(url).catch(() => tab.goto(url)) }
  const go = async (ctx, url, ready = plays) => {
    const tab = await ctx.newPage()
    tab.on('pageerror', (e) => { const n = errors.length; hears(errors)(e); if (errors.length > n) errors[n] += ` (${new URL(tab.url()).pathname}${new URL(tab.url()).hash}: ${(e.stack ?? '').split('\n').slice(0, 3).join(' < ').slice(0, 200)})` })
    await tab.goto(url)
    if (ready) await tab.waitForSelector(ready)
    return tab
  }
  const place = (tab) => tab.evaluate(() => [document.querySelector('section.s.on')?.id, document.querySelector('[data-claim-page][data-open]')?.dataset.claimPage ?? ''].join('/'))
  const onSlide = (tab, want) => tab.waitForFunction((w) => document.querySelector('section.s.on')?.id === w, want, { timeout: 10_000 })
  const openClaim = async (tab, claim) => {
    await tab.locator(`section.s.on a.artifact-claim[href$="/${claim}"]`).first().click().catch(async (e) => {
      const stood = await tab.evaluate(() => [location.pathname + location.hash, document.querySelector('section.s.on')?.id, document.querySelector('[data-open]')?.dataset.claimPage, document.readyState, history.length].join(' ')).catch((x) => x.message)
      throw new Error(`the claim ${claim} cannot be pressed; the deck stood at ${stood}: ${e.message.split('\n')[0]}`)
    })
    await tab.waitForSelector(`[data-claim-page="${claim}"][data-open]`)
  }
  const closed = (tab) => tab.waitForFunction(() => !document.querySelector('[data-claim-page][data-open]'), null, { timeout: 5000 }).then(() => [], () => ['the claim stays open'])
  /** What the other sites heard from this browser since `from`: two browsers walk at once. */
  const isMine = (agent) => /Chrome\//.test(agent) === (name === 'chromium')
  const heardOf = (host, from = 0) => hub.heard.slice(from).filter((h) => h.host === host && isMine(h.agent))
  const contents = (tab, url) => tab.evaluate(async (u) => (await fetch(u)).text(), url)

  // ---- Ana's visit, and the numbers that it leaves ----
  /** One whole visit. A busy browser can end a closed tab before the page has sent its last report. This script
   *  sends a message of its own just after that report: when that one arrives and the report does not, the fault is ours. */
  const visit = async () => {
    // A deck of its own each time, so that no visit is counted with another.
    id = await publish(DECK)
    const url = await linkFor(who), ctx = await open(), left = `/api/artifacts/none/left-${id}`
    const tab = await go(ctx, url)
    const spent = {}
    let now = 'cover', since = Date.now()
    const moves = (to) => { spent[now] = (spent[now] ?? 0) + (Date.now() - since) / 1000; now = to; since = Date.now() }
    await tab.waitForTimeout(3200)
    // Ahead, by a slide's number, and back again.
    await tab.keyboard.press('5'); await tab.keyboard.press('Enter'); await onSlide(tab, 'others'); moves('others')
    await tab.waitForTimeout(2600)
    await tab.keyboard.press('ArrowLeft'); await onSlide(tab, 'sees'); moves('sees')
    await tab.waitForTimeout(1600)
    await tab.keyboard.press('ArrowLeft'); await onSlide(tab, 'three'); moves('three')
    await tab.waitForTimeout(3100)
    for (const ms of [2400, 3300]) {
      await openClaim(tab, 'costs'); moves('three/costs')
      await tab.waitForTimeout(ms)
      await tab.click('[data-open] [data-claim-close]'); await closed(tab); moves('three')
      await tab.waitForTimeout(1500)
    }
    await tab.evaluate((to) => { addEventListener('pagehide', () => navigator.sendBeacon(to)) }, left)
    moves('')
    const counted = async () => rowOf(await views(), who)?.activeSeconds ?? 0
    const had = await counted()
    const before = hub.calls.length, shut = Date.now()
    await tab.close()
    const came = (end) => hub.calls.slice(before).some((c) => c.endsWith(end))
    let ours = null, theirs = null
    const complete = await until(async () => {
      if (came(`/${id}/seen`)) ours ??= Date.now() - shut
      if (came(left)) theirs ??= Date.now() - shut
      if (ours === null && theirs === null && Date.now() - shut > 8000) return 'lost'
      return (await counted()) > had
    }, 40_000)
    const said = `her last report came after ${ours ?? 'no'} ms, this script's own message after ${theirs ?? 'no'} ms, and it was ${complete === true ? 'counted' : 'not counted'} after ${Date.now() - shut} ms`
    return { url, ctx, spent, said, lost: complete === 'lost', first: await views() }
  }
  const who = 'Ana'
  let ana
  for (let i = 1; i <= 4 && (!ana || ana.lost); i++) {
    if (i > 1) note(at(`the browser ended the closed tab before its last report, so the visit is made again (${i} of 4)`))
    ana = await visit()
  }
  note(at(ana.said))
  const first = rowOf(ana.first, who)
  const secondsOf = (r) => Object.fromEntries((r?.deck?.rows ?? []).map((x) => [x.place, x.seconds]))
  const near = (got, spent) => Object.entries(spent).flatMap(([p, s]) => (Math.abs((got[p] ?? 0) - s) <= 1.6 ? [] : [`${p} has ${got[p]} s of ${s.toFixed(1)}`]))
  check(at("Ana's visit gives her numbers"), [
    ...same('the slides and claims', first?.deck?.rows.map((r) => r.place), ['cover', 'three', 'three/costs', 'sees', 'others']),
    ...near(secondsOf(first), ana.spent),
    ...same('opened by a tap', first?.deck?.rows.map((r) => r.tapped), [0, 0, 2, 0, 0]),
    ...same('how far', [first?.deck?.furthest, first?.deck?.of, first?.deck?.reachedEnd, first?.deck?.last?.place], [5, 7, false, 'three']),
    ...same('visits', first?.opens.map((o) => o.device === first.opens[0].device), [true]),
    // Each of the five places is in whole seconds.
    ...(Math.abs(first.activeSeconds - Object.values(secondsOf(first)).reduce((a, b) => a + b, 0)) <= 5 ? [] : [`in all ${first.activeSeconds} s, and its places are ${JSON.stringify(secondsOf(first))}`]),
  ])
  // She comes back, by the address alone, and goes to the end.
  const again = await go(ana.ctx, `${HUB}/${id}`)
  await again.waitForTimeout(3200)
  await again.keyboard.press('End'); await onSlide(again, 'end')
  await again.waitForTimeout(2200)
  await again.goto('about:blank')
  const back = rowOf(await until(async () => { const v = await views(); return rowOf(v, who).deck.reachedEnd && v }) ?? await views(), who)
  check(at('and her second visit adds to them'), [
    ...same('visits', back.opens.length, 2), ...same('devices', back.devices, 1), ...same('how far', [back.deck.furthest, back.deck.reachedEnd, back.deck.last.place], [7, true, 'end']),
    ...near(secondsOf(back), { ...ana.spent, cover: ana.spent.cover + 3.2, end: 2.2 }), ...same('opened by a tap', back.deck.rows.find((r) => r.place === 'three/costs').tapped, 2),
  ])

  // ---- a question from a slide ----
  await move(again, `${HUB}/${id}#three`); await again.waitForSelector(plays)
  await again.click('[data-deck-ask]')
  await again.keyboard.type(QUESTION)
  await again.evaluate(() => { const b = document.querySelector('[data-deck-question] [type=submit]'); b.click(); b.click() })
  const sent = await until(() => again.evaluate(() => { const t = document.querySelector('[data-deck-question] [role=status]')?.textContent; return /^Sent/.test(t ?? '') && t }))
  await picture(again, 'question')
  await again.reload(); await again.waitForSelector(plays)
  await again.keyboard.press('End'); await onSlide(again, 'end')
  const listed = await until(() => again.evaluate(() => [...document.querySelectorAll('#end [data-deck-asked] li p')].map((p) => p.textContent).join('|')))
  const kept = (await hub.api('GET', `/${id}/responses`)).body.responses.filter((r) => r.slot === 'comments')
  check(at('a question is sent once, and is on her last slide'), [...same('the box says', sent, 'Sent to Dana.'), ...same('kept on the hub', kept.map((r) => r.value.body), [QUESTION]), ...same('the last slide', listed, QUESTION)])

  // Ana leaves before Dana looks: what an open page still reports would change the numbers between two looks at them.
  await again.goto('about:blank')
  let last = await views()
  for (let i = 0; i < 20; i++) { await wait(1000); const v = await views(); if (JSON.stringify(v) === JSON.stringify(last)) break; last = v }

  // ---- Dana, who owns it ----
  const dana = await open({ owner: true })
  const talk = await go(dana, `${HUB}/${id}`)
  await talk.click('[data-page-menu-button]')
  await talk.getByRole('menuitem', { name: /^Owner view/ }).click()
  await talk.waitForSelector('[data-owner-panel] [data-deck-numbers]')
  await talk.waitForTimeout(300)
  await picture(talk, 'who-read-it')
  const panel = await talk.evaluate(() => {
    // Two pieces of text that stand side by side are not one number.
    const words = (el) => { const out = [], all = el && document.createTreeWalker(el, NodeFilter.SHOW_TEXT); while (all?.nextNode()) out.push(all.currentNode.data); return out.join(' | ') }
    return { text: words(document.querySelector('[data-owner-panel]')), rows: Object.fromEntries([...document.querySelectorAll('[data-owner-panel] [data-all-slides] [data-slide-row]')].map((r) => [r.dataset.slideRow, words(r)])), claim: words(document.querySelector('[data-owner-panel] [data-claim-row="three/costs"]')) }
  })
  const now = rowOf(await views(), who)
  check(at("the owner's page says who read it in words"), [
    ...['cover', 'three', 'sees', 'others', 'end'].flatMap((p) => (hasTime(panel.rows[p], secondsOf(now)[p]) ? [] : [`${p} has no "${inWords(secondsOf(now)[p])}": ${panel.rows[p]}`])),
    ...(panel.text.includes(who) && hasTime(panel.text, now.activeSeconds) ? [] : [`no ${who} with "${inWords(now.activeSeconds)}"`]),
    ...(/\b2 times/.test(panel.claim) && hasTime(panel.claim, secondsOf(now)['three/costs']) ? [] : [`the claim says: ${panel.claim}`]),
    ...(panel.text.includes(QUESTION) || /\b1[\s|]*comment for you/.test(panel.text) ? [] : ['her question is not counted']),
  ])
  await move(talk, `${HUB}/${id}?view=page`)
  await talk.waitForSelector('[data-comment-pin]')
  await talk.locator('[data-comment-pin]').first().click()
  const times = await until(() => talk.evaluate((q) => document.body.innerText.split(q).length - 1, QUESTION))
  const under = () => talk.evaluate(() => { const y = (el) => el.getBoundingClientRect().top; const pin = y(document.querySelector('[data-comment-pin]')); return ['three', 'sees'].map((id) => Math.round(pin - y(document.getElementById(id)))) })
  const [below, above] = await until(async () => { const [a, b] = await under(); return a >= -30 && b < 0 && [a, b] }) || await under()
  await picture(talk, 'comment')
  check(at("it is the owner's comment, once, at its slide"), [...same('pins', await talk.locator('[data-comment-pin]').count(), 1), ...same('times on the page', times, 1), ...(below >= -30 && above < 0 ? [] : [`its mark is ${below} px under its slide's heading, and ${above} px under the next`])])

  // Her notes, in a second window.
  await move(talk, `${HUB}/${id}`); await talk.waitForSelector(plays)
  const notes = await go(dana, `${HUB}/${id}?notes=1`, '[data-notes-count]')
  const seen = (tab, what, want, get) => until(async () => JSON.stringify(await tab.evaluate(get)) === JSON.stringify(want), 12_000).then(async (ok) => (ok ? [] : [`${what}: ${JSON.stringify(await tab.evaluate(get))}, not ${JSON.stringify(want)}`]))
  const count = () => [document.querySelector('[data-notes-count]').textContent, document.querySelector('[aria-pressed="true"] span')?.textContent ?? '']
  const hash = () => location.hash
  const together = []
  await talk.keyboard.press('ArrowRight'); together.push(...await seen(notes, 'the notes follow', ['2 / 7', ''], count))
  await openClaim(talk, 'knows'); together.push(...await seen(notes, 'the notes follow a claim', ['2 / 7', 'knows your work'], count))
  together.push(...(SECRET_WORDS.test(await notes.evaluate(() => document.body.innerText)) ? [] : ["the presenter's words are not in the notes"]))
  await picture(notes, 'notes')
  await talk.click('[data-open] [data-claim-close]')
  await notes.keyboard.press('ArrowRight'); together.push(...await seen(talk, 'the deck follows', '#three', hash), ...await seen(notes, 'the same slide', ['3 / 7', ''], count))
  check(at('the notes and the deck are on one slide'), together)
  // By her own link, in a browser where she is not signed in: the link alone says that she is the owner.
  const ownLink = await linkFor('Dana', { owner: true })
  const countedBefore = JSON.stringify(await views()), callsBefore = hub.calls.length
  const phone = await go(await open(), ownLink)
  await phone.keyboard.press('ArrowRight'); await onSlide(phone, 'what')
  await phone.waitForTimeout(3500)
  await phone.goto('about:blank')
  await wait(1500)
  const hers0 = (await hub.api('GET', `/${id}/recipients`)).body.recipients.find((r) => r.label === 'Dana')
  check(at("the owner's own visit by her link, signed out, counts for nothing"), [
    ...same('her link', hers0 && [hers0.owner, hers0.revoked], [true, false]), ...same('the numbers', JSON.stringify(await views()) === countedBefore, true),
    ...same('what her page reported', hub.calls.slice(callsBefore).filter((c) => c.endsWith(`/${id}/seen`)), []),
  ])

  // ---- Ben, and the pages of other people ----
  const benLink = await linkFor('Ben')
  const ben = await open()
  const from = hub.heard.length
  const member = await go(ben, 'https://member.test/sign-in', null)
  await member.goto('https://member.test/home')
  const asMember = await member.textContent('h1')
  await member.close()
  const tab = await go(ben, `${benLink}#sees`)
  /** The words in the frame, or null where the browser shows none. */
  const framed = async () => { const f = tab.frames().find((x) => x !== tab.mainFrame() && x.url() !== 'about:blank'); return f ? f.evaluate(() => document.querySelector('h1')?.textContent ?? '').catch(() => null) : null }
  await openClaim(tab, 'numbers')
  const shown = await until(async () => (await framed()) === "Dana's numbers" && "Dana's numbers")
  const told = await until(() => heardOf('allows.test', from).find((h) => h.path === '/told'))
  await picture(tab, 'framed')
  const toldOf = JSON.parse(told?.body ?? '{}')
  check(at('a page that may be framed is live'), [...same('it shows', shown, "Dana's numbers"), ...same('it was told', toldOf.referrer, `${HUB}/`)])
  // Any page of another site is held to this by the browser itself. What our own rules hold is tried on the page that moves.
  check(at('the browser lets it read nothing of the deck'), same('it tried', toldOf.tried, ['reads refused', 'storage refused']))
  // The owner's page has the text of its file, for "Copy the markdown". A reader's has none of the presenter's words.
  const hers = await contents(tab, `/${id}`), asPage = await contents(tab, `/${id}?view=page`)
  check(at("the presenter's words never reach a reader"), [...(SECRET_WORDS.test(hers + asPage) ? ['they do'] : []), ...(hers.includes('Nothing goes out before you say so') ? [] : ['this was no deck'])])
  const frames = async (want) => ((await until(async () => (await tab.locator('iframe').count()) === want, 3000)) ? [] : [`frames: ${await tab.locator('iframe').count()}, not ${want}`])
  await tab.click('[data-open] [data-claim-close]')
  check(at('and is gone when the claim closes'), [...await closed(tab), ...await frames(0)])

  await tab.keyboard.press('ArrowRight'); await onSlide(tab, 'others')
  await openClaim(tab, 'refuses')
  await until(() => heardOf('refuses.test', from).length)
  await tab.waitForTimeout(800)
  const refusal = [...((await framed()) === 'A page that will not be framed' ? ['it was framed'] : [])]
  await picture(tab, 'refuses')
  await tab.getByRole('button', { name: 'See the saved copy' }).click()
  refusal.push(...(await until(() => tab.evaluate(() => document.querySelector('[data-open] [data-web-page] img')?.naturalHeight > 1000)) ? [] : ['the saved copy does not show']))
  refusal.push(...same('Open the page', await tab.getAttribute('[data-open] [data-web-head] a', 'href'), 'https://refuses.test/prices'))
  await tab.click('[data-open] [data-claim-close]')
  check(at('a page that refuses leaves its saved copy'), [...refusal, ...await closed(tab)])

  // The page that moves on by itself, and pulls at the deck each time.
  for (const [by, close] of [['the X', () => tab.click('[data-open] [data-claim-close]')], ['a swipe', () => tab.evaluate(swipeDown)], ['a click on the slide, then Escape,', async () => { await tab.mouse.click(40, 60); await tab.keyboard.press('Escape') }]]) {
    const before = heardOf('moves.test', from).length
    await openClaim(tab, 'moves')
    const second = await until(() => heardOf('moves.test', from).slice(before).some((h) => h.path === '/second'))
    // It is let do what a pressed page may, so that it is our own rules that stop it.
    await tab.waitForTimeout(300)
    const at0 = await tab.locator('[data-open] iframe').boundingBox()
    await tab.mouse.click(at0.x + at0.width / 2, at0.y + at0.height / 2)
    const pressed = await until(() => heardOf('moves.test', from).slice(before).some((h) => h.path === '/pressed'))
    await tab.waitForTimeout(900)
    const name = at(`a page that the reader pressed in cannot move the deck, and ${by} closes it`)
    if (!tab.url().startsWith(`${HUB}/`)) {
      check(name, [`it took the reader to ${tab.url()}`])
      await move(tab, `${HUB}/${id}#others`)
      continue
    }
    const faults = [...(second ? [] : ['it did not move on']), ...(pressed ? [] : ['the reader did not press in it']), ...same('the deck', await place(tab), 'others/moves'), ...same('taken', heardOf('moves.test', from).filter((h) => h.path === '/taken').length, 0)]
    await close()
    check(name, [...faults, ...await closed(tab), ...same('then', await place(tab), 'others/'), ...await frames(0)])
  }

  // From the keyboard: the step back that takes the claim out of the history must not take the keys from the bar.
  const typed = await go(ben, `${HUB}/${id}#three`), held = []
  for (const from of ['the bar', 'the claim']) {
    await move(typed, `${HUB}/${id}#three`); await onSlide(typed, 'three')
    await openClaim(typed, 'costs')
    if (from === 'the bar') { await typed.focus('#next'); await typed.keyboard.press('Enter') } else await typed.keyboard.press('ArrowRight')
    await onSlide(typed, 'sees')
    await typed.waitForTimeout(900)
    held.push(...same(`from ${from}`, await typed.evaluate(() => [document.querySelector('section.s.on').id, document.activeElement.id]), ['sees', from === 'the bar' ? 'next' : 'sees']))
  }
  check(at('the next slide with a claim open keeps the keys'), held)
  await typed.close()

  // A page of the hub itself has power over the deck around it, however it came into the frame.
  const loops = await publish(`---\ntitle: Round trip\nsummary: Two claims.\nformat: deck\n---\n\n## It [comes back][^back], or [has a way back][^way] {#trip}\n\n[^back]:\n    \`\`\`page\n    url: https://loops.test/to/${page}\n    caption: It goes to the hub\n    live: yes\n    picture: https://media.test/numbers.svg\n    taken: 2026-12-28\n    \`\`\`\n\n[^way]:\n    \`\`\`page\n    url: https://loops.test/link/${page}\n    caption: It links to the hub\n    live: yes\n    \`\`\`\n`)
  const round = await go(ben, `${HUB}/${loops}#trip`)
  for (const [claim, how] of [['back', 'an outside page that sends its reader to the hub'], ['way', 'a link to the hub that is followed in the frame']]) {
    const first = heardOf('loops.test', from).length
    await openClaim(round, claim)
    await until(() => heardOf('loops.test', from).length > first)
    // The link takes a press only once it is there.
    if (claim === 'way') {
      const led = await until(() => round.frames().find((f) => f.url().includes('loops.test/link/')))
      await led.click('a')
    }
    const off = await until(async () => (await round.locator('iframe').count()) === 0, 12_000)
    await round.waitForTimeout(300)
    await picture(round, `loops-${claim}`)
    const left = await round.evaluate(() => { const box = document.querySelector('[data-open] [data-web-page]'); return { picture: !!box?.querySelector('figure img'), live: !!box?.querySelector('[data-web-head] button'), out: box?.querySelector('[data-web-head] a')?.hostname, keys: document.activeElement?.tagName !== 'IFRAME' } })
    await round.keyboard.press('Escape')
    check(at(`${how} is taken off at once`), [...(off ? [] : ['a page of the hub stays in the frame']), ...same('what is left', left, { picture: claim === 'back', live: false, out: 'loops.test', keys: true }), ...await closed(round), ...same('the deck', new URL(round.url()).pathname, `/${loops}`)])
  }

  await openClaim(tab, 'member')
  const inFrame = await until(framed)
  await tab.getByRole('button', { name: 'See the saved copy' }).click()
  const saved = await until(() => tab.evaluate(() => document.querySelector('[data-open] [data-web-page] img')?.naturalHeight > 1000))
  await tab.click('[data-open] [data-claim-close]')
  note(at(`a member who signed in on that site sees "${asMember}" there, and "${inFrame}" in the claim`))
  check(at("a member's page shows, and its saved copy is everybody's"), [...same('there', asMember, 'Welcome back, Ana'), ...(['Welcome back, Ana', 'Everybody sees this'].includes(inFrame) ? [] : [`in the claim: ${inFrame}`]), ...(saved ? [] : ['no saved copy']), ...await closed(tab)])

  // ---- a film that only a reader's link gives ----
  await tab.keyboard.press('2'); await tab.keyboard.press('Enter'); await onSlide(tab, 'what')
  await openClaim(tab, 'knows')
  const film = await until(() => tab.evaluate(async () => {
    const v = document.querySelector('[data-open] video')
    if (!v) return null
    v.muted = true
    await v.play().catch(() => {})
    return v.currentTime > 0 && { from: new URL(v.currentSrc).origin, signed: /[?&]sig=[0-9a-f]{64}/.test(v.currentSrc) }
  }), 15_000)
  await picture(tab, 'film')
  check(at('a private film plays from a signed address'), same('it plays', film, { from: MEDIA, signed: true }))
  await tab.click('[data-open] [data-claim-close]'); await closed(tab)

  // ---- the deck as one page, and with no scripts ----
  /** The marks as they stand, and what of the slides and claims cannot be read. */
  const whole = (names) => {
    const out = []
    const clear = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility === 'visible' && Number(s.opacity) > 0.5 }
    for (const n of names) { const el = n === 'cover' ? document.querySelector('h1') : document.getElementById(n); if (!el || !clear(el) || !el.textContent.trim()) out.push(`the slide ${n} cannot be read`) }
    const claims = [...document.querySelectorAll('[data-claim-page]')]
    for (const el of claims) if (!clear(el)) out.push(`the claim ${el.dataset.claimPage} cannot be read`)
    const words = [...document.querySelectorAll('h1,h2,h3,p,li,td')].filter((x) => x.textContent.trim() && !x.closest('[data-comment-ui],dialog'))
    const hidden = words.filter((x) => !clear(x))
    if (words.length < 30 || hidden.length) out.push(`${hidden.length} of ${words.length} lines cannot be read: ${hidden.slice(0, 3).map((x) => x.textContent.slice(0, 40)).join(' / ')}`)
    if (document.documentElement.scrollWidth > innerWidth) out.push(`it is ${document.documentElement.scrollWidth} wide in ${innerWidth}`)
    const marks = [...document.querySelectorAll('.artifact-claim-n')]
    return { out, claims: claims.length, on: document.documentElement.hasAttribute('data-deck-on'), numbers: marks.map((m) => getComputedStyle(m, '::after').content.replaceAll('"', '')).join(' '), to: marks.map((m) => (m.closest('a') ?? m.parentElement.querySelector('a'))?.getAttribute('href')?.split('/').at(-1)) }
  }
  const allOfIt = (got) => [...got.out, ...same('claims', got.claims, 8), ...same('as slides', got.on, false), ...same('the numbers', got.numbers, MARKS.map((_, i) => i + 1).join(' ')), ...same('of', got.to, MARKS)]
  await move(tab, `${HUB}/${id}?view=page`)
  await tab.waitForTimeout(500)
  await picture(tab, 'one-page', true)
  check(at('as one page all of it is there, numbered straight through'), allOfIt(await tab.evaluate(whole, NAMES)))
  const quiet = await open({ javaScriptEnabled: false, width: 390, height: 844 })
  const bare = await go(quiet, await linkFor('Eve'), null)
  await picture(bare, 'no-scripts', true)
  check(at('with no scripts all of it can be read'), allOfIt(await bare.evaluate(whole, NAMES)))

  // ---- a page beside the deck ----
  const reader = await open()
  /** The page as it is drawn, with no address of its own in it, and the scripts it loads. */
  const drawn = async (url) => {
    const scripts = new Set()
    const t = await reader.newPage()
    t.on('response', (r) => { if (r.request().resourceType() === 'script' && new URL(r.url()).pathname.startsWith('/_next/')) scripts.add(r.url()) })
    await t.goto(url)
    await t.waitForLoadState('networkidle')
    const texts = await Promise.all([...scripts].map((s) => contents(t, s)))
    const body = await t.evaluate(() => {
      for (const s of document.querySelectorAll('script')) s.remove()
      // The order in which a browser lists an element's own styles says nothing.
      for (const el of document.querySelectorAll('[style]')) el.setAttribute('style', el.getAttribute('style').split(';').map((x) => x.trim()).sort().join(';'))
      return document.body.innerHTML
    })
    const out = { t, body: body.replaceAll(new URL(url).pathname.slice(1), 'ID').replaceAll(new URL(url).origin, 'HUB'), scripts: scripts.size, deck: DECK_CODE.filter((c) => texts.some((x) => x.includes(c))) }
    return out
  }
  const onPage = await drawn(`${HUB}/${page}`)
  await picture(onPage.t, 'ordinary')
  const offId = (await hub.offApi('POST', '', PAGE)).body.id
  const offPage = await drawn(`${OFF}/${offId}`)
  const sameTime = (html) => html.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'TIME').replace(/\d{1,2}:\d\d\s*[AP]M/g, 'TIME')
  const [a, b] = [sameTime(onPage.body), sameTime(offPage.body)]
  const differs = [...a].findIndex((c, i) => c !== b[i])
  check(at('an ordinary page loads no part of a deck'), [...(onPage.scripts > 3 ? [] : [`it loaded ${onPage.scripts} scripts`]), ...same('deck code', onPage.deck, [])])
  check(at('and is what it is on a hub with decks off'), a === b ? [] : [`it differs at ${differs}: ${a.slice(Math.max(0, differs - 60), differs + 80)} / ${b.slice(Math.max(0, differs - 60), differs + 80)}`])
  check(at('a hub with decks off refuses one'), same('it answers', (await hub.offApi('POST', '', DECK)).status, 400))

  // ---- the deck with a password ----
  const guest = await open()
  const door = await go(guest, `${HUB}/${locked}`, null)
  const shutDoor = await door.content()
  await picture(door, 'password')
  const fromKey = hub.heard.length
  const inside = await go(guest, `${HUB}/${locked}?key=${PASSWORD}#sees`)
  const codeOnDeck = await inside.evaluate(async () => (await Promise.all(performance.getEntriesByType('resource').filter((r) => r.name.includes('/_next/') && /\.js/.test(r.name)).map(async (r) => (await fetch(r.name)).text()))).join('\n'))
  await openClaim(inside, 'numbers')
  const toldThere = await until(() => heardOf('allows.test', fromKey).find((h) => h.path === '/told'))
  await move(inside, `${HUB}/${locked}`)
  check(at('a password deck opens with its key alone'), [
    ...(/section[^>]*class="[^"]*\bs\b/.test(shutDoor) || shutDoor.includes('People ask three things') ? ['its door shows the deck'] : []), ...(toldThere ? [] : ['the framed page did not load']),
    ...(await inside.waitForSelector(plays, { timeout: 8000 }).then(() => [], () => ['it asks for the password a second time'])),
    // The names looked for on the ordinary page are in the deck's own scripts, so finding none there says something.
    ...same('deck code on a deck', PLAYER_CODE.filter((c) => codeOnDeck.includes(c)), PLAYER_CODE),
  ])
  const others = hub.heard.filter((h) => h.host !== 'hub.test' && isMine(h.agent))
  const secrets = [PASSWORD, new URL(benLink).searchParams.get('r'), new URL(ana.url).searchParams.get('r'), id, locked]
  const leaks = others.flatMap((h) => secrets.flatMap((s) => (JSON.stringify([h.host === 'media.test' ? '' : h.path, h.headers, h.body]).includes(s) ? [`${h.host}${h.path.split('?')[0]} was told ${s === id || s === locked ? "the deck's address" : 'a secret'}`] : [])))
  const referers = [...new Set(others.filter((h) => SITES.includes(h.host)).map((h) => h.headers.referer).filter((r) => r && !SITES.some((s) => r.startsWith(`https://${s}/`))))]
  check(at("no other site hears a reader's link, the password or the page"), [...new Set(leaks), ...same('referers', referers, [`${HUB}/`])])

  // ---- on a phone ----
  const cleo = await linkFor('Cleo')
  for (const [w, h] of [[390, 844], [320, 568]]) {
    const ctx = await open({ width: w, height: h, phone: true })
    await ctx.addInitScript(() => {
      window.__moved = 0
      const look = () => { window.__moved = Math.max(window.__moved, scrollY, document.documentElement?.scrollTop ?? 0, document.body?.scrollTop ?? 0, visualViewport?.pageTop ?? 0) }
      addEventListener('scroll', look, true)
      setInterval(look, 16)
    })
    const t = await go(ctx, cleo)
    const cdp = name === 'chromium' ? await ctx.newCDPSession(t) : null
    const faults = []
    let scrolled = 0
    /** Pulls at the middle of the screen as a finger does, and by script where a browser lends no finger. */
    const pull = async (what) => {
      if (cdp) for (const y of [-300, 300, -300]) await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(w / 2), y: Math.round(h * 0.6), yDistance: y, speed: 3000, gestureSourceType: 'touch' })
      await t.evaluate(() => { scrollTo(0, 400); scrollBy(0, 50); document.querySelector('[data-open] [data-claim-body], section.s.on').scrollBy(0, 120) })
      await t.waitForTimeout(60)
      const s = await t.evaluate(() => ({ page: window.__moved, y: scrollY, high: document.documentElement.scrollHeight - innerHeight, slide: document.querySelector('section.s.on').scrollTop }))
      scrolled = Math.max(scrolled, s.slide)
      if (s.page > 0 || s.y || s.high > 0) faults.push(`${what}: the page is at ${s.y}, was at ${s.page}, and is ${s.high} too high`)
    }
    for (const [i, s] of NAMES.entries()) {
      if (i) { await t.tap('#next'); await onSlide(t, s) }
      await pull(s)
      const claim = await t.evaluate(() => document.querySelector('section.s.on a.artifact-claim')?.getAttribute('href').split('/').at(-1))
      if (!claim) continue
      await t.locator(`section.s.on a.artifact-claim[href$="/${claim}"]`).first().scrollIntoViewIfNeeded()
      await t.locator(`section.s.on a.artifact-claim[href$="/${claim}"]`).first().tap()
      await t.waitForSelector(`[data-claim-page="${claim}"][data-open]`)
      await pull(`${s}/${claim}`)
      await t.locator(s === 'others' ? '[data-open] [data-claim-done]' : '[data-open] [data-claim-close]').tap()
      faults.push(...await closed(t))
    }
    await t.tap('[data-deck-ask]')
    await t.keyboard.type('Is it still?')
    await pull('the question box')
    await picture(t, `phone-${w}`)
    check(at(`${w}x${h}, the page never moves under a slide`), [...faults, ...(scrolled > 0 ? [] : ['no slide scrolled in itself, so this says nothing'])])
  }

  // ---- a link that is shut ----
  const [rid, sig] = new URL(benLink).searchParams.get('r').split('.')
  // The page's own visit, and the key that the hub gave it for that visit's reports.
  let mine = null
  tab.on('response', async (r) => { if (r.url().endsWith(`/${id}/seen`) && r.ok()) { const key = (await r.json().catch(() => null))?.beat; if (key) mine = { beat: key, session: r.request().postDataJSON().session } } })
  const newAddress = () => tab.evaluate(async ([to, body]) => { const r = await fetch(to, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, text: await r.text() } }, [`/api/artifacts/${id}/seen`, { event: 'media', rid, sig, session: mine?.session, beat: mine?.beat, media: 'morning.mp4' }])
  await move(tab, `${HUB}/${id}#what`); await tab.waitForSelector(plays)
  await until(() => mine, 15_000)
  const good = await newAddress()
  await hub.api('POST', `/${id}/recipients`, { revoke: [rid] })
  const bad = await newAddress()
  const late = await ben.newPage()
  const answer = await late.goto(benLink)
  const gone = await late.content()
  await picture(late, 'shut')
  check(at('a shut link opens no slide and gets no film'), [
    ...same('before', [good.status, good.text.includes(`${MEDIA}/`)], [200, true]), ...same('after', [bad.status, bad.text.includes(`${MEDIA}/`)], [410, false]),
    ...same('the page', [answer.status(), gone.includes('People ask three things'), gone.includes('media.test')], [410, false, false]),
  ])

  check(at('no page breaks'), errors)
  check(at('no page asks for an address outside'), [...asked].filter((h) => !KNOWN.includes(h)))
  for (const ctx of contexts) await ctx.close()
}
