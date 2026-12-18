// Who may publish. The site gate lets the artifacts API through precisely because the
// Authorization header is the whole authorization.
import { verifyPublisherPass, type Publisher } from './publisher.js'

/** The Bearer is exactly this instance's publish key. */
export function isPublishAuthed(request: Request, key: string | undefined): boolean {
  if (!key) return false
  const h = request.headers.get('authorization') ?? ''
  return h === `Bearer ${key}`
}

export type PublishAuth = {
  /** The tenant's shared publish key. Read at request time. */
  publishKey: () => string | undefined
  /** Verifies publisher passes. Absent, or returning nothing, means passes are refused. */
  publisherSecret?: () => string | undefined
  /** The hostname a pass must name (`h`), e.g. artifacts.example.com. Absent means passes are refused. */
  publisherHost?: string
  /** A personal hub's own door for passes (supersuit-dev#6557). The pass proves who is asking and
   *  nothing more: `allows` is this hub's own list (its owner and admins), asked on every call, so
   *  someone taken off it is refused at once, however long their pass still has to run. */
  ownPass?: OwnPass
}
export type OwnPass = { secret: () => string | undefined; host: string; allows: (email: string) => boolean }
/** Who a publish-key route is talking to: the shared key, or a person their pass names. `listed` is
 *  false for a good pass whose holder is not on this hub's list, which opens nothing. */
export type Caller = { via: 'key' } | { via: 'pass'; publisher: Publisher; pass: string; listed: boolean }

export function callerOf(request: Request, auth: PublishAuth, now = Date.now()): Caller | null {
  if (isPublishAuthed(request, auth.publishKey())) return { via: 'key' }
  const h = request.headers.get('authorization') ?? ''
  if (!h.startsWith('Bearer ')) return null
  const pass = h.slice(7).trim()
  // This hub's own list first: where it is set, a pass it verifies is never taken as good by itself.
  const own = auth.ownPass && verifyPublisherPass(auth.ownPass.secret(), pass, auth.ownPass.host, now)
  if (own) return { via: 'pass', publisher: own, pass, listed: auth.ownPass!.allows(own.email) }
  if (!auth.publisherHost || !auth.publisherSecret) return null
  const publisher = verifyPublisherPass(auth.publisherSecret(), pass, auth.publisherHost, now)
  return publisher ? { via: 'pass', publisher, pass, listed: true } : null
}


/** Every publish-key route's check: the tenant key, OR a valid publisher pass for this host
 *  when the host opted in, held by someone on its list. A host that configures no pass field
 *  behaves exactly as before. */
export function isPublisherAuthed(request: Request, auth: PublishAuth, now = Date.now()): boolean {
  const c = callerOf(request, auth, now)
  return c !== null && (c.via === 'key' || c.listed)
}
