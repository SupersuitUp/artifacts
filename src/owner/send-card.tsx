// One send, as a card or as a line of a list, and the small parts that every screen for the owner draws with. A
// page's owner panel is in the script of every page that has a menu, so this file must not bring a deck's screen
// (deck-readers.tsx) with it: what a deck adds to a card is handed in (deck-reader-list.tsx).
import type { CSSProperties, ReactNode } from 'react'
import type { Send } from '../analytics/index.js'
import type { ArtifactsTileTheme } from './index.js'

/** The tile's theme from a page's own theme variables (`--a-*`, set by BrandGround or carried onto a portal), so the
 *  hub's owner view and a page's owner panel draw in the page's look, light or dark. `display` is the pack's face. */
export function themeFromPageVars(display?: string): ArtifactsTileTheme {
  return {
    card: 'var(--a-surface, var(--a-ground, #fff))', ink: 'var(--a-strong, var(--a-ink, #111))', muted: 'var(--a-muted, #666)',
    hairline: 'var(--a-line, rgba(127,127,127,0.3))',
    accentSoft: 'color-mix(in srgb, var(--a-accent, #111) 45%, var(--a-ground, #fff))',
    accentTint: 'color-mix(in srgb, var(--a-accent, #111) 14%, var(--a-ground, #fff))',
    danger: '#c0392b', primary: 'var(--a-accent, #111)', onPrimary: 'var(--a-on-accent, var(--a-ground, #fff))',
    heading: display ? { fontFamily: display } : {},
  }
}

export interface Ctx { t: ArtifactsTileTheme; base: string; face?: (name: string) => ReactNode }
/** What a deck adds to a card. */
export interface OnDeck { strip: (s: Send, t: ArtifactsTileTheme) => ReactNode; time: (n: number) => string }

export const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '')
export const seconds = (n: number) => (n < 60 ? `${n}s` : n < 3600 ? `${Math.round(n / 60)} min` : `${(n / 3600).toFixed(1)} h`)
export const days = (n: number) => (n === 1 ? '1 day' : `${n} days`)

/** `personal`: false for a shared link on a deck, of which nothing is said that is meant for one person. */
function stateOf(s: Send, personal = true): string {
  if (s.revoked) return 'Link revoked'
  if (!s.opened) return s.daysSinceSent === null ? 'Not opened, no send recorded' : `Not opened, sent ${days(s.daysSinceSent)} ago`
  return `First opened ${day(s.firstOpenAt)}${s.cameBack && personal ? ', came back' : ''}`
}
const detailsOf = (s: Send, time = seconds) => [
  s.opened && s.activeSeconds ? `read ${time(s.activeSeconds)}` : '',
  s.plays ? `${s.plays} play${s.plays === 1 ? '' : 's'}` : '',
  s.devices > 1 ? `${s.devices} devices` : '',
  s.comments.length ? `${s.comments.length} comment${s.comments.length === 1 ? '' : 's'}` : '',
  s.group ? 'shared link' : '',
].filter(Boolean).join(', ')

const raise = (t: ArtifactsTileTheme) => `var(--elev-1, inset 0 0 0 1px ${t.hairline})`
export const card = (t: ArtifactsTileTheme): CSSProperties => ({ backgroundColor: t.card, backgroundImage: 'var(--sheen-surface, none)', boxShadow: raise(t) })
export const rowLine = (t: ArtifactsTileTheme): CSSProperties => ({ borderColor: t.hairline })
/** The app's face for a person beside their row, when the app gives one. The row already says the name. */
export const Face = ({ c, name }: { c: Ctx; name: string }) => (c.face ? <span aria-hidden="true" className="mt-0.5 shrink-0">{c.face(name)}</span> : null)

/** `onDeck` is there on a deck: a reader who opened it then has their strip, and times are said as that says them.
 *  `row` draws a line of a list in place of a card. */
export function SendCard({ c, s, title, attr, onDeck, row, children }: { c: Ctx; s: Send; title: string; attr: Record<string, string>; onDeck?: OnDeck; row?: boolean; children?: ReactNode }) {
  const { t } = c
  const strip = onDeck?.strip(s, t) ?? null
  // On a deck a shared link's own line has its devices and its time.
  const isShared = s.group && !!strip
  const more = detailsOf(isShared ? { ...s, activeSeconds: 0, devices: 0, group: false } : s, onDeck?.time ?? seconds)
  if (row) return (
    <li {...attr} data-quiet={String(s.quiet)} className="border-t py-3 first:border-t-0" style={rowLine(t)}>
      <div className="flex flex-wrap gap-x-6">
        <div className="min-w-0 flex-[1_1_190px]">
          <span className="flex items-center gap-3"><Face c={c} name={s.label} /><span className="text-lg" style={{ ...t.heading, color: t.ink, overflowWrap: 'anywhere' }}>{title}</span></span>
          <p className="mt-0.5 text-sm" style={{ color: s.quiet ? t.danger : t.muted }}>{stateOf(s, !isShared)}</p>
          {more && <p className="mt-0.5 text-sm" style={{ color: t.muted }}>{more}</p>}
        </div>
        {strip && <div className="min-w-0 flex-[3_1_280px]">{strip}</div>}
      </div>
      {s.comments.map((cm, i) => <p key={i} className="mt-1 text-sm" style={{ color: t.ink }}><span style={{ color: t.muted }}>{`${day(cm.at)}: `}</span>{`“${cm.text}”`}</p>)}
      {children}
    </li>
  )
  return (
    <li {...attr} data-quiet={String(s.quiet)} className="rounded-2xl px-4 py-3" style={card(t)}>
      <span className="flex items-center gap-3"><Face c={c} name={s.label} /><span className="text-lg" style={{ ...t.heading, color: t.ink }}>{title}</span></span>
      <p className="mt-1 text-sm" style={{ color: t.muted }}>{s.sentAt ? `Sent ${day(s.sentAt)}` : `Link made ${day(s.addedAt)}, no send recorded`}</p>
      <p className="mt-1 text-[15px]" style={{ color: s.quiet ? t.danger : s.opened ? t.ink : t.muted }}>{stateOf(s, !isShared)}</p>
      {more && <p className="mt-1 text-sm" style={{ color: t.muted }}>{more}</p>}
      {strip}
      {s.comments.map((cm, i) => <p key={i} className="mt-1 text-sm" style={{ color: t.ink }}><span style={{ color: t.muted }}>{`${day(cm.at)}: `}</span>{`“${cm.text}”`}</p>)}
      {children}
    </li>
  )
}

/** One reader's card, as the page view draws it: when it was sent, whether and how it was read, and their comments.
 *  `children` go under it (the owner panel's buttons). */
export function ReaderCard({ s, theme, children }: { s: Send; theme: ArtifactsTileTheme; children?: ReactNode }) {
  return <SendCard c={{ t: theme, base: '' }} s={s} title={s.label} attr={{ 'data-reader': s.label }}>{children}</SendCard>
}
