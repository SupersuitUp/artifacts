// The demo page: the real VoiceEcard and CommentLayer from src/, a sample Thanksgiving card, and a
// stubbed state API so a reply opens the real comment card with its recorder.
import { createRoot } from 'react-dom/client'
import { VoiceEcard } from '../../src/reader/voice-ecard.js'
import { voiceEcardLook, letterBlockId, recordingName, dateLine } from '../../src/artifacts/voice-ecard-page.js'
import { freedomDefault } from '../../src/brand/pack.js'
import { themeCss } from '../../src/brand/theme.js'
import type { VoiceEcardGift, VoiceEcardSpec, VoiceEcardTiming } from '../../src/artifacts/voice-ecard.js'

declare const __BLESSOUT__: string
// ?fakemic=1: headless Chrome cannot grant a microphone, so the reply records the demo voice file.
// ?fakemic=silent: a microphone that hears nothing, to see the "we didn't catch any sound" check.
const fakemic = new URLSearchParams(location.search).get('fakemic')
if (fakemic) {
  navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new AudioContext()
    const dest = ctx.createMediaStreamDestination()
    if (fakemic === 'silent') {
      const quiet = ctx.createGain()
      quiet.gain.value = 0
      const osc = ctx.createOscillator()
      osc.connect(quiet).connect(dest)
      osc.start()
      return dest.stream
    }
    const buf = await ctx.decodeAudioData(await (await fetch('/card.m4a')).arrayBuffer())
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.connect(dest)
    src.start()
    return dest.stream
  }
}
const q = new URLSearchParams(location.search)
const brand = q.has('brand')
const bg = q.get('bg') ?? 'loving-thanksgiving'

// Every state call answers empty, so the comment layer runs as on a page with no comments yet.
const realFetch = window.fetch.bind(window)
window.fetch = (async (u: RequestInfo | URL, init?: RequestInit) => {
  const url = String(u)
  if (url.startsWith('demo://put')) return new Response(null, { status: 200 })
  // A reply's recording: the signed upload, then its confirmation, as the hub answers them.
  if (/\/api\/artifacts\/[^/]+\/uploads\//.test(url)) {
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
    return new Response(JSON.stringify(body.done ? { path: 'comments/demoreplyabcdefgh12.webm' } : { uploadUrl: 'demo://put', headers: {} }), { status: 201, headers: { 'content-type': 'application/json' } })
  }
  if (url.startsWith('/api/')) return new Response(JSON.stringify({ entries: [], notes: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
  return realFetch(u, init)
}) as typeof fetch

const Mark = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden><path d="M12 2l2.6 6.9L22 9.3l-5.6 4.6L18.2 21 12 17.1 5.8 21l1.8-7.1L2 9.3l7.4-.4z" fill="currentColor" /></svg>
)

// A gift in the pocket by default (?nogift=1 for none, ?wallet=1 for the Add to Apple Wallet link); ?poem=1 for a short poem in `layout: verse`.
const poem = q.has('poem')
const GIFT: VoiceEcardGift = {
  title: 'Dinner for two at the Corner Table', amount: '$200', note: 'For you and the family, on me.',
  link: 'https://example.com/', link_label: 'See the menu', how: 'The card code is in your email from the restaurant.',
}

async function main() {
  const words = (await (await fetch(poem ? '/poem.timings.json' : '/timings.json')).json()) as VoiceEcardTiming[]
  const verse = poem ? (await (await fetch('/poem.txt')).text()).trim() : undefined
  const audio = poem ? '/poem.m4a' : '/card.m4a'
  const spec: VoiceEcardSpec = { from: 'Sam', occasion: 'thanksgiving', envelope: (brand ? 'brand' : q.get('envelope') ?? 'gold') as VoiceEcardSpec['envelope'], audio, words, mark: true }
  // ?art=/c1: a real card's own art, from public/c1/ (background, cover, inner, foil, envelope, liner .webp and seal.png; git ignores public/).
  const art = q.get('art')
  if (art) Object.assign(spec, { envelope_paper: `${art}/envelope.webp`, liner: `${art}/liner.webp` })
  const look = voiceEcardLook(spec, freedomDefault.type)
  const style = document.createElement('style')
  style.textContent = themeCss(freedomDefault)
  document.head.appendChild(style)
  document.body.setAttribute('data-artifact-theme', 'dark')
  createRoot(document.getElementById('app')!).render(
    <>
      <VoiceEcard rootId="voice-ecard-root" to="Robin" from="Sam" letter={verse ?? words.map((w) => w.w).join(' ')} words={words} {...look}
        cover={q.has('nocover') ? undefined : art ? `${art}/cover.webp` : `${__BLESSOUT__}/backgrounds/thanksgiving-dinner.png`}
        inner={art ? `${art}/inner.webp` : `${__BLESSOUT__}/backgrounds/fall-leaves.png`} foilArt={art ? `${art}/foil.webp` : undefined} background={art ? `${art}/background.webp` : `${__BLESSOUT__}/backgrounds/${bg}.png`}
        audio={audio} media={recordingName(audio)} seal={brand ? <Mark /> : art ? <img src={`${art}/seal.png`} alt="" /> : undefined} mark reply
        gift={q.has('nogift') ? undefined : q.has('wallet') ? { ...GIFT, link: 'https://example.com/pass.pkpass', link_style: 'apple-wallet' } : GIFT} verse={verse}
        blockId={letterBlockId('Robin', 'Sam')} dateLine={dateLine('2026-11-26T12:00:00Z')}
        artifactId="demo2345" version={1} ownerName="Sam" />

    </>,
  )
}
void main()

// ?at=460: tap the envelope and hold its opening at that moment (ms; -1 for closed, `play` to let it run), to look at one frame in a browser nothing can
// drive, such as an iPhone simulator (`xcrun simctl openurl`, then `simctl io screenshot`).
const at = q.get('at')
if (at !== null) {
  const ms = Number(at)
  const tick = () => {
    const li = document.querySelector('.ve-li:not(.is-waiting)')
    if (!li) return void setTimeout(tick, 100)
    for (const a of document.getAnimations()) if (!(a instanceof CSSTransition)) { try { a.finish() } catch { a.pause(); a.currentTime = 0 } }
    if (at === 'play') return void setTimeout(() => li.classList.add('is-open'), 3000)
    if (!(ms >= 0)) return
    li.classList.add('is-open')
    const moves = document.getAnimations().filter((a) => a instanceof CSSTransition)
    for (const a of moves) a.pause()
    for (const a of moves) if (ms >= Number(a.effect!.getComputedTiming().endTime)) a.finish(); else a.currentTime = ms
  }
  setTimeout(tick, 500)
}
