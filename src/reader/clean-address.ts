// WHAT OPENS A PAGE NEVER LEAVES IT. An address can hold a password, a reader's own link or a sign-in pass. Anything
// that hands an address to somebody else (analytics, a replay) hands it over through here first.

/** What a hub's routes, and the stores and the sign-in it hands a reader to, take from a query as proof:
 *  - `key`: a page's password; `r`: a reader's own link; `pass`: the sign-in authority's five-minute pass
 *  - `oobCode`: an emailed sign-in link
 *  - `sig`, `Signature`, `X-Goog-...`, `X-Amz-...`: a private file's signed address */
const NAMES = 'key|r|pass|oobCode|sig|signature|x-(?:goog|amz)-(?:signature|credential|security-token)'
const PROOF = new RegExp(`^(?:${NAMES})$`, 'i')
/** Two that are known by their value, since `t` and `reader` are other sites' plain words too (`?t=90` of a film):
 *  the link that stops an email, and the key of a reader's answers. */
const PROOF_VALUE: Record<string, RegExp> = { t: /^[a-z0-9]{1,32}\.[a-f0-9]{24}\.[\w-]{32}$/i, reader: /^[ua]:/ }

const decoded = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }

function isProof(name: string, value: string): boolean {
  const n = decoded(name)
  return PROOF.test(n) || !!(Object.hasOwn(PROOF_VALUE, n) && PROOF_VALUE[n].test(decoded(value)))
}

/** `a=1&key=2` without its `key`. A part can hold a whole address itself. */
function cleanQuery(query: string): string {
  const parts = query.split(/&(?:amp;)?/)
  const kept = parts.flatMap((part) => {
    const i = part.indexOf('=')
    return i > 0 && i < part.length - 1 && isProof(part.slice(0, i), part.slice(i + 1)) ? [] : [cleanQueries(part, true)]
  })
  return kept.length === parts.length && kept.every((k, i) => k === parts[i]) ? query : kept.join(query.includes('&amp;') ? '&amp;' : '&')
}
/** Every query in the text. In an address that stands alone it goes on to the `#`, as a browser reads it. */
const cleanQueries = (text: string, alone: boolean): string =>
  text.replace(alone ? /\?([^#]+)/g : /\?((?:[^#\s"<>\\]|\\(?!"))+)/g, (all, query: string) => {
    const clean = cleanQuery(query)
    return clean === query ? all : clean && `?${clean}`
  })

/** How many times over an address inside an address may be encoded and still be read. */
const DEPTH = 5
/** An encoded `?` or `&`, however many times over, and an encoded address's own `key=`. */
const ENCODED = /%(?:25)*(?:3F|26)/i
const ENCODED_PROOF = new RegExp(`(?:^|%(?:25)*(?:3F|26))(?:${NAMES})(?:=|%(?:25)*3D).*$`, 'is')
/** Every address that is encoded into the text: a value, a step of a path, the words of a message. One that cannot be
 *  read is cut from its first `key=` on. */
const cleanEncoded = (text: string, depth: number): string =>
  text.replace(/[^/?&#\s"<>\\]+/g, (chunk) => {
    if (!ENCODED.test(chunk)) return chunk
    const [, name = '', value] = /^([^=%]*=)?(.*)$/s.exec(chunk)!
    let plain: string
    try {
      if (depth === DEPTH) throw new URIError('too deep')
      plain = decodeURIComponent(value)
    } catch { return name + value.replace(ENCODED_PROOF, '') }
    const clean = cleaned(plain, true, depth + 1)
    return clean === plain ? chunk : name + encodeURIComponent(clean)
  })
const cleaned = (text: string, alone: boolean, depth: number) => cleanQueries(cleanEncoded(text, depth), alone)

/** The text with every address in it cleaned, and the rest as it was. The parameter goes, not only its value.
 *  `alone`: the text is one address and nothing else, so a space or a quote in it is part of it. */
export function cleanAddress(text: string, alone = false): string {
  if (!text.includes('?') && !ENCODED.test(text)) return text
  // Markup in a text: each address in it stands alone between its quotes.
  const marked = alone ? text : text.replace(/((?:href|src|action|poster|content)=")((?:[^"\\]|\\.)*)(?=")/gi, (_, at: string, address: string) => at + cleaned(address, true, 0))
  return cleaned(marked, alone, 0)
}

/** Whether an attribute, or a field of an event, holds one address and nothing else. */
export const isAddress = (name: string): boolean => /^(?:attr__)?(?:(?:xlink:)?href|(?:rr_)?src|(?:form)?action|poster|cite|content)$|url$|referrer$/i.test(name)
