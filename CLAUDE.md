# @supersuit/artifacts

## Releasing: npm publishing runs in GitHub Actions, never on this machine

**Never run `npm publish` here, and never go looking for an npm token.** `npm whoami` answering
`E401` on a laptop is the expected state. Publishing is done by `.github/workflows/publish.yml`
through **OIDC trusted publishing**: GitHub mints a short-lived identity for the workflow and npm
verifies it against the trusted-publisher record on the package. There is deliberately no
`NODE_AUTH_TOKEN`, no `registry-url` and no `environment:` in that workflow; adding any of them
breaks the publish. The workflow header explains each trap. The same rules, and the incidents
that earned them, live in SupersuitUp/docusaurus-preset-wiki's CLAUDE.md and publish.yml.

**The release is a tag push:**

```bash
npm version patch --no-git-tag-version   # or minor/major
# write the CHANGELOG entry: what changed, the DETECTOR, the REMEDY, the tests
npm test                                 # the full suite, once, BEFORE the tag (issue #11)
git add package.json package-lock.json template/hub/package.json CHANGELOG.md
git commit -m "<version>: <one line>"
git push origin main
git tag v<version> && git push origin v<version>
# once the publish run is green, in each consuming host (see below):
npm run update-artifacts -- <version>
```

**Run the full suite before the tag.** A tag cannot move, so a suite that goes red only in the
publish run burns the version: 0.60.0 was tagged after a run of just the tests naming the changed
code, failed on the golden page, and 0.60.1 followed. Anything that changes a page's markup (an
attribute on every image, a wrapper, a marker) changes `src/routes/unchanged-default.test.tsx`'s
golden page; rewrite it on purpose with `WRITE_GOLDEN=1` and say why in the commit and the test's header.

**Stage `package-lock.json` with `package.json`, always.** The workflow runs `npm ci`, which
refuses a lockfile that disagrees with the manifest. **Stage `template/hub/package.json` too:**
`npm version` re-pins the hub template to the new version, and `test/hub-template.test.mjs` refuses
a release whose template installs any other.

**The workflow refuses a tag that disagrees with `package.json`, and a version already on npm.**
Both refusals mean a step above was skipped. **A tag is not movable**: a fix after the tag is the
next version.

**Before tagging, run the workflow as a dry run** (`gh workflow run publish -f dry_run=true`) when
the workflow itself changed.

## The release is not done until the hosts run it

**Last step of every release, after the tag's publish run is green: update each consuming host
from this machine.** Every host carries `npm run update-artifacts -- <version>`, which waits for
the registry, installs the version, runs that host's tests and build, and pushes only a green
result (the push deploys). The hosts are the repos named in this repo's `CONSUMING_HOSTS` variable
(`gh variable get CONSUMING_HOSTS`), kept out of the source so this public repo does not list
them. A release that stops at the tag is published and reaches nobody's site.

**The hosts include the hubs.** An operator's own artifacts domain can run on Firebase App Hosting
rather than on a host's Vercel project, and a push deploys nothing there. A host's
`update-artifacts` ends by redeploying every hub that machine deploys (the Supersuit hub skill's
`hub.mjs update`, which redeploys each hub with its own remembered settings), and fails when one
did not take. Until that step existed a release reached the Vercel host and left a hub on the old
code, unnoticed until a route it shipped answered 404 there.

Hosts used to update themselves through a GitHub Action, triggered by the publish workflow's
`repository_dispatch` (removed from the publish workflow on 2026-12-10, issue #2: nothing listened for
it any more, and its token was never set) and an hourly schedule. That stopped on
2026-10-15 when a host's org could no longer start Actions jobs, and nothing reported it: releases
kept succeeding here while production stayed on the old version. Running the update from the
machine that cut the release is the step that cannot fail without you seeing it.

## The hub host template

`template/hub/` is a deployable Next.js app for one operator's own hub (supersuit-dev#1630), shipped
in the tarball so nobody needs a private repository to stand one up. It must stay generic: one
tenant from `HUB_TENANT`, the default pack or the hub's own, no brand pack carrying a trademark, no
embed or sign-in service pointing at one company's site. `npm run test:template` proves it installs
and builds from the tarball; run it whenever the template or a shell export it uses changes.

## Command line

Readers are people outside Supersuit, so their command line is the hub's own API: each reader action is one HTTP request, and its test proves the screen sends exactly that request.

| Screen action | Who | Request | Test |
|---|---|---|---|
| Open the file page | reader | `GET /<id>?r=<rid>.<sig>` | `src/routes/file-page.test.tsx` |
| Open the PDF, play or view in place | reader | `GET <signed read URL>` (inline, safe list only) | `src/routes/file-page.test.tsx` |
| Download | reader | `GET <signed read URL with response-content-disposition=attachment>` | `src/artifacts/assets.test.ts`, `src/routes/file-page.test.tsx` |
| Tap an option on an ask card | reader | `POST /api/artifacts/<id>/state {"slot":"asks","op":"append","value":{"ask","hash","choice","words":null}}` | `src/widgets/ask-card.test.tsx`, `src/routes/asks.test.tsx` |
| "<Reader> says something else", then Send | reader | the same request with `"choice":null,"words":"<words>"` | `src/widgets/ask-card.test.tsx` |
| Change or Make it (in Your answers) | reader | none: it scrolls to the card; the next tap sends the request above | `src/widgets/ask-card.test.tsx` |
| Note at a moment in a recording | reader | `POST /api/artifacts/<id>/state {"slot":"comments","op":"append","value":{"anchor":{"kind":"time","block","at"},"body",...}}` | `src/reader/moment.test.tsx` |
| Tap an emoji under a comment or reply (React, a quick pick, or + for any emoji) | reader | `POST /api/artifacts/<id>/state {"slot":"comments","op":"react","entry":"<entryId>","value":{"emoji":"❤️","on":true}}` (`on:false` on your own) | `src/reader/comment-layer.test.tsx`, `src/routes/comment-reactions.test.tsx` |
| Open a deck, a slide or a claim | reader | `GET /<id>?r=<rid>.<sig>#<slide>/<claim>` | `src/routes/deck-page.test.tsx` |
| Show a deck as one page | reader | `GET /<id>?view=page` | `src/routes/deck-page.test.tsx` |
| Ask a question in a deck | reader | `POST /api/artifacts/<id>/state {"slot":"comments","op":"append","who","value":{"anchor":{"kind":"text","quote","heading":"<slide>"},"body",...}}` | `src/reader/deck-questions.test.tsx` |
| Play a private film in a deck that has been open for over 45 minutes | reader; owner or admin signed in, with no `rid` | `POST /api/artifacts/<id>/seen {"event":"media","rid","sig","session","beat","media":"<stored name>"}` | `src/reader/deck-films.test.tsx`, `src/routes/seen-media.test.tsx` |
| Presenter's notes (on a deck) | owner or admin signed in | `GET /<id>?notes=1` with the grant cookie; anyone else gets a sign-in door | `src/routes/deck-notes.test.tsx` |
| Move the deck from the notes | owner or admin | none: the two windows talk inside the browser | `src/reader/deck-notes.test.tsx` |
| Read a deck by a reader's own link (nothing is shown) | reader | `POST /api/artifacts/<id>/seen {"event":"beat","rid","sig","session","device","beat","seconds","report","version","places","live","opened","at"}` | `src/reader/place-clock.test.ts`, `src/reader/quiet-view.test.tsx`, `src/routes/seen-places.test.tsx` |
| Who read a deck (in Owner view) | owner or admin signed in, or the publish key | `GET /api/artifacts/<id>/views` (`deck` in the answer) | `src/artifacts/deck-summary.test.ts` |
| Publish a deck | the publish key, or the owner signed in | `POST /api/artifacts` with `format: deck` in the front matter; 400 on a host without `decks: true` | `src/routes/deck-setting.test.tsx` |
| "At 0:14" on a note | reader | none: it seeks the recording on the page | `src/reader/moment.test.tsx` |
| Sign in with Google or with Microsoft | reader | Firebase popup, then `GET /api/artifact-pass?to=/<id>` (unchanged) | `src/artifacts/sign-in.test.ts`, `test/local-sign-in.test.ts` |
| Send the verification email again | reader | Firebase `sendEmailVerification(user)` (once for each account on this browser) | `src/artifacts/sign-in.test.ts` |
| Continue with Google (the account exists) | reader | Firebase popup for Google, then `linkWithCredential` (only for the same email) | `src/artifacts/sign-in.test.ts` |

## What must never land in this repo

It is public. No brand pack carrying anyone's trademark, no tenant tables, no customer names, no
real people in test fixtures (use `example.com` and invented names), no secrets, no default that
points at one company's service. Before a release, `rg -i` for the names of the hosts that consume
this package and justify or remove every hit.

## Proving the package, not the checkout

`npm test` proves the source. `npm run test:packed` proves the tarball the way users run it: it
unpacks it into `test/fixture` (a small Next.js app), runs `next build`, checks the share route's
trace carries the font, then `next start`s it and fetches a page, a share card and a route handler.
Unit tests were green through both defects below; only the fixture caught them. A green run removes
the fixture's build; `npm run test:packed -- --keep` leaves it, and `npm run serve:packed [-- <port>]`
leaves it and serves it (port 3000 by default) to check a change in a real browser.
Keep `test/fixture/package.json`: without a name of its own the fixture loads this checkout, and a broken tarball passes.

`PLAYWRIGHT_CORE=<an installed playwright-core> npm run test:deck` looks at a deck
(`scripts/fixtures/deck.md`) in Chromium and WebKit: words on a white cover, tables and widgets on a
phone, nothing sideways, paper, a film in a claim with its captions, a web page in a claim
(`-- --web` looks at that alone), the presenter's notes in a second window (`-- --notes`), what a reader's own link reports (`-- --visit`), asking a question (`-- --ask`), and at eight sizes every claim opened and
closed each way. `-- --hub` tries the deck on a hub that is really served: it builds a small Next app from this
package (`scripts/fixtures/hub`, `scripts/deck-hub.mjs`), starts it, and has Ana and the owner visit it
(`scripts/deck-hub-walk.mjs`), with other sites answered for on this computer and every outside address refused. It needs `openssl`.
On a busy computer run the parts one by one: `--hub`, `--web`, `--notes`, `--visit`, `--ask`, `--walk <widths>` and `--rest`. Run it after a change to `deck-css.ts`, `slides-remark.ts`, `deck-bar.tsx`,
`deck-player.tsx`, `deck-films.ts`, `film-captions.tsx`, `page-block.ts`, `web-page.tsx`, `frame-focus.ts`, `deck-channel.ts`, `deck-notes.tsx`, `deck-visit.ts` or `place-clock.ts`; `npm test` does not. `-- --out <folder>`
keeps a picture of every slide, and `-- --serve <port>` serves the deck for a phone or a simulator.

- **Relative imports end in `.js`; `next/*` imports NEVER do.** `next/navigation.js` bypasses the
  alias Next applies per layer, and every route handler then fails at "collecting page data" on a
  missing `app-route/vendored/contexts/app-router-context.js`. The cost is that plain Node ESM
  cannot load the shell (`next` has no `exports` map), so hosts inline it in Vitest.
- **The font is found from `process.cwd()` and carried by the host's `outputFileTracingIncludes`.**
  Next's tracer does not follow the package's own literal into `node_modules`.
- **The shell never imports from a host** (`src/no-instance-imports.test.ts`).
