// One visit of one tab to one page, as the page's own scripts mean it: loaded again, or back after a sign-in
// in the same tab, it goes on. Away for longer than half an hour, it is a new one, as on every page.
const SAME_VISIT_MS = 30 * 60_000
const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789'
export const rand = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => ALPHA[b % 36]).join('')

/** The visit that is kept under `key`, or a new one, and a way to say that it still goes on. */
export function tabVisit(key: string): { session: string; goesOn: () => void } {
  let session = rand(16)
  try {
    const [kept, at] = (sessionStorage.getItem(key) ?? '').split('.')
    if (/^[a-z0-9]{16}$/.test(kept) && Math.abs(Date.now() - Number(at)) < SAME_VISIT_MS) session = kept
  } catch { /* the browser keeps nothing, so it is a new one */ }
  const goesOn = () => { try { sessionStorage.setItem(key, `${session}.${Date.now()}`) } catch { /* as above */ } }
  goesOn()
  return { session, goesOn }
}
