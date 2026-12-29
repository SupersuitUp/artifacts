# @supersuit/artifacts

Publish a markdown file, get a branded page at a short link. `@supersuit/artifacts` is the whole
site shell behind that: the store, the route handlers, the read-along reader, brand packs,
password pages, confidential pages with a signed-in reader list, and the share card a link
unfurls as. You mount it in a Next.js App Router app with a handful of one-line route files.

It is the shell that serves every Supersuit operator's `artifacts.<theirname>` page, published
openly because none of it is secret and all of it is better with more eyes on it.

```bash
npm install @supersuit/artifacts
```

Peers: `next >= 16`, `react >= 19`, `react-dom >= 19`, `firebase-admin >= 13` (the store is
Firestore), and optionally `@google-cloud/storage >= 7` for uploaded files.

## A deployable hub host, in the package

`template/hub/` is a complete Next.js app that serves one operator's pages from a Google Cloud
project they own (Firebase App Hosting, Firestore, Cloud Storage, Google and Microsoft sign-in on
their own domain), configured entirely by environment variables. It ships in the tarball so anyone
can deploy a hub without access to any private repository.

**To set one up with your own coding agent**, give it
[Set up your own superartifact hub](https://github.com/SupersuitUp/artifacts/blob/main/docs/set-up-your-own-hub.md):
the whole way from an empty Google Cloud account to a first page. Then
[Make a voice eCard](https://github.com/SupersuitUp/artifacts/blob/main/docs/make-a-voice-ecard.md).

Supersuit's `create-or-update-my-superartifact-hub` does the same by itself: it copies the folder out of the package, runs `npm install` and deploys it; its own
[README](./template/hub/README.md) lists every variable. The template pins this package's own
version (`npm version` keeps it in step), and `npm run test:template` packs the package, installs
the template from the tarball outside this repo and runs `next build` on it.

## What you get

| Export | What it is |
|---|---|
| `createArtifactRoutes(config)` | Every route handler: the page, its metadata, the publish API, the share card, the reader sign-in exchange, access control |
| `createArtifactStore(db, path)` | Firestore store for pages and their version history, under any collection path |
| `createReadersStore(db, path)` | The record for confidential pages: allowlist, agreements, reading sessions, flags |
| `createArtifactAssets(bucket, prefix, { privateBucket? })` | Uploaded images for a page, in a Cloud Storage bucket; private media in a separate private bucket |
| `freedomDefault`, `BrandPack` | The default look (Supersuit's, the Maison) and the type any other look implements |
| `BrandGround`, `BrandMark` | The pack's page backdrop and mark, for your own pages (a home, a 404) |
| `parseArtifactSource` | The front-matter contract, as a parser you can call before publishing (widget fences included) |
| `headingsOf`, `scanWidgets`, `placeNotes` | The notes widget's pure parts: heading slugs, fence validation, where each note shows |
| `checklistsOf`, `parseChecklistFence`, `checklistStorageKey`, `checklistAnswerIds`, `checklistSyncs` | The checklist widget's pure parts: the fence grammar, every item's id, where a tick is kept |
| `mintPass`, `verifyPass` | The reader pass, for the sign-in side (see below) |
| `mintPublisherPass`, `verifyPublisherPass` | The publisher pass: an hour-long stand-in for the publish key, for one person on one host (see below) |
| `ARTIFACT_PUBLIC_PREFIXES` (`/gate`) | Paths to leave open if you mount artifacts inside a gated site |

Subpath imports: `@supersuit/artifacts/artifacts`, `/routes`, `/brand`, `/reader`, `/gate`.

`@supersuit/artifacts/karaoke` holds the karaoke rules on their own, with no React and no other
package: `litWordIndex` (the word to light at a time), `begunCount` (how many words have begun),
`litDeclarations(accent)` (the lit word's highlight) and `wordStateCss(scope, accent)` (the CSS
for a word, the lit word and the words still to come under a selector), with the class names
`WORD_CLASS`, `LIT_CLASS` and `AHEAD_CLASS`. The voice note draws its words with these, so a
surface that lights words imports them and does not copy them.
The package ships compiled ESM with type declarations; no `transpilePackages` needed.

## Mount it in a Next.js app

One module builds the routes; every route file is a one-line delegation.

```ts
// src/lib/artifacts.ts
import { createArtifactRoutes, createArtifactStore, createArtifactAssets, createReadersStore, freedomDefault } from '@supersuit/artifacts'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'

export const artifacts = createArtifactRoutes({
  store: createArtifactStore(getFirestore(), 'artifacts'),
  assets: createArtifactAssets(getStorage().bucket(), 'artifacts'),   // optional
  brand: { ...freedomDefault, kicker: 'A page from Sam Rivera' },
  siteUrl: 'https://artifacts.example.com',
  publishKey: () => process.env.ARTIFACTS_PUBLISH_KEY,
  // Only for confidential pages (access:). Leave all three out and such a page stays shut.
  readers: createReadersStore(getFirestore(), 'artifact'),
  readerSecret: () => process.env.ARTIFACT_PASS_SECRET,
  signInOrigin: 'https://accounts.example.com',
})
```

```tsx
// app/[id]/page.tsx
import { artifacts } from '@/lib/artifacts'
export const dynamic = 'force-dynamic'
export const generateMetadata = artifacts.generateMetadata
export default artifacts.Page
```

The rest, each exporting the named handler(s) from `artifacts`:

| File | Handlers |
|---|---|
| `app/[id]/v/[n]/page.tsx` | `default` = `VersionPage`, `generateMetadata` = `generateVersionMetadata` |
| `app/[id]/share.png/route.tsx` | `GET` = `SHARE_IMAGE` |
| `app/api/artifacts/route.ts` | `POST` (publish) |
| `app/api/artifacts/[id]/route.ts` | `GET`, `DELETE` |
| `app/api/artifacts/[id]/assets/[name]/route.ts` | `PUT` = `PUT_ASSET` |
| `app/api/artifacts/[id]/access/route.ts` | `GET`, `POST` = `ACCESS` |
| `app/api/artifacts/[id]/settings/route.ts` | `GET`, `POST` = `SETTINGS` (see [Share settings and Comment settings](#share-settings-and-comment-settings)) |
| `app/api/artifacts/[id]/reads/route.ts` | `GET` = `READS` |
| `app/api/artifacts/[id]/versions/route.ts` | `GET`, `POST` = `VERSIONS` |
| `app/api/reader/enter/route.ts` | `GET` = `ENTER` |
| `app/api/reader/leave/route.ts` | `GET` = `LEAVE` |
| `app/api/reader/ack/route.ts` | `POST` = `ACK` |
| `app/api/reader/ask/route.ts` | `POST` = `ASK` (a visitor turned away asks for access; 0.63.0) |
| `app/api/reader/track/route.ts` | `POST` = `TRACK` |
| `app/api/artifacts/[id]/resolve/route.ts` | `POST` = `RESOLVE` (see [resolving a thread](#resolving-a-thread)) |
| `app/api/comments/route.ts` | `GET` = `COMMENTS_FEED` (see [the comments feed](#the-comments-feed)) |
| `app/api/activity/route.ts` | `GET` = `ACTIVITY` (see [the owner's endpoints](#the-owners-endpoints)) |
| `app/api/health/route.ts` | `GET` = `HEALTH` (see [the comments feed](#the-comments-feed)) |

Pages live at `/<id>` by default. Mounting inside a larger site, pass `pagePrefix: '/a/'` and put
the page at `app/a/[id]/`. One deployment can serve many sites: build one set of routes per
hostname and pick by the `host` header.

### Three things your build config must know

- **Tailwind**: the shell's markup uses Tailwind classes, so add the package to `content`:
  `'./node_modules/@supersuit/artifacts/lib/**/*.js'`.
- **The share-card font** ships at `node_modules/@supersuit/artifacts/fonts/` and is read from
  `process.cwd()` at request time. Next's file tracer does not follow that path into
  `node_modules`, so tell it, or the default pack's share card has no font in production:

  ```ts
  // next.config.ts
  outputFileTracingIncludes: { '/*/share.png': ['./node_modules/@supersuit/artifacts/fonts/**'] },
  ```

  The key is a glob. `'/[id]/share.png'` reads as a character class and matches nothing, silently.
- **Vitest** (or anything running the shell under plain Node ESM): the shell imports
  `next/navigation`, `next/server` and friends without a file extension, because that is the
  form Next's bundler aliases per layer (with `.js` every route handler fails to build). Plain
  Node cannot resolve that form, so let Vite resolve the package instead:
  `test: { server: { deps: { inline: ['@supersuit/artifacts'] } } }`.

## Publishing a page

`POST /api/artifacts` with `Authorization: Bearer <publish key>` and the markdown file as the
body. The response carries the page's id and URL. Posting a file whose front matter carries
that `id:` republishes it in place, keeping every earlier version.

**A hidden comment stays hidden.** `<!-- a note to yourself -->` is never drawn, read aloud or sent
to a reader's browser. It may run over several lines and sit in a list, a table, a heading, an
image's description or a widget block. `GET /api/artifacts/<id>` and the owner's Copy the markdown
still return it as written. To show a comment to readers, put it in a code fence. A whole one in
backticks (`` `<!-- like this -->` ``) and a bare `` `<!--` `` show too; one that is only partly in
backticks, one on the line that opens a fence, and one indented by four spaces with nothing beside
it are all hidden. Publishing is refused, naming the line, when a comment never ends, when another
`<!--` starts inside one, or when its two hyphens were turned into a dash. On a page stored before
that check, a comment that never ends hides the rest of the body. `ArtifactMarkdown` takes comments
out itself, and `readerMarkdown` returns a body without them.

**Taking a page down keeps its history (0.48.0).** `POST /api/artifacts?id=<id>&unpublish=1`
(publish key, empty body) takes the page off the web: every reader path answers 404, and the
record, every version, every comment and every file are kept. Republishing to that id puts it back
at the same link. `DELETE /api/artifacts/<id>` is the separate act that destroys all of it. A host
older than 0.48.0 answers the unpublish with a 400 and changes nothing, so a publisher can never
mistake it for a delete; a store without `setUnpublished` answers 501, likewise changing nothing.

## The page menu

Every page, past version and door carries one small round **⋯** button in the top right corner
(`aria-label="Page menu"`), the same on every host. Tapping it opens a short menu: a sheet from
the bottom on a phone, a popover under the button on a desk. A tap outside, Escape, or choosing an
item closes it. It paints with the page's own theme variables, so it follows the pack and the
light or dark mode.

The first line says who the reader is to this page, and the items depend on it. **An item a role
cannot use is absent, never greyed out.**

| Role | Role line | Items |
|---|---|---|
| Visitor (signed out) | Not signed in | Share, Show / Hide comments, Sign in |
| Reader (signed in) | Signed in as Dana | Share, Show / Hide comments, Use a different account, Sign out |
| Shut out (at a gated page's door) | Signed in as Dana · not on this page's list | Share, Use a different account, Sign out |
| Owner (`ownerEmail`) | Signed in as Robin · owner of this page | Share, Show / Hide comments, Presenter's notes (on a deck), Share settings, Comment settings, Version history, Copy the markdown, Use a different account, Sign out |
| Admin (`admins`) | Signed in as Casey · admin of this hub | the owner's items |

- **Share** opens the phone's own share sheet where there is one, and otherwise copies the link and
  says "Link copied". Public and `access: freedom` pages show it to everyone; `access: invite` pages
  show it with the line "Only people on the list can open it."; a password page shows it to the
  owner and admins only, with the password in the link (`?key=`), since only they hold it.
- **Show / Hide comments** appears only where shared comments are on, and is the same switch as
  the comment panel's own toggle: moving either moves both.
- **Sign in** needs `signInOrigin` and returns to the exact address, hash included. **Sign out** is
  this host's `/api/reader/leave` (the `LEAVE` handler).
- **The menu is the one place a signed-in reader's account lives.** Under the role line it shows the
  reader's email (when the role line names them by first name), then **Use a different account**
  (the same leave with `switch=1`, straight back to sign-in) and **Sign out**. The page itself draws
  no account line, and a host should draw no signed-in badge of its own: a fixed bar at the bottom
  of the screen covers the audio player.
- **Version history** is for whoever `history` lets see past versions (the owner and admins by
  default) and opens the panel described below.
- **Presenter's notes** is there on a deck, for the owner, the admins and whoever holds the owner's own link
  (see [A deck's presenter's notes](#a-decks-presenters-notes)).
- **Copy the markdown** copies the page as published (an `id`, `title`, `summary`, `subtitle` and
  `to` front matter, then the body), ready to paste into a session and republish onto the same page.

The server decides every item and hands the browser only what this reader may use: the markdown
source, a share link carrying a password, and the version list are never in a page rendered for
anyone else. `PageMenu`, `roleLine` and `menuItems` are exported from `/reader`.

### Share settings and Comment settings

The owner and the hub's admins change a page's settings from the menu, with no republish. Each item
opens a sheet (from the bottom on a phone, under the button on a desk):

- **Share settings.** Who can open it: anyone with the link, any Supersuit account (plus the list),
  or only the list. The list itself: add or remove an email. On a page open to anyone, a password
  on or off (on makes a 12-character key). The link to send, with a Copy button: on a password page
  it carries the key. Under them, read-only lines: what a stranger with the bare URL sees and what
  search engines are told. A host that knows more (its robots.txt, who its sign-in admits) passes
  `shareFacts: (artifact) => [{ label, text }]`, whose rows replace those two.
- **Comment settings.** Who can comment (anyone, signed-in readers, nobody) and who can read the
  comments (the owner and admins, or every reader). A gated page takes comments only from
  signed-in readers it is open to, whatever is chosen; the sheet says so.

A save that changes how the page renders reloads it and reopens the sheet saying "Saved"; adding or
removing someone on the list changes nothing on the page and does not.

The sheets need a store with `setSettings` (`createArtifactStore` has it). The gated levels and the
list need `readers`; Comment settings need `state`. Without them those parts are absent.

Both talk to `GET|POST /api/artifacts/<id>/settings` (`SETTINGS`):

- **Who:** a reader whose grant names `ownerEmail` or one of `admins`. Signed out is 401, anyone
  else 403, before the page is looked up. The publish key is not accepted here.
- **CSRF:** a POST is refused (403) when its `Origin` is another site or `Sec-Fetch-Site` is not
  `same-origin`, and (415) unless it is `application/json`, which a cross-site form cannot send.
- **Body**, every field optional: `{ "access": "public"|"freedom"|"invite", "password": "on"|"off",
  "comments": "off"|"anyone"|"signed-in", "commentsVisible": "owner"|"readers", "add": [{ "email",
  "name"? }], "remove": ["email"] }`. Unknown fields and bad values are 400 and change nothing.
- **Answer:** the settings as the sheets show them.

**Settings changed on the page win.** The record keeps what the file said about `access:`,
`password:`, `comments:` and `comments_visible:` at its last publish (`declared`). A republish
changes one of them only when the file's line differs from what it said the time before: republish
the same file and an admin's change stands; edit the line and the file wins. Dropping a line counts
as a change for the password and comments (as before, it takes the password off and comments back to
off), and never for `access:`, which a file that names none leaves alone. A page last published
before 0.31.0 has no `declared` and takes its file on its next publish, as every publish did.

## Full screen images and video

Tap any image or video on a page and it fills the screen. `ArtifactMarkdown` mounts this itself, so every page and every host has it with no setting, and a page with no JavaScript stays a plain page. It covers images in the body, a page's cover, an image a brand pack draws, and both kinds of video.

- **Zoom:** pinch, double tap, or (with a mouse) click. A trackpad pinch and the `+`, `-` and `0` keys also work. Drag to look around a zoomed picture.
- **Move:** arrows on screen, a swipe, or the arrow keys, through every image and silent video on the page in order. The counter shows only when there is more than one.
- **Close:** the X, a swipe down, Escape, or a mouse click off the picture. A finger off the picture does nothing, because the arrows sit there.
- **Video:** a silent video loops and behaves like a picture. A `sound:` clip keeps its controls and gets an expand button on the page, because tapping it plays it. It moves to the viewer and comes back at the second it reached, with its own controls and nothing over them: its `sound:` words stay its accessible label, never a caption. It steps only among the page's other `sound:` clips, so a logo above the only clip leaves it with no counter and no arrows. Swipes do not work on it, because its controls take the touch; use the arrows. A video shows a preview image before play when its title says `poster:<url>`, as in `![sound: A film](film.mp4 "poster: film.poster.jpg")` (an http(s) url or a path; anything else draws no poster). Without one, a `sound:` clip shows its first frame.
- **Left alone:** an image inside a link stays a link, and is not in the sequence. Drawing a comment box on an image does not open the viewer.

### Captions

A film's title can name its captions, a WebVTT file, beside the poster and in either order: `![sound: A film](film.mp4 "poster: film.poster.jpg captions: film.vtt")`. The host takes `.vtt` uploads. The server reads the text when it draws the page, so a private file works too, and the browser shows it on the film, full screen as well, in the page's language.

The server reads captions from the host's own files only, over https: an address on `siteUrl`, one that begins with the asset store's `publicBase` (`createArtifactAssets` sets it; a store of your own must, or its captions are not read), and a private file that it signed for this view. `http://localhost` works while it is the `siteUrl`. It follows no redirect, and any other address is never asked for. The path must end in `.vtt`. A file is at most 200 KB and a page's captions together 1 MB; the page waits at most a second and a half. What was read is kept in memory for an hour, and a file that failed is asked for again after a minute. A film whose captions cannot be read plays without them. A host that draws `ArtifactMarkdown` itself passes the text as `captions`, by address.

## Version history

Every page says when it was last updated under the summary, and to its admins that line also names
the version: "Version 4 · Updated <minute>". The page
menu's **Version history** opens a panel listing every version newest first: its number, the minute it went live in
the reader's own time zone, and its change note. The panel is drawn over the page (a sheet on a
phone, a side panel on a desk), so opening it moves no text. Each past version is readable at
`/<id>/v/<n>`, read-only, under a banner naming it and linking the current page, behind exactly
the same password or confidential door as the page itself. A version that does not exist is a
404; on a shut page the door comes first, so it never says which versions exist.

**Past versions are for admins by default (0.21.0).** An earlier draft can hold what the current
one was edited to remove, so only the page's admins see Version history in the page menu or open
`/<id>/v/<n>`: the reader signed in as `ownerEmail` or any address in `admins` (case does not
matter). A past version is a 404 to everyone else. With neither configured, nobody does.
`history: 'everyone'` in the config restores the old behaviour, where every reader who can open
the page reads its history.

**The version number goes with the history (0.41.0).** A page sent to someone reads as a message,
and "Version 9" on a message tells its reader about eight drafts. So whoever may not see past
versions sees only "Updated <minute>" under the summary; admins, and every reader under
`history: 'everyone'`, see "Version N · Updated <minute>". A pack's `Cover` is handed
`showVersion` alongside `version`, and draws the number itself only when it is true.

**One page can choose for itself (0.42.0).** `history: everyone` in a page's front matter shows
that page's readers the number, Version history and its past versions, on a host that keeps them
to admins; `history: admins` does the reverse on a host that shows everyone. Use `everyone` for a
document its readers follow from draft to draft (a spec, a plan, a paper under revision), and
leave the line out of anything that reads as a message to someone. It is content, like `toc:`: a
republish without the line goes back to the host's setting. A per-reader page serves no past
versions, so `history: everyone` is refused there.

```ts
createArtifactRoutes({ ..., ownerEmail: 'owner@example.com', admins: ['editor@example.com'] })
```

**Do not write a "Version history" section in the markdown.** Say what changed when you publish:

- `POST /api/artifacts?id=<id>&note=<one line>`, or a `change:` line in the front matter. The query
  wins. A note is one line, 280 characters at most.
- No note records the version with none. A `change:` still in the file from the previous publish
  is recognised as stale and not repeated on the next version.
- `&amend=1` finishes the publish the previous POST started (a publisher's second and third POSTs,
  carrying uploaded image URLs and then narration) instead of starting a new version. A republish
  whose body is unchanged and carries no note is not a new version either.
- `GET /api/artifacts/<id>/versions` lists the history; `POST` it `{ "version": 2, "note": "..." }`
  (or `"note": null`) to write a note onto a version after the fact.

**Reading a page as its owner.** `GET /api/artifacts/<id>` with the publish key answers
`{ id, title, subtitle?, summary, to?, markdown, version, updatedAt, text }`. `markdown` is the
body as written, lists included, and is what an agent should read; `text` is the narration, which
drops list items. Neither ever carries the page's password or anything about its readers. A page
behind a sign-in door, a password or per-reader links is readable this way by whoever holds the key.

The answer also carries `share: { links, forward, comments, expires }` (0.57.0): `links` is
`per-reader` or `open`, `forward` the page's `forward:` (`off` when unset), `comments` its
`comments:` (`off` when unset), and `expires` the per-reader page's expiry or null. It is what a
sender reads to say, before a reader's link exists, what that link will let its reader do.

## The owner's view (`./analytics`, `./owner`)

What readers did with the pages you sent, as one screen: this week's counts (opened of sent, goal met), the Activity
feed, Waiting on (a send not opened after `quietDays`), the outcome board (not opened, opened, read, came back, acted)
with each card's goal, one page's readers and one person's timeline. Every number is `summarizeViews`', so it never
counts an open differently from the hub's own views route.

- `@supersuit/artifacts/analytics` is the rule, pure: `fetchSends(config, stores, now?, asked?)` reads the pages published in
  the last `LOOKBACK_DAYS` (at most `MAX_PAGES`) through the stores you pass (`list`/`get` of the page store, `get`/`views`
  of the recipients store, `entries` of the state store), and `activityFeed`, `waitingOn`, `needsYou` (waiting sends and recent comments, the phone's first list), `countsOf`, `outcomeBoard`,
  `readersOf`, `timelineOf`, `choicesOf`, `parseFilters`, `heatOf` and `OUTCOME_LABEL` turn the result into what is shown.
  `config` is `{ site, pagePrefix, quietDays }`. `asked` is `{ page?, person? }`: the decks to count by slide and by claim
  (see [Who read a deck](#who-read-a-deck-by-slide-and-by-claim)). The page store then needs `version` too, for the older
  versions somebody read.
- `@supersuit/artifacts/owner` is the screen, `ArtifactsTile`, a server component with no client script: every view is
  chosen by the address. You pass the data, the query, the title, your theme (`card`, `ink`, `muted`, `hairline`,
  `accentSoft`, `accentTint`, `danger`, `primary`, `onPrimary`, `heading`), your Back row (`back(href)`), `notFound`, and
  optionally `basePath` (default `/artifacts`), `homeHref` and `draftHref(send)`. Who may see it is yours to decide.
- **In an app's own look** (0.89.0): `header({ title, back, note })` draws the app's own page header in every view, in
  place of the screen's title, Back row and "Read from the hub" line, and `face(name)` draws the app's face beside each
  row that names a person. On a page that sets `@supersuit/components`' variables (`--elev-1`, `--sheen-surface`,
  `--sheen-primary`, `--field`, `--well`, `--ss-gutter`) the cards, fields, buttons and margins are the app's; where they are not set, a thin
  line and a 20 px margin stand in.
- On a phone (under Tailwind's `lg`) it shows one list at a time: Needs you (the default), Activity, Pages (when you
  pass `pages`, with a title search, `pq`) and Outcomes, chosen by `tab=needs|activity|pages` and `view=outcomes`.
  Each phone list shows `PHONE_PAGE_SIZE` (10) rows and a Show more (`n`); from `lg` up the columns and `PAGE_SIZE` are
  as before. The opened and waiting counts link to Outcomes and Needs you.
- It is drawn with Tailwind classes, so let Tailwind scan it: `@source "../../node_modules/@supersuit/artifacts/lib/owner";`
  in your global CSS.
- `pages` (optional) lists every page of the hub under the home (`HubPage`: id, title, url, kind, updatedAt,
  readerLinks, views). `themeFromPageVars(display?)` is a theme drawn from a page's own `--a-*` variables, light or dark.
  `ReaderCard` is one reader's card as the page view draws it, with room for buttons under it.
- **A hub's own home for its owner** is the route table's `HubHome({ searchParams })`: the tile over the whole hub, read
  from the host's own stores, every page listed, `?p=`/`?who=`/filters on `/`. It answers `null` to anyone who is not
  the owner or an admin signed in, so the host's `app/page.tsx` draws its plain front page then:
  `const owner = await routes.HubHome({ searchParams }); if (owner) return owner`. `ownerQuietDays` (default 3) sets
  Waiting on. The hub template's home does exactly this.
- **A signed-in reader's home** is `ReaderHome({ searchParams })`: "Shared with you", the pages this hub would open
  for them (each decided by `decide()`, as its door decides it), grouped onto shelves, newest first, a page updated in
  the last 14 days and not opened by them since marked NEW. Never listed: password pages, `links: per-reader` pages and
  broadcasts, unpublished pages, and public pages. It answers `null` to a visitor signed out and to the owner and
  admins, who can pass `?as=<email>` (`&member=1` for a Supersuit user) to see exactly what that reader sees. The
  routes config's `shelves: [{ name, title }]` names the shelves and their order; a page's `shelf:` puts it on one.
  `GET /api/shelves?as=<email>[&member=1]` answers the same list as JSON, to the publish key or the owner signed in.
  The hub template's home tries `ReaderHome`, then `HubHome`, then its plain front page; `HUB_TENANT.shelves` sets the shelves.

## Front matter

```markdown
---
title: The Plan for Q4
subtitle: What we are doing and why
summary: Three bets, what each costs, and what we stop doing to afford them.
---
```

| Key | Meaning |
|---|---|
| `title` (required) | The large line, and the unfurl title |
| `summary` (required) | The italic teaser under it, and the unfurl description |
| `subtitle` | A line between the two. A republish without it removes it |
| `to` | Who the page is for, e.g. `to: Marisol`. Shows as "For Marisol" after the kicker, leads the unfurl title ("For Marisol: <title>") and gets its own line on the share card. Never read aloud, and not an access control. One line, 1 to 60 characters; a republish without it removes it |
| `audience` | Free text stored with the page, never shown |
| `id` | Republish in place instead of minting a new page |
| `cover` | An image URL (absolute or site-relative) used as the unfurl image instead of the share card. On a voice eCard the cover is the card's wrap, and the unfurl is always the card's own share image (`/<id>/share.png`): the front of the card, the reader's name, the sender and a voice cue. The card's art may be PNG, JPEG or WebP: a WebP is decoded on the server by the bundled libwebp build (`vendor/libwebp-wasm/`) and drawn as PNG, scaled to at most 1600 px a side; one whose header claims more than 16 megapixels is skipped. Every share image's URL ends `?v=<updatedAt>.<hash>`, the hash taken over everything the image draws (on a card: the art, envelope, `to`, `from`, occasion, voice, `lang` and wordmark; on the title card: `title`, `to` and `lang`), so a republish that changes only those still gives link previews a new image |
| `voice`, `narration`, `timings`, `narrationHash` | Read-aloud: the audio and word timings a publisher generated (Kokoro by default, ElevenLabs on request). Absent, or the timings will not load, the page has no player: it is never read by the browser's own voice. `voice: none` turns audio off and removes any recording the page already had |
| `password` | Shuts the body behind a door (below) |
| `access` | `freedom`, `invite` or `public`: a confidential page (below) |
| `theme` | `light`, `dark` or `system` (follow the reader's device). Overrides the brand pack's mode for this page |
| `pack` | A brand pack the host registered by name (`packs` in the routes config). An unknown name renders in the host's default pack; a republish without the line goes back to it |
| `format` | `deck`: the page is a deck, one slide for each of its largest headings, on a host with `decks: true` in its routes config. A host without it refuses the publish. Only on a `document`; a republish without the line makes it an ordinary page again. On any page, `## Why us {#why}` gives a heading its own address, `#why`, and the braces are never shown. See [Decks](#decks-format-deck). A deck takes no plain footnote (`word[^1]`), and no slide or claim named after one of its own controls (`next`, `stage`; `RESERVED_NAMES`). In the browser it is one slide at a time with one bar; `#why` is a slide, `#why/how` opens the claim `how` on it, and Contents has a search and "Show as one page" (`?view=page`) |
| `toc` | The table of contents. Absent, it appears once the page has four `##` sections; `false` never; `true` from one |
| `shelf` | A short lowercase name (`proposals`, `board-papers`): the shelf a signed-in reader's home lists this page on when it is shared with them by name. It never shares the page. A republish without it moves the page to "Other pages" |
| `definitions` | Terms defined inline (below). A republish without it removes them |
| `links` | `per-reader`: the page opens only through a link made for one reader (see Per-reader links). `tracked`: the page opens for anyone at its address, and a reader who arrives through a link made for them is counted as that reader (see Tracked links). `open`: clears the setting. Sticky: a republish whose file leaves the line out changes nothing, so only `tracked` or `open` sets a per-reader page back |
| `media` | `private`: the page's body media is kept private and served through short-lived signed URLs. Needs `links: per-reader`. Sticky like `links` |
| `comment_name` | `required`: on a per-reader page, a comment through a group link needs a typed first name, and each browser on a group link is its own reader (see Per-reader links). Needs `links: per-reader` |
| `forward` | `off`, `signed-in` or `open`: whether a reader of a per-reader page may make a link to pass it on (see Forward links). Absent is `off`. Needs `links: per-reader`. Sticky like `links` |
| `history` | `everyone` or `admins`: who sees this page's version number and past versions, overriding the host's `history` for this one page (see Version history). Absent, the host decides. Refused as `everyone` on a per-reader page |
| `goal` | What a send of the page is for: `read` (the default), `respond`, `ack`, `listen` (a voice eCard with `audio:`), or `click: <cta id>` (see Send outcomes). A republish without the line goes back to `read` |
| `mark` | `none`: leave the brand mark off this page. A pack with a `Mark` shows it small (32 px tall) above the kicker of every page, linking to the host's front page; the cover and the unfurl stay the page's own. A republish without the line shows it again |
| `lang` | The language the page is written in, a BCP 47 tag (`en`, `es`, `es-MX`). Marks the page's words for screen readers and the browser's translate offer, and sets `og:locale`. Absent, nothing changes |
| `translations` | The same document in other languages on this host, as a map of tag to page id: `{"es": "abcd2345"}` (the publisher resolves each twin's file to its id). With `lang`, the page draws a small switch at the top naming each language in itself ("English · Español") and the unfurl carries `hreflang` alternates. Each page names its own twins; a republish without the line removes the switch |
| `change` | One line saying what this version changed (see Version history) |
| `template` | `document` (the default, the read-along reader), `broadcast` (one message card sent to several people; see Broadcasts) or `file` (a page that is one file; see below) |
| `asks` | Questions to the page's readers, sent as data (see Asks below). Needs `links: per-reader` |

An unknown key is refused, so a typo fails loudly instead of being ignored.

### A file page (`template: file`)

A file page is one file with no markdown around it. Its front matter has `title`, `summary` and a `file:` map, and no body.

```markdown
---
template: file
title: Pricing
summary: The current price list.
file:
  name: pricing.pdf
  bytes: 48211
  source: documents/pricing.pdf
---
```

| `file:` key | Meaning |
|---|---|
| `name` (required) | The file's name, 1 to 200 characters, with no slash. The type is never sent: the host reads it from the stored name |
| `bytes` (required) | The size in bytes, a whole number of 1 or more |
| `source` (required) | The file's path in the operator's workspace, one line of up to 400 characters. `LIST ?kind=file` returns it |
| `ref` | `private:<stored name>`, once the file is in the private store |

A file page has no body, and no `access`, `password`, `state`, `comments`, `voice`, `narration`, `timings` or `cover`. It is always `links: per-reader` and private: the file sits in the private store and a reader gets one-hour signed links. A PDF, an image (png, jpeg, gif, webp), a video (mp4, webm) or a sound (mp3, m4a, wav) opens in the browser's own viewer. Every other type, HTML and SVG included, is a download signed with `Content-Disposition: attachment`, so no file runs as a page on the hub.

`UPLOAD` and `PUT_ASSET` take the file's bytes with `?private=1&file=1`. They answer 409 for a page that is not a file page and 400 without `private=1`. Page assets of a markdown page keep the nine types.

A spreadsheet (`.xlsx`, `.xls`, `.csv`, `.ods`) shows its first sheet as a read-only table, the first 500 rows by 50 columns. The reader's browser draws it with a vendored SheetJS CE (`vendor/sheetjs`); the server never loads it. The browser fetches the signed URL itself, so a spreadsheet page needs `GET` and `HEAD` in the private bucket's CORS rule, as well as `PUT`; see [the one rule](#private-bucket-cors) (Supersuit's hub setup sets it). A file over 10 MB is not drawn; Download stays.

## Asks (`asks:`)

An ask is a question the page puts to its readers. The owner's computer reads the ```ask blocks in the draft and sends them as data in `asks:`. The hub never parses an ask block.

```yaml
asks:
  - id: headline
    type: pick-one
    question: Which headline should the page open with?
    hash: 3f9a1c0b7d2e
    options:
      - label: Your own AI, on your own computer
        because: Says what is different in eight words.
        recommended: true
      - label: Stop doing the toil by hand
        because: Names the pain, but not the product.
        recommended: false
```

| Key | Meaning |
|---|---|
| `id` | Lowercase letters, digits and hyphens, 1 to 48 characters. The first character is a letter or a digit. Each id is used once |
| `type` | `pick-one`, `accept-or-reject` or `say-what-you-want` |
| `question` | The question, up to 300 characters |
| `hash` | 12 hex characters. The hash changes when the type or the options change. An answer with an old hash is refused, so a reader never answers a question that has changed |
| `options` | Up to 8, each with `label` (up to 200 characters), `because` (the reason, up to 400 characters) and `recommended` (true or false). `say-what-you-want` takes none; the other types need them |

- A page has up to 12 asks. `asks:` needs `links: per-reader`.
- Each ```askcard slot in the body names one ask id, alone on its line inside the fence. An id with no ask in `asks:` is refused.
- The page declares the `asks` state slot by itself: private to the owner, any reader may append. A front matter `state:` slot named `asks` is refused.
- A reader taps an option, or taps "<Reader> says something else" and types words. The answer is `{ask, hash, choice, words}`, with `name` only through a group link. The latest answer for a question stands, and the reader can change it.
- Answers reach the owner within a few minutes. A reader whose feedback window has closed gets a 403 in words.

A note can also be pinned to a second in a recording: a comment with the anchor `{kind: "time", block, at}` (`at` is a whole second from 0 to 21600).

## Inline definitions (`definitions:`)

```yaml
definitions:
  - "Agentic Edge | The compounded context only you could have produced. | https://example.com/edge"
  - "harness | The agent loop that reads, writes and runs on your behalf."
```

Each entry is `Term | definition | optional https link`; a map (`Term: definition`, or
`Term: { text, href }`) is accepted too. The FIRST time each term appears in the prose it gets a
dotted underline: hovering on a desk or tapping on a phone opens the definition, Escape or a tap
elsewhere closes it. Matching is conservative: whole words, a capitalised term only as written, an
all-lowercase term also at a sentence start, longest term first, and never inside a heading, a
link, code, an image or a callout.

The definition is drawn on `document.body`, outside the text, so opening it never reflows the
page: a sheet at the bottom of a phone (above the narration bar), a box under the word on a desk.
Screen readers get it as the term's accessible description. Read-aloud is unaffected: the spoken
text comes from the markdown, the term's words stay ordinary words to the highlighter, and a tap
on a defined word opens its definition instead of seeking.

## A page with a password

`password: <string>` shuts the body behind a door. The title, summary and unfurl stay, so the
link still reads as itself in a thread. It opens on `?key=<password>` in the URL, or on the
cookie that first open sets, which holds a hash bound to the page id: it names no password and
opens no other page. Republishing without the line takes the door down. The owner and admins can
also turn it on or off from the page menu (Share settings); a republish of the same file leaves
their change alone.

## A confidential page (`access:`)

`access: freedom` opens the page only to a signed-in reader with an active Supersuit account or
on the page's list; `access: invite` opens it only to the list. Everyone else gets the title,
the summary and a sign-in door; the body never reaches them.

**The level is host-side state.** A republish that omits `access:` leaves it as it was; only
`access: public` (or `POST /api/artifacts/<id>/access` with `{"access":"public"}`) opens the page
again, so a publisher that strips keys can never reopen a confidential page by accident.

The list lives in the readers store, never in the file, so addresses stay out of content and
changing it needs no republish: `POST /api/artifacts/<id>/access` with
`{"add":[{"email":"...","name":"...","reason":"..."}],"remove":["..."]}` and the publish key.
`GET /api/artifacts/<id>/reads` returns who read it, for how long, and what they tried.

An allowed reader agrees to a short confidentiality statement before the body renders, once per
page; the wording is stored with their address and the time. The page then greets them by first
name, says why they can read it, tiles their address as a faint watermark, and records reading
time, scroll depth, and attempts to print, copy at length, or save. Refused sign-ins are
recorded too, which is how a forwarded link shows up.

### Knowing when it is read (`onReaderEvent`, `readAlertsDue`)

The record answers when asked; `onReaderEvent` is how a host hears that it changed. It is called
after a reading heartbeat is recorded (`kind: 'visit'`), after a signed-in person is refused at
the door (`'refused'`, with the account they tried), and for every listed reader when the host
calls `routes.sweepReaders()` from a daily job (`'sweep'`, so a host can notice a page nobody
opened). Each event carries the page (id, title, url), the reader, their totals (`summary`, or
null), their list entry (with `addedAt`), and the page's `words` and `readSeconds` at 230 words a
minute. It is awaited and anything it throws is swallowed, so a broken sink never costs a reader
their page. Without it nothing extra is read.

The package sends nothing anywhere. `readAlertsDue({ sent, email, summary, refusedAttempt,
readSeconds, now, addedAt, timeZone, ignore })` turns one event into the alerts worth sending,
each at most once per reader per page (pass back what you already sent):

| Kind | When |
| --- | --- |
| `first-open` | their first visit, within the last day |
| `refused` | a refusal at the door, with the account tried |
| `finished` | scrolled to 90% AND read for a third of the page's reading time. On a deck, how far they scrolled is their furthest slide over how many there are, held at 89 until the last one was on the screen |
| `came-back` | a visit that began on a later local day (in `timeZone`) than the first |
| `quiet` | listed 3 to 14 days ago and never opened |

Addresses in `ignore` (the publisher's own) never alert. Where an alert goes, and how a host
remembers what it sent, is the host's business.

### The reader pass (the contract with your sign-in side)

This package does not sign anyone in. It sends readers to your sign-in authority and trusts a
signed pass coming back:

1. A signed-out reader is sent to `<signInOrigin>/artifact/sign-in?to=<page URL>`.
2. Your side authenticates them and redirects to `<page origin>/api/reader/enter?pass=<pass>&to=/<id>`.
3. `ENTER` verifies the pass, sets a week-long HttpOnly grant cookie, and lands them on the page.

The pass is `a1.<payload>.<sig>`: `payload` is the base64url of
`{"u": uid, "e": email, "n": name|null, "m": isMember, "x": expiry-unix-seconds}`, and `sig` is
the first 32 hex characters of `HMAC-SHA256(ARTIFACT_PASS_SECRET, "artifact-pass:a1.<payload>")`.
`mintPass(secret, reader, exp)` builds one, so a Node sign-in side can import it rather than
reimplement it. Keep passes short-lived (five minutes is what the tests assume).

Without `signInOrigin`, a confidential page shows its door with no way through. It fails
closed, never open.

### The publisher pass (publishing without the shared key)

A shared publish key cannot be handed to one person and taken back from one person. A host can
also accept a **publisher pass** wherever it accepts the key: a signed, hour-long statement that
a named person may publish on that host, minted by an authority that knows who may.

```ts
createArtifactRoutes({
  // ...
  publisherSecret: () => process.env.ARTIFACT_PASS_SECRET, // shared with the minting side
  publisherHost: 'artifacts.example.com',                  // the host a pass must name
})
```

Both fields are optional; without either, passes are refused and only the key works. The pass is
`p1.<payload>.<sig>`: `payload` is the base64url of
`{"u": uid, "e": email, "n": name|null, "h": host, "x": expiry-unix-seconds}`, and `sig` is the
first 32 hex characters of `HMAC-SHA256(secret, "artifact-publisher:p1.<payload>")`. It is sent as
`Authorization: Bearer <pass>`. A pass for another host is refused even under the same secret, and
a reader pass or grant never verifies as a publisher pass (nor the reverse), because the domain
and version differ. `mintPublisherPass(secret, { uid, email, name, host }, exp)` builds one;
`PUBLISHER_PASS_TTL_SECONDS` is 3600.

**A personal hub checks its own list.** With `publisherSecret`, the authority that mints the pass
decides who may publish. A hub that keeps the list itself sets `ownPassSecret` instead:

```ts
createArtifactRoutes({
  // ...
  ownerEmail: 'owner@example.com',
  admins: ['assistant@example.com'],
  ownPassSecret: () => process.env.TENANT_MINT_PASS_SECRET_HUB, // this hub's own, shared with the portal
})
```

The pass then proves only who is asking, for `siteUrl`'s hostname. Its holder must be `ownerEmail`
or one of `admins`, checked on every call, so someone taken off the list is refused at once even
while their pass is still good. Making a reader link with a good pass and no place on the list
answers 403 and makes nothing.

**A host whose list lives elsewhere** (a company hub) sets `checkMinter: async (pass) => ...`, asked
on every reader link made by pass. It answers `{ allowed: true, uid }` or
`{ allowed: false, reason }`; when it throws, the route answers 503 and makes nothing.

**Who made each link.** `GET .../recipients` and `GET .../views` carry `mintedBy` on each reader: the
minter's account id, or `legacy-key` for the shared publish key, never an email. A refused mint is
kept in `<base>RecipientRefusals` (page, account id, reason, time) and logged. The publish key keeps
working beside both.

## Reader answers (`state:`)

A page can take answers from the people reading it: a vote, a reaction, a short response.
Declare it in front matter:

```yaml
state:
  writers: anyone       # or signed-in
  visibility: tally      # private | tally | shared
  slots:
    vote:
      shape: one          # one value per reader, overwritten by a later `set`
    reactions:
      shape: many         # a growing list per reader, built by `append`
      visibility: shared   # per-slot override of the page default
```

Four routes, each requiring `state: createStateStore(db, '<base>')` in the config or they answer
501:

- `GET /api/artifacts/<id>/state`: the reader's own answers plus what the page's visibility lets
  them see (a tally, or every shared answer).
- `POST /api/artifacts/<id>/state`: `{ "slot": "vote", "op": "set" | "append" | "remove", "value": ..., "entry": "<id for remove>" }`.
  `set` is for a `one` slot, `append` for a `many` slot; `remove` takes either.
- `GET /api/artifacts/<id>/responses` (publish key): every answer with who wrote it, whatever the
  page's `visibility` says, including each row's `reader` key. `?format=csv` returns the same rows
  as CSV (a `reader` column after `anonymous`), with formula-injection escaping on any value
  starting `=`, `+`, `-` or `@`.
- `DELETE /api/artifacts/<id>/responses?reader=<key>` (publish key): erase one reader's answers,
  by the `reader` key from the read above.

**Limits**: a value is capped at 8 KB and a request body at 16 KB (Vercel caps bodies at 4.5 MB
before this runs; on any other host, cap the body size at your proxy too). A `many` slot holds at
most 200 entries per reader, and a slot holds at most 2,000 entries per page across every reader:
past that a new answer is refused with 409, though a reader can still replace their own `one`
answer. A `shared` slot shows readers only its newest 100 entries; tallies count everything. A
`POST` whose `Origin` header names another site is refused with 403.

**The anonymous rate limit**: 30 writes per minute per client address, counted in the
`<base>StateRate` collection under an HMAC of the address (keyed by your reader secret when set).
Each counter carries an `expireAt` a day ahead: set a Firestore TTL policy on `expireAt` for that
collection, or the counters are kept forever. The address is the first hop of `x-forwarded-for`,
so without one (plain `next start` with no proxy in front) every client shares one bucket: pass
`clientIp` there. An IPv6 client can rotate addresses within its /64, so treat the limit as a
brake, not a wall. A `remove` is never counted.

**Who can write**: a page with `access:` only ever accepts its signed-in readers, whatever
`writers:` says, and only after they have accepted the page's agreement (403 until then). A page
with a password takes answers only from a browser that has unlocked it; opening the page with
`?key=` sets the unlock cookie for the page and for its state API. `writers: anyone` only takes effect on a page with no `access:`: an anonymous
writer gets an opaque id in an HttpOnly `artifact_anon` cookie, good for a year. A `shared` slot
shows a reader everyone else's answer, but an anonymous one only ever by that same opaque id,
never a name or email; a publisher's `/responses` read and the CSV always show everything.

**Signing in after writing anonymously**: the next `GET /api/artifacts/<id>/state` from a reader
who is now signed in moves that cookie's answers onto their account, once, and clears the cookie.

**Republishing refuses only a shape change**: a slot going from `one` to `many` or back is
refused, checked both against the previous `state:` in front matter and against the shapes already
sitting in stored answers, so a republish can never misread history. Adding and removing slots is
allowed and the answers are kept: a removed slot's answers stop showing to readers and still come
back in `/responses`, and they reappear if the slot does. Drop `state:` entirely to close the page
to new answers; existing ones stay. Publishing `state:` to a host with no state store succeeds,
with a `warning` in the response saying the answers have nowhere to go.

**Host wiring**:

```ts
export const artifacts = createArtifactRoutes({
  store,
  state: createStateStore(getFirestore(), 'artifacts'),
  // ...the rest of your config
})
```

```ts
// app/api/artifacts/[id]/state/route.ts
import type { NextRequest } from 'next/server'
import { artifacts } from '@/lib/artifacts'
type Ctx = { params: Promise<{ id: string }> }
export function GET(request: NextRequest, ctx: Ctx) { return artifacts.STATE_GET(request, ctx) }
export function POST(request: NextRequest, ctx: Ctx) { return artifacts.STATE_POST(request, ctx) }
```

```ts
// app/api/artifacts/[id]/responses/route.ts
import type { NextRequest } from 'next/server'
import { artifacts } from '@/lib/artifacts'
type Ctx = { params: Promise<{ id: string }> }
export function GET(request: NextRequest, ctx: Ctx) { return artifacts.RESPONSES(request, ctx) }
export function DELETE(request: NextRequest, ctx: Ctx) { return artifacts.RESPONSES(request, ctx) }
```

**Firestore indexes**: every `append` runs a count over `(artifactId, slot, readerKey)` on
`<base>State` for `MAX_MANY_PER_READER`, and every new answer runs a count over
`(artifactId, slot)` for the per-slot total. Firestore may serve both from its single-field
indexes. If it asks for a composite index instead, the first failure surfaces as a 500 on a
reader's write, with a create-index link in your host's logs; following it once is the whole step.
The cross-page move that runs on sign-in queries by `readerKey` alone. Consider a single-field
index exemption for the `json` field of `<base>State`: it holds whole answers as strings and is
never queried, so indexing it only costs writes and storage.

On a proxy other than Vercel's, pass `clientIp` to `createArtifactRoutes` (used for the anonymous
rate limit): the default reads the first hop of `x-forwarded-for`, which Vercel overwrites with
the real client IP but another proxy may only append to.

## Widgets in a page

A widget is a fenced block in a page's markdown that gives readers a place to answer, drawn by
the shell in the page's brand and kept through the state API above. Widgets need a host with a
state store (`state:` in the config); on a host without one they draw nothing, and the publish
response carries the no-answers warning.

This version draws two widgets, **checklist** and **notes**. Poll and form are coming: a fence
named `poll` or `form` is refused at publish until then, so a page never ships a code block that
turns into a live widget on a later update. A checklist needs no state store unless it offers
Send or syncs.

### Checklist

A list a reader ticks off and comes back to: a setup page, a pre-call prep list, a launch
checklist. It is a known component the shell draws, not markup the author writes, so raw HTML
stays escaped and no author script ever runs.

````markdown
## Before the call

```checklist
send: anyone            # optional: signed-in | anyone; adds a Send button, see below
                        # or sync: signed-in | anyone; one shared set for every reader, see below
- Update macOS {#update}
  Apple menu > System Settings > General > Software Update.
  Restart and check again until it says you're up to date.
- [ ] Install Chrome and sign in
  Download it from [google.com/chrome](https://www.google.com/chrome/).
- Send us your GitHub username {#gh-send}
  [Text Sam your username](sms:+15555550100&body=My%20GitHub%20username%20is%20)
```
````

- **An item is a line starting with `- `** (or `* `), optionally followed by `[ ]`. `[x]` is
  accepted and ticks nothing: ticks belong to the reader.
- **Every item has a stable id.** `{#id}` at the end of the line sets it (lowercase letters,
  digits, dashes, underscores; unique on the page). Without one the id is the slug of the item's
  text, the way a heading's is (`Install Chrome and sign in` is `install-chrome-and-sign-in`), and
  a repeat is numbered `-1`, `-2`. **Give an item an explicit id whenever its wording may change**:
  a reworded item with a slugged id is a new item, and readers lose that tick.
- **Indented lines under an item are its description**, drawn as markdown: links, `code`, bold,
  short lists. Raw HTML in an item or a description is shown as text. Images, headings, tables and
  fences are not drawn inside a checklist.
- **Ticks are kept in the reader's browser**, in `localStorage` under
  `artifact-checklist:<page id>:<item id>`, so they survive a reload, a republish, and a reworded
  item with a kept id. Where storage is blocked (a private window, blocked site data) ticks last
  for the visit. Nothing leaves the device unless the reader presses Send.
- **The list says how far along the reader is**, "3 of 8 done", and every row is a tap target at
  least 44px tall, so it works one-handed on a phone.
- **Narration skips it**, like every widget: the fence is not prose and the component is
  `data-nospeak`.
- **Several checklists on one page** are fine; ids are unique across all of them.
- **`sms:` and `tel:` links work on every page**, in a checklist or in prose, so "text us your
  username" is one tap into the reader's own Messages.
- Refused at publish, naming the line in the file: an indented line before the first item, an
  unindented line after one, an empty item, a bad or repeated `{#id}`, a name after `checklist`,
  any setting but `send` or `sync`, a checklist with no items, a second checklist with `send`,
  `send` and `sync` on one page, and two checklists that say `sync` differently.

**Send** (`send: signed-in` or `send: anyone`) adds a "Send my progress to <owner>" button under
the list. It writes `{ done: [item ids] }` to the page's `checklist` slot, shape `one` and
`private`, so a reader's latest Send replaces their last and only the publisher reads them, through
`/responses` like any answer. `send:` names who may press it (`anyone` gets the anonymous cookie
and the rate limit, as `writers: anyone` does). The slot is the widget's own: a page may not
declare a `checklist` slot in `state:`. The server takes only ids of that checklist, each once. On a
host with no state store the button is not drawn; the ticks still work.

**Sync** (`sync: anyone` or `sync: signed-in`) makes the ticks the PAGE's: one set every reader
sees and, as `sync:` names, may change. Two people on a call ticking the same list see each
other's ticks within a few seconds. One block saying `sync` is enough: every checklist on the page
then shares the one set, because item ids are page-wide, and two blocks that both say it must say
the same thing. The page declares its `checklist` slot `shared` (shape `one`), each tick updates
the screen at once and, after a short pause, posts the whole page-wide `{ done: [ids] }`, and the
newest set by server time is the page's. The widget reads it on load and every four seconds while
the tab is visible, and says where it stands after the count: "Synced", "Saving…", or what went
wrong. The server takes only ids of checklists on the page. `anyone` works for anonymous readers
(the anonymous cookie and rate limit, as `writers: anyone`), on a password page once it is
unlocked. **Concurrency is last-write-wins on the whole set**: two readers ticking different items
inside the same couple of seconds can lose one tick. A page cannot both sync and send. On a host
with no state store, or where the first read fails, the list falls back to the reader's own
`localStorage` exactly as an unsynced one.

### Notes

````markdown
## Sales

The weekly pipeline review.

```notes
visibility: shared   # optional: private | shared
```
````

- **A small "note" control sits beside every heading.** A reader opens it, writes, and saves. The
  note appears under that heading; with `visibility: shared` every reader sees every note with
  the writer's first name ("a reader" for a signed-out one), with `private` each reader sees only
  their own and the publisher sees all through `/responses`.
- **At most one notes block per page.** Where it sits is where the page shows "Notes on earlier
  versions" (below).
- **The block declares its own slot**: `notes`, shape `many`. A page needs no `state:` for it;
  without one the page takes `writers: signed-in` and `visibility: private`. A page may declare
  the slot itself (`slots: { notes: { shape: many } }`) and set `writers:` and `visibility:` as
  usual. Refused at publish, naming the line in the file: a second notes block, a name after
  `notes`, any key but `visibility`, `visibility: tally`, a `notes` slot declared `shape: one`,
  and a block visibility that disagrees with one `state:` sets on the `notes` slot.
- **A note is `{ slug, heading, note }`**: the slug and the text of the heading it was left under,
  and up to 4,000 characters of text. On a page with a notes block the server refuses any other
  shape in the `notes` slot. Slugs follow GitHub's rule (lowercase, punctuation dropped, spaces
  to dashes, a repeated heading `-1`, `-2`), and each heading carries its slug as its `id`, so
  `#sales` links to it.
- **Notes survive a changed heading.** A note shows under the heading with its slug; failing
  that, under a heading with exactly its text; otherwise under "Notes on earlier versions", with
  the heading it was left under. It never attaches to a different section.
- **Narration skips it.** The fence is not prose, and everything the widget draws is marked
  `data-nospeak`, so the narrator and the read-along highlighter read the page as before.
- On a gated page (`access:`) only signed-in readers the page is open to, after the agreement,
  can leave or read notes; the banner, watermark and print refusal are unchanged. On a public
  page with `writers: signed-in`, the control offers sign-in through `signInOrigin`.

## Decks (`format: deck`)

A deck is a page shown one slide at a time. It is the same markdown file as any other page, with one line more, at
the same kind of link. Take the line away and publish again, and it is an ordinary page.

**A host turns decks on with `decks: true`** in `createArtifactRoutes`. It is off by default: then publishing a deck is
refused, and one that is already stored is shown as an ordinary page. What else a host needs is at the end of this part.

### Write your first one

This one needs nothing but `decks: true`. Save it as `deck.md`:

````markdown
---
title: What changes when the office answers itself?
summary: Three slides. Tap any number to see what is behind the claim.
format: deck
---

<!-- Let them read the title first. -->

## The office [knows your work][^knows] and [asks before it sends][^asks]. {#what}
*So, what is it?*

It reads what you give it, and it writes the first draft.

## Ana's team answers in [four minutes][^numbers] {#sees}

Before, it was a day.

[^knows]:
    <!-- ask: does it read my texts, catch me up -->
    <!-- Only when somebody asks, tell them about the first week. -->
    ### It learns from what you already have

    It reads the files you point it at, and nothing else.

[^asks]: Nothing goes out before you say so.

[^numbers]:
    ```page
    url: https://example.com/
    caption: Where the four minutes come from
    live: yes
    ```
````

1. **Publish it.** The answer has the deck's `id` and its `url`:

   ```bash
   curl -X POST "https://<your host>/api/artifacts" -H "Authorization: Bearer <publish key>" --data-binary @deck.md
   ```
2. **Open its `url`.** Press the arrows, tap a number, and tap the X.
3. **Give one reader a link of their own.** Add `links: per-reader` and `id: <the deck's id>` to the lines at the top, and publish
   again. Then ask for Ana's link; it is `added[0].url` in the answer. From then on the deck opens by such a link, for the
   owner who is signed in, and for nobody else.

   ```bash
   curl -X POST "https://<your host>/api/artifacts/<id>/recipients" -H "Authorization: Bearer <publish key>" -H "Content-Type: application/json" -d '{"add":[{"label":"Ana"}]}'
   ```

**A film that only your readers can play** is the second step, because it is kept with a page that is there already. The host needs a
private bucket, and the deck needs `links: per-reader`. Send the film; the `url` in the answer is its private name, `private:morning-….mp4`:

```bash
curl -X PUT "https://<your host>/api/artifacts/<id>/assets/morning.mp4?private=1" -H "Authorization: Bearer <publish key>" --data-binary @morning.mp4
```

Then add `media: private` to the lines at the top, put `![sound: One morning at the office](private:morning-….mp4)` in the claim, and
publish again. A film can have 16 MB at most this way, and less where the host takes less in one request. To hear from your readers, add `comments: anyone`; the host then needs `state`.

What the file says:

- **Slides.** The title, the summary and the cover are the first slide, `#cover`. Each of the page's largest headings
  starts the next one. A smaller heading stays on its slide.
- **Names.** `{#what}` at the end of a heading is the slide's address, `#what`. It is never shown. Keep it when you reword or
  move the slide, and the links you sent and the numbers of who read it stay right. With no name, the address is made
  from the heading's words, and changes with them.
- **The small line** above the large words is a line in italics right under the heading.
- **The shape comes from what is on the slide.** There is nothing to choose:

| The slide holds | It is drawn as |
|---|---|
| a heading, with a sentence or without | large words |
| words and one picture or film | side by side on a laptop, one above the other on a phone |
| a quotation whose last line is `— Ana, who runs a repair company` | a large quote, and the heading becomes the small line above it |
| any other quotation | a sheet of paper, for a letter or an email |
| a table or a list | a table (its rows become blocks on a phone), or a list |
| a `chat` block | speech bubbles: up to 8 lines, `me: words` or `them: words` |

On an ordinary page a `chat` or `page` fence that is not such a block, like a log of some other chat, stays the code it was. In a
deck it is refused, with its line.

Type gets smaller to fit, down to a size that can still be read. A slide that is still too long scrolls inside itself.

### What goes behind a slide

- **Claims.** `[words][^name]` draws the words with a number, and the footnote `[^name]:` is the page that the number
  opens. The numbers start at 1 on each slide. `#what/knows` opens that claim on that slide, so one link can answer a
  question. See [Claims](#claims-wordsname).
- **Films.** `![sound: What it shows](film.mp4)`, on a slide or in a claim. With `media: private` a film plays only for a
  reader whose link works, and it, its picture and its captions still come in the second hour of a meeting. A film can have [captions](#captions).
- **A web page.** A `page` block in a claim shows somebody else's page, live or as a dated picture. Look at it in a frame
  before you write `live: yes`: many sites refuse one, and a browser does not say so. See
  [A web page behind a claim](#a-web-page-behind-a-claim-page).
- **Notes.** A hidden comment, `<!-- Say this slowly. -->`, is a note for the presenter and is never sent to a reader. The
  owner opens the notes from the page's menu, in a second window that moves with the deck. See
  [A deck's presenter's notes](#a-decks-presenters-notes).
- **Search words.** `<!-- ask: price, what does it cost -->` in a claim's page lists words that people use for it. Contents
  finds the claim by them. They are not shown, but they travel with the page, so write only what a reader may see.
- **Sources.** `<!-- source: where you checked it -->` is for the file alone. No page and no notes window shows it.

### What the reader and the owner can do

- **Move:** arrows on screen and on the keyboard, a swipe, the bar, or a presentation clicker. Keys 1 to 9 open that claim,
  and a number and then Enter goes to that slide. A live page in a claim cannot take the keys from you while it loads (for up to
  30 seconds) or in the ten seconds after. An open claim closes with the X, "Back to the slide", a swipe down, Escape
  or the phone's back button, always to the same slide.
- **Contents** lists every slide and claim, with a search. "Show as one page" (`?view=page`) draws it as one page to scroll, with
  the claims numbered straight through. With no scripts, and on paper, it can be read whole.
- **Ask a question** from any slide or claim. With `comments:` on it reaches the owner as a comment, and the reader's last slide lists
  what they asked. See [Asking a question in a deck](#asking-a-question-in-a-deck).
- **Who read it.** With `links: per-reader` or `tracked`, "Owner view" in the page's menu says who opened the deck, how far they got, how long
  they were on each slide and which claims they opened. See
  [Who read a deck](#who-read-a-deck-by-slide-and-by-claim). Nothing on the page tells a reader that it is counted, so
  say it to them where you owe them that.

### What the host must do

1. Set `decks: true`. `GET /api/health` then has `decks` in `can`, so a publisher can ask before it sends one.
2. Let Tailwind read the package ([build config](#three-things-your-build-config-must-know)). The deck's own styles come with
   the page.
3. Mount the routes of what the deck uses. Without `state` no question is sent; without `recipients`, `views` and `seen` there are no reader links and nobody is counted;
   without a private bucket `media: private` is refused. See [Reader answers](#reader-answers-state) and
   [Per-reader links](#per-reader-links).
4. Keep the owner's sign-in (`readers`, `readerSecret`, `signInOrigin`) for the presenter's notes and Owner view.
5. If the host sends a `Content-Security-Policy`, let `frame-src` hold the sites whose live pages it shows. If its own layout
   records what people do, leave out `?notes=1`.
6. Let no page of the host be shown in a frame of the host. A page in a frame has no power over the deck because it is on
   another site; one of the host's own pages in there would have it, with the reader's cookies. The package never frames such an
   address, and takes the frame off when it leads to one, but by then that page has loaded. So send this with every page:

   ```
   Content-Security-Policy: frame-ancestors 'none'
   ```

   `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN` do not help: the page around the frame is the host itself,
   so both let it in. Some addresses must stay framable. One is a sign-in helper that the host serves under its own name and its
   sign-in opens in a hidden frame, like Firebase's `/__/auth/`: leave the header out there. Another is a page that you
   want shown inside some other site: name that site, `frame-ancestors https://www.example.com`, and never `'self'`. In a Next.js host:

   ```js
   // next.config.mjs
   headers: async () => [{
     source: '/((?!__/auth/).*)',
     headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'none'" }],
   }]
   ```

   A host that sends a `Content-Security-Policy` already adds `frame-ancestors` to that one.

## Claims (`[words][^name]`)

Words in brackets with a footnote's mark right behind them are a claim: `It [knows your work][^knows].`
The page draws the words with a small number after them and no brackets, and the footnote becomes the
page behind the claim. It can hold anything a page can: headings, lists, tables, films, a checklist, a
voice note. Write it with four spaces before every line:

```markdown
It [knows your work][^knows].

[^knows]:
    ### It learns
    It reads what you give it.
```

Every claim's page stands once at the end of the body, however many times it is claimed, and the
number links to it at `#<slide>/<name>` (`#cover/knows` before the first of the page's largest
headings). A mark with no brackets before it is an ordinary footnote, and so is
one that is not a name (`[words][^1]`): a name is lowercase letters, digits and dashes, starting with a
letter, at most 48 characters. Inside a claim's page a claim is
only its words: nothing opens from there. A claim inside a link's words is only words there too, and its
number stands right after the link; a deck refuses it. On an ordinary page each claim's page ends with a way back to its mark. `\[x\][^a]` keeps its brackets.

## A deck's presenter's notes

A hidden comment in a deck is a note to its presenter: `<!-- Ask who has used one. -->` under a slide's
heading belongs to that slide, and in a claim's page to that claim. (`source:` and `ask:` comments are not
notes.) `/<id>?notes=1` shows them in a second window, with the slide's title and count, its claims, what
comes next, a clock that starts on the first move, and the questions asked in this browser.

- **Only the owner or an admin gets them, signed in.** Every link reaches a sign-in door that does not say
  what is behind it, the owner's own link too, since a link can be passed on. After the sign-in the owner
  lands on the notes: the door keeps the way back in a cookie for ten minutes (`artifact_back`), so the
  sign-in side needs no change.
- **The two windows move together**, in one browser. Keep each in a window of its own, as the menu opens them: a
  browser hardly runs a tab that is behind another. The arrows, the left and right arrow keys, Page Up and
  Page Down, and a tap on a claim's number move the deck, and the notes follow it. They talk over a
  `BroadcastChannel` named `artifact-deck:<page id>`, which any page of the host can hear, so a message holds
  only a place and a random name for the deck it is about, never a note.
- **The notes hold to one deck.** With the same deck open in two tabs they take the first that answers, and
  only that one obeys them. They change to the other when a person moves it, or when the one they hold is
  gone. Whoever's link opened it: a deck opened from a reader's link can be the one, and is sent no note.
  Another browser or device never joins.
- With no deck open the notes work on their own and say "No deck is open in this browser."
- The page mounts no analytics. A host that records its pages from its own layout must leave `?notes=1` out.

## Asking a question in a deck

A deck's bar has "Ask a question". It opens a box that names the slide, or the open claim, that the question is
about. A deck has no comment pins, so this is how its reader writes back. Closing the box returns to the same
place.

- **Kept first, then sent.** The question is written in the reader's browser, under
  `artifact_questions:<page id>`, before anything leaves. With comments on, it is then a shared comment like any
  other, on the version that was asked about: its quote is the slide's title, or the claim's words, and its
  `heading` is the slide's name, so on the ordinary page it sits under the right one of two with the same words.
- **The doors are those of the page's comments** (`comments:`, `comments_visible:`, `comment_name:`, reader
  links, the feedback window, a password). The box says who gets the question, as those settings have it. With
  comments off nothing is ever sent, and the box says that. Where a sign-in is needed, the question is kept and
  the box links to the sign-in; it is sent when the reader comes back from it, in the same tab. The page and the state route ask one function
  who may write (`whoWrites`), so the box never says that a question waits while it leaves. One that waited is not
  sent after feedback closed.
- **It says "Sent" only after the page said yes.** With no network, it waits and is sent when the browser is back online, when the
  reader comes back to the tab, or when the deck is opened again.
- **Sent once.** One tab sends at a time. When no answer came, or the browser is too full to write down that a
  question left, the page is asked for the reader's own comments before anything is sent. These cases are left in
  which one can go twice:
  - two tabs send in the same moment, in a browser without `navigator.locks`;
  - it arrived and its answer was lost, and then one of these: the reader has no sign-in and no link of their own,
    and it was their first comment on the host or the browser keeps no cookie; the page still works on the first try
    when it is asked; the reader signs in before the next try, on a page that takes comments from anybody; the
    comment was edited or removed before the next try; or somebody else signs in or out of the same browser in the
    moment between that asking and the send.
- **The last slide lists them**, oldest first, with one Copy for all of them. A question whose slide is gone keeps
  the title it had. The presenter's notes list the same questions.
- **What is typed stays** when the box closes, on another slide, and after a reload
  (`artifact_question_draft:<page id>`).
- A question has 2,000 characters at most, and a browser keeps 50 of each reader for each deck. A new one then takes the place
  of the oldest that was sent; one that was not sent is never dropped.
- **They belong to who wrote them.** A kept question and the words not sent yet are shown and sent only where the
  deck is opened by that same link or account, so on a shared computer the next person neither sees nor sends them.
  The browser holds a short hash for whose they are, never the link or an email. The state route refuses a question
  whose page was opened by somebody else (`who` in the request); where a sign-in is what is missing, it says that.
  - What is written before a sign-in goes to whoever signs in from that same visit: the same tab, within half an
    hour of leaving it. After that nobody is shown it and it is never sent. The box says this before a word is
    written.
  - Somebody who is not signed in is told in one line, in the box and on the last slide, that a question written
    here was not sent because its writer is not signed in. The line is the same whether the writer never signed in
    or their sign-in ended, and it says nothing of who or what. Somebody who is signed in, or opened the deck with
    a link of their own, is not told.
  - On a page that takes comments from anybody, all who are not signed in count as one reader, as they do to the page.
  - The presenter's notes list all of them, whoever asked.
- They are in that browser only. Each can be removed from the last slide, which does not take back the comment.
- **A name is settled when the question is kept.** One kept without a name is sent without it; where the page needs
  a name, the last slide asks for it on that question.
- A phone's back button closes the box, and nothing under it.
- The owner's own question is their comment on the page: under their account when they are signed in, and under
  the name of their link when they opened the deck with it.

## Voice notes with their words (`transcript`)

An audio line in a page (`![caption](note.m4a)`, or `.mp3`) plays as a clip with the native
player. Put a `transcript` fence **directly under it** and it becomes a voice note: one card in the
page's brand with the caption, a play button and a seek line, and the speaker's own words beneath,
lit one at a time as they are spoken. Words already said read normally, the word being said carries
the narration's highlight, and the words still to come are a little muted. Tapping a word plays
from there.

````markdown
![Robin, to the family](hello.m4a)

```transcript
0.00 0.62 Hello!
0.80 1.10 I
1.10 1.30 hope

2.00 2.40 Love,
2.40 2.90 Robin
```
````

- **One word per line: its start and end in seconds, then the word as it should read.** A phrase
  timed together is one line; any script works. **A blank line starts a new paragraph.**
- **The audio stays plain image syntax**, so the publisher uploads a local file as it does any clip
  (including under `media: private`) and needs no change. The words travel inside the page.
- **Refused at publish, naming the line in the file:** a line that is not `<start> <end> <word>`, a
  word that ends before it starts, a word that starts before the word above it, an empty fence, a
  name after `transcript`, and a `transcript` fence with no audio line directly above it (a second
  fence under one note included).
- **The page's narration skips it** (the card is `data-nospeak`, and the narration text never reads
  images or fences): a reader hears the speaker, never a robot reading the speaker.
- **On a phone:** nothing is fetched until play (`preload="none"`), no autoplay, `playsinline`. A
  tapped word before the clip has loaded seeks once its metadata arrives. Starting a note pauses any
  other audio on the page, the narration included.
- **Play tracking is unchanged:** the `<audio>` keeps `data-artifact-media`, so a play counts like
  any clip. The note keeps the audio line's comment anchor.
- An audio line **without** a transcript fence renders exactly as before.

**Making the fence** (never by hand): `supersuit-transcript-fence` ships with the package and runs
a transcriber already on your machine, locally, with word timestamps: `mlx_whisper` (Apple Silicon,
`pip install mlx-whisper`), else openai-whisper's `whisper`. The package itself carries no
transcriber.

```bash
npx -p @supersuit/artifacts supersuit-transcript-fence hello.m4a > fence.md
# --language zh   the spoken language, when auto-detect guesses wrong
# --gap 1.5       seconds of silence that start a new paragraph (default 1.5)
# --model <name>  the whisper model (default mlx-community/whisper-large-v3-turbo)
# --body          the lines only, without the ``` fence
```

A line Whisper made up over noise or silence is left out, and each one is printed to stderr
(`dropped a made-up line at 8.64 s: Thank you.`) so a drop can be checked. Exit codes: `0` the
fence is printed, `1` the transcriber failed or wrote nothing, `2` usage or no such file, `3` no
local transcriber, `4` it heard no words (every line was made up), so a caller never has to match text.

Paste it under the audio line, then correct any word (a name, a phrase in another language)
and keep its two times. `transcriptFenceFromWords` and `wordsFromWhisperJson` (from
`@supersuit/artifacts/artifacts`) do the same from code.

## Embedded players (`simulator`, `messages`, `figure`, `helm`)

Four fences play a page the HOST serves, inline, in a frame under a caption:

| Fence | Names | Default height | Plays |
| --- | --- | --- | --- |
| `simulator` | `scenario: <id>` (required) | 720px | a Supersuit Session demo |
| `messages` | `chat: <id>` (optional) | 760px | a Messages-app phone, open on one thread or the list |
| `figure` | `figure: <id>` (required) | 560px | an interactive figure |
| `helm` | `scene: <id>` (required), `autoplay: true` (optional) | 760px | a scene on a Helm phone |

````markdown
```figure
figure: doug-week
caption: A week of Doug, before and after.
height: 560px        # optional
```

```helm
scene: doug-walk
caption: A year later, on the reservoir loop.
autoplay: true       # optional, true or false
```
````

- **Every block needs a `caption`**, the line a reader sees under the player. Publish refuses a
  block with no caption, no required id, an id that is not lowercase letters, digits and dashes, a
  height that is not pixels, or an unknown key, naming the line in the file.
- **The host names each player's embed page** (`simulatorEmbed`, `messagesEmbed`, `figureEmbed`,
  `helmEmbed` in `createArtifactRoutes`, each an https URL; or `embeds` on `ArtifactMarkdown`). The
  frame loads it with the id (`?figure=doug-week`, `?scene=doug-walk`) and `fit=content`. There is
  no default: a host that names no page for a kind shows that block's caption alone, never its
  source as code, which is also what print and a page with the player blocked show.
- **The frame fits its player.** It opens at `height:` and takes the height the embed page posts
  as `{ type: 'embed:fit', height }` from its own origin.
- **Narration skips it**, caption included, and it carries no comment anchor.

## A web page behind a claim (`page`)

A claim can hold somebody else's whole web page, live or as a dated picture of it:

````markdown
```page
url: https://example.com/numbers
caption: Dana's numbers
live: yes                 # the page may be shown in a frame; no when the line is left out
picture: numbers.webp     # optional, a picture of the whole page
taken: 2026-12-28         # optional, the day of the picture
```
````

- **In a deck, a live page loads when its claim opens and is taken off the page when it closes**, so
  its sound stops with it. Anywhere else a reader sees the picture first, and the page after a tap.
- **"Open the page" opens the address in a new tab.** With a picture, "See the saved copy" stays in
  sight above a live page, for the day it comes up blank. On a phone, and in a narrow panel, the
  two say "Open" and "Saved copy". A reader sees the caption, the host's name and the picture's day, and no
  other line of the block.
- **A block with no `url:`** (it says `live: no` or `saved: only`) shows the picture alone, for a page
  whose address no reader may have. A block with no picture shows its caption and the button.
- **The page in the frame has no power over the one around it.** `FRAME_RULES` (exported) is what it may
  do: it cannot move the page, opens a window only after a tap, and learns the origin of the page
  around it and never the reader's own link. A page of the host itself (`siteUrl`, or `ownHost` on
  `ArtifactMarkdown`) is never live, and neither is one on a private network or on the reader's own computer.
  When the page in the frame leads to one of the host, by itself or by a link the reader follows, the frame is taken
  off as soon as that page is there. Before that only the host's own header can stop it: see 6 in
  [What the host must do](#what-the-host-must-do).
- **It cannot take the keyboard as it loads.** When the framed page takes the focus while it is still loading (for up to 30
  seconds), in the ten seconds after its load, or again within two seconds, and the reader did not press in it or come to it by Tab, the focus goes back
  to where it was. For a finger, or a mouse that went over the page, that can take five seconds. An arrow pressed
  meanwhile counts as the reader's own press in the page: the keys then stay there until they click the deck or
  the X. Later than that the focus stays, for a screen reader goes into the page with no press.
- **A private picture stays readable.** In a deck, one whose hour is over gets a fresh address, as a film does.
  On an ordinary page a picture that does not load says to load the page again.
- **Publish refuses**, in a deck, an address that does not start with `https://`, holds a sign-in or is one reader's own link
  (`?r=`), a block with no caption, a picture that is no address or not https, a day that is not `YYYY-MM-DD`, and
  an unknown key, naming the line in the file. On any other page such a block stays code.
- **For your own measuring**, a claim's page has `data-live` while a live page is on the screen.
- **Keys typed in the framed page stay in it**, Escape too. The X and "Back to the slide" stay in sight.
  A step back first undoes a link the reader followed in the page, then closes the claim. After such a link
  and then "See the saved copy", closing it that way takes one more step back.

## Comments and personal notes

Every page takes comments pinned to any part of it. A reader selects text (a **Comment** chip
appears) or holds and drags a box over anything that is not text (an image, a table, the gap
between paragraphs; on a phone, long-press then drag). The card that opens says who will read it
before anything is typed.

```yaml
comments: anyone          # anyone reading can leave SHARED comments
comments: signed-in       # only signed-in readers (forced on a gated page)
comments: off             # the default: personal notes only
comments_visible: owner   # the default: shared comments go to the owner only
comments_visible: readers # every reader who can comment sees the whole thread
```

- **Shared comments** are the `many` slot `comments` on the state API, declared by the
  `comments:` line (a page needs no `state:` for it). Caps, rate limits, sign-in migration, CSRF
  and the agreement gate all apply. `comments: off` declares no slot, so the API refuses a shared
  comment as it refuses any undeclared slot. A comment is `{ anchor, body, version, parent? }`,
  checked on the server; a reply names a top-level comment its writer can see (one level only). A
  writer edits (`op: replace`) or deletes (`op: remove`) only their own. The publisher reads them
  through `/responses` like every answer.
- **Reactions**: every shared comment and reply takes emoji reactions, the same six quick picks
  as Cofounders' Discussion (❤️ 😂 🥹 😮 🔥 🙏) and then any one emoji. `POST /state` with
  `{ slot: 'comments', op: 'react', entry, value: { emoji, on } }`: the same people who may comment,
  on a comment they are shown; one mark per person per emoji, `on: false` takes it away. Marks are
  stored on the comment (`reactions: [{ by, emoji, at }]`, `by` a reader key) and kept through an
  edit. Readers never get the marks: each comment row carries `reactions: [{ emoji, count, mine }]`
  instead. A host's own `StateStore` needs `setReaction` (the Firestore store runs it in a
  transaction); without it a reaction answers 501.
- **The owner signed in** (`ownerEmail` in the config) sees every shared comment with its
  writer's full name, whatever `comments_visible:` says.
- **Personal notes** are for every reader on every page. Without comment access the card opens
  with: *"Only you will see this. <owner> has not opened this page to comments, so this is a
  personal note. They won't see it."* (`<owner>` is the config's `owner`, default the brand name.)
  Signed in, the note is stored under the reader's id through `/personal`; signed out, it stays in
  the browser (`localStorage`) and moves to the account on sign-in. **No publisher route reads
  personal notes**: `src/routes/personal-privacy.test.tsx` calls every handler the factory returns
  with the publish key and fails if one ever does. The note box itself is labelled *"Private note,
  only you"* on such a page, so a note is never mistaken for a comment. Once the page takes
  comments, each of the reader's notes with words in it offers **Share as a comment**: the words post
  as a shared comment on the same passage, and the note is removed only once that saved (its
  recording stays private). A reader's own Pluma reads their notes through their signed-in session
  (`GET /api/artifacts/<id>/personal` with their sign-in cookie), never the publish key.
- **Anchors survive a republish.** A text comment stores its quote with 32 characters either side
  and the heading it sat under; a region comment stores the block it was drawn on (every top-level
  block carries a stable `data-block` id from its content) and the box as fractions of it. One
  whose quote or block is gone is listed under "Comments on earlier versions", with its quote.

Wiring, beside the state routes:

```ts
// lib/artifacts.ts
export const artifacts = createArtifactRoutes({
  store,
  state: createStateStore(getFirestore(), 'artifacts'),
  personal: createPersonalStore(getFirestore(), 'artifacts'), // <base>Personal/<page>__<uid>/notes/<id>
  ownerEmail: 'owner@example.com',
  // ...the rest of your config
})
```

```ts
// app/api/artifacts/[id]/personal/route.ts
import type { NextRequest } from 'next/server'
import { artifacts } from '@/lib/artifacts'
type Ctx = { params: Promise<{ id: string }> }
export function GET(request: NextRequest, ctx: Ctx) { return artifacts.PERSONAL_GET(request, ctx) }
export function POST(request: NextRequest, ctx: Ctx) { return artifacts.PERSONAL_POST(request, ctx) }
export function DELETE(request: NextRequest, ctx: Ctx) { return artifacts.PERSONAL_DELETE(request, ctx) }
```

Without `personal`, every reader's notes stay on their device. Without `state`, no page takes
shared comments.

### Voice memos

Every comment card has a Record button where the browser can record (Chrome records
`audio/webm`, iPhone Safari `audio/mp4`, stored as `.m4a`). Where the browser has speech
recognition, the words appear in the box as the reader speaks. A memo stops at three minutes.

Recordings go up through the same `uploads/<name>` route the publisher uses, to
`<page>/comments/<memo>.<ext>` or, for a signed-in reader's personal note,
`<page>/personal/<dir>/<memo>.<ext>`, in the PRIVATE bucket (`privateBucket`, the same one
`media: private` uses). They are never made public: playback is a signed URL, valid about an hour,
issued beside the comment or note it belongs to, and an unsigned GET is refused (403). That needs the
four audio methods `createArtifactAssets` provides (`signAudioUpload`, `audioSize`, `readAudio`,
`audioUrl`), which it defines only when it is given a private bucket; a host without one, or with
its own `ArtifactAssets` and none of them, keeps memos on the reader's device. Memos recorded before
0.38.0 sat in the public bucket: `scripts/migrate-memos-private.mjs` moves them (see CHANGELOG).

**The private bucket needs a CORS rule naming every hub address** (GET, HEAD and PUT, with the
upload headers), or a reader's browser can neither open a private file nor upload a memo, and
nothing says why. `ensurePrivateBucketCors(bucket, hosts)` (from `@supersuit/artifacts/artifacts`)
reads the bucket's rules and sets the missing one; a re-run changes nothing. A shared host calls it
for each tenant's private bucket in its tenant setup and in `update-artifacts`;
`scripts/ensure-private-bucket-cors.mjs --bucket <b> --host <host>` does the same by hand.
An account the bucket refuses (`isPermissionDenied`) is not a failure of the rule: report the step
skipped and check the rule with `probePrivateBucketCors(bucket, hosts)`, a browser preflight per
address that needs no credentials and answers `{ covered, missing, unknown }`.

To transcribe on the server, pass `transcribe` and add the route. The key stays on the server;
without `transcribe` the route answers 404 and readers keep the browser's live transcript (or an
empty box). 20 transcriptions per reader per page per hour.

```ts
import { deepgramTranscriber } from '@supersuit/artifacts/artifacts'
export const artifacts = createArtifactRoutes({
  // ...
  transcribe: process.env.DEEPGRAM_API_KEY ? deepgramTranscriber(process.env.DEEPGRAM_API_KEY) : undefined,
  // or openaiTranscriber(key, 'gpt-4o-mini-transcribe')
})
```

```ts
// app/api/artifacts/[id]/transcribe/route.ts
import type { NextRequest } from 'next/server'
import { artifacts } from '@/lib/artifacts'
type Ctx = { params: Promise<{ id: string }> }
export function POST(request: NextRequest, ctx: Ctx) { return artifacts.TRANSCRIBE(request, ctx) }
```

<a id="private-bucket-cors"></a>
The PRIVATE bucket (`privateBucket`) needs ONE CORS rule, because the reader's browser talks to it
directly: it uploads voice memos with `PUT`, and it fetches a spreadsheet's signed URL with `GET`
and `HEAD` to draw the table. The publisher's `?private=1` uploads need the same rule.

- Origins: the hub's own origins.
- Methods: `GET`, `HEAD` and `PUT`.
- Response headers: `Content-Type`, `Content-Length`, `Content-Range`, `Accept-Ranges`, `cache-control` and `x-goog-content-length-range`.
- `maxAgeSeconds`: 3600.

Supersuit's hub setup sets this rule on the private bucket. Without `PUT`, every recording fails in
the browser (Safari says "Load failed") while the routes answer 201; the typed words still save, and
the recording is kept on the reader's device as a note only they see. Without `GET` and `HEAD`, a
spreadsheet page shows its line and Download but no table. Check the upload side with a preflight:
`curl -si -X OPTIONS -H 'Origin: https://<your host>' -H 'Access-Control-Request-Method: PUT' -H 'Access-Control-Request-Headers: content-type,cache-control,x-goog-content-length-range' https://storage.googleapis.com/<private bucket>/x`
must answer with an `access-control-allow-origin` header. For the table, send the same request with
`Access-Control-Request-Method: GET`.

### Resolving a thread

When what a comment asked for has been done, the thread is resolved. On the page it then draws a
muted check pin with no box over the page, opens collapsed to one line, **"Resolved: <note>"** (or
**"Resolved"**), with the comment and its replies a tap away, and leaves the Comments count. The
reader who left the comment sees the note. The owner and the hub's admins get **Resolve** (with an
optional note) and **Reopen** in every shared thread.

```
POST /api/artifacts/<id>/resolve
Authorization: Bearer <publish key or publisher pass>
Content-Type: application/json

{ "entry": "<entryId>", "note": "Named the river in the second paragraph.", "by": "Pat's agent" }

200 { id, entry, resolved: { at, by, note? } }
```

- **Who:** the publish key or a publisher pass, so an agent resolves with the credential it
  publishes with; or a reader signed in as `ownerEmail` or one of `admins`, from this host's own
  pages, as JSON. Anyone else is refused (401 signed out, 403 signed in) before the page is looked
  up. Leaving a comment does not make you able to resolve it.
- **`entry`** is a comment's entry id, as the feed and `/responses` give it. Naming a reply
  resolves the thread it belongs to; the answer's `entry` is that thread's top comment, which is
  where `resolved` is stored (in the comment's value, beside `body`).
- **`note`** is optional: one line, at most 280 characters, saying what changed. **`by`** names the
  resolver and is the publisher's to set (one line, at most 80; default "the publisher"); a signed-in
  owner or admin is named by their first name. Never an email: a readers-visible page shows it.
- **Reopen** with `{ "entry": "<entryId>", "resolved": false }` (no note), by the same people.
- A reader cannot set `resolved` by writing a comment (the server refuses the field), and an edit to
  a resolved comment keeps its resolution.
- 404 for a page or comment that is not there; 501 on a host with no `state`, or whose own
  `StateStore` has no `setResolved` (`createStateStore` and `createMemoryStateStore` have it).

```ts
// app/api/artifacts/[id]/resolve/route.ts
import type { NextRequest } from 'next/server'
import { artifacts } from '@/lib/artifacts'
type Ctx = { params: Promise<{ id: string }> }
export function POST(request: NextRequest, ctx: Ctx) { return artifacts.RESOLVE(request, ctx) }
```


### Replying as the publisher (0.40.0)

    POST /api/artifacts/<id>/reply
    Authorization: Bearer <publish key or publisher pass>
    Content-Type: application/json

    { "entry": "<entryId>", "body": "Named the river in the second paragraph.", "by": "Pat", "quote": "the river Ash" }

    200 { id, entry, parent, existing }

One reply per thread when calls do not overlap. `entry` may name a reply: the thread it belongs to
is answered. A second call for a thread already answered changes nothing and names the first reply
back with `existing: true`, so a caller that retries does not post twice. The check is a read and
then an append, so two overlapping calls can both post. `by` defaults to "the publisher". `quote`
(text on the page, at most 500 characters) pins the reply to the passage that changed, and the
thread then offers "Show what changed"; without it the reply sits where its thread does. On a
per-reader page the reply is shown to the reader whose comment started the thread and to no other
reader. It is allowed after that reader's window has closed. On a page that is not per-reader
and whose comments are owner-only (`comments_visible: owner`), `REPLY` still answers 200 and stores
the reply, but the commenter is not shown it: only the owner, the admins and the feed are. The feed lists it with
`publisher: true`, and a publisher reply never reopens a resolved thread under `open=1`. 404 for a
page or comment that is not there, 501 with no `state`.

    // app/api/artifacts/[id]/reply/route.ts
    import type { NextRequest } from 'next/server'
    import { artifacts } from '@/lib/artifacts'
    type Ctx = { params: Promise<{ id: string }> }
    export function POST(request: NextRequest, ctx: Ctx) { return artifacts.REPLY(request, ctx) }

### Telling commenters their comments were resolved (`createResolveDigests`)

When threads are resolved, each signed-in reader whose comments were in them can get ONE email per
page per burst of resolving, listing every one of their comments resolved in it: the passage it was
pinned to (or "a box on the page"), their comment trimmed, the resolution note, a link to
`<page>#comment-<id>`, and one link to the page. Resolve nineteen threads in a sitting and a reader
gets one email, not nineteen.

- **Who hears:** the signed-in writer of each comment in a resolved thread, about the comments THEY
  wrote (a reply by someone else is not theirs). Never an anonymous reader (no address), never the
  person resolving, never `ownerEmail` or `admins` about their own comments.
- **The burst:** closes after `quietMs` (default 10 minutes) with no new resolution for that reader
  on that page, or once its first resolution is `maxWaitMs` old (default 6 hours). A thread reopened
  before then drops out; resolving one again replaces its line.
- **No backfill:** only resolutions that pass through `onResolve` queue anything, so threads resolved
  before a host wires it never produce an email.
- **Sent once:** a due burst is claimed in one transaction (it becomes a digest record and the burst
  is deleted), and a digest is leased in a transaction before it is sent, so overlapping runs cannot
  both send it. The message carries `idempotencyKey` (the same on every retry of one digest): hand it
  to your provider (Resend's `Idempotency-Key`), and a run that died between sending and recording
  does not deliver twice when the lease expires. A failed send is retried with back-off, at most 5
  times.
- **Stop:** every email carries a signed link (`<site>/api/resolve-digest/stop?t=...`, and the RFC 8058
  `List-Unsubscribe` headers) that ends these emails for that reader on that page. Without `secret`
  nothing is queued, since no email may go out without one.
- **Where it waits:** `createResolveDigestStore(db, base)` (Firestore: `<base>ResolveBursts`,
  `<base>ResolveDigests`, `<base>ResolveStops`; single-field queries only, so no index to create), or
  `createMemoryResolveDigestStore()` for tests.

```ts
const digests = createResolveDigests({
  store: createResolveDigestStore(db, 'artifact'),
  send: async (m) => sendWithYourProvider(m),     // { to, subject, text, html, headers, idempotencyKey }
  secret: () => process.env.STOP_LINK_SECRET,     // signs stop links
  siteUrl: 'https://artifacts.example.com', brandName: 'Example Co', ownerName: 'Ann',
  ownerEmail, admins,
})
createArtifactRoutes({ /* ... */, onResolve: digests.onResolve })
// app/api/resolve-digest/stop/route.ts:  GET and POST = digests.STOP
// a scheduled job:                        await digests.flush()   ({ dryRun: true } reports, sends nothing)
```

### The comments feed

So the publisher hears about a shared comment without opening every page, one route lists every
shared comment on any of the host's pages after a time. Publish key only; personal notes never
appear (the privacy test covers this handler like every other).

```
GET /api/comments?since=2026-09-28T12:00:00Z
Authorization: Bearer <publish key>

200 { now, cursor, more, comments: [ { artifactId, title, entryId, parent, name, reader, by, publisher,
                                       quote, region, body, transcript, audioUrl, at, resolved, link } ] }
```

**One page's feed (0.43.0).** `&artifact=<page id>` returns only that page's rows. `since`, `open`,
`cursor` and `more` behave as above, over that page's comments alone, so a caller paging one page
reaches its end without reading another page's rows. The feed is read from that page's own entries,
not from a scan of the host. A value that is not a page id is a `400` ("artifact must be a page id,
like abcd2345"); a well-formed id with no page, or no comments, answers an empty feed
(`{ now, comments: [], cursor: null, more: false }`), as an empty host does. Without the parameter
the feed is what it was.

```
GET /api/comments?since=2026-09-28T12:00:00Z&artifact=abcd2345&open=1
Authorization: Bearer <publish key>
```

Oldest first, at most 200, strictly after `since` (an ISO 8601 time with a zone; anything else is
a 400). `name` is null for an anonymous reader; `reader` is `{ rid, label }` for a comment left through a per-reader link, else null; `by` is the name its writer typed, else null; `publisher` is true for a reply written through the reply route; `quote` is the text the comment is pinned to, or
null for a box (`region: true`); `parent` is the comment a reply answers; `audioUrl` is a signed
URL to the recording, when there is one and the host can sign it. `link` is the page with
`#comment-<entryId>`: opening it scrolls to the pin and opens its thread (a reply opens its
parent's; a comment on an earlier version is highlighted in that list). A caller keeps a cursor
at the last row's `at` and leaves it where it was when nothing came back; `now` is where a first
run starts, so it does not replay history.

`resolved` is the row's THREAD's resolution (`{ at, by, note? }`, a reply carries its parent's), or
null while the thread is open. **`&open=1` lists only open threads**: every row of a resolved thread
is left out, except a reply written after the thread was resolved, which is news about it. Filtered,
a page can come back short while more remains, so page with `cursor` (the `at` of the last comment
read, filtered or not) and `more` (a full page was read) rather than with the last row.

The path sits outside `/api/artifacts/` because `comments` is itself a legal page id there.

```ts
// app/api/comments/route.ts
import type { NextRequest } from 'next/server'
import { artifacts } from '@/lib/artifacts'
export function GET(request: NextRequest) { return artifacts.COMMENTS_FEED(request) }
```

On Firestore (`createStateStore`) the query is one range scan over `<base>State` and needs a
composite index: **`slot` ascending, `at` ascending**, collection scope. Without it Firestore
refuses the query and the feed answers **503** `{ error: 'missing_firestore_index', index, create }`,
`create` being Firestore's link that makes the index. A host with its own `StateStore` implements
`slotSince(slot, after, limit)`; without it the feed answers 501.

**Ship the index as a file, not a step to remember.** `firestoreIndexesFor(bases)` returns every
composite the stores need, for the bases you pass `createStateStore`, in the shape of
`firestore.indexes.json`. Commit it, point `firebase.json` at it
(`{ "firestore": { "indexes": "firestore.indexes.json" } }`), deploy it with
`firebase deploy --only firestore:indexes --project <project>`, and keep a test asserting the
committed file still contains `firestoreIndexesFor(...)`, so a release that needs a new index
fails your tests rather than your readers.

**`HEALTH`** (`GET /api/health`, no key) runs the feed's query for one comment after now and
answers 200 `{ ok: true, checks, can }`, or 503 naming the missing index. `can` lists what the host
has turned on, today `decks` or nothing. Call it after every deploy;
a hub with no index went five days answering every feed request with a bare 500.

## Per-reader links

One page, sent to many people, where every person gets their own link. The link names an opaque reader id and a signature over the page and that id, so a link cannot be guessed or carried to another page. The host knows an opaque id, a label you gave it and that link's views and comments, and nothing else about the reader.

```markdown
---
title: The river
summary: Eleven minutes on the water.
links: per-reader
media: private
---
![sound: the first night](river.mp4)
![a voice note, as it came](note.m4a)
```

An address signed for private media works for an hour. A deck can be open for longer, so its player asks for a new one when a claim or a slide with an older film or recording comes on the screen, and when one stops because its address ran out: `POST /seen { event: "media", rid, sig, session, beat, media: "<stored name>" }` answers `{ url }`. It takes the reader's live link and the beat of that visit (the owner's link has no beat). With no `rid` it takes the owner or an admin signed in, from this host's own pages (401 or 403 for anybody else). It gives only a name that the page shows: 400 for any other, 403 for a wrong signature or beat, 410 once the link is revoked or expired. It is no visit and no play, and records nothing.

### Tracked links (0.70.0)

`links: tracked` keeps the page open at its address and still gives each reader a link of their own.
A reader who opens their link is that reader, exactly as on a per-reader page: their note, the
quiet view beacon, their opens and read time in `GET /views`. Anyone else (the plain address, a
revoked or forged link, the owner signed in, a past version) gets the ordinary open page, uncounted.
`POST /recipients` mints links for it like a per-reader page. It stands alone (no `password` or
`access`) and keeps public media (`media: private`, `forward`, `comment_name` and `asks` still need
`per-reader`). A per-reader page whose plain address was already sent out is set back by
republishing with `links: tracked` (keeping every link already minted, and its counts) or
`links: open`. A page that keeps private media cannot be set back (409): its media plays only through
a reader's link. A broadcast or a file page is always per-reader.

`links: per-reader` shuts the page to everyone who does not arrive through a valid, unrevoked, unexpired link. It cannot be combined with `password`, `access` or `comments_visible: readers` (readers never see each other's comments). `media: private` keeps body media under the page's private prefix; `.mp4` and `.m4a` (and `.mp3`) are supported, and `sound:` at the start of a video's alt makes it a clip with controls and sound. Both lines are sticky: republishing a file that leaves them out changes nothing.

### Private media lives in its own bucket

`media: private` needs a private store: `createArtifactAssets(bucket, prefix, { privateBucket })`. Private files go to `privateBucket` under `<prefix>/<id>/private/`; covers, images and narration stay on the public `bucket`. Without `privateBucket` the private methods are not defined, and the host refuses private media with 501 at every door: publishing a page with `media: private` (or republishing a page that already keeps it), and `?private=1` uploads. Nothing is saved. This is on purpose: a public bucket often carries a bucket-wide public read grant, so an object written there is readable by anyone who has its URL, whatever the object's own settings say.

The private bucket must be a different bucket from the public one (passing the same bucket twice throws), with uniform bucket-level access, public access prevention enforced, and object access granted only to the host's own service account. The page signs a V4 read URL per private file on every render that passed the per-reader gate, valid `PRIVATE_READ_TTL_MS` (one hour); a revoked or expired link renders nothing and mints nothing. A reader revoked after a render can keep loading a URL already handed to them for at most that hour. Expiry's `deletePage` clears the page from both buckets.

Readers' voice memos are uploaded from the reader's browser straight to the private bucket, so that bucket needs the CORS rule described under [the private bucket](#private-bucket-cors) (`PUT` for memos; a spreadsheet page needs `GET` and `HEAD` too).

Routes (spread into your route files by `createArtifactRoutes`): `RECIPIENTS`, `VIEWS`, `SEEN`, and `sweepExpired`.

| Route | Who | What |
|---|---|---|
| `GET /api/artifacts/<id>/recipients` | publish key, or the owner signed in | Every reader, with the working link for each |
| `POST /api/artifacts/<id>/recipients` | publish key, or the owner signed in (same origin, JSON) | Body `{ add?: [{ label, note?, group?, closes?, provenance? }], revoke?: [rid] or '*', expires?: ISO time or null, closes?: { rids: [rid] or '*', at: ISO time or null }, sent?: { rids: [rid] or '*', at?: ISO time } }`. `add` answers each new reader's link and its `provenance` (see Who minted a link); `expires: null` is Keep; `closes` sets, moves or clears a reader's feedback window; `sent` records when links reached their readers (see A render before the send) |
| `GET /api/artifacts/<id>/views` | publish key, or the owner signed in | One line per reader: opened, came back, active seconds, plays, devices, comments, `sentAt`, `beforeSend` and `provenance`, plus each send's outcome (see Send outcomes). Each comment is `{ id, parent, at, text }` (see Comment ids in /views). A page with no readers yet answers 200 with an empty list; a missing page answers 404 |
| `POST /api/artifacts/<id>/seen` | the page itself (public) | The reader's own signal, below: a view, beats, plays, and CTA clicks; and a fresh address for a private film |

Config, both on `createArtifactRoutes`: `recipients` (a store from `createRecipientsStore(db, '<collection path>')`, or `memoryRecipientsStore()` in tests) and `recipientSecret`, a function returning the signing secret, read on every request. A secret shorter than 32 characters is treated as unset: per-reader pages stay shut and the routes answer 404 or 501. Signing with an empty secret throws.

The `Page` route must stay `force-dynamic` (the package's `dynamic` export says so; re-export it), because the page carries a fresh render token and answers per link.

### The owner's endpoints

The endpoints the owner's panel uses take the publish key, or the owner or an admin of this host
signed in by the reader grant: `GET /views`, `GET|POST /recipients`, `GET|POST /versions`,
`POST /api/artifacts?unpublish=1&id=<id>`, `DELETE /api/artifacts/<id>`, `GET /reads`,
`GET /responses`, `GET /api/artifacts` (LIST) and `GET /api/activity`. Nobody signed in gets 401; a
signed-in reader who is not the owner gets 403. A change made with the grant must come from this
host's own pages (Origin and Sec-Fetch-Site) and a body must be JSON, so a cross-site form can
never change, unpublish or delete a page.

`GET /api/activity?since=<ISO>[&limit=<n>][&cursor=<c>]`: every page's opens, button clicks and
comments after `since`, newest first, in one call: `{ since, now, events: [{ kind: 'open' | 'click'
| 'comment', at, artifactId, title, url, reader: { rid, label } | { name }, device?, activeSeconds?,
cta?, commentId?, parent?, text? }], cursor, more }`. Opens and clicks follow `summarizeViews` (never
the owner's own link, never a render before the send); a publisher's reply is left out. At most 500
events (`limit` lowers it); when `more` is true, pass `cursor` to continue. LIST carries
`readerLinks` on every page: how many people hold a live link of their own.

The page's `views` counter counts readers: never the owner or an admin signed in, never a
link-preview fetcher (`isUnfurlAgent`).

**Owner view, on every page.** The page menu has "Owner view" for the owner and the hub's admins signed in, never
anyone else (a reader on their own link included). It opens this page's slice of the tile (each reader's card: sent,
opened, came back, read time, comments) and its versions, and buttons that send exactly what the publisher's commands
send (`ownerRequests` in `reader/owner-panel.tsx`): a new reader link with a name (`recipients add`), copy a reader's
link, shut a link (`recipients revoke`), when the links close (`recipients expires`, or never), the Share settings
sheet, unpublish (`publish --delete`) and delete (`--purge`), the last two after a confirm. The recipients listing
carries each link's `addedAt`.

### What counts as a view

A view is the page rendered in a real browser, visible, for at least 2 seconds. The page then sends one signal carrying a single-use render token minted for that render; the token is spent on first use and expires after a day. Known unfurl fetchers (and any request with no user agent) are ignored, and so is a signal for a revoked or expired reader. The owner's own opens record zero. After the first signal the page sends a beat every few seconds while it stays visible (and a final one on hide, by `sendBeacon`), and a play signal when a clip starts. A signed-in owner or admin opens the page with no link and no tracking, so test a reader's link in a signed-out browser, never in the browser you are signed in to.

### What a deck adds to a visit

On a deck opened by a reader's own link, each beat also says how long the reader was on each slide and claim:

```json
{ "event": "beat", "report": 4, "version": 8, "seconds": 15, "places": { "what": 6, "what/knows": 9 }, "live": {}, "opened": [{ "place": "what/knows", "how": "tap" }], "at": "what/knows" }
```

- `places` names every place since the last beat, a slide passed in under a second with 0. `live` is the time with a
  live web page in that claim, and is not in `places`. `opened` is each claim opened, by `tap`, `key`, `search`
  (Contents) or `link` (the address). `report` is a number of its own, so a beat that arrives twice counts once.
- The clock stops while the page is hidden, and a minute after the reader last touched it, unless a film plays. A
  framed web page says nothing of being touched, so time in one runs for a minute from what the reader last did
  around it.
- The host holds a beat to its shape and size, and never reads the page for it: at most 60 places, 20 openings and
  20 seconds a place, else 400 and nothing changes. The record (`ViewDoc`) gains `version`, `places`, `live`,
  `opened` (with the host's own time, the first 300), `last` and `reports`. One visit's record stays under 500 KB.
- "Show as one page" and a reload are the same visit, unless the reader was away for half an hour.
- A beat that is lost is not sent again, and the reader never sees that it was.

`createRecipientsStore` writes each signal in a transaction, on every page, so two that arrive together both count.
A `RecipientsStore` of a host's own gets the deck's part as `recordView({ ..., deck })`, and can ignore it.

### Who read a deck, by slide and by claim

The owner and the hub's admins see it in two places: "Owner view" on the deck, and the deck's page in the owner's view
of the hub. No page says anything about it to a reader.

- How many opened it, how many had the slide on their screen that is the last one now, the middle of their times, and
  how many comments there are.
- The time on each slide, how many got there, and how many were last seen there. The time is the average of the people
  who got there. Time in an open claim is counted with the claim, and not with its slide.
- The claims people opened, by their own words, the ones opened most from their slide first, with how long a live page
  was open.
- Each person: how far they got, a strip with a bar for each slide, and the same in words under "Slide by slide".
- A shared link (`group`) is not one person, so none of these numbers count it. It has a line of its own, with its
  devices and its total time. When a deck has shared links alone, the time on each slide is a total, and says so.

The first five slides, five claims and ten people show; the rest is folded. The screen needs no script for it.

`GET /views` on a deck adds `deck: { slides: [{ id, n, title }], everyone: { rows, reachedEnd, opened }, shared?, notRead? }`
(`everyone` is the people, `shared` the shared links together), and each
reader who opened it gets `deck: { rows, furthest, of, last, reachedEnd }` (`DeckRead`, `src/artifacts/deck-summary.ts`).
Another page's answer has neither.

- A slide is counted where it is now. One that is gone keeps its last title, under "No longer in the deck".
- `furthest` and `of` belong to the version the reader read, so somebody who read all of a shorter version did reach
  its end. When the numbers differ from the deck as it is now, the screen says how many slides it had.
- A reader who read it as one page, or whose slides did not start, has no `rows`: "Read it. Which slides is not known."
- A beat's names are checked only for their shape, so a name no version had is left out, and a version there never was
  is read as the deck is now.
- Older versions are read only when these numbers are asked for, each one once, only the ones a reader read, and
  at most the newest 20 of those. A
  visit that names a slide none of those has makes the host read up to five versions before its own too. With the Firestore store
  each is two document reads, so ten older versions cost 20 and the most is 40. A version that is too old, or that could not
  be read, is counted in `notRead`; a visit to it is read as the deck is now, and the screen says so.

### A render before the send (0.52.0)

A view proves a browser rendered the link, not that the reader did. On 2026-10-25 a reader was
reported as having opened a page a minute before the text carrying his link was sent: the link had
been opened on the sender's side while the send waited on approval, in a real browser that ran the
page, so no user-agent rule could have told it apart.

So the sender records the send: `POST /recipients` with `sent: { rids, at }` (`rids` a list or
`'*'` for every reader but the owner; `at` an ISO time, default now on the host's clock, never in
the future). The earliest mark stands, so a resend never hides opens between the two sends, and an
earlier time corrects a mark written late. `sent` answers the reader ids it changed. A host with
its own `RecipientsStore` needs `setSent`; without it the route answers 501 to a `sent` mark.

`GET /views` then counts, for that reader, only sessions on devices that had not rendered the link
before `sentAt`: a session that began earlier was not the reader's, nor is any later session on the
same device. Those are reported apart as `beforeSend: { sessions, devices, activeSeconds, firstAt }`
(null when no send was recorded). Nothing is refused at record time, so marking a send after the
fact reclassifies what is already there. A link with no `sentAt` is read exactly as before. The
cost, stated: a reader who opens the link within the seconds between delivery and the sender's
mark is counted as before-send; senders mark as soon as delivery is confirmed.

### Who minted a link (0.53.0)

Every link can say who made it, on whose authority, and when: `add: [{ label, provenance: { actor,
authority, at?, link?, funnel?, stage?, subject? } }]`; `subject` (0.58.0) is the sender's opaque person id (`p_` and 8 characters), never a name. `actor` is a person acting by hand or "<person>'s
Pluma"; `authority` names what they acted under ("approved by <person> on the send card", "on
<person>'s explicit request", "under the recurrent <name>"), with `link` to the session or message
where one exists (https only); `at` defaults to now. `funnel` (a slug) and `stage` (an id, only with
its funnel) name the funnel step the link was sent for, so a funnel move that cites the link's opens
has provenance. A provenance with no actor or no authority, or a malformed time, link, funnel or
stage, is refused (400) and nothing is added. It is kept on the reader's row and answered back by
`add`, `GET /recipients` and `GET /views` (`null` for a link made without one). A host on 0.52.x
ignores the field, so a sender that needs it reads it back from `added` and treats `null` as an old
host.

### Forward links (0.56.0)

A reader passes a per-reader page on through a link of its own, never the page's address, which
opens for nobody. The page's `forward:` line decides who may:

| `forward:` | Share in the page menu | Who can make a forward link |
|---|---|---|
| `off` (or absent) | absent | nobody; the route answers 404 |
| `signed-in` | present, "Your name goes with this link." | a reader signed in through `signInOrigin` |
| `open` | present | anyone holding a valid link; the forwarder is recorded as that link |

`POST /api/artifacts/<id>/forward` is called by the page (same origin, the reader's link cookie).
Body `{ to?: first name }`, up to 60 characters. It answers `{ link }`, a new reader row with
`group: true`, `parent` (the rid it was made from), `forwardedBy` (`{ uid, email, name }` from the
pass, or `{ rid, label }` on an `open` page) and `provenance` (`actor` "<name> (signed in as
<email>)", `authority` "forwarded from <label>'s link"). Labelled "<to> (from <name>)", or "From
<name>". Refusals: 404 for `forward: off`, no valid link, a revoked parent, or the owner; 401
`{ signIn }` signed out on a `signed-in` page; 400 for a bad `to`; 429 past 20 forwards by one
reader on one page in a day; 502 when the store fails, and the page says so rather than copying
anything else. **A forward never outlives the link it came from**: revoking a link shuts every
forward made from it, and their forwards. `GET /recipients` and `GET /views` carry `parent` and
`forwardedBy` on every row (`null` on the publisher's own sends), so the page's travel is a tree.

**Acting through a thread or forward link needs sign-in.** On a group link of a page whose
`forward:` is on, and on any forward link, a comment asks the reader to sign in at the moment of
commenting (401 `{ signIn }` from the state API; the comment card offers the sign-in). The note is
stored under `r:<rid>.<24 hex>`, derived from the link and the signed-in uid, so it still counts for
that link, and it carries the name they signed in with. A named (personal) link comments without
sign-in, under its label, as before. A page without the line, and a page with
`comment_name: required`, keep their old rules.

### Expiry

`expires` sets the date the page, its media, its readers, their views and their comments go. `sweepExpired()` (call it daily from a cron route) deletes them and returns `{ pages, files, skipped, failed }`: pages removed, media files removed, ids it refused to delete (an expiry that is not a past ISO time, or a page republished without per-reader links), and ids that failed and will be retried by the next run. Your `assets` must provide `deletePage`, or every expired page lands in `failed` and nothing is deleted. With a private bucket configured it deletes from both buckets. A Keep that lands mid-sweep is honored. Deleting a page also removes every prior version of its body.

### A feedback window (0.40.0)

A reader may carry `closesAt`, the time their feedback window closes. It is per reader, set when
the reader is added (`add[].closes`) or afterwards (`closes: { rids, at }`, where `rids` is a list
of reader ids or `'*'` for every reader but the owner, and `at: null` clears the window). The owner
never has one: `closes` on an `add` entry with `owner: true` is dropped. It is
separate from the page's `expires`: a reader past their window still opens the page and reads
their own comments. A time in the past closes the window now, and a window that cannot be read as
a time counts as closed. `closes` answers `windowed`, the reader ids it changed, beside `added` and
`revoked`. A host with its own `RecipientsStore` needs `setCloses` for this; without it the route
answers 501 to a `closes` change.

Once the window is closed, a new shared comment or an edit is refused with
`403 { error: "Feedback on this draft is closed. Your note was not sent.", closed: true }`.
Deleting their own comment (`remove`) still works. `GET /state` answers
`feedback: { closesAt, closed }` for a reader who has a window, and `GET /recipients` and
`GET /views` carry each reader's `closesAt` (null when there is none).

The page says so. A reader with a window sees, above the title, "A draft from <owner>, for
<label>" (a group link names nobody), the note the publisher wrote for them, and how long is left,
counted in days from two days up, then hours from two hours, then minutes, and live while the page
stays open. Past it the line reads "Feedback is closed. You can still read the draft and your own
notes." A reader with no window sees the `For <label>: <note>` line as before. In a thread, a
comment of theirs that nobody has answered shows "Waiting for a reply." while the window exists.

### A name on every note: `comment_name: required` (0.40.0)

A per-reader page that says `comment_name: required` in its front matter puts a name on every
shared comment. A `group` reader (one link shared by several people) must type a first name:
without one the state route answers `400 { error: "Add your first name, so your note has a name on
it.", needsName: true }`, and the comment card, the reply form and a signed-in reader's card all
ask before they send. A reader on a named link is never asked, and a name sent for them is
dropped: the label is who they are. The line needs `links: per-reader` (a page without it is
refused), and a republish that leaves it out removes it. A page without the line takes names
exactly as before.

**Who a group link is.** Without `comment_name: required`, a group link is one shared reader:
everyone who opens it sees every note left through it as their own, can edit or delete any of
them, and sees the publisher's reply to any of them. Do not send one to people who should not read
each other's notes. With the line, each browser on a group link is its own reader: it sees, edits
and deletes only the notes written from that browser, and is shown only the publisher's replies to
those. The browser is known by the anonymous-reader cookie (`artifact_anon`, HttpOnly, a year), set
with its first note, and its notes are stored under a key the server derives from the link and that
cookie (`r:<rid>.<24 hex>`), never under the cookie itself; `ridOfReaderKey(key)` reads the
link's rid out of either shape. A browser that clears its cookies, or a
second device, is a new reader: the notes it left stay with the publisher and are no longer shown
to it. So does a reader who signs in on another page of the same host, since signing in clears the
anonymous cookie. Notes left through a group link before the page gained the line were written as
the one shared reader (`r:<rid>`) and are shown to no browser afterwards. A named link is one
reader either way. The feedback window, the feed's `reader: { rid, label }` and the `/views` line
stay per link: every browser on a group link shares them.

### Comment ids in `/views` (0.43.0)

Each comment in a reader's `comments` array carries the entry id the comments feed calls
`entryId`, and the id of the comment it replies to:

```json
{ "rid": "abcdefghijkl", "label": "Anyone with the link", "group": true, "comments": [
  { "id": "kq3vN8xTz2LwPd5mRa", "parent": null, "at": "2026-10-11T10:01:00.000Z", "text": "Which river?" },
  { "id": "Jm7cHy4bQe9sUf1xWk", "parent": "kq3vN8xTz2LwPd5mRa", "at": "2026-10-11T10:04:00.000Z", "text": "The north one." } ] }
```

`at` and `text` are as before. Under `comment_name: required` the notes of every browser on a
group link are listed under that link's row, each with its own `id`. The publisher's replies are not
listed. A caller that keeps a local copy of a page's comments compares these ids with
`GET /api/comments?artifact=<id>` to see exactly which ones it lacks.

**Limit on new browsers.** On a page with `comment_name: required`, the first stored note of each new
browser through one group link is counted against that link, per minute, on the anonymous write limit
(30). A browser is new when its reader key has no entry on the page yet, whether or not it arrived with
an `artifact_anon` cookie. Past the limit the state route answers
`429 { error: "too many new readers through this link; try again in a minute" }`. Only a stored note is
counted: a request refused for a missing name, a closed window or a malformed body spends nothing. A
browser's later notes, a named link and a page without the line are never counted. "Note" here means
any stored entry in any slot, and a browser that removes its only entry and writes again is new again.

**Removing the line later.** Taking `comment_name: required` off a page turns its group link back into
one shared reader, and every note left per browser stops being shown to its writer: the notes stay with
the publisher, under their per-browser keys.

### Send outcomes (Unreleased)

One send is one page to one reader. Every reader's line in `GET /views` (and every row
`summarizeViews` returns) says how far that send got, on one ladder that works for any page, so a
host can draw each send in the column where it landed without reimplementing anything.

**The page says what a send is for**, in front matter:

```markdown
---
title: Next week
summary: Two times that work.
links: per-reader
goal:
  click: book-call
---
Pick one: [Book a call](https://cal.example.com/robin "cta:book-call").
```

| `goal:` | The send succeeded when |
|---|---|
| `read` (the default, and what a page without the line is) | the reader read it: at least `readSeconds` active seconds |
| `respond` | the reader left a comment (a page needs `comments:` on for this to happen) |
| `ack` | the reader pressed the page's ack CTA, a link titled `cta:ack`, e.g. `[Got it](#got-it "cta:ack")` |
| `{ click: <cta id> }` | the reader pressed the CTA with that id |
| `listen` (a voice eCard with `audio:`) | a play of the recording reached its last word |

**A CTA is a link whose title is `cta:<id>`** (lowercase letters, digits, dashes, underscores, up to
64). The title is never shown: the link renders with `data-artifact-cta="<id>"`, and an in-page CTA
(`#...`) does not open a tab. On a reader's own link, a press sends `{ event: "click", beat, cta }`
to `POST /seen`, under the same signature, render token and beat as every other signal (a press
before the view lands waits for it). The route refuses a click without the beat (403), a malformed
id or an id the page does not carry (400), and a revoked or expired reader (410); the owner's records
nothing. Each session keeps up to 50 clicks. Publishing refuses a `goal` it does not know (`goal must be read, respond, ack, or { click:
<cta id> }`), a click goal whose CTA the body does not carry, `goal: ack` with no `cta:ack` link, and
a `cta:` title whose id could never be recorded.

**`ack` is new.** The package's only acknowledgement before this was the confidential page's
agreement (`POST /api/reader/ack`), which is keyed to a signed-in email on an `access:` page, and a
per-reader page cannot carry `access:`. So `ack` is the smallest thing that is the reader's own
word: a press of the CTA named `ack`.

Each reader's line gains, every field under the before-send rule (a render before the recorded
send is never the reader, nor anything later on its device; a comment written before the send is
not their response):

| Field | What it is |
|---|---|
| `lastOpenAt` | When the reader's latest session began, or null |
| `sessions` | How many sessions the reader had |
| `opens` | `[{ at, activeSeconds, device }]`, one per session, oldest first |
| `clicks` | `[{ cta, at }]`, every CTA the reader pressed, oldest first |
| `goal` | The page's goal (`read` when it has none) |
| `outcome` | The highest rung reached: `not-opened`, `opened`, `read` (at least `readSeconds` active), `returned` (a second session at least `returnGapMs` after the first, on any device, the known one included), `listened` (a play of the page's recording reached its last word; the page posts `{ event: "listened", beat, media }` to `POST /seen`), `acted` (the goal's action: a comment for `respond`, the `ack` CTA for `ack`, that CTA for a click goal; never for `read`) |
| `listened` | Whether a play of the page's recording reached its last word |
| `succeeded` | Whether the send reached the goal: for `read`, reading; for `listen`, a listen to the end; for every other goal, acting |
| `daysSinceSent` | Whole days from `sentAt` to now, or null with no recorded send, for drawing age |

`sentAt` was already on the line. The response also carries the page's `goal` and the `thresholds`
it measured by. Every field that was there before is unchanged.

**The thresholds are exported**: `OUTCOME_READ_SECONDS` (30: a skim of a short page, about what a
phone reader gives a sent link), `OUTCOME_RETURN_GAP_MS` (an hour, the line `cameBack` already
draws, so two tabs in one sitting are not a return), together `OUTCOME_THRESHOLDS`. A host passes
its own as `outcomeThresholds: { readSeconds?, returnGapMs? }` on `createArtifactRoutes`, as
`summarizeViews(rec, views, comments, { goal, thresholds, now })`, or for one request as
`GET /views?readSeconds=<n>`. `OUTCOMES` lists the rungs in order; `parseGoal`, `ctasIn` and
`outcomeThresholds` are exported for hosts that check a page themselves. `GET /api/artifacts/<id>`
answers the page's `goal` too.

## Broadcasts (`template: broadcast`)

A broadcast is its own page kind, not a document with extra flags. It is one message sent to several people, each through their own link, and it renders as one card: the sender's words at the top, then the media in the order the words put it (a video with sound and controls, photos, a voice note's player, link cards), then that person's own note. None of the document's furniture: no table of contents, no version line, no read-along, and no page menu for a reader.

```markdown
---
title: At the lake
summary: We finally made it up there.
template: broadcast
links: per-reader
media: private
voice: none
---
We finally made it up there.

![sound: The lake at dusk](lake.mp4)
```

What the kind decides, so the file does not have to:

- **Per-reader links, always.** `links: per-reader` is implied. The kind is sticky like `links:`: a republish that leaves `template:` out stays a broadcast, and one that says `document` is refused (409). `access`, `password` and `comments_visible: readers` are refused in words.
- **Private media wherever there is media.** `media: private` is implied as soon as the body carries a stored private file or a local one (a remote URL alone stores nothing, so it does not count). A body that points at a local file (one the publisher will upload) must still say `media: private`, because that line is what makes the publisher upload it privately; without it the page is refused before anything is uploaded.
- **Expires 90 days after it is published** (`BROADCAST_TTL_MS`), set by `POST /api/artifacts` when the page has no date yet, and answered as `expireAt` in its response. A date set on the recipients route stands, a republish never moves it, and Keep (`expires: null`) holds.
- **Comments off** unless the file turns them on. With them on, a reader's feedback window and `comment_name: required` work as on a document: past the window the card stops offering Share, and a group reader is asked for a first name. A broadcast draws no banner, though: no "A draft from" line, no countdown and no "Feedback is closed" line above the card. **No narration player**, ever: a voice note is its own audio (`![Voice note](note.m4a)` draws a player). Write `voice: none` so the publisher does not record one.
- **Silent view tracking**: the quiet view beacon, as on every per-reader page.

Routes:

| Route | Who | What |
|---|---|---|
| `GET /api/artifacts?kind=broadcast` | publish key, or the owner or an admin signed in | Every broadcast, newest first: id, title, summary, url, dates, `expireAt`, `keep`, `readers` (people whose link still works) and `revoked`. `?kind=document` (the default) lists documents, never a broadcast |
| `shutPageResponse(request)` | your proxy | A per-reader page whose link was revoked or whose date passed answers **410 Gone** with the quiet words the page shows. Null for everything else, which the proxy passes on. Reads nothing unless the request carries a reader's link or its cookie |

```ts
// proxy.ts
import { NextResponse, type NextRequest } from 'next/server'
export async function proxy(request: NextRequest) {
  // Only a request carrying a reader's link or its cookie can be shut; skip the rest cheaply.
  const hasLink = request.nextUrl.searchParams.has('r') || request.cookies.getAll().some((c) => c.name.startsWith('artifact_r_'))
  if (!hasLink) return NextResponse.next()
  try {
    const { routes } = await import('./routes') // your createArtifactRoutes(...)
    const shut = await routes.shutPageResponse(request)
    if (shut) return shut
  } catch {
    // A store outage never costs a reader the page: the page applies the same gate itself.
  }
  return NextResponse.next()
}
export const config = { matcher: ['/:id([a-z0-9]{8})'] }
```

Any per-reader page served to a known unfurl fetcher (or a request with no user agent) carries its text only: no media, no signed URL, no reader's note, no cookie. `readHeader` on `createArtifactRoutes` reads the agent (default through `next/headers`). `DELETE /api/artifacts/<id>` removes the page's files from both buckets (`deletePage`), then its readers, their notes and views and every comment, before the record, and keeps the record (502) if the files could not go, so it can be run again.

## Voice eCards (`template: voice-ecard`)

[Make a voice eCard](https://github.com/SupersuitUp/artifacts/blob/main/docs/make-a-voice-ecard.md)
walks a coding agent through one card: the letter, the voice, the art, the publish and the link.

A voice eCard is a greeting card that arrives in an envelope. The envelope floats over a scene; a
hover (a mouse) or a tap (a finger) opens its flap and lifts the letter; a click or a second tap
takes the card out. The folded card rises (800 ms), swings open as its spine slides to the middle
of the screen (950 ms) and zooms to the spread (700 ms). The inside-left page carries the art; the
inside-right page carries the letter, which follows the sender's voice word by word: the word being
said is lit, the words already said are full ink, the rest are faded. Esc or the gold medallion on
the card's corner closes it (450 ms). A phone held upright sees one page and is told to tilt for the
whole spread. The choreography, the geometry and the stylesheet are ported from BlessOut's card
opening, number for number.

```markdown
---
title: Happy Thanksgiving
summary: A card for you
template: voice-ecard
to: Robin
from: Sam
occasion: thanksgiving
cover: https://cdn.example.com/wrap.webp
inner: https://cdn.example.com/inner.webp
background: https://cdn.example.com/scene.png
audio: https://cdn.example.com/card.m4a
timings: https://cdn.example.com/card.timings.json
links: per-reader
goal: listen
---
Dear Robin,

Thank you for this year.
```

| Line | What it does |
|---|---|
| `to:` | Who it is for. Required. |
| `from:` | Who sent it, one line. Required. |
| `occasion:` | `thanksgiving`, `christmas`, `newyear`, `birthday` or `other` (the default). Picks the envelope and its liner when the file names no envelope. |
| `envelope:` | A paper: `red`, `green`, `gold`, `purple`, `black`, `blue`, `navy`, `pink`, `slate`, `chinese-red` (a deep cinnabar hongbao paper with tone-on-tone cloud scrolls, always lined in a fine gold lattice whatever the occasion), `royal-red` (0.85.0, drawn as luxury stationery: deep crimson cotton paper blind-embossed with a damask, gold foil along every fold, a gold damask lining and a gold wax seal, and a larger envelope on a phone), `matte-red` (the plain one: matte red cotton paper with soft light on its folds, no foil and no pattern, closed by a small ivory wax seal with the mark pressed in, 0.88.0); or `brand`, which draws the envelope in the page's own colours with its accent as the foil. Default by occasion: gold for Thanksgiving, red for Christmas, pink for a birthday, navy otherwise. |
| `seal:` | The image pressed into the wax seal on the flap, in place of the page's own `Mark`: a square PNG or WebP on a clear background, one shape, drawn edge to edge. Only its shape is used on `royal-red` (it is pressed into the wax, whatever its colours); the share image draws it in its own colours on the seal, so a dark ink version reads best. Without one, the page's `Mark`; on `royal-red` with neither, the sender's initial. |
| `envelope_paper:` | (0.91.0) Your own envelope paper: an image that tiles, in place of a named paper. The envelope is drawn as stationery, with foil on its folds and a gold wax seal. Draw paper only: no folds, no shadows and no edges. |
| `liner:` | (0.91.0) Your own liner for the inside of the flap and the back: an image that tiles. |
| `foil:` | (0.91.0) The shining part of the cover: a WebP or PNG on a clear background, the same shape and size as `cover:`. A light passes over those parts of the front every few seconds, and over nothing else. Needs `cover:`. A reader who asked for less motion sees it still. |
| `cover:` | The wrap: a landscape image whose RIGHT half is the front cover, drawn on the 3:4 front. Without one the front is the letter's paper with a foil rule and the page's `Mark`, or the sender's initial (0.92.0). Whichever it is, that front is what stands out of the opened envelope: never a name, never the letter's words. |
| `inner:` | The inside-left page's art. |
| `background:` | The scene behind the envelope. Without one, a night-blue ground. |
| `cinemagraph:` | A Flixel cinemagraph id, played behind the envelope instead of the still scene. |
| `font:` | The letter's face: `serif` (the default), `script`, `display` (the pack's display face; the default on `envelope: brand`) `sans` (the pack's body face) or `geometric` (0.87.0: Jost, a light geometric sans the package carries itself, upright, on the letter and the envelope's helper words). |
| `paper:` | `aged` (the default, a worn parchment) or `plain` (0.86.0): clean, unaged paper, with the letter upright in a near-black ink, and no gold frame around the page (0.87.0). For a card with a plain, modern look. |
| `audio:` | The mixed voice-over-music file. Draws "Listen to the letter". |
| `timings:` | The words, timed in the mixed file: a list of `{w, s, e, br?}` (`br: 1` ends a paragraph), as BlessOut's mixer writes it, or the https address of a JSON file holding one (a bare list or `{ words: [...] }`). Needs `audio:`. When the list is inline and the body has words, the two must say the same words, or the publish is refused naming the first word where they part. |
| `mark:` | `false` drops the small "Made with Supersuit" line under the closed envelope and on the letter. Default `true`. `mark: none` on the page does the same, and so does a hub whose routes config says `supersuitCredit: false` (then no card on that hub shows it, whatever the page says). |
| `names:` | `off` hides the "To:" and "From:" labels on the open card. Use it when the letter already greets the reader and signs off. `to:` is still required (it names the reader for links). Default `on`. |
| `greeting:` | `reader` greets each reader by name: opened through one named reader's per-reader link, the letter's first line is "Dear <first name>,", the first word of that link's label, in the letter's own face. One shared card then greets every person it is sent to. The owner's link, a group link, a forward, or a label whose first word is not a name (markup, an address, a number) draws no greeting. Only that one word of the label reaches the page. Default `off`. |

| `layout:` | `verse` keeps every line break of the body as a line of the letter, so a poem's lines stay lines inside a stanza. The body's words are matched to the timings' words in order (the rule the publish check uses), so the read-along still lights word by word; stanzas stay where the timings' `br: 1` paragraph ends are. A body whose words do not match the timings draws the letter as before. Without the line, the letter is drawn exactly as before. |
| `card_date:` | The day printed under the letter, written `YYYY-MM-DD` (0.90.0): a card made the day before it goes out can carry the day it arrives. Anything but a real day is refused. Default: the day the page was made. |
| `gift:` | A gift card tucked in a slip pocket (below). |

**A gift (`gift:`).** A card can carry a gift the way a paper card does: a gift card tucked in a slip
pocket. On the open card the pocket sits low on the inside-left page (on a phone held upright, which
shows one page, just under it), in the letter's paper with a thumb notch and foil stitching, the
gift card's top edge peeking out. Once the letter's voice has finished (or 2 s after a card with no
voice opens) a slow glint crosses the peeking edge every few seconds. The pocket is a button ("Open
your gift"; Enter or Space too): the card lifts out of the pocket, turns over to its face, centred
and enlarged over a dimmed card. The face is drawn in the card's own palette (paper, navy ink, foil,
the letter's face), never a vendor's logo or look: who it is from, the title, the amount large, the
note, the `how` line small, and the link as a button. A tap outside, the close button or Esc puts
it back the same way (Esc puts the gift back before it closes the card). Reduced motion: no glint,
no flight, no turn; the face fades in and out. A card with no `gift:` draws exactly what it drew before.

```yaml
gift:
  title: Dinner for two at the Corner Table   # required, one line, at most 60 characters
  amount: $200                                # optional, at most 24
  note: For you and the family, on me.        # optional, one line, at most 120
  link: https://example.com/menu              # optional, https only
  link_label: See the menu                    # optional, default "Open"
  link_style: apple-wallet                    # optional: draw the link as "Add to Apple Wallet"
  how: The card code is in your email.        # optional, one line, at most 140: how to redeem it
```

**`link_style: apple-wallet`** is for a link to an Apple Wallet pass. The link is drawn as Apple's
"Add to Apple Wallet" badge: black, "Add to" small above "Apple Wallet", a wallet glyph at the left,
at least 44px tall and the full width of the gift's bottom row on a phone. It opens in the same tab,
because Safari hands a pass to Wallet only on a top-level navigation. `link_label` is ignored with
it. Any other value is refused.

**A card's codes never go on a page.** There is no line for a gift card's code, PIN or number, and a
key named like one (`code`, `pin`, `number`, `card_number`, `cvv` ...) is refused with that reason,
as is any line holding eight or more digits in a row. The sender sends the code through the
vendor's own email; `how:` says where to find it. Any other key is refused in words too.

Every address is https or a path on the host; a local file is uploaded by the publisher first. A
voice eCard takes no `voice:` or `narration:` (its voice is `audio:`), and any voice eCard line on
another kind of page is refused. A republish that leaves `template:` out stays a voice eCard; one
that says `template: document` is refused (409).

**Replies.** A voice eCard has no comment layer: no selection to comment, no pins, no threads.
It takes replies from anyone unless the file says `comments: off`, and "Reply with your voice" is
the one way to answer. It pauses the letter and opens a sheet over the card, in real screen pixels
so every control stays 44 px or more: one record button that never moves (a live level meter under
it), then the take's waveform with play and pause, "Send to <owner>" and "Record again". A silent
or unreadable take says so and cannot be sent. Send uploads the recording as a comment's and appends
it to the page's comments slot, pinned to the letter at that second, so the owner's reader summary
shows it and `goal: respond` counts it; a reader on their own link answers with no account. The
reply asks the browser for no live transcript, which on iPhone Safari competes for the microphone.

**Tracking is the hub's.** Per-reader and tracked links, the view and its active seconds, plays
(the recording carries `data-artifact-media`) and comments work as on a document. A play that
reaches the last word sends `listened`, so the send lands on the `listened` rung and `goal: listen`
succeeds (see Send outcomes).

**Additions over BlessOut.** Reduced motion fades the card in and out with no flight; the envelope
opens from the keyboard (Enter); a pack with a `Mark` seals the envelope's flap with it, in wax of
the foil colour; the letter sits in the Gilded Stationer's gold-foil frame, shrinks to fit its page
but never below 72%, and scrolls past that, keeping the lit word in view.

**Nothing to mount.** The envelope papers, liners and the letter's paper ship inside the package as
WebP data (`scripts/build-voice-ecard-assets.mjs`), and the stylesheet is rendered by the scene, so a
host serves a voice eCard with the routes it already has. The scene is `VoiceEcard` in `./reader`;
the rules (`parseVoiceEcard`, `spreadGeom`, `readAlong` ...) are in `./artifacts`. A demo runs from
`demo/voice-ecard` (see its `vite.config.ts`).

## The recorder (`/record/<batch>`)

The owner records a voice eCard for each person in a batch, one at a time, from a phone or a
desktop. The page shows the person's photo, name and the note that prompts what to say. One tap on
the microphone records (the comment card's own recorder: webm on Chrome, mp4 on iPhone Safari); one
tap on "Save and next" stores the take and moves to the next person; "Redo" records again. Saving
uploads the raw take to the batch's private storage, mixes it over the batch's music bed in the
browser and uploads the mix, before the page moves on, so closing the page loses nothing. The page
opens at the first person with no take.

Only the hub's owner and admins open it; anyone else gets the sign-in door, or a line saying whose
it is. Every API call takes the publish key or the owner signed in from this hub's own pages, the
same check as the owner panel's endpoints.

| Request | Body | Answer |
|---|---|---|
| `POST /api/record` | `{ title?, music?: <https bed>, people: [{ slug, name, note, photo? }] }` (up to 200) | `201 { batch, url }`, `url` is `/record/<batch>` |
| `GET /api/record/<batch>` | | `{ batch, next }`, `next` the index the recorder resumes at |
| `GET /api/record/<batch>/<slug>` | | `{ entry }` |
| `PATCH /api/record/<batch>/<slug>` | `{ timings: [{ w, s, e, br? }] }` or `{ built: { pageId } }` | `{ entry }` (409 before there is a take) |
| `POST /api/record/<batch>/<slug>/take` | `{ kind: "raw" \| "mixed", type, digest }` (first 8 hex of the SHA-256) | `201 { uploadUrl, headers }`: PUT the file there |
| the same | `{ ..., done: true, seconds?, voiceDelay? }` | `{ entry }` |
| `PUT /api/record/<batch>/<slug>/take?kind=&type=` | the bytes (a host that cannot sign uploads; up to 12 MB) | `{ entry }` |
| `GET /api/record/<batch>/<slug>/take?kind=raw\|mixed` | | 302 to a signed read URL (an hour) |

An entry is `{ slug, name, note, photo?, status: waiting | recorded | built, raw?, mixed?, mime?,
seconds?, voiceDelay?, recordedAt?, timings?, pageId?, builtAt? }`; `raw` and `mixed` are
`private:<stored name>` in the private folder `record-<batch>`. A new take drops the timings and the
build made from the old one.

**The mix** is BlessOut's mixer recipe (`mix.ts`, rendered with `OfflineAudioContext`): the bed alone
for 4 s at 0.2, the voice from 4 s at speech level, the bed ducked 6:1 above 0.03 with a 20 ms
attack and a 2500 ms release, a 6 s fade after the voice, a limiter at 0.89 (about -1 dBTP), a mono
32 kHz WAV. With no bed, the voice alone, from 0. The bed's host must allow this hub's origin (CORS).

**Word timings come from the operator's computer.** The host's transcriber (`transcribe`) answers
text only, never word times. The Supersuit skill reads the raw take (`GET .../take?kind=raw`),
times its words, adds the entry's `voiceDelay`, and writes them with `PATCH { timings }` in the
mix's timeline; then it publishes the voice eCard and marks the entry `built`.

**Wiring.** Pass `record: createRecordStore(db, base)` to `createArtifactRoutes`. The handlers are
`RecordPage` (app/record/[batch]/page.tsx), `RECORD`, `RECORD_BATCH`, `RECORD_ENTRY` and
`RECORD_TAKE`; the hub template carries all five route files. A demo runs at
`demo/voice-ecard/record.html`.

## Product analytics (`analytics`)

Pass `analytics: { posthogKey: 'phc_...', posthogHost?: 'https://us.i.posthog.com', tenant?: 'name' }`
to `createArtifactRoutes` and the host's pages record visits in PostHog: session replay, heatmaps,
autocapture, scroll depth on leave, `section_viewed` (heading id, text, seconds) and
`narration_play` / `narration_pause` / `narration_complete`. Without it no page loads any analytics
code. Switch session replay and heatmaps on in the PostHog project as well.

Who is recorded, and as whom (`analyticsPlan`, `src/reader/analytics-plan.ts`):

- Never the owner or an admin (signed in, previewing `?as=reader`, or on the owner's own per-reader
  link), never a link-preview fetcher, never a past version.
- A gated page identifies the signed-in reader by email.
- A per-reader link identifies as `recipient:<rid>` and nothing more: never the label the publisher gave it, which names the person (0.57.1). The id-to-person map stays with the publisher, in the recipients store.
- A public or password page stays anonymous.
- A deck behind a reader's own link or a sign-in is not recorded there at all: the host's own record has it. On any other
  deck `section_viewed` is a slide, with the time of its open claims in it. No claim is named.
- What follows a `#` in an address is made from the words of the page: a section, or a deck's slide and claim. On every
  page that is not public, and on every deck, it is cut from every address that is sent (the page's own, the
  referrer's, a link's, a replay's), the attributes of what was clicked are not sent, and a replay's attributes hold
  no id, name or label (`posthogInitOptions`).
- Every page, whatever its kind, records replays with all text and all inputs masked
  (`RECORDING_MASK`), and autocapture collects no element text. There is no opt-out.
- A replay holds no network bodies or headers, whatever the PostHog project is set to.

## Brand packs

A `BrandPack` is data plus at most two components: colours, type, the kicker line above a title,
an optional full-page `Wrapper` and `Mark`, and an optional `share` block
(a font loader and a backdrop) that draws the unfurl card. `freedomDefault` is the default look.
Keep a pack carrying your own trademark in your own app, not in a pull request here.

**The default look's faces.** Since 0.49.0 `freedomDefault` is Supersuit's own look, the Maison:
night with mist type and bronze by default, travertine with ink behind the light toggle, every
colour one of seven stone tokens or a mix of two, and the mark above the kicker a short rule in
the accent (no dove). It sets DM Serif Display for headings and DM Sans for reading, by name. The
package does not fetch them, so a host that wants them loads them itself, for example
`import '@fontsource/dm-serif-display/400.css'` and `import '@fontsource/dm-sans/400.css'` (plus
500 and 600) in its root layout, which serves the files from the host's own origin. A host that
does not falls back to Georgia and the system face. The share card still sets its title in the
bundled Newsreader, so no host's `outputFileTracingIncludes` has to change.

**Light, dark or system.** A pack's `ground`, `ink` and `accent` are its dark palette; `light` is
the other one (absent, warm paper with the pack's accent), and `mode` is the one a page opens in
(`dark` by default; a page's `theme:` overrides it). Pages paint with CSS variables
(`--a-ground`, `--a-ink`, `--a-accent` and tones derived from them), which is what lets `system`
follow the device.

**An animated ground.** `backdrop: { kind: 'bubbles', colors?, veil? }` draws soft colour drifting
behind the page under a veil of the ground, in plain CSS, still for readers who ask for reduced
motion. `colors` are `r,g,b` triplets (default `GLOW_PASTELS`); `veil` is 0 to 1 (default 0.4).

```ts
const pack: BrandPack = { ...freedomDefault, mode: 'light', backdrop: { kind: 'bubbles' } }
```

**Drawing more than colours.** Four optional fields let a pack draw a page's structure. A pack
that sets none of them renders every page byte for byte as before (a test holds that).

- `Cover` draws the title block instead of the centred header. It is handed `title`, `subtitle`
  and `summary` to render (they are spoken, in that order), the shell's `kicker` and `meta`
  (version line, signed-in line) to place, and the page's `markdown` to quote from.
- `Article` holds the cover, the inline contents and the body, instead of the centred column.
- `Section` receives each top-level section (split at the shallowest heading level the page
  uses): its `index`, `count`, the whole `outline`, the heading's `text` and `slug`, the default
  `heading`, or its `headingContent` and `headingAttrs` (id and comment anchor) for a pack that
  draws the heading itself, and the section's body as `children`.
- `figure(src, alt)` returns a component to draw an image or embed in its place, or undefined to
  keep the default. An image alone in its paragraph replaces the paragraph.

Everything a pack adds beyond the text it is handed must sit inside `data-nospeak`, which the
read-along skips; the shell puts figures there itself. A test renders a page through all four
and checks the words on the page are exactly the words narrated.

**One page in a different pack.** Register packs by name with `packs: { name: pack }` and a page
picks one with `pack: name` in its front matter. `packFor(artifact)` lets the host choose instead,
ahead of the front matter, for a page whose file cannot carry the line. The share card follows
the page's pack.

## Environment

| Variable | Used for |
|---|---|
| your publish key (named by you, read in `publishKey`) | Authorises publish, delete and access changes |
| `ARTIFACT_PASS_SECRET` (named by you, read in `readerSecret`) | Verifies reader passes and signs grants; shared with your sign-in side |
| a publisher-pass secret (named by you, read in `publisherSecret`; may be the same one) | Verifies publisher passes; shared with whatever mints them |
| a recipient secret (named by you, read in `recipientSecret`; at least 32 characters) | Signs per-reader links and render tokens; shorter is treated as unset |
| Firebase Admin credentials | The store and readers store |

## Contributing

Fixes and improvements are welcome: open an issue or a pull request at
[SupersuitUp/artifacts](https://github.com/SupersuitUp/artifacts). `npm test` runs the suite,
`npm run build` compiles, and `npm run test:packed` builds and serves a small Next.js app from
the packed tarball. A behaviour change comes with its test in the same pull request.

## License

MIT
