// Whether a page view is recorded in the host's product analytics, and as whom. Pure, so the route
// decides on the server and the browser is handed either nothing or exactly what to send.
//
// THE RULES (0.50.0):
//  - A host with no analytics key records nothing, and its pages load no analytics script at all.
//  - The owner and the host's admins are never recorded, signed in or on their own per-reader link.
//  - A link-preview fetcher is never handed the script.
//  - A reader is identified only where the page already knows who they are: a gated page by the
//    signed-in email, a per-reader link by its opaque recipient id alone: never the label the
//    publisher gave it, which names the person (2026-10-26), and never a phone or an email. A public or password
//    page stays anonymous, even when its reader happens to be signed in.
//  - A deck behind a reader's own link or a sign-in is not recorded at all: the host's own record has it by
//    slide and by claim, for its owner alone. Any other deck is recorded as a page is.

export type AnalyticsConfig = {
  /** A PostHog project API key (the public `phc_...` one, safe in a browser). */
  posthogKey: string
  /** The ingestion host. Default PostHog's US cloud. */
  posthogHost?: string
  /** Sent with every event as `tenant`, so one project can hold several hosts' pages. */
  tenant?: string
}

export type PageKind = 'public' | 'password' | 'gated' | 'per-reader'

export type AnalyticsPlan = {
  key: string
  host: string
  pageId: string
  kind: PageKind
  tenant: string | null
  /** The page is a deck, whose address names the slide and the claim a reader is at. */
  deck?: true
  /** Who to identify the reader as, or null to keep them anonymous. */
  identity: { distinctId: string; email?: string; name?: string } | null
}

export const DEFAULT_POSTHOG_HOST = 'https://us.i.posthog.com'

export function analyticsPlan(input: {
  config: AnalyticsConfig | null | undefined
  pageId: string
  kind: PageKind
  /** The owner or an admin is looking (signed in, previewing as a reader, or on the owner's own link). */
  owner: boolean
  bot: boolean
  /** The page is a deck, shown as slides or as one page. */
  deck?: boolean
  /** A gated page's signed-in reader. */
  reader?: { email: string; name?: string | null } | null
  /** A per-reader link's recipient. */
  recipient?: { rid: string; label: string } | null
}): AnalyticsPlan | null {
  const key = input.config?.posthogKey?.trim()
  if (!key || input.owner || input.bot) return null
  if (input.deck && (input.kind === 'per-reader' || input.kind === 'gated')) return null
  let identity: AnalyticsPlan['identity'] = null
  if (input.kind === 'gated' && input.reader?.email) {
    const email = input.reader.email.trim().toLowerCase()
    identity = { distinctId: email, email, ...(input.reader.name ? { name: input.reader.name } : {}) }
  } else if (input.kind === 'per-reader' && input.recipient?.rid) {
    // The link's id alone: who it is for stays with the publisher (superlinks, 2026-10-26).
    identity = { distinctId: `recipient:${input.recipient.rid}` }
  }
  return {
    key,
    host: input.config!.posthogHost?.trim() || DEFAULT_POSTHOG_HOST,
    pageId: input.pageId,
    kind: input.kind,
    tenant: input.config!.tenant ?? null,
    ...(input.deck ? { deck: true as const } : {}),
    identity,
  }
}
