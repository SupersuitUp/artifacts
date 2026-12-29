// WHAT OPENS A PAGE NEVER LEAVES IT. An address can hold a password, a reader's own link or a sign-in pass. Anything
// that hands an address to somebody else (analytics, a replay) hands it over through here first.

/** What a hub's routes, and the stores and the sign-in it hands a reader to, take from a query as proof:
 *  - `key`: a page's password; `r`: a reader's own link; `pass`: the sign-in authority's five-minute pass
 *  - `oobCode`: an emailed sign-in link
 *  - `sig`, `Signature`, `X-Goog-...`, `X-Amz-...`: a private file's signed address */
const PROOF = /^(key|r|pass|oobCode|sig|signature|x-(goog|amz)-(signature|credential|security-token))$/i
/** Two that are known by their value, since `t` and `reader` are other sites' plain words too (`?t=90` of a film):
 *  the link that stops an email, and the key of a reader's answers. */
const PROOF_VALUE: Record<string, RegExp> = { t: /^[a-z0-9]{1,32}\.[a-f0-9]{24}\.[\w-]{32}$/i, reader: /^[ua]:/ }

const decoded = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }

function isProof(name: string, value: string): boolean {
  const n = decoded(name)
  return PROOF.test(n) || !!(Object.hasOwn(PROOF_VALUE, n) && PROOF_VALUE[n].test(decoded(value)))
}

/** `a=1&key=2` without its `key`. An address inside a value, `to=https%3A%2F%2F...%3Fkey%3D2`, is cleaned as well. */
function cleanQuery(query: string): string {
  const parts = query.split(/&(?:amp;)?/)
  const kept = parts.flatMap((part) => {
    const i = part.indexOf('=')
    const name = i < 0 ? part : part.slice(0, i), value = i < 0 ? '' : part.slice(i + 1)
    if (value && isProof(name, value)) return []
    const plain = decoded(value), clean = cleanAddress(plain)
    return [clean === plain ? part : `${name}=${plain === value ? clean : encodeURIComponent(clean)}`]
  })
  return kept.length === parts.length && kept.every((k, i) => k === parts[i]) ? query : kept.join(query.includes('&amp;') ? '&amp;' : '&')
}

/** The text with every address in it cleaned, and the rest as it was. The parameter goes, not only its value. */
export function cleanAddress(text: string): string {
  if (!text.includes('?')) return text
  return text.replace(/\?([^#\s"<>\\]+)/g, (all, query: string) => {
    const clean = cleanQuery(query)
    return clean === query ? all : clean && `?${clean}`
  })
}
