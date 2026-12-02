import type { ComponentType, CSSProperties, ReactNode } from 'react'
import { newsreader } from './default-share.js'
import type { ThemeMode } from './theme.js'

/** One set of page colours. */
export type Palette = { ground: string; ink: string; accent: string }

/** The animated ground behind a page. `bubbles` is soft colour drifting under a veil of the
 *  ground colour. Colours are `r,g,b` triplets. */
export type Backdrop = { kind: 'bubbles'; colors?: string[]; veil?: number }

/**
 * A brand pack is what makes an operator's pages theirs: data plus at most two
 * components. The package ships `freedomDefault`; an instance passes its own. A pack
 * that carries anyone's trademark lives in that instance, never in this package.
 */
export type BrandPack = {
  id: string
  name: string
  /** CSS colours: the DARK palette, which is every pack's original one. */
  ground: string
  ink: string
  accent: string
  /** The light palette. Absent, a warm paper palette with this pack's accent is used. */
  light?: Palette
  /** The mode a page opens in unless its front matter says otherwise. Default `dark`. */
  mode?: ThemeMode
  /** An animated ground drawn behind the page. Ignored when the pack has its own Wrapper. */
  backdrop?: Backdrop
  /** CSS font-family values for headings and body. */
  type: { display: string; body: string }
  /** The small uppercase line above a title, e.g. "From Sam Rivera". */
  kicker: string
  /** Unused since 0.33.1: the player bar names no narrator.
   *  Optional so a pack that still sets it compiles; nothing reads it. */
  narratorLabel?: (voice?: string) => string
  /** Optional full-page backdrop. Receives the page as children. */
  Wrapper?: ComponentType<{ children: ReactNode }>
  /** Optional mark, drawn small (32 px tall, or `markHeight`) above the kicker of every page and
   *  linking to the host's front page, unless the page says `mark: none`. Also the hub front page's
   *  mark. A Mark that applies `style` too is sized even where the host's CSS lacks the class. */
  Mark?: ComponentType<{ className?: string; style?: CSSProperties }>
  /** The page mark's height in CSS pixels (supersuit-dev#5056). Absent or 32, the mark is drawn
   *  exactly as before (`h-8`). A value outside 8 to 400 is ignored. The hub front page's larger
   *  mark is not changed by it. */
  markHeight?: number
  /** How a page with no cover unfurls: the shell draws its title over these, so a link
   *  previews as the page rather than as the brand. Absent, the instance's static default
   *  share image is used. Both loaders run once per instance. */
  share?: ShareCardAssets
  /** Optional: draws the page's title block instead of the default centred header. Receives the
   *  title, subtitle and summary to render (they are SPOKEN, in that order, so render all three),
   *  plus the shell's unspoken kicker and version line to place. Anything else it draws must be
   *  inside `data-nospeak`, or the read-along highlight loses its place. */
  Cover?: ComponentType<CoverProps>
  /** Optional: the element that holds the title block and the body, instead of the default
   *  centred column. Receives the cover (the pack's Cover or the default header), the inline
   *  table of contents when the page shows one, and the body. */
  Article?: ComponentType<ArticleProps>
  /** Optional: each top-level section of the body (split at the shallowest heading level the page
   *  uses) is rendered through this, so a pack can draw a break before it or wrap it. Content
   *  before the first such heading is left as it is. Decoration must be `data-nospeak`. */
  Section?: ComponentType<SectionProps>
  /** Optional: replaces an image (or `.mp4`/`.mp3` embed) with a component, by its src. Return
   *  undefined to keep the default. The shell wraps the result in `data-nospeak`, and an image
   *  alone in its paragraph replaces the paragraph, so the component may draw block content. */
  figure?: (src: string, alt: string) => ComponentType<FigureProps> | undefined
}

export type CoverProps = {
  title: string
  subtitle?: string
  summary: string
  /** Who the page is for, when it says. Already inside `kicker`. */
  to?: string
  /** The body, for a cover that quotes from it (anything quoted must be `data-nospeak`). */
  markdown: string
  /** The shell's kicker line (the pack's kicker, then who it is for), unspoken. */
  kicker: ReactNode
  /** The version line and, for a signed-in reader, who they are signed in as. Unspoken. */
  meta: ReactNode
  version: number
  /** Whether this reader may be shown the version number: true for whoever the host's `history`
   *  lets see past versions (admins by default), false for everyone else. A Cover that draws
   *  `version` itself draws it only when this is true; `meta` already follows it. */
  showVersion: boolean
  updatedAt: string
  createdAt: string
}

export type ArticleProps = { cover: ReactNode; toc: ReactNode; children: ReactNode }

/** One top-level heading of the page, in order. */
export type SectionOutline = { index: number; depth: number; text: string; slug: string }

export type SectionProps = {
  /** This section's place among the page's top-level sections, from 0, and how many there are. */
  index: number
  count: number
  /** Every top-level section, so a pack can tell what came before and what comes next. */
  outline: SectionOutline[]
  /** The heading's plain text and slug (its id, which the table of contents links to). */
  text: string
  slug: string
  /** The heading as the shell draws it by default. */
  heading: ReactNode
  /** The heading's inner content and the attributes it carries (its id and its comment anchor),
   *  for a pack that draws the heading element itself. Put the attributes on whatever holds it. */
  headingContent: ReactNode
  headingAttrs: { id?: string; 'data-block'?: string }
  /** Everything under the heading, up to the next top-level heading. */
  children: ReactNode
}

export type FigureProps = { src: string; alt: string }

export type ShareCardAssets = {
  /** The display font, as bytes the renderer can embed. Satori needs a real file: a CSS
   *  font-family name is not enough. */
  font: () => Promise<{ name: string; data: ArrayBuffer; weight: number }>
  /** A 1200x630 image as a data: URL, drawn full-bleed under the text. Anything that needs
   *  a blur or a glow is baked in here; the renderer only sets type. Absent, `ground` fills. */
  backdrop?: () => Promise<string>
}

/**
 * THE DEFAULT LOOK: Supersuit's own, for every operator with no pack of their own. Named
 * `freedomDefault` because the product was Freedom until 2026-10-14; the export keeps its name so
 * no host breaks, and everything a reader sees says Supersuit.
 *
 * Since 0.49.0 it is the Maison, the house look of Supersuit's maker: stone, and colour only for
 * context. Night (#17171a) with mist type and bronze by default; travertine with ink one tap away,
 * its accent bronze deepened with ink so a link reads at 4.5:1. Every value is one of the house's
 * seven tokens or a mix of two (night, walnut, travertine, marble, bronze, ink, mist). The dark
 * palette stays plain hex because the share card draws with it and its renderer has no color-mix().
 *
 * Type is the house pair: DM Serif Display to inscribe, DM Sans to read. Both are named, not
 * fetched: a host loads them (README, "The default look's faces"), and one that does not falls back
 * to Georgia and the system face rather than asking a font service for them on every page view.
 */
export const freedomDefault: BrandPack = {
  id: 'freedom-default',
  name: 'Supersuit',
  ground: '#17171a',
  ink: '#d8d1c4',
  accent: '#a8834f',
  light: { ground: '#e8e0d2', ink: '#1c1a17', accent: 'color-mix(in srgb,#a8834f 60%,#1c1a17)' },
  type: {
    display: '"DM Serif Display", Georgia, "Times New Roman", serif',
    body: '"DM Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  },
  kicker: 'A page from Supersuit',
  // Pages unfurl as their title on the ground colour. A pack with a backdrop of its own
  // overrides this whole field.
  share: { font: newsreader },
}
