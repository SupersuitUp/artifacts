# Changelog

`@supersuit/artifacts`. One entry per version, newest first. Each entry says what changed, how a
host can tell whether it is affected (DETECTOR), what a host does about it (REMEDY), and the tests.

## 0.93.1 (2026-12-30)

**A loop with a preview image plays again.** A page looked for its videos in the markdown, and that search missed any
video with a title after its address. The publisher writes a preview image as such a title, so a page whose loops all
had one never loaded the part that starts them: each stood still on its preview.

- DETECTOR: a silent video on a page shows its preview image and never moves, and no other video on that page is without one.
- REMEDY: update the package. No page has to be published again.
- Tests: `src/artifacts/render-loops.test.tsx`.

## 0.93.0 (2026-12-29)

**Any page can be a deck.** One line, `format: deck`, shows a page one slide at a time: the title is the first slide and each `##` heading starts the next. The count ("3 / 11"), one bar, back and next work with keys, a clicker, a swipe or a tap. Contents searches every slide. "Show as one page" shows the same words as an ordinary page, and so does a browser with no scripts, a printer and a screen reader. A deck is off until the host says `decks: true`; a host without it refuses `format: deck` in words.

**A claim opens what is behind it.** `[the words][^name]` gets a small number, and `[^name]:` holds the page behind it: words, a table, a film, or a whole web page in a ```page block. It slides over the page; closing it, or the phone's back button, returns to the same place. Claims work on ordinary pages too. A site that refuses to be framed shows a saved, dated picture and a button to the real page.

**A presenter's notes stay on the server.** A comment in the file, `<!-- like this -->`, never reaches a reader. On a deck the owner and admins read them in a second window that moves with the slides.

**Who read each slide.** For a deck with a link per reader, the record holds the time on each slide, the claims and films that were opened, and the slide last seen. A question asked on a slide is kept on the reader's device and sent once as a private comment.

**What is different on an ordinary page:**
- A hidden comment is no longer shown as words. A comment that never ends stops the publish, and the message names the line.
- `## Why us {#why}` loses the braces, and `why` becomes the heading's address.
- `[words][^name]` with a matching `[^name]:` becomes a claim. Its read-aloud text has no brackets, so the audio of such a page may be made again.
- A ```chat or ```page fence that holds the new block is drawn as one. A `chat` fence made only of `me:` and `them:` lines is such a block, so an older page that showed one as code now shows bubbles. Any other fence with that name stays code.
- A film with captions beside it shows them. A `picture: private:` line on a private page is signed.
- Analytics: the values of `?key=` and `?r=` are taken out of a page's address before anything is recorded. A replay holds no request bodies or headers. A deck behind a link or a sign-in loads no site analytics.
- A page downloads up to 10.7 KB more (compressed), and a page with many hidden comments takes longer to draw.

- DETECTOR: `GET /api/health` answers `can: ["decks"]` on a host that shows decks, and `can: []` on one that does not. An older host has no `can`.
- REMEDY: bump. For decks, pass `decks: true` to `createArtifactRoutes` and read "What the host must do" in the README first: a hub's own pages must refuse to be framed by a page of the same hub. A host with its own Firestore stand-in should add `runTransaction`; a host with its own recipients store gets an optional `deck` in `recordView`. BEFORE A ROLLBACK to 0.92.1 or older, take down each deck and each page with hidden comments: the older version shows the notes to every reader.
- TESTS: `src/routes/deck-page.test.tsx`, `src/reader/deck-player.test.tsx`, `src/artifacts/deck.test.ts`, `src/reader/deck-questions.test.tsx`, `src/routes/deck-notes.test.tsx`, and `npm run test:deck`, which reads a deck in Chromium and WebKit from a served hub. `npm run test:packed` now loads the packed package; before, it could load the checkout.

## 0.92.1 (2026-12-29)

**The recording of a private page is private.** A page with `media: private` kept its pictures and videos behind the reader's link, but its read-aloud audio and the word timings were ordinary public files: anyone with their address could hear every word. The page now plays a recording from the private store, on an address signed for a reader who was let in. Once a page names its private recording, the host deletes the public one it had.

**A ticked box stays ticked on a page with its own link for each reader.** On a `links: per-reader` page whose checklist says `sync:`, a reader's tick was saved and then cleared from the screen within four seconds (issue 28).

- DETECTOR: `GET /api/artifacts/<id>` with the publish key answers `privateNarration: true` for a private page on a host that can do this. A private page whose stored `narration` starts with `https:` still has a public recording.
- REMEDY: bump, then publish each private page again with a Supersuit that has this change. That moves its recording and deletes the public one.
- TESTS: `src/routes/per-reader.test.tsx`, "the recording of a private page"; `src/routes/private-media.test.tsx`; `src/artifacts/assets.test.ts`, "deletes one public file"; `src/widgets/checklist-sync-own-link.test.ts`.

## 0.92.0 (2026-12-27)

**A voice eCard's envelope opens like paper.** The flap was two flat pictures: the outside squashed itself flat, stretched up again still showing the outside, and then a timer put the lining on top. That swap was the flash. The flap is now one sheet with two sides, the paper's outside and the lining, turning on its fold in perspective. The lining is on the back of it the whole time, and it comes into sight as the flap passes edge-on. The seal lifts first and is pressed on last.

**Its shadows are thin, soft and even.** A wide dark smear ran along one side of the open envelope. Paper in an envelope sits about a millimetre behind the fold, so its shadow is a narrow soft line, the same under both sides, with the light from above. No shadow rims the top edge.

**What stands out of the envelope is the front of the card, never its words.** A card with a `cover:` already showed it. A card without one showed "To", "From" and the start of the letter. It now shows a plain front: the letter's paper, a double foil rule, and the sender's mark or first initial. The same front flies out and opens. `names:` now sets only the labels on the open card.

**The envelope arrives whole.** It waits for its paper, its lining and its cover to be drawn, 2.5 seconds at the most, so nothing pops in after the first tap. A second tap while the card is still rising waits for it to be out. Scrolling a phone's address bar away no longer hides the envelope for a moment. Reduced motion covers every moving part.

"Tap me" is dark ink on gold leaf in Safari too. Safari read the paper from 64 single points and called it dark.

- DETECTOR: `.ve-to`, `.ve-from`, `.ve-preview` or `.ve-cover-fallback` in a host's own CSS or tests no longer matches anything. A test that reads "To" or the letter's first words off the closed envelope fails: read them off the open card.
- REMEDY: bump. No front matter changes.
- TESTS: `src/reader/voice-ecard.test.tsx`, "the flap is one sheet with two sides" and "a card with no cover shows its front too"; `src/routes/voice-ecard-page.test.tsx`. The golden `voice-ecard-no-gift.json` is rewritten on purpose: the flap's markup, the pocket and the shadows changed. Every frame of the opening was also looked at in Chrome and in Safari on an iPhone simulator (`?at=` on the demo page). Playwright's WebKit screenshots draw both sides of the flap; Safari does not, so do not judge the flap by them.

## 0.91.2 (2026-12-26)

**A video with a poster shows the poster before play.** The page moved every `sound:` video to its first moment, so that a phone shows a frame and not an empty box. A video that has been moved draws that frame in place of its poster, and the first frame of a film is often nearly empty. A video with a poster now starts at 0 and shows it.

- DETECTOR: a `sound:` video with a `poster:` whose `currentTime` is 0.001 before anyone plays it.
- REMEDY: bump.
- TESTS: `src/artifacts/render.test.tsx`, "a video titled poster:<url>".

## 0.91.1 (2026-12-25)

**"Tap me" can be read on a pale envelope.** The words on a wax-sealed flap were always cream, so on ivory or blush paper they all but vanished. The page now looks at the paper and draws the words in dark ink when it is pale.

- DETECTOR: none. Open a card with a pale `envelope_paper:`.
- REMEDY: bump. The paper's host must allow the page's origin (CORS), else the words stay cream.
- TESTS: `src/reader/voice-ecard.test.tsx`, "the words on the flap turn to ink".

## 0.91.0 (2026-12-25)

**A voice eCard takes its own materials.** `envelope_paper:` draws the envelope in the sender's own paper, with foil on its folds and a wax seal. `liner:` lines the flap and the back. `foil:` names the shining part of the cover, and a light passes over that shape and nothing else. Until now a card's envelope was one of twelve papers in the package, and its cover was a flat picture. A card with none of the three lines draws exactly as before.

- DETECTOR: none. An older host refuses the lines as unknown keys.
- REMEDY: bump, then add the lines to a card that wants them. A publisher that sends only the keys it knows must add the three to its voice eCard keys, and must upload the local files they name. `foil:` is used as a mask, so the image's host must allow the page's origin (CORS).
- TESTS: `src/artifacts/voice-ecard.test.ts`, `src/reader/voice-ecard.test.tsx` and `src/routes/voice-ecard-page.test.tsx`, "envelope_paper:" and "foil".

## 0.90.0 (2026-12-25)

**`card_date:` sets the date under a voice eCard's letter.** The date was always the day the page was made, so a card made on December 24 to go out on December 25 read "December 24". `card_date: 2026-12-25` prints that day instead. Without the line, nothing changes. Anything but a real day written `YYYY-MM-DD` is refused in words, and so is the line on any other kind of page.

- DETECTOR: none. An older host refuses the line as an unknown key.
- REMEDY: bump, then add the line to a card that needs it. A publisher that sends only the keys it knows must add `card_date` to its voice eCard keys, or the line is dropped before it reaches the host.
- TESTS: `src/artifacts/voice-ecard.test.ts` and `src/routes/voice-ecard-page.test.tsx`, "card_date:".

## 0.89.0 (2026-12-25)

**The owner's view takes the look of the app it is in.** `ArtifactsTile` drew its own title, thin boxes, red outlines, the browser's own triangle on its filters, and dots between facts, so inside an app it read as a page from somewhere else. It now takes the app's own page header (`header`) and faces (`face`), and reads the component library's variables for its cards, fields, buttons and side margin. A list is one card with a line between rows. A late send says so in a red number and red words, with no red box. Facts are joined with commas ("1 day ago, read 45s"). Fields and buttons are at least 44 px tall, and a field's words are 16 px, so an iPhone does not zoom into it.

**On a desktop the filters are one line across the top.** They took a quarter of the page as a column, so the outcomes board ran off the right edge. All six stages are now in sight: three and three, and six across from 1536 px. The feed is wider, with Waiting on beside it. One page's view says how many have opened it. A tab's count is a quiet number ("Needs you 2") and no longer in brackets.

The two date fields show a whole date ("mm/dd/yyyy" was cut), and a count on a tab reads clearly by night too.

"Met its goal" stays inside its card, and what a person types or picks in the filters is in plain weight.

- DETECTOR: a test that looks for " · " in the owner's view, for an underline on a name there, for "Needs you (2)", or for "Open the page on the hub", fails.
- REMEDY: bump. A hub that passes neither `header` nor `face` keeps its own title and Back row. An app on `@supersuit/components` passes both and drops its own back-row helper.
- TESTS: `src/owner/index.test.tsx`, "ArtifactsTile in an app's own look" and "ArtifactsTile on a desktop".

## 0.88.0 (2026-12-24)

**`envelope: matte-red` is real paper and wax, still plain.** 0.87.0 drew it as flat shapes, which read as a drawing of an envelope beside a card that opens in three dimensions. It is now fine cotton paper with soft light on its folds and a shadow under the flap, closed by a small matte ivory wax seal with the sender's mark pressed into it. No foil, no pattern.

- DETECTOR: none. A card on `matte-red` still opens.
- REMEDY: bump. Only a card on `matte-red` changes.
- TESTS: `src/routes/voice-ecard-page.test.tsx`.

## 0.87.0 (2026-12-24)

**`envelope: matte-red` and `font: geometric`: a plain card, all the way out to its envelope.** A card with a flat, modern cover still arrived in embossed crimson and gold wax, and its letter had no face to match the cover. `envelope: matte-red` is flat red paper in cut shapes, with no foil and no pattern, closed by a round cream paper seal that shows `seal:` in its own colours. `font: geometric` sets the letter and the envelope's helper words in Jost, which the package carries itself (SIL Open Font License 1.1). `paper: plain` also drops the gold frame around the page.

- DETECTOR: publishing a card with either line is refused, naming the choices.
- REMEDY: bump. A card on `paper: plain` loses its gold frame; no other card changes.
- TESTS: `src/artifacts/voice-ecard.test.ts`, `src/routes/voice-ecard-page.test.tsx`.

## 0.86.0 (2026-12-24)

**`paper: plain`: a letter on clean paper.** A voice eCard's letter was always on aged parchment, in navy italics, so a card with a plain, modern cover opened onto an antique page. `paper: plain` drops the parchment, stands the letter upright and prints it in a near-black ink. `paper: aged` is the default, and a card that names no paper is unchanged.

- DETECTOR: publishing a card with `paper: plain` answers with an unknown line.
- REMEDY: bump. No card changes until it says `paper: plain`.
- TESTS: `src/artifacts/voice-ecard.test.ts`, `src/routes/voice-ecard-page.test.tsx`.

## 0.85.1 (2026-12-24)

**The wax seal is pressed on after the flap comes down, not before it.** On close the seal faded in 0.4 seconds in, while the flap took a full second to fold, so for half a second a seal hung on an open envelope. It now waits for the flap and presses on as it lands. Every envelope with a seal gets this.

- DETECTOR: close a sealed envelope: its seal shows while the flap is still up.
- REMEDY: bump. Nothing else changed.
- TESTS: `src/reader/voice-ecard.test.tsx` (the seal waits at least as long as the flap takes). The no-gift golden is rewritten on purpose: the seal's own rules are in every card.

## 0.85.0 (2026-12-24)

**`envelope: royal-red`: a red envelope drawn as luxury stationery, and `seal:` to press your own mark into its wax.** Deep crimson cotton paper, blind-embossed all over with an acanthus damask and drawn as one sheet across every fold; gold foil along the flap, the folds and the border; a gold damask lining whatever the occasion; a real gold wax seal. New card line `seal:` (an https address or a path on the host) names the image pressed into the wax, in place of the page's `Mark`, on any envelope; `royal-red` with neither presses the sender's initial. The share image draws the seal too. On a phone the envelope is 310 px wide where the others are 200. Its stylesheet reaches only a card that uses it. The paper, lining and seal add about 370 KB to a page that uses them.

**A closed card no longer gives its letter away, and a card with a cover lies in its envelope the way a real one does.** The envelope used to show the whole letter the moment its flap opened. Now a card with a `cover:` shows its own front: on its side, fold down, in an envelope cut to fit it (400 by 290, not 400 by 200), and it turns upright as it is lifted out. A card with no cover shows its letter's first line only. Every envelope colour gets this.

- DETECTOR: opening a card's flap shows its whole letter; or publishing `envelope: royal-red` or a `seal:` line answers `envelope must be brand or one of ...` or an unknown line.
- REMEDY: bump. No occasion's default envelope changed.
- TESTS: `src/artifacts/voice-ecard.test.ts`, `src/reader/voice-ecard.test.tsx`, `src/routes/voice-ecard-page.test.tsx` (the paper, lining, wax and pressed mark on `royal-red`, none of it on any other), `src/routes/card-share-image.test.tsx`.

## 0.84.0 (2026-12-19)

**A personal hub takes its owner's own sign-in in place of the shared key, and every reader link says who made it** (supersuit-dev#6557). New config `ownPassSecret`: a pass signed for this hub alone proves who is asking, and the hub's own list (`ownerEmail` and `admins`) decides, on every call. New config `checkMinter`: a host whose list lives elsewhere is asked on every reader link made by pass, and nothing is made when it cannot answer. Making a link with a good pass and no place on the list answers 403, makes nothing, and is kept in `<base>RecipientRefusals` and on the log. `GET .../recipients` and `GET .../views` carry `mintedBy`: an account id, or `legacy-key` for the publish key, which keeps working. How links are signed and opened is unchanged, so every link already sent opens as before. Until a host sets one of the two fields, only `mintedBy` changes.

- DETECTOR: `GET /api/artifacts/<id>/recipients` has no `mintedBy` on its readers.
- REMEDY: bump. A personal hub then sets `TENANT_MINT_PASS_SECRET_HUB` (its own secret, at least 32 characters, held by the sign-in portal for its address) when it wants its owner to work without the key.
- TESTS: `src/routes/host-list.test.tsx` (not on the list, taken off the list, another hub's pass, a forged or expired pass, a list that cannot be reached: each refused with nothing made; the owner, an added admin and the key recorded).

## 0.83.4 (2026-12-17)

**A host's update no longer ends in an error because its account may not read the private bucket** (issue #27). `npm run update-artifacts -- 0.83.3` deployed, but the CORS step got a 403 (no `storage.buckets.get`) and the update reported failure, though the bucket's rule had been in place all along. Two new exports from `@supersuit/artifacts/artifacts` let a host tell that apart: `isPermissionDenied(error)` (a 401 or 403 from the bucket, against any other failure) and `probePrivateBucketCors(bucket, hosts)`, which asks Cloud Storage, as a reader's browser would, whether each hub address may PUT (an OPTIONS preflight, no credentials) and answers `{ covered, missing, unknown }`. `scripts/ensure-private-bucket-cors.mjs` now reports a refusal as skipped with the existing rule kept, and exits 1 only when the preflight shows an address with no rule. The host side of the same issue (the update's Vercel check reading the commit's GitHub status when the Vercel API answers 404, and the host's CORS step reporting skipped) is in the host.

- DETECTOR: an update or a by-hand CORS run as an account without `storage.buckets.get` on the private bucket ends with `gs://<bucket>: 403 ...` and exit 1.
- REMEDY: bump. A host's CORS step can call `probePrivateBucketCors` when every account is refused; a host that does not keeps its current behaviour.
- TESTS: `src/artifacts/bucket-cors.test.ts` (a refusal told from a 404 or a network error; the preflight sends OPTIONS with no credentials and sorts each address into covered or missing; an address it could not ask is unknown).

## 0.83.3 (2026-12-16)

**A reader's link keeps its `?r=` in the page's unfurl** (supersuit-dev#2834). On a page that opens by link (`links: per-reader` or `tracked`, a broadcast, a file page), `generateMetadata` set `og:url` and the canonical to the bare page address. Messages builds a link's preview card from `og:url`, so a held text's retry could arrive as the bare address, which opens the no-link door. `generateMetadata` now reads `searchParams.r`, checks it with `perReaderGate` (the same check the page runs), and on a valid, unrevoked, unexpired link puts `?r=<rid>.<sig>` on both, rebuilt from the verified rid and sig so nothing a visitor typed is echoed. Anything else (no link, forged, revoked, expired, an open or gated page) unfurls as the bare page, as before.

- DETECTOR: send a reader link to a per-reader page and look at the page's `<meta property="og:url">`: before this version it has no `?r=`.
- REMEDY: bump. Nothing to change; a host's `[id]/page.tsx` already passes `searchParams` through to `generateMetadata`.
- TESTS: `src/routes/per-reader.test.tsx` (a valid link kept in og:url and canonical; no link, a forged sig, junk, an extra segment and a revoked link give the bare address; an open page never carries `?r=`).

## 0.83.2 (2026-12-15)

**A private video with a poster plays** (PR #26). On a `media: private` page, a video with a preview image was drawn as a broken image with no src. The publisher writes `![sound: x](private:v.mp4 "poster: private:v.jpg")`, and `withPrivateUrls` in `src/routes/per-reader.ts` signed a private ref only when `)` came right after it, so the title left both the video and its poster unsigned. A private ref is now signed with or without a title, and a `private:` poster inside the title is signed too.

- DETECTOR: a `media: private` page whose video has a poster shows a broken image (`<img data-artifact-image="true" alt="sound: ...">` with no src) where the video should be.
- REMEDY: bump. Nothing to change; the page plays on its next load.
- TESTS: `src/routes/per-reader.test.tsx` (a private video with a private poster title gets both URLs signed).

## 0.83.1 (2026-12-12)

**On a portrait phone, the open card's close button no longer covers the "From:" name.** The page fills a phone's width, so the medallion perched on its top-right corner sat on the name. A portrait phone now keeps a 48 px band above the page for it (`spreadGeom`), and `closeSpot` places it there; a spread keeps the corner perch. New exports `CLOSE_SIZE`, `CLOSE_BAND`.

- DETECTOR: open a voice eCard on a phone held upright; the close button covers "From: <name>".
- REMEDY: bump. Nothing to change.
- TESTS: `src/artifacts/voice-ecard.test.ts` (on five phone sizes, with and without a gift, the medallion ends above the page and on screen, and the page still clears the reserve).

**A voice eCard with WebP art unfurls with its art** (issue #24). Satori (next/og) cannot draw WebP, so the card's share image skipped WebP art and unfurled bare. A WebP cover, inner or background is now decoded on the server and handed to Satori as PNG, scaled down to at most 1600 px a side (a box average), with the wrap's front crop kept. The decoder is libwebp v1.6.0 compiled to WebAssembly, vendored in `vendor/libwebp-wasm/` (build recipe, SHA-256, BSD licence) and carried as base64 in `src/brand/webp-wasm.ts`, so there is no new dependency, no file read at run time and nothing for a host's file tracing to miss. Each image is decoded in a fresh instance; a WebP whose header claims more than 16 megapixels is skipped without decoding. `imageSize` now reads WebP (VP8, VP8L and VP8X) as well as PNG and JPEG. New exports from `src/brand/card-share.tsx`: `MAX_ART_SIDE`, `MAX_WEBP_PIXELS`, `shrink`, `encodePng`.

**A republish that changes only the art or a front-matter line now changes the unfurl image** (issue #25). The share image URL was `share.png?v=<updatedAt>`, and `updatedAt` moves only when the markdown body changes, so a new cover, envelope, `to`, `from`, occasion, voice or `lang` kept the old URL, and link previews kept the old image for the year the URL is cached. It is now `share.png?v=<updatedAt>.<hash>`, a 10-hex sha256 of everything the image draws. The plain title card had the same bug (a new `title`, `to` or `lang` kept its URL) and is fixed the same way. New module `src/brand/share-version.ts` (`shareVersion`).

- DETECTOR: a voice eCard whose art is WebP unfurls with no art; or a link preview that shows an old card or title after a republish that did not change the body.
- REMEDY: bump. Nothing to change. Pages already shared get the new image the next time a preview is fetched, since their URL now differs.
- TESTS: `src/brand/card-share.test.tsx` (WebP sizes for all three forms, lossy, lossless and alpha decoded to PNG with the right pixels, a wide wrap shrunk and cropped, an oversize claim skipped, the render with WebP art equal to the same art in PNG; real WebP fixtures in `test/fixture/webp/`), `src/routes/card-share-image.test.tsx` (`?v=` changes for each of cover, inner, background, envelope, to, from, occasion, voice, lang and wordmark, and not for summary, body or greeting; the title card's moves with title, to and lang), `src/routes/artifacts.test.tsx` (the title card URL shape).

## 0.83.0 (2026-12-12)

**A gift's link can be an "Add to Apple Wallet" button** (`link_style: apple-wallet` in `gift:`). For a link to a Wallet pass: the face draws Apple's badge look (black rounded rectangle, "Add to" small above "Apple Wallet", a wallet-card glyph drawn in code at the left), at least 44px tall, the full width of the face's bottom row on a phone, with aria-label "Add to Apple Wallet". It opens in the same tab (no `target=_blank`), because Safari hands a pass to Wallet only on a top-level navigation. `link_label` is ignored with it; any other `link_style` is refused in words. Exports `GIFT_LINK_STYLES` and `GiftLinkStyle`.

- DETECTOR: none. The line is new and optional; a gift without it draws the same pill as before.
- REMEDY: bump. Nothing to change.
- TESTS: `src/artifacts/voice-ecard.test.ts` (takes apple-wallet, refuses other values), `src/reader/voice-ecard.test.tsx` (badge, same tab, label ignored; no style keeps the pill in a new tab), `src/reader/voice-ecard-css.test.ts` (black, white, system font, 44px, full width on a phone).

## 0.82.0 (2026-12-12)

**A voice eCard can carry a gift, tucked in a slip pocket on the inside-left page** (`gift:`). A gift card's top edge peeks out of a paper pocket with a thumb notch and foil stitching (just under the page on a phone held upright); once the voice has finished (or 2 s after a card with no voice opens) a slow glint crosses it. A tap, Enter or Space on the pocket ("Open your gift") lifts the card out, turns it over to its face, centred and enlarged over a dimmed card: who it is from, `title`, `amount` large, `note`, `how` small, and `link` as a button (`link_label`, default "Open"). A tap outside, the close button or Esc puts it back; Esc puts the gift back before it closes the card. Reduced motion fades the face in and out with no glint, flight or turn. The face is the card's own palette, never a vendor's look. **No line exists for a card's code, PIN or number**: a key named like one, or any gift line with eight or more digits in a row, is refused with "a gift card's code, PIN or number never go on a page: send them through the vendor's own email"; any other unknown key is refused in words. The stylesheet is rendered only on a card with a gift. New exports: `parseVoiceEcardGift`, `pocketSpot`, `giftFaceBox`, `nextGiftPhase`, `REF_POCKET`, `GIFT_*`, `VoiceEcardGift`, `GiftPhase`.

**`layout: verse` keeps a poem's lines.** The letter was drawn from the timings, which only know paragraph ends (`br: 1`), so the lines inside a stanza ran together as prose. With `layout: verse` every line break of the body is a line of the letter (and of the envelope's peek); the body's words are matched to the timings' in order, as the publish check compares them, so the read-along still lights word by word, and stanzas stay at the `br: 1` ends. New exports: `verseBreaks`, `withVerse`.

- DETECTOR: none. Both lines are new and optional; a card without them renders byte for byte as before (`src/reader/__golden__/voice-ecard-no-gift.json`).
- REMEDY: bump. Nothing to change.
- TESTS: `src/artifacts/voice-ecard.test.ts` (parse, refusals, pocket and face geometry, verse breaks), `src/reader/voice-ecard.test.tsx` (pocket only with a gift, a real button, lift, turn and return, Esc, reduced motion, glint timing, verse lines and highlight, the no-gift golden), `src/routes/voice-ecard-page.test.tsx` (the stored gift and verse reach the page, escaped).

**The gift holds together in Safari, and its pocket clears the tilt pill on a phone.** In WebKit (iPhone Safari) the gift's turn flattened, so mid-flip the face showed mirrored through the front. The clip that hides the card while it lifts now sits on the flyer, and a new `.ve-gift-stage` inside it holds the perspective, so nothing that clips shares an element with the 3D context; each side is on its own layer (`translateZ(0.1px)`) with `-webkit-backface-visibility: hidden`; the turn eases symmetrically, and the front and the face swap `visibility` at exactly half the turn, so the right side shows even where WebKit ignores the back face. On a portrait phone the pocket sat under the "Tilt your phone" pill. A card with a gift now keeps a band under its page (`spreadGeom(v, GIFT_RESERVE)`; the page rises, and shrinks only past that), and the pocket sits in that band between the page and the pill (`TILT_RESERVE`). A card with no gift keeps its place.

- DETECTOR: a gift card that shows its face mirrored mid-flip in Safari, or a pocket under the tilt pill on a phone.
- REMEDY: bump. Nothing to change.
- TESTS: `src/artifacts/voice-ecard.test.ts` (page, pocket and pill never overlap at 375x812, 393x852, 393x659, 375x667, 320x568; a reserve of 0 changes nothing), `src/reader/voice-ecard-css.test.ts` (no clip, overflow, opacity or filter on the 3D stage or the turning card; WebKit back faces; the swap at half a symmetric turn), `src/reader/voice-ecard.test.tsx` (the flyer clips and the stage turns; the page rises only with a gift). Checked in Playwright WebKit as an iPhone 15, frozen at four points in the turn.

**The publish run no longer sends a dispatch nobody receives, and needs no `HOSTS_DISPATCH_TOKEN`** (issue #2). The "Notify consuming hosts" step sent a `repository_dispatch` to each host with a token that was never set, so every release logged that the token was missing. Setting one would not help: the hosts' update workflow was removed on 2026-10-15, when a host's org could no longer start Actions jobs, so nothing listens for the event. The step is replaced by "Update the hosts from the release machine", a notice on every real publish that names the one step that reaches them, `npm run update-artifacts -- <version>` in each host listed by `gh variable get CONSUMING_HOSTS`, and never names a host in this public run log. The secret is no longer read; the `CONSUMING_HOSTS` variable stays, read only by the person cutting the release.

- DETECTOR: a publish run that warns "HOSTS_DISPATCH_TOKEN is not set".
- REMEDY: none for hosts. The release still ends with `update-artifacts` in each host.
- TESTS: `test/publish-workflow.test.mjs` (no dispatch, no secret, the notice step after Publish; red on the old workflow).

## 0.81.0 (2026-12-09)

**Every surface that lights words as they are spoken now keeps the spoken word in view, until the reader scrolls on their own.** A voice note's words never scrolled at all: on a phone, a long note's lit word ran off the bottom of the screen. Now, while a voice note, the page's narration or a voice eCard's letter plays, a lit word that leaves the middle 60% of the view is scrolled back to the centre: smoothly, or instantly under `prefers-reduced-motion`. A transcript in its own scrolling box (the eCard's letter page) scrolls that box; words in the page scroll the page. The reader takes over by scrolling: a wheel, a finger dragging the page (iPhone's touch scrolling and its momentum), a scrolling key, or a press on a scrollbar. A tap on a word and a drag on the seek line are not a takeover, and a scroll the page starts fires none of these, so it is never mistaken for theirs. Once they take over, a **Back to the voice** pill appears (on the eCard, a navy pill at the bottom of the letter); the pill, pressing play (Listen) again, or tapping a word brings the follow back. The narration already followed and had the pill; it now uses the same rules (the 60% band, reduced motion, scrollbars, the seek-line exception). The rules are one module, `src/reader/follow-voice.ts`, and the `./karaoke` entry exports them (`shouldFollow`, `followWord`, `bringIntoView`, `watchReaderScroll`, `isUserScrollKey`, `FOLLOW_BAND`), so another surface follows the same way.

- DETECTOR: a page with a voice note, narration or a voice eCard whose words run longer than one screen.
- REMEDY: bump. Nothing to change; the server-rendered markup is unchanged.
- TESTS: `src/reader/follow-voice.test.ts`, `src/widgets/voice-note.test.tsx`, `src/reader/voice-ecard.test.tsx`, `src/reader/artifact-reader-controls.test.tsx`, `src/karaoke.test.ts`.

**Every shared comment and every reply takes emoji reactions.** Under each comment and reply in a thread, the reactions already given show as round buttons with their counts; your own is outlined in the page's accent. **React** opens the same six quick picks as Cofounders' Discussion (❤️ 😂 🥹 😮 🔥 🙏), any other emoji already used on that comment, and a **+** that takes any one emoji from the phone's keyboard. Tapping your own reaction takes it away. Every button is at least 44 px. A reader who may not comment sees the counts and cannot react; a private note has no reactions. The request is the state API's existing write path, `POST /state { slot: 'comments', op: 'react', entry, value: { emoji, on } }`, so sign-in, the agreement gate, the anonymous rate limit, per-reader links and a closed feedback window all apply unchanged. The server takes exactly one emoji (32 characters at most), only on a comment the reactor is shown, from the same people who may comment, and caps a comment at 500 marks and one person at 20 different emoji on it. Marks are stored on the comment's own value (`reactions: [{ by, emoji, at }]`) and kept through the writer's edit; a reader can never write them through a comment. Readers never receive a mark or a reader key: every comment row now carries `reactions: [{ emoji, count, mine }]`, and its `value` has no `reactions`. New exports: `REACTION_EMOJIS`, `isSingleEmoji`, `reactionCounts`, `applyReaction` and the rest of `reactions.ts`; `CommentReactions` from `./reader`; `StateStore.setReaction` (optional).

- DETECTOR: a host with its own `StateStore` (not `createStateStore` or `createMemoryStateStore`), or a host test that compares a comment row with `toEqual` and does not expect the new `reactions` field.
- REMEDY: bump. A host on the shipped stores needs nothing else. A host with its own store implements `setReaction` (read the entry, `applyReaction` on its value, write it back atomically); until then a reaction answers 501 and the rest of comments work as before. An anonymous reader's reactions stay under their anonymous key when they sign in, and `DELETE /responses?reader=` does not remove a reader's reactions on other people's comments.
- TESTS: `src/artifacts/reactions.test.ts`, `src/artifacts/state-store.test.ts`, `src/routes/comment-reactions.test.tsx`, `src/reader/comment-layer.test.tsx`.

**A hub can set the size of its page logo** (supersuit-dev#5056, reported by a member). The mark above every page's kicker was always 32 px (`h-8`), and nothing a hub set could change it. A brand pack's new `markHeight` (CSS px, 8 to 400) draws it at that height on every page, the password door and past versions included: the mark's link holds the height and the mark fills it (`h-full`), so a pack Mark that takes only a className is sized too, and a Mark that applies the new optional `style` prop is sized even where the host's CSS lacks the class. Absent, 32, or out of range, the markup is byte for byte what it was. The hub front page's larger mark is unchanged. The hub template: `HUB_TENANT.pack.mark.pageHeight` (validated, a positive number) becomes the pack's `markHeight`, and its `markFromUrl` mark passes `style` on.

- DETECTOR: a hub whose operator asked for a larger page logo, or whose `.freedom.json` sets `artifacts.markHeight`.
- REMEDY: bump. A host with its own pack sets `markHeight`; a hub from the template gets it from `pack.mark.pageHeight`, which the hub skill writes from `artifacts.markHeight`.
- TESTS: `src/routes/page-mark.test.tsx`, `test/hub-env-parse.test.ts`, `src/routes/unchanged-default.test.tsx`.

**A signed-in reader's account now lives in the "⋯" page menu, and nowhere else on the page.** An open page drew a line under its title, "Signed in as <email> · Use a different account · Sign out", and a host could add its own fixed signed-in badge at the bottom of the screen, where on a narrated page it sat on top of the audio player's play button and scrubber. The page menu now carries all of it: the role line, the reader's email under it (when the role line uses their first name), then **Use a different account** and **Sign out**. `PageMenu` takes two new optional props, `email` and `switchAccount`; `menuItems` lists `switch-account` just before `sign-out` when both are given. The line under the title (`data-reader-line`) is gone. A gated page's banner and doors are unchanged.

- DETECTOR: a host that draws its own "Signed in as …" pill fixed to the bottom of the page, or a host test that looks for `data-reader-line` or for a menu item list ending in `sign-out` without `switch-account`.
- REMEDY: bump, and remove any signed-in badge the host draws itself; the menu now names the account and offers both ways out. A host that renders `PageMenu` directly passes `email` and `switchAccount` to get the new items.
- TESTS: `src/reader/page-menu.test.tsx`, `src/routes/page-menu.test.tsx`, `src/routes/gated.test.tsx`, `src/routes/settings.test.tsx`.

**A signed-in reader's home lists the pages shared with them: "Shared with you"** (issue #15, reported by a client with a proposed change in PR #16). A reader signed in on a hub who was not its owner landed on the plain "Pages <owner> shares by link" front page, even when pages were shared with them by name, so they had to keep every link they were sent. The route table's new `ReaderHome({ searchParams })` lists the pages the hub would open for them, decided by `decide()` itself (staff off), grouped onto shelves, newest first, with a NEW mark on a page updated in the last 14 days and not opened by that reader since. Never listed, for anyone: password pages, `links: per-reader` pages and broadcasts, unpublished pages, and public pages (listing a public page would show one reader another reader's shelf). `ReaderHome` is null for a visitor signed out, so the door is unchanged, and null for the owner and admins unless they pass `?as=<email>` (`&member=1` for a Supersuit user) to see what that reader sees. A page's new `shelf:` front matter (a short lowercase name) only says which shelf a shared page goes on; it never shares it. The routes config's `shelves: [{ name, title }]` names the shelves and their order; a shelf no config names still groups, and a page naming none goes on "Other pages". `GET /api/shelves?as=<email>[&member=1]` returns the same list as JSON, to the publish key or the owner signed in. Store listings (`ArtifactListItem`) now carry `access`, `links`, `shelf`, `locked` and `unpublished`, never the password; the Firestore listing's `select` is widened to read them. The hub template: `HUB_TENANT.shelves` (validated), passed to the routes; its home tries `ReaderHome`, then `HubHome`, then the door; `app/api/shelves/route.ts`.

- DETECTOR: a reader with pages shared with them by name who lands on "Pages <owner> shares by link" when signed in.
- REMEDY: bump. A host with its own `app/page.tsx` calls `routes.ReaderHome({ searchParams })` before `HubHome`, and serves `SHELVES` at `/api/shelves`. Optionally set `shelves` in the routes config and `shelf:` on pages. A publisher that forwards only known front matter keys must forward `shelf`.
- TESTS: `src/routes/reader-home.test.tsx`, `test/hub-env-parse.test.ts`, `test/hub-template.test.mjs`.

**The publish run no longer promises a host update that does not happen** (issue #2). With `HOSTS_DISPATCH_TOKEN` unset, the "Notify consuming hosts" step logged "hosts will update on their scheduled check instead", but host Actions, and that scheduled check, stopped on 2026-10-15. Both of its warnings now say no host updates on its own and name `npm run update-artifacts -- <version>` in each host, the step that does reach them. Nothing else in the workflow changed.

- DETECTOR: a publish run's warning about a scheduled check.
- REMEDY: none for hosts. The maintainer either sets `HOSTS_DISPATCH_TOKEN` or removes the dispatch step; the release still ends with `update-artifacts` in each host.
- TESTS: `test/publish-workflow.test.mjs`.

**`section_viewed` no longer sends a private page's headings** (issue #6). Replays and autocapture mask all text on every page kind, but `section_viewed` still carried each section's heading, and its `section_id` (the heading as a slug), on gated, password and per-reader pages too, where a heading can itself be private. On those pages the event now carries only `section_index` (the section's place on the page, 1 for the first) and `seconds`. A public page keeps `section_id` and `heading`, and gains `section_index`. `trackSections` takes a fifth argument, `named`.

- DETECTOR: an analytics dashboard grouping `section_viewed` by `heading` for pages that are not public; those rows stop.
- REMEDY: bump. Group non-public pages by `section_index`.
- TESTS: `src/reader/page-analytics.test.ts`.

**A feedback window's banner rounds to the nearest day or hour, never down** (issue #5). `timeLeft()` floored, so a 3-day share opened ten minutes later read "Feedback is open: 2 days left." and a guest believed they had a day less than they did; a one-day share read "23 hours left". It now reads "3 days left" until under 2.5 days are left, and "24 hours left" for the one-day share.

- DETECTOR: a fresh share whose banner names one day (or hour) less than the window it was sent with.
- REMEDY: bump.
- TESTS: `src/reader/feedback-window.test.tsx`.

**The release steps run the full suite before the tag** (issue #11). The steps in CLAUDE.md went from `npm version` to `git tag` with no local `npm test`, so 0.60.0's first full run was its publish run, which failed on the golden page test; a tag cannot move, and the version was burned. `npm test` is now a step before the tag, and both CLAUDE.md and the renderer's header name `src/routes/unchanged-default.test.tsx` and `WRITE_GOLDEN=1` for a page markup change. No package code changed.

- DETECTOR: none for hosts.
- REMEDY: none for hosts.
- TESTS: `test/release-steps.test.mjs`.

**`test:packed` can keep and serve the fixture it built** (issue #10). A green run deleted `test/fixture/.next` and `node_modules`, so the fixture could be served only after a failed run, and checking a change in a real browser meant repeating pack, unpack, build and start by hand. `npm run test:packed -- --keep` now leaves the build and prints how to serve it; `npm run serve:packed` (optionally `-- <port>`, default 3000) runs the whole check, then serves the fixture until stopped. With no option nothing changes. No package code changed.

- DETECTOR: none for hosts.
- REMEDY: none for hosts.
- TESTS: `test/packed-options.test.mjs`; `npm run test:packed -- --keep` run once green, the build left in place.

**An embedded video can carry a preview image: `poster:<url>` in its title** (issue #19). 0.78.0 made a `sound:` video paint its first frame, but a film that opens on a fade from black still showed a dark box until play. A video whose markdown title is `poster:<url>`, as in `![sound: A film](film.mp4 "poster: film.poster.jpg")`, now renders with `poster=` set, on both the `sound:` clip and the silent loop. Only an http(s) url or a path is taken, through react-markdown's own url check; any other scheme, or any other title, draws no poster, and a page without one renders byte for byte as before.

- DETECTOR: a page whose video shows a dark box before play.
- REMEDY: bump, then give the video a `poster:` title. A publisher that uploads local media must upload the poster's file and rewrite its path in the title too.
- TESTS: `src/artifacts/render.test.tsx`; `src/routes/unchanged-default.test.tsx` unchanged and green.

## 0.80.0 (2026-11-29)

**A new envelope: `envelope: chinese-red`, a traditional red-envelope (hongbao) paper.** A deep cinnabar paper with a fine handmade texture and small auspicious cloud scrolls pressed tone-on-tone into it, so subtle they read as texture at phone size and as ornament up close. It is lined, whatever the occasion, in a gold window lattice interlaced with cloud scrolls on the same red: a hongbao is never lined in pumpkins or ornaments. No characters, no text, no dragons. The card's share image (0.79.0) draws it on a deep cinnabar ground (`#2a0604` to `#8e140c`) under the gold-leaf name. Both textures are the package's own, generated with Supersuit's create-image (provenance, prompts and the reduction in `scripts/build-voice-ecard-assets.mjs`); every other paper is still BlessOut's. An envelope may now carry its own liner: `LINER_FOR_ENVELOPE` and `linerFor(spec)` (exported) pick the envelope's liner first, then the occasion's, and `brand` stays white. No occasion defaults to the new paper; the defaults are unchanged.

- DETECTOR: a card meant for a Chinese family, or for Lunar New Year, that has no paper of its own.
- REMEDY: bump, then put `envelope: chinese-red` in the card's front matter.
- TESTS: `src/artifacts/voice-ecard.test.ts` (it parses; its lattice liner wins over every occasion; other papers keep theirs), `src/routes/voice-ecard-page.test.tsx` (the page draws its paper and liner, not the occasion's), `src/brand/card-share.test.tsx` (the share image's cinnabar ground). The share-image render tests now allow 30 s, because the first render loads the renderer's wasm and timed out at 5 s on a loaded machine.

## 0.79.0 (2026-11-29)

**A voice eCard unfurls as a card, not as half a blank page** (issue #23). A card's `cover:` is a landscape wrap (back of card | front of card), and the page used it raw as `og:image`. In a text thread the link unfurled as a wide strip whose left half was blank back-of-card paper, the art cut off, with no reader's name and nothing saying a voice was inside. A voice eCard's `og:image` and `twitter:image` are now always the host-drawn `/<id>/share.png?v=<updatedAt>` (1200x630, declared with its size). The image is drawn by `renderCardShare` (`src/brand/card-share.tsx`), modelled on BlessOut's card share image: the FRONT of the card (the right half of a landscape wrap; a portrait cover whole; else the inside art, then the background) as a tilted card with a shadow and the inside page peeking out behind it, a wax seal with the sender's initial, "A Thanksgiving card for" (by occasion) over the reader's name set large in gold leaf, "From <from>", and a "Read to you in <from>'s voice" pill only when the card has `audio:`. The ground is the envelope's colour with the card's own art washed faintly behind a scrim, inside a foil frame; `envelope: brand` paints it in the pack. The lower right says "Made with Supersuit", or the hub's own name when `supersuitCredit: false` or the card's `mark:` is off. Its fixed words follow the page's `lang:` (`FRAME_WORDS.*.card`). Art is fetched and its bytes sniffed (PNG and JPEG, the formats Satori's renderer decodes); the crop is done in layout, so no image library is needed. An art fetch that fails, times out or is another format moves to the next art, and with none the card draws with no art panel, never a broken image. The image is public on a `links: per-reader` card too, because an unfurl fetcher holds no link: it carries only the page's `to:`, `from:` and art, and never reads a reader's link. A host whose pack draws no title card still serves a card's share image, with the bundled font. Every other kind of page unfurls exactly as before.

- DETECTOR: a voice eCard link that unfurls as a wide image with a blank left half; `curl -s <card url> | grep og:image` naming the cover file instead of `/share.png`.
- REMEDY: bump. Nothing to change in a card. Unfurlers cache by URL, so a card already sent keeps its old preview in threads that fetched it; a new send, or a republish (which changes `?v=`), unfurls the new image.
- TESTS: `src/brand/card-share.test.tsx` (the wrap cropped to its right half, art fallback order, the voice cue only with audio, the language, no art panel when the art fails, a 1200x630 PNG when the fetch fails), `src/routes/card-share-image.test.tsx` (metadata points at share.png and never the wrap, other pages keep their cover, the credit follows `supersuitCredit` and `mark:`, a per-reader card's image opens with no link and reads no reader, a pack with no share card still draws it).

## 0.78.0 (2026-11-29)

**A translated page's language switch is a pill readers notice, and the host's own words follow `lang:`.** A page with `translations:` drew a small "English · Español" line above the title, which readers missed. It now draws one pill per other language in the pack's accent colour, named in that language's own words ("Read in English" on a Spanish page, "Leer en español" on an English one), at the top of the page and at the end of the sticky player bar (the first translation there). The frame words the host draws around a page now follow the page's `lang:`: the contents label, the kicker when it is the shell's own "A page from X" shape, the "· For <name>" tail, the callout label and the comment button (Spanish: Contenido, Una página de X · Para <name>, Nota, Comentar). They live in one table, `FRAME_WORDS` in `src/artifacts/frame-words.ts`, keyed by primary language subtag; another language is one entry. English, and a page with no `lang:`, draw exactly the words they drew before. A pack kicker in any other shape is the pack's own words and is left as written.

- DETECTOR: a page with `lang:` other than English that shows "Contents", "A page from", "note" or "Comment"; or a translated page whose readers did not find the other language.
- REMEDY: bump. Nothing to change in a page.
- TESTS: `src/routes/frame-words.test.tsx`, `src/routes/translations.test.tsx`, `src/reader/comment-layer.test.tsx`.

**A page's share card is drawn in the page's language** (issue #20, PR #21). A page published with `lang: es` showed its frame in Spanish but its `share.png` still drew the pack's English kicker ("A page from ...") and "For <name>". The card now draws both lines with the same words the page header uses (`kickerIn`, `frameWords(lang).forReader`), and the share route passes the page's `lang`. A page with no `lang:`, or in English, draws exactly as before. `ShareCard` takes `lang`; `renderShareCard` takes `opts.lang`.

**A `sound:` video shows its first frame before play** (issue #19, PR #22). It rendered with `preload="metadata"` and no poster, so iOS Safari, and any browser that waits for play, showed an empty dark box. Its `src` now carries the media fragment `#t=0.001`, which makes the browser paint the first frame on load. A `src` that already carries a fragment keeps its own. Play tracking is unchanged (`mediaName` drops the fragment). The silent loop is unchanged.

- DETECTOR: a `lang:` page whose link unfurls with English words on its card; a `sound:` video that is a dark box on a phone before play.
- REMEDY: bump. Nothing to change in a page.
- TESTS: `src/routes/share-image.test.tsx`, `src/artifacts/render.test.tsx`.

## 0.77.0 (2026-11-26)

**A voice eCard can greet each reader by name: `greeting: reader`.** One card sent to many people through per-reader links read the same to all of them. With `greeting: reader`, a page opened through one named reader's link opens its letter with "Dear <first name>,", the first word of that link's label (send-message mints labels with the person's full name), drawn as the letter's first line in the letter's own face and on the letter peeking out of the envelope. The owner's link, a group link, a forward, no link, or a label whose first word is not a name (anything but letters, apostrophes, dots and hyphens, or longer than 40 characters) draws nothing extra. Only that one word of the label reaches the page, and React escapes it. The greeting is untimed, so the read-along's word indexes do not move. `greeting: off` (or no line) is today's card; anything else is refused in words ("greeting must be reader or off"), and `greeting:` on any other kind of page is refused like every voice eCard key. `VoiceEcardSpec` gains `greeting?: 'reader'`; `VoiceEcard` takes `greeting`; `readerGreeting` and `GREETING_NAME` are exported.

- DETECTOR: a voice eCard with `links: per-reader` sent to several people whose letter does not name them.
- REMEDY: bump, then add `greeting: reader` to the card's front matter. A publisher that forwards only known keys must forward `greeting`.
- TESTS: `src/artifacts/voice-ecard.test.ts`, `src/reader/voice-ecard.test.tsx`, `src/routes/voice-ecard-page.test.tsx`.

## 0.76.0 (2026-11-26)

**A hub can keep Supersuit's name off every page its readers see: `supersuitCredit: false`.** A new `createArtifactRoutes` setting, default `true` (nothing changes for a hub that does not set it). With `false`, no voice eCard on that hub draws "Made with Supersuit", under the closed envelope or on the open letter, whatever the card's own `mark:` says. A page's `mark:` can still turn the credit off on a hub that keeps it. The voice eCard's "Made with Supersuit" lines were the only Supersuit credit the package draws for a reader.

- DETECTOR: an operator who does not want readers to see what made their pages.
- REMEDY: bump, and pass `supersuitCredit: false` in that hub's routes config.
- TESTS: `src/routes/voice-ecard-page.test.tsx`.

## 0.75.0 (2026-11-26)

**A voice eCard can hide its "To:" and "From:" labels: `names: off`.** A card whose letter already greets the reader and signs off read its names twice. With `names: off` the card draws no label on the letter peeking out of the envelope, none on the open card's right page, and none on a front with no `cover:`. `to:` stays required, since it names the reader for per-reader links and the page summary; the open card's accessible label still says who it is for and from. `names: on` (or no line) keeps today's labels. Anything else is refused in words ("names must be on or off"), and `names:` on any other kind of page is refused like every voice eCard key. `VoiceEcardSpec` gains `names?: false`; `VoiceEcard` takes `names`.

- DETECTOR: a voice eCard whose letter already names its reader and sender.
- REMEDY: bump, then add `names: off` to the card's front matter. A publisher that forwards only known keys must forward `names`.
- TESTS: `src/artifacts/voice-ecard.test.ts`, `src/reader/voice-ecard.test.tsx`, `src/routes/voice-ecard-page.test.tsx`.

## 0.74.1 (2026-11-25)

**A voice eCard's letter keeps its face on a brand pack** (issue #18). On a pack that sets its reading face on every paragraph (CW Maison: `[data-cw-maison] p { font-family: "DM Sans" }`), the letter drew in the pack's sans whatever `font:` said, because its paragraphs only inherited the card's face; `font: display` moved only the To/From names. The card now declares its face (and italic) on the letter's paragraphs, the envelope's peek, the cover fallback and the names, with selectors a pack's `[data-pack] p` cannot beat. `font: serif` (the default) draws BlessOut's serif stack, `display` the pack's display face, `sans` its body face, `script` the script.

**The recorder's sign-in door says "Sign in to record"** (issue #17). `SignInDoor` takes `action`, the button's words; it defaults to "Sign in to read".

- DETECTOR: a voice eCard on a pack whose CSS sets `font-family` on `p`; a `/record/<batch>` door.
- REMEDY: bump. Nothing else.
- TESTS: `src/reader/voice-ecard-css.test.ts` (new), `src/routes/voice-ecard-page.test.tsx`, `src/routes/record.test.tsx`.

## 0.74.0 (2026-11-25)

**Voice eCards: `template: voice-ecard`.** A fourth page kind: a greeting card that arrives in an envelope over a scene, opened by a hover or a tap, rising (800 ms), swinging open (950 ms) and zooming (700 ms) to a spread whose inside-right page holds the letter, read along word by word to the sender's voice; Esc or the corner medallion closes it (450 ms); a phone held upright is told to tilt. Ported from BlessOut's card opening: phases, geometry, stylesheet and iOS viewport handling. New front matter, each checked with refusals in words: `from`, `occasion`, `envelope` (a paper or `brand`), `inner`, `background`, `cinemagraph`, `font`, `audio`, and on a voice eCard `to` (required), `cover` (the wrap, right half is the front), `timings` (inline or an address) and `mark: true | false`. Added: a reduced-motion fade, opening from the keyboard, a wax seal with the pack's mark, the gold-foil frame, and the papers shipped as data so a host mounts nothing. The open card keeps card proportions: each page is laid out at 480x640 (3:4, the spread 3:2) and the whole card is scaled as one unit to fit the visible screen in every orientation. A letter's greeting and sign-off keep their own lines ("With love," then "Sam"), by the same rule as markdown letters (`letterLineBreaksIn` in `letter-breaks.ts`). New exports: `VoiceEcard`, `VOICE_ECARD_CSS`, `LISTENED`, `NOTE_AT` (`./reader`); `parseVoiceEcard` and the geometry and read-along rules (`./artifacts`).

**The voice reply sheet.** A voice eCard has no comment layer; "Reply with your voice" is the one way to answer. It opens a sheet over the card, in real screen pixels: a record button that never moves with a live level meter under it, the take's waveform with play and pause (played through Web Audio), "Send to <owner>" and "Record again", then "Sent to <owner>". A silent or undecodable take says "We didn't catch any sound" and cannot be sent. Send uploads the memo as a comment's recording and appends it to the comments slot, so the reader summary and `goal: respond` count it. `useVoiceRecording` (the mic button's recording as a hook) takes `transcribe: false`, which the reply uses: on iPhone Safari live speech recognition competes with MediaRecorder for the microphone. New exports: `VoiceReply`, `checkTake`, `useVoiceRecording`.

**The recorder, `/record/<batch>`.** An owner-only page where the hub's owner records a voice eCard for each person in a batch: photo, name and note, one tap to record, one tap to save and move on, redo any take, resume at the first person with no take. Each take uploads to private storage (`record-<batch>`) and is mixed in the browser over the batch's music bed with BlessOut's recipe (`mix.ts`, `record-mix.ts`) before the page moves on. A JSON API (`POST /api/record`, `GET /api/record/<batch>`, `GET`/`PATCH /api/record/<batch>/<slug>`, `/take`) takes the publish key or the owner signed in. New: `createRecordStore`, `memoryRecordStore`, `firstWaiting`, `Recorder`, `mixTake` and the mix maths. The host's transcriber answers text only, so word timings are written by the operator's computer (`PATCH { timings }`). Hosts add `record:` to the routes config and five route files (the hub template has them).

**`goal: listen` and the `listened` rung.** A play that reaches the last word posts `{ event: "listened", beat, media }` to `POST /seen`; the session keeps it (`ViewDoc.listened`), and `summarizeViews` gains `listened` and a `listened` rung between `returned` and `acted`, under the before-send rule. `goal: listen` (a voice eCard with `audio:`) succeeds on it. `OUTCOMES` now has six rungs.

- DETECTOR: a host that wants the recorder (it needs `record:` and the five route files); a host that draws `OUTCOMES` as a fixed five columns, or a `Record<Outcome, ...>` of its own (it no longer typechecks until it has `listened`).
- REMEDY: bump; add a `listened` column or label. A voice eCard needs nothing else from a host.
- TESTS: `src/artifacts/mix.test.ts`, `src/artifacts/record-store.test.ts`, `src/routes/record.test.tsx`, `src/reader/recorder.test.tsx`, `src/reader/voice-reply.test.tsx`, `src/reader/voice-ecard-sheet.test.tsx`, `src/reader/voice-recorder.test.tsx`, `test/hub-template.test.mjs`, `src/artifacts/voice-ecard.test.ts`, `src/reader/voice-ecard.test.tsx`, `src/routes/voice-ecard-page.test.tsx`, `src/artifacts/listen-outcome.test.ts`, `src/routes/listened.test.tsx`, `src/reader/quiet-view.test.tsx`, `src/artifacts/outcomes.test.ts`, `src/analytics/index.test.ts`, `src/routes/broadcast.test.tsx`.

## 0.73.0 (2026-11-23)

**Hub sign-in: a Microsoft work email whose domain the tenant verified opens with no emailed link.** Firebase leaves every Microsoft email unverified, so a Microsoft 365 reader always had to tap the hub's verification email once. Microsoft's own ID token carries the optional claim `xms_edov`, true when the email belongs to the user's tenant and the tenant administrator verified its domain. After a Microsoft popup the sign-in page now posts Microsoft's ID token (`OAuthProvider.credentialFromResult(result).idToken`), with the Firebase ID token as Bearer, to the new hub route `POST /api/artifact-trust-microsoft`. The route checks the token's RS256 signature against Microsoft's key set (`https://login.microsoftonline.com/common/discovery/v2.0/keys`, cached an hour, refetched at most once in five minutes for an unknown key; node crypto, no new dependency), `aud` equal to the hub's Microsoft client id, `iss` equal to `https://login.microsoftonline.com/<tid>/v2.0` for the token's own `tid`, `exp` and `nbf` with five minutes of skew, `email` present, and `xms_edov` true (boolean `true`, `"1"` or `"true"`, nothing else). The Firebase user must have signed in with `microsoft.com` and carry the same email, in any case. Only then does it call `updateUser(uid, { emailVerified: true })`; the page reloads the account, refreshes its token and opens the page. Any refusal answers 401/403 with a reason code, changes nothing, and the page sends Firebase's verification email as before; that email now waits for the trust answer, so a trusted reader is never sent a link. The route answers 404 on a hub with no Microsoft client id. HUB_TENANT takes `microsoft: { clientId }` for it.

**Hub sign-in: "Email me a sign-in link", a door for any email address.** With `"email"` in HUB_TENANT `signIn`, the sign-in page shows an email field and the button "Email me a sign-in link". It calls Firebase `sendSignInLinkToEmail` with `handleCodeInApp: true` and a continue URL back to the same sign-in page with the page asked for (`emailLinkContinueUrl`), and keeps the address in `localStorage`. On return the page finishes the link with `signInWithEmailLink` before it watches the account; opened on another device, it asks for the address first. Email link users are verified, so the normal pass opens the page, and a pass counts them as `email` (`sign_in_provider: password`). The private page's door says "Sign in with the email address it was shared with." when the door is on. New words are in `SIGN_IN_WORDS` and name no provider. New exports: `isPopupProvider`, `shouldTryMicrosoftTrust`, `emailLinkContinueUrl`, `looksLikeEmail`, `EMAIL_LINK_STORAGE_KEY`; `SignInProviderId` gains `email`. The Google and Microsoft buttons and the verification link fallback are unchanged.

DETECTOR: a hub with Microsoft sign-in whose Microsoft 365 readers are asked to tap a verification email; a page shared with an address that has no Google or Microsoft account.
REMEDY: redeploy the hub with this version. For the Microsoft trust, add `email` and `xms_edov` as ID token optional claims on the hub's Microsoft app registration and set HUB_TENANT `microsoft.clientId`. For the email door, turn on Email link (passwordless) sign-in in the Firebase project and add `"email"` to HUB_TENANT `signIn`. Both are Supersuit's hub setup.
Tests: `test/microsoft-trust.test.ts` (claims, signature, key cache, every route refusal), `test/hub-env-parse.test.ts`, `src/artifacts/sign-in.test.ts`, `test/door-note.test.ts`, `test/hub-sign-in-trust-and-email.test.mjs`.

## 0.72.0 (2026-11-23)

**Hub sign-in: no dead end after a reader verifies their email, and the door names the hub's own providers.** A Microsoft 365 reader on a hub with Microsoft sign-in gets the hub's verification email, taps it, and comes back. The page sent the cached ID token, which still said `email_verified: false`, so the pass route answered 403 and the page showed "That account has no verified email. Sign in with one that does." with no way forward (a client's hub, 2026-11-23). The pass request now always sends `getIdToken(true)`, and a refused pass shows `SIGN_IN_WORDS.verifyThenContinue(email)` with a Continue button that reloads the account and asks again. An account that signs in with no email at all gets `SIGN_IN_WORDS.noEmail` instead of the "no verified email" line. The private page's door line comes from `signInNoteFor(providers)` in the hub template, so a hub with Microsoft on says "the Google or Microsoft account it was shared with" instead of naming Google alone.

DETECTOR: a hub deployed with `signIn: ["google", "microsoft"]`; a reader who verified their email still sees "That account has no verified email", or the door says "the Google account it was shared with".
REMEDY: redeploy the hub (`hub.mjs update --project <id>`), which installs this version.
Tests: `test/hub-sign-in-fresh-token.test.mjs`, `test/door-note.test.ts`, `src/artifacts/sign-in.test.ts`. Also carries a test that a page file's signed upload signs no size range (6a31b32, no code change).

## 0.71.0 (2026-11-18)

**`ensurePrivateBucketCors`: one call gives a private bucket the browser rule its hub needs.** `ensurePrivateBucketCors(bucket, hosts, { dryRun })`, exported from `@supersuit/artifacts/artifacts`, reads the bucket's CORS rules. It writes them only when no rule covers every hub address with GET, HEAD and PUT and the upload headers. A rule that names a hub address is widened in place, every other rule is kept, and a second run changes nothing. It refuses an empty address list. `privateBucketCorsRule`, `mergePrivateCors`, `ruleCovers` and `hubOriginsOf` are exported beside it. `scripts/ensure-private-bucket-cors.mjs` runs it by hand. Without this rule a reader's browser refuses a private file, so a spreadsheet page shows only its fallback line and a voice memo does not upload (supersuit-dev#2519).

**A note on a comments-off page says what it is.** The box reads "Private note, only you" when the reader cannot share. On a page that takes comments, a private note's thread offers "Share as a comment". The note is removed only after the comment is saved (supersuit-artifacts#18).

- DETECTOR: a shared host's `ensure-private-bucket-cors.mjs` printing that the installed package has no `ensurePrivateBucketCors`; a private bucket with no CORS rule naming its hub addresses; a spreadsheet page showing only its fallback line.
- REMEDY: bump. `^0.70.0` does not take 0.71.0, so run `npm run update-artifacts -- 0.71.0` in each consuming host. The shared host then sets the rule on its private bucket after the deploy. A hub on its own cloud already gets the rule from Supersuit's hub setup.
- TESTS: `src/artifacts/bucket-cors.test.ts` (the rule, a covered bucket left alone, a rule widened in place, the dry run, the empty list); `src/reader/comment-layer.test.tsx`; `test/hub-template.test.mjs`.

## 0.70.0 (2026-11-14)

**`links: tracked`: personal reader links that count opens, on a page anyone can open.** A reader who arrives through a link made for them is counted as that reader, as on a per-reader page (note, beacon, `GET /views`); the plain address, a revoked or forged link, an admin and a past version get the ordinary open page. `POST /recipients` mints links for a tracked page. **`links:` can now be set back:** a republish with `links: tracked` or `links: open` replaces a stored `per-reader` (leaving the line out still changes nothing). Before, `links` accepted only `per-reader` and was one-way, so a page switched to per-reader after its plain link went out turned that link into a door for good (2026-11-14, a release page emailed to seven people). A page keeping private media is refused (409) rather than opened with media nobody could play; a broadcast or file page saying `tracked` or `open` is refused in words. `GET /api/artifacts/<id>` answers `share.links: 'tracked'`, and the owner view offers reader links on a tracked page.

- DETECTOR: a publish answering `400 links must be per-reader` to `links: open` or `links: tracked`; a per-reader page whose plain address was already sent.
- REMEDY: bump; republish the page with `links: tracked` (keeps the links already minted and their counts) or `links: open`.
- TESTS: `src/routes/tracked-links.test.tsx` (front matter, the open address, a reader's link counted, a revoked link open and uncounted, minting, setting a per-reader page back, the private-media refusal); `src/artifacts/store.test.ts` (tracked replaces per-reader, open clears it).

## 0.69.0 (2026-11-13)

**The karaoke rules are their own entry.** The new `@supersuit/artifacts/karaoke` entry exports `litWordIndex`, `begunCount` and `litDeclarations`, and loads no React and no other package, so another surface that lights words imports them instead of copying them. Before, they were reachable only through `./reader`, which loads React, and `litDeclarations` was not exported at all. The voice note's word CSS (a word, the lit word, the words still to come) is now `wordStateCss(scope, accent)` in the same entry, with the class names `WORD_CLASS`, `LIT_CLASS` and `AHEAD_CLASS`; the voice note draws its words with it, so there is one copy. The CSS it emits is unchanged.

- DETECTOR: a host or app that copied `litWordIndex`, `begunCount`, the lit-word highlight or the `.vn-word` rules out of this package.
- REMEDY: import them from `@supersuit/artifacts/karaoke` and delete the copy. Nothing changes for a host that does not.
- TESTS: `src/karaoke.test.ts` (the entry's exports, no package import under it, the exact CSS, the voice note uses it, the exports map); `src/widgets/voice-note.test.tsx`; `scripts/check-packed.mjs` loads the built entry under plain Node.

## 0.68.0 (2026-11-11)

**The feedback page: a page can ask its readers questions.** The front matter takes `asks:` (up to 12 questions, each with up to 8 options; see the README). Each ```askcard slot in the body draws one question as a card: the options with their reasons, the recommended one marked, and "<Reader> says something else". After a tap the card marks the reader's answer. A "Your answers" panel lists every question, with a Change link or a Make it link, and says answers reach the owner within a few minutes. A reader's answer is a record in the new `asks` state slot (private to the owner; a POST that works answers 200). A typed name stands only through a group link; a named link or a signed-in reader is known already, so a name they send is dropped. The hub never parses an ask block: the owner's computer sends the questions as data. Answers are refused in words when the question changed since the page opened, when the option is not one of the options, or after the reader's feedback window closes.

**`ChoiceCard` is one drawing for a call card and an ask card.** The new `@supersuit/artifacts/choice-card` entry exports `ChoiceCard`, `CHOICE_TYPE_WORDS` and `HUB_CHOICE_LOOK`, and needs React only.

**`next` and `firebase-admin` are now optional peers.** A host that imports only `./choice-card` or the pure helpers installs neither.

**A note at a moment.** A comment can be pinned to a second in a recording: the new `time` anchor is `{kind: "time", block, at}`, with `at` a whole second from 0 to 21600 (six hours). A voice note or video shows "Note at 0:14" where the page takes comments, and a note pinned to a moment shows "At 0:14", which moves the recording to that second. The comments feed carries `moment`. New exports: `TimeAnchor`, `MAX_TIME_S`, `momentLabel`.

- DETECTOR: a page whose front matter has `asks:` or a ```askcard slot; a host that wants `ChoiceCard` without Next; a comment with a `time` anchor.
- REMEDY: none for a host; it ships in the routes and the reader. A host on 0.66.0 refuses `asks:` as an unknown key.
- TESTS: `src/artifacts/asks.test.ts`, `src/routes/asks.test.tsx`, `src/widgets/ask-card.test.tsx`, `src/reader/choice-card.test.tsx`, `src/reader/feedback-window.test.tsx`, `src/artifacts/anchor.test.ts`, `src/artifacts/comments.test.ts`, `src/reader/moment.test.tsx`, `src/routes/comments-feed.test.tsx`.

**Microsoft sign-in, beside Google.** The hub's sign-in page reads a list of providers (`SIGN_IN_PROVIDERS`, `providersFor`) and draws one button for each provider the hub turned on; its words name none of them. A Microsoft email is not verified unless Microsoft issued the domain, so an account with an unverified email gets Firebase's verification email, sent once for each account on that browser and flagged as sent only after it sends. The reader taps the link, comes back and taps Continue. An account that exists with another provider sees "Continue with Google" (or Microsoft), and the second credential links only when both emails are the same. A pass counts one sign-in by provider, for fresh sign-ins only (`auth_time` within 5 minutes), under `tenants/<id>/signInCounts/<YYYY-MM>`; a reader already signed in is not counted again, and a failed count never blocks the pass. `auth/unauthorized-domain` is the hub's own setup fault, so it gets the plain failure words and not a company message. New exports: `SIGN_IN_PROVIDERS`, `providersFor`, `signInOutcome`, `providerOf`, `shouldLink`, `shouldSendVerification`, `isFreshSignIn`.

- DETECTOR: a hub whose sign-in page offers a second provider, or whose readers sign in with an unverified email.
- REMEDY: none for a host that stays on Google; the template hub ships the page and the pass route. Turning Microsoft on is Supersuit's `hub.mjs apply ... --sign-in microsoft`.
- TESTS: `src/artifacts/sign-in.test.ts`, `test/local-sign-in.test.ts`.

**A spreadsheet file page shows its first sheet.** A `template: file` page for an `.xlsx`, `.xls`, `.csv` or `.ods` file draws the first sheet as a read-only table in the reader's browser, with SheetJS CE 0.20.3 (Apache-2.0), vendored in `vendor/sheetjs` with its `LICENSE` and SHA-256 hashes. It shows the first 500 rows by 50 columns. The browser does not fetch a file over 10 MB; the line and Download stay. The server never loads SheetJS and never reads the file: the reader's browser fetches the private signed URL, so the private bucket's CORS rule must allow `GET` and `HEAD` as well as `PUT` (see the README). Supersuit's hub setup sets it.

- DETECTOR: a hub that serves a spreadsheet file page; the table does not draw and Download still works when the private bucket has no CORS rule for the hub's origin.
- REMEDY: set the one CORS rule on the private bucket (README, "private bucket" CORS rule); a spreadsheet page needs `GET` and `HEAD` in it as well as `PUT`. Supersuit's hub setup sets it. Nothing else for a host.
- TESTS: `src/artifacts/sheet-view.test.tsx`, `src/routes/file-page.test.tsx`.

## 0.67.1 (2026-11-11)

**A republish without `cover:` clears the old cover.** `saveArtifact` cleared a dropped subtitle, `to`, theme and pack on update, but not a dropped cover, so a page republished without its `cover:` line kept the old image under the title and as `og:image`. The cover is now content like the subtitle: when the file carries none, the record loses it, the body draws no image under the title, and the link preview falls back to the share card (`/<id>/share.png`). Fixes #14.

- DETECTOR: a page whose file no longer has a `cover:` line still shows the old cover under its title, or its `og:image` is not `/<id>/share.png` on a hub whose pack draws a share card.
- REMEDY: upgrade the host to 0.67.1, then republish the page once; the republish clears the stored cover.
- TESTS: `src/artifacts/store.test.ts` (a republish without `cover:` clears it; one that keeps it keeps it); full suite 1431 passed.

## 0.67.0 (2026-11-11)

**Any file is an artifact.** `template: file` is a page that is one file, kept in the private store and served only through per-reader links. A PDF, an image, a video or a sound shows in the browser's own viewer; every other type, HTML and SVG included, is a download signed with `Content-Disposition: attachment`. `UPLOAD` and `PUT_ASSET` take any type for a file page's body (`?private=1&file=1`); every markdown page's assets keep the nine types. `LIST ?kind=file` lines carry the file's workspace path (`source`) and the `file` record.

**A name like `x.constructor` no longer passes the page-asset gate.** `contentTypeFor` and `fileTypeFor` now look the extension up as an own property, so an inherited key is not a type.

- DETECTOR: a host that serves `template: file` pages, or a page asset whose name ends in an inherited object key such as `.constructor`.
- REMEDY: none for a host; it ships in the routes and the reader.
- TESTS: `src/routes/file-upload.test.tsx`, `src/routes/file-page.test.tsx`, `src/artifacts/file-page.test.ts`, `src/artifacts/assets.test.ts`.


**A flaky speed test is steady.** The twenty-minute transcript test timed each clock tick against 100 ms, which a busy machine failed. It now allows 500 ms (the old redraw took 926 to 2,066 ms, the fix 4 ms), checks that the 3,000 word nodes are the same ones, and gives the heavy render 60 s. TESTS: `src/widgets/voice-note.test.tsx`.

## 0.66.0 (2026-11-11)

**A recording is a voice note with a video.** An mp4 directly above a ```transcript fence is a note too, of kind `video`; the widget draws the video above its words, with the same seek line, lit word and tap-a-time-to-jump as an audio note, and its own controls (never the browser's). Starting one pauses any other audio or video on the page. For a long recording the words are drawn once, not on every clock tick (3,000 words: 926 ms a tick before, 4 ms after), and a word with no spaces wraps on a phone. New exports: `isVideoSrc`, `NoteKind`.

- DETECTOR: a page whose body has `![...](x.mp4)` followed by a transcript fence (Supersuit's screen recorder writes these).
- REMEDY: none for a host; it ships in the reader. A host on 0.65.0 refuses the fence under an mp4, and the recorder falls back to plain words.
- TESTS: `src/artifacts/voice-note.test.ts`, `src/widgets/voice-note.test.tsx`, `src/artifacts/render.test.tsx`.

**The transcript tool stops inventing words.** `transcript-fence` drops a segment Whisper made up (a failed decode over silence or noise, or words squeezed faster than speech that Whisper is unsure of), never carries words across Whisper's 30-second windows, prints each dropped line to stderr with its time, and exits 4 when it heard no words. It finds Whisper on Windows without `sh`, and it can be imported without running (fixes #13).

- DETECTOR: a quiet recording whose transcript has a line nobody said, or words packed into a fraction of a second; or "no local transcriber" on Windows with Whisper installed.
- REMEDY: re-run `transcript-fence` on the recording.
- TESTS: `src/cli/transcript-fence.test.ts`, `src/artifacts/voice-note.test.ts`; full suite 1398 passed.

## 0.65.0 (2026-11-09)

**Needs you leaves out a handled comment.** A reader's comment no longer needs the owner once its thread is resolved, or once the publisher replied in its thread after it; a reader writing again brings it back. Comments carry `handled` on `Send`. DETECTOR: the operator, reviewing the phone dashboard. REMEDY: `handledBy` in `src/analytics/index.ts`. TESTS: `src/analytics/index.test.ts`.

**The owner tile is short on a phone: one list at a time.** The operator, 2026-11-09, on the live hub dashboard: "It's like a giant scroll. That feels unscalable." Below Tailwind's `lg` the tabs are Needs you (the default: sends waiting past `quietDays` and readers' comments from the last 30 days), Activity, Pages (with a title search, `pq`) and Outcomes, chosen by `tab=needs|activity|pages` and `view=outcomes`, and only the chosen list shows; Pages no longer sits under the feed. Every phone list shows 10 rows and a Show more (`n`) that adds 10. The opened and waiting counts are links (Outcomes and Needs you). From `lg` up the columns, the 30-row pages and Load more are as before. `tab=waiting` (the old Waiting on tab) now opens Needs you. New exports: `needsYou`, `NeedsItem`, `PHONE_PAGE_SIZE` (`./analytics`). Measured with invented sample data at 390x844: Needs you 1.75 screens, Activity 1.73, Pages 1.45, Outcomes 2.18.

- DETECTOR: an owner opening the hub home or the continent app's Artifacts tile on a phone.
- REMEDY: none for a host; it ships in `ArtifactsTile`. A host's Tailwind must keep scanning `lib/owner` (it now uses `max-lg:hidden`, Tailwind 3.2 or later).
- TESTS: `src/owner/index.test.tsx` (one list per phone tab, Needs you default and empty state, 10 rows then Show more, counts are links, desktop columns unchanged), `src/routes/hub-home.test.tsx` (Pages tab and title search).

## 0.64.1 (2026-11-09)

0.64.0 was tagged and never published: its publish run refused two tests. The Owner view inputs now name `NO_ZOOM_FONT` where `no-zoom.test.ts` reads it (they already used it through a shared style), and `settings.test.tsx` expects the menu with Owner view. TESTS: `src/reader/no-zoom.test.ts`, `src/routes/settings.test.tsx`; full suite 1365 passed.

## 0.64.0 (2026-11-09, never published)

**One row of view tabs on the owner tile.** On a phone the tile drew two rows that both began with Activity; it now draws Activity, Waiting on (phone only) and Outcomes in one row. DETECTOR: an operator reviewing the hub dashboard. REMEDY: one nav in `src/owner/index.tsx`. TESTS: `src/owner/index.test.tsx`.

**A hub's home is its owner's dashboard, and every page has an Owner view.** New `HubHome({ searchParams })` in the
route table: for the owner or an admin signed in, the Artifacts tile over the whole hub with every page listed under it
(`ArtifactsTile`'s new `pages` prop); `null` for everyone else, so a host's plain front page stays as it is. The page
menu gains "Owner view" (owner and admins only), a panel with that page's readers, opens, came back, comments and
versions, and buttons that call the same endpoints the publisher's commands call: new reader link, copy, shut, when
links close, Share settings, unpublish and delete (each of the last two after a confirm). New exports:
`themeFromPageVars`, `ReaderCard`, `HubPage` (`./owner`), `sendOfSummary` (`./analytics`). The recipients listing adds
`addedAt`. The tile's two translucent fills are now `color-mix` instead of a hex alpha suffix, the same colour, so a
theme may be CSS variables.

- DETECTOR: a host whose `app/page.tsx` does not call `HubHome`.
- REMEDY: in `app/page.tsx`, `const owner = await routes.HubHome({ searchParams }); if (owner) return owner` before the
  plain page (the hub template does). The Owner view needs nothing from a host.
- TESTS: `src/routes/hub-home.test.tsx`, `src/routes/owner-view.test.tsx`, `src/reader/owner-panel.test.tsx` (each button
  against the CLI verb it mirrors), `src/routes/page-menu.test.tsx` (the admin's items), `test/hub-template.test.mjs`.

**The owner's panel can call the owner endpoints signed in, and a hub has one activity feed.** The
endpoints the owner panel uses now take the owner or an admin signed in (the reader grant), as LIST
already did, besides the publish key: `GET /views`, `GET|POST /recipients`, `GET|POST /versions`,
`POST ?unpublish=1`, `DELETE /api/artifacts/<id>`, `GET /reads` and `GET /responses`. Nobody signed
in is 401; a signed-in reader who is not the owner is 403. A change made with the grant must come
from this host's own pages (Origin, Sec-Fetch-Site) and a body must be JSON, the guard `/settings`
and `/resolve` use, so a cross-site form can never delete or unpublish a page. New `GET
/api/activity?since=<ISO>` (key or owner): every page's opens, button clicks and comments since a
time, newest first, in one call, built on `summarizeViews` (never the owner's own link, never a
render before the send); at most 500 events, `limit` and `cursor` page the rest. LIST adds
`readerLinks` (live reader links, never the owner's) on every page. The page view counter no longer
counts the owner or an admin signed in, nor a link-preview bot (`isUnfurlAgent`).

- DETECTOR: a host with no `app/api/activity/route.ts`; a dashboard that calls `/views` once per page.
- REMEDY: add `app/api/activity/route.ts` exporting `GET` as `routes.ACTIVITY` (the hub template
  now ships it). The other endpoints need nothing from a host.
- TESTS: `src/routes/owner-api.test.tsx` (401/200/403 and the cross-site refusal on each endpoint,
  the activity feed and its cursor, `readerLinks`, the view counter), `test/hub-template.test.mjs`.

**The owner's view of a hub is in the package: `./analytics` (the rules) and `./owner` (`ArtifactsTile`, the screen).**
They were a continent app's Artifacts tile, written in that app; they move here unchanged so the tile and a hub's own
owner view (next) draw from one copy. Nothing about an existing route or page changes.

- DETECTOR: an app that keeps its own copy of the tile's rules or screen (a local `artifact-analytics.ts`).
- REMEDY: import `@supersuit/artifacts/analytics` and `@supersuit/artifacts/owner` instead, and add
  `@source "../../node_modules/@supersuit/artifacts/lib/owner";` to the global CSS so Tailwind keeps the screen's classes.
- TESTS: `src/analytics/index.test.ts` (the rules, moved with them), `src/owner/index.test.tsx` (the home, the
  outcome board's draft links, one page, one person, `basePath`, the theme, and `notFound`).

**A recording that will not upload never holds back the typed comment, and the comment card's
recorder is a small microphone.** On an iPhone, a reader typed a comment, recorded a voice note,
and the card answered "The recording did not upload. Try again, or discard it and save the text."
and saved nothing. The routes had answered 201; the browser's direct `PUT` to the private bucket
failed because that bucket had no CORS rule (0.38.0 moved memos there and its REMEDY never said the
private bucket now needs the `PUT` rule the public one had).

- The words save on their own. A recording that did not upload is kept on the reader's device as a
  note only they see, on the same passage, and a line says so. A signed-in reader's device notes go
  up to their account on the next load, so that is also the retry. A recording with no words is
  kept the same way. Only when the browser will not keep it either does the card refuse, saying so.
- The "Record" button is a 44 px microphone icon (the Helm recorder's own glyph), labelled "Record
  a voice note"; while recording it is a stop square labelled "Stop recording, m:ss", with the
  clock beside it.
- DETECTOR: a CORS preflight to the private bucket from your origin
  (`curl -si -X OPTIONS -H 'Origin: https://<host>' -H 'Access-Control-Request-Method: PUT' -H 'Access-Control-Request-Headers: content-type,cache-control,x-goog-content-length-range' https://storage.googleapis.com/<private bucket>/x`)
  answers with no `access-control-allow-origin` header.
- REMEDY: give the private bucket the same CORS rule as the public one: `PUT` (and `GET`, `HEAD`)
  from every artifacts origin the host serves, response headers `Content-Type`, `cache-control`,
  `x-goog-content-length-range`. Then update to this version so a future failure keeps the words.
- TESTS: `src/reader/voice-recorder.test.tsx` (an iPhone mp4 memo through the real upload chain
  whose `PUT` rejects with Safari's "Load failed": the typed comment posts without audio, the card
  closes, the recording is a device note; a words-less recording is kept on the device; the mic is
  an icon with its labels and stop square).

## 0.63.0 (2026-11-08)

**Ask for access.** A signed-in visitor turned away at a private page's door (a `links: per-reader`
page without their link, or an `access:` page that was not shared with their account) can now ask
the publisher for it, with an optional note of up to 500 characters (`ASK_NOTE_MAX`).

- New route `POST /api/reader/ask` (`ASK`), a plain form post from the door. It records an `asked`
  flag (the note as `detail`) and sends an `asked` reader event (`note` on `ReaderEvent`), once per
  visitor per page. The owner, an admin, anyone the page already opens to, and a page that is not
  private record nothing. It always lands back on the page.
- After asking, the door says the request was passed on instead of showing the form again.
- `READ_ALERT_KINDS` gains `asked` (`readAlertsDue({ askedAttempt: true })`, once per reader per page).
- `summarize()` returns `asked`: who asked, their latest note and when. `FLAG_KINDS` gains `asked`.
- The form shows only on a host with a reader store (`readers`), since a request needs somewhere to go.
- DETECTOR: a signed-in visitor at a private page's door has no way to ask for it.
- REMEDY: update, and mount `app/api/reader/ask/route.ts` (`POST` = `ASK`), as the hub template
  now does. A host whose read-alert text switches on the alert kind adds a line for `asked`.
- TESTS: `src/routes/ask-access.test.tsx` (the form on both doors, none signed out or without a
  reader store, the asked state, the route's recording, note cap and refusals, the alert and the
  summary), `src/artifacts/read-alerts.test.ts`, `test/hub-template.test.mjs` (the route ships).

## 0.62.0 (2026-11-08)

**The no-link door on a per-reader page says what it is and what to do.** A visitor opening a
`links: per-reader` page without their link met one line, "This page opens from the link it was sent
with.", which read as an error and offered nothing to a signed-in reader who was not sent it.

- The door now says the page was shared with specific people, that each has their own link, and to
  open it from the message it came in or ask the sender for theirs (`NO_LINK` is now the headline,
  "This page was shared with specific people.").
- Signed out (with `signInOrigin`): "Think you should have access? Sign in." as a button.
- Signed in but not sent it: names the account, offers "Use a different account" (the same switch a
  gated page uses), and records the attempt as a `refused` flag with a `refused` reader event, like a
  gated page's refusal, so the publisher's read alerts can see it. The door says "This attempt was
  recorded" only when the record was written. An unfurl fetcher records nothing.
- A revoked or expired link adds "ask the person who sent it for a new link."
- Nothing of the page (title, summary, body) is shown before the gate, as before.
- DETECTOR: a per-reader page's bare address shows only "This page opens from the link it was sent with."
- REMEDY: update. Nothing to configure. A host that matched the old `NO_LINK` text should read the constant.
- TESTS: `src/routes/per-reader.test.tsx` (the door's words, the signed-in account and switch link,
  the refusal recorded and claimed only when a reader store wrote it, the revoked-link line).

## 0.61.0 (2026-11-08)

**Send outcomes: one success indicator for any send** (issue #12, item 1, and outcomes). A page declares a `goal` (`read` by default, `respond`, `ack`, or `{ click: <cta id> }`); a link titled `cta:<id>` is a CTA whose press the page records through `POST /seen` (`event: click`, under the beat, refused for an id the page does not carry); and every reader's line in `GET /views` and `summarizeViews` gains `lastOpenAt`, `sessions`, `opens`, `clicks`, `goal`, `outcome` (`not-opened`, `opened`, `read`, `returned`, `acted`), `succeeded` and `daysSinceSent`, all under the before-send rule. Thresholds are exported (`OUTCOME_READ_SECONDS` 30, `OUTCOME_RETURN_GAP_MS` one hour) and a host overrides them with `outcomeThresholds` on the routes, `summarizeViews`'s fourth argument, or `?readSeconds=` on `/views`. `ack` is new: the only acknowledgement before was the confidential page's agreement, keyed to a signed-in email, which a per-reader page cannot carry, so `ack` is a press of the CTA named `ack`. `GET /api/artifacts/<id>` answers `goal`. Existing fields are unchanged; a page with no goal reads as `read`; a view stored before clicks reads as none.

- DETECTOR: `GET /views` rows carry no `outcome`; `goal:` in front matter is refused as an unknown key.
- REMEDY: update. Nothing to configure. Add `goal:` to a page, and `"cta:<id>"` titles to the links that are its CTAs.
- TESTS: `src/artifacts/outcomes.test.ts` (goal parsing and refusals, thresholds, clicks stored, a render before the send never counted, a second session on a known device counted as returned, each goal reaching and missing success, host thresholds), `src/routes/outcomes.test.tsx` (the click signal and its refusals, `/views` fields and thresholds by config and query, `GET` goal, the CTA link markup), `store.test.ts` (goal persisted and cleared), `quiet-view.test.tsx` (the page sends clicks, waiting for the beat), `index.test.ts` (exports). `seen.test.tsx`'s unknown-event case now uses `hover`, since `click` is known.

## 0.60.1 (2026-11-06)

**The golden default page carries the viewer's image mark.** The 0.60.0 tag never reached npm: its publish run failed on `unchanged-default.test.tsx`, because every image now carries `data-artifact-image`. That attribute is the only difference in the regenerated golden. 0.60.1 is the first published version with the full screen viewer below.

- DETECTOR: `npm view @supersuit/artifacts@0.60.0` finds nothing.
- REMEDY: use 0.60.1.
- TESTS: `unchanged-default.test.tsx`; the full suite ran before the tag.

## 0.60.0 (2026-11-06, tagged, never published)

**Every image and video on a page opens full screen, with pinch to zoom and arrows through the page.** A new client component, `MediaViewer` (`src/reader/media-viewer.tsx`), mounted by `ArtifactMarkdown` and exported from `./reader`; the zoom arithmetic is pure, in `media-zoom.ts`. No new dependency. Body images and covers carry `data-artifact-image`; a pack's images are found through `data-artifact-figure`. The viewer is a portal on `<body>`, so the comment layer's gestures never see it, and it styles itself inline, so it needs nothing from a host's Tailwind build. iOS Safari needed `touch-action: none` and cancelled `touchmove` and `gesture*` events together. Margin taps close with a mouse only, because a near miss on an arrow closed the viewer on an iPhone.

- DETECTOR: tap an image on a page. Nothing happens on an old version.
- REMEDY: update. Nothing to configure. A host that draws its own `<img>` around the shell adds `data-artifact-image` to include it.
- TESTS: `media-viewer.test.tsx`, `media-zoom.test.ts`, `render.test.tsx`; `check-packed` asserts the marks reach a served page. Verified by hand in iOS 26.2 Safari in the Simulator with real touches (a two-finger pinch reached 3.3x with `visualViewport.scale` at 1.00; pan, swipe, double tap, arrows, both video kinds) and in desktop Chrome by keyboard. WebDriver touch actions proved unreliable there, even on a plain button; drive the Simulator window with mouse events and a held Option key instead.

## 0.59.0 (2026-11-02)

**The deployable hub host ships in the package** (supersuit-dev#1630). `template/hub/` is a complete
Next.js app for one operator's own artifact hub on Firebase App Hosting: every shell route as a
one-line file, Google sign-in on the hub's own domain (the same-origin `/__/auth` rewrite and
`/api/artifact-pass`), `/brand.json`, `/api/health` with the tile app door's version, the door
itself at `/frapp`, the 410 proxy for shut per-reader links, `apphosting.yaml` with every setting the
hub setup writes, and the comments feed's Firestore index. It is configured only by `HUB_TENANT`
and the variables in its README, so it needs nothing from any private repository. Until now the
only deployable host was private, and an operator's hub setup stopped at its first step with no
source they could reach (supersuit-dev#1606). `npm version` pins the template to the package's own
version (`scripts/sync-template-version.mjs`).

- DETECTOR: `ls node_modules/@supersuit/artifacts/template/hub` is empty or missing.
- REMEDY: update. Supersuit's hub setup uses this host when `--hub-source` is not given.
- Tests: `test/hub-template.test.mjs`; `npm run test:template` (`scripts/check-template.mjs`)
  installs the template from the packed tarball outside the repo and runs `next build`, and the
  publish workflow runs it before publishing.

## 0.58.2 (2026-11-02)

**A letter's greeting and sign-off keep their own lines.** Markdown joins a soft line break with a
space, so a letter ending "Your friend in Christ," then the name on a plain newline drew as one
line. `remarkLetterBreaks` (in `ArtifactMarkdown`'s plugin list) turns a paragraph that opens on a
short line (40 characters or fewer) ending in a comma into real breaks after each short line in it.
Hard-wrapped prose still joins.

- DETECTOR: a page whose sign-off reads "Love, Sam" on one line.
- REMEDY: update; nothing to change in the page.
- Tests: `src/artifacts/letter-breaks.test.tsx`.

**A host that cannot sign in to its own database says so, instead of a bare 500.** When a host's
cloud credential is refused (a workload identity provider trusting another Vercel team's OIDC
issuer, or a revoked service account key), every Firestore call threw and every route answered an
empty 500. Publishers saw "500, no message", and the Supersuit comments client guessed "a missing
index" (2026-10-28, after a hub's Vercel project moved teams). Every route handler in
`createArtifactRoutes` now answers that one cause with `503 { error: "backend-auth", message }`. The
cause itself is logged on the server and kept out of the body. Any other error is unchanged.

- DETECTOR: the server log shows `invalid_grant`, `Getting metadata from plugin failed`,
  `UNAUTHENTICATED` or `Could not load the default credentials`; clients now get a typed 503.
- REMEDY: fix the host's credential. For Vercel workload identity, point the provider's issuer at
  `https://oidc.vercel.com/<team>` and its audience at `https://vercel.com/<team>`.
- Tests: `src/routes/backend-auth.test.tsx`.

## 0.58.1 (2026-10-27)

**The no-link door on a per-reader page offers sign-in.** A signed-in owner or hub admin already got
through a `links: per-reader` page without a link, but a signed-out one met "This page opens from the
link it was sent with." and nothing else, so a co-founder opening a company page's bare address had
no way in (2026-10-27).

- DETECTOR: open a per-reader page's bare address signed out; the door has no sign-in link.
- REMEDY: none for the host beyond taking this version. The door now carries "Sign in" (only with
  `signInOrigin` set, only to a visitor not signed in); a signed-in reader who is not owner or admin
  still sees the plain door, and nothing of the page is shown before the gate.
- Tests: `src/routes/per-reader.test.tsx` (sign-in offered when signed out, not offered when signed in).

## 0.58.0 (2026-10-27)

**A link's provenance can name its reader by an opaque person id.** Superlinks step 6: a funnel
suggestion ("Ada read the proposal to the end: move her to proposed?") has to know whose opens these
are. A label is a name and cannot be trusted as an identity; the sender's opaque person id can.

- `provenance.subject`: a person id, `p_` and 8 characters from the sender's records. Anything else
  (a name, a different shape) is refused 400 and nothing is added. Kept on the row and answered back
  like the rest of the provenance.
- DETECTOR: a sender that posts `provenance.subject` and reads it back missing is on 0.57.x or older.
- REMEDY: update the host.
- Tests: recipients-api.test.tsx (subject kept; a name and malformed ids refused).

## 0.57.2 (2026-10-26)

**0.57.1, published.** 0.57.1 was tagged but never reached npm: its publish run refused it, because
a second test (`src/routes/page-analytics-mount.test.tsx`) still expected the label as the PostHog
name. That test now asserts the identity carries no `name`. Everything in the 0.57.1 entry below
ships in this version.

## 0.57.1 (2026-10-26, never published: see 0.57.2)

**Page analytics no longer send a per-reader link's label to PostHog.** A per-reader page identified its
reader as `recipient:<rid>` with `name` set to the label the publisher gave the link, which is the
person's name, so every reader's name sat in the analytics provider. The operator's ruling for
superlinks (2026-10-26): analytics gets the link's id, never who it is for.

- The identity is `{ distinctId: 'recipient:<rid>' }`, no `name`. A signed-in reader on a gated page is
  unchanged.
- DETECTOR: a PostHog person whose distinct id starts `recipient:` carries a `name` property.
- REMEDY: update the host. Names already sent stay in PostHog until deleted there.
- Tests: src/reader/analytics-plan.test.ts (the per-reader identity is the id alone).

## 0.57.0 (2026-10-26)

**`GET /api/artifacts/<id>` says what a link to the page lets its reader do.** A sender approves a
message before any reader's link is minted, so the only way to tell the operator, on the send card,
whether the person can forward the page, must sign in to comment, or has a link that expires, is the
page's own settings. The response adds `share: { links, forward, comments, expires }`.

- `links`: `per-reader` or `open`. `forward`: the page's `forward:` line, `off` when unset.
  `comments`: the page's `comments:`, `off` when unset. `expires`: a per-reader page's expiry, or null.
- Never anything about a reader.
- DETECTOR: `GET /api/artifacts/<id>` with the publish key answers no `share` field.
- REMEDY: update the host.
- Tests: forward.test.tsx "GET /api/artifacts/<id> says what a link to the page lets its reader do".

## 0.56.0 (2026-10-26)

**A reader can pass a per-reader page on, and the link they make says who made it and from which
link.** Superlinks step 3. Before this, Share on a per-reader page copied the page's bare address,
which opens for nobody, so the only way to pass one on was the address bar, and every new reader
counted as the first.

- Front matter `forward: off | signed-in | open` (absent is off; needs `links: per-reader`; sticky).
- `POST /api/artifacts/<id>/forward`: mints a forward reader with `parent`, `forwardedBy` and
  `provenance`, and answers `{ link }`. 20 a day per reader per page. See Forward links.
- A revoked link shuts every forward made from it (`perReaderGate` walks the parent chain).
- Share on a per-reader page asks the route for a link (sending a signed-out reader to sign in on a
  `signed-in` page), and is absent where forwarding is off. The owner and admins keep the address.
- Acting through a group link on a page with `forward:` on, or through any forward link, needs
  sign-in; the note is filed under the link with the signed-in name. Personal links are unchanged.
- `GET /recipients` and `GET /views` carry `parent` and `forwardedBy` per reader.
- DETECTOR: a per-reader page whose menu Share copies `https://<host>/<id>` with no `?r=`; or a
  host whose `POST /api/artifacts/<id>/forward` answers 404 on a page with `forward: signed-in`
  (no route file).
- REMEDY: bump, and add the route file `app/api/artifacts/[id]/forward/route.ts` exporting
  `POST = routes.FORWARD`. Pages without `forward:` behave as before, except that Share no longer
  offers their dead address to a reader.
- Tests: forward.test.tsx (each `forward:` value against signed in, signed out, revoked parent, no
  link; the row's fields; the daily limit; the parent chain; the listing and views; Share present
  exactly where forwarding is on; sign-in to act on thread and forward links, never on a personal one).

## 0.55.0 (2026-10-26)

**`GET /api/artifacts/<id>` now returns the page as written, not only its narration.** It answered
`{ id, text }`, and `text` is the narration, which drops every list item, so an agent reading a
prep sheet through the key got its headings ("Questions for him", "About him, first:") with the
questions missing.

- The response adds `title`, `subtitle` (when set), `summary`, `to` (when set), `markdown`,
  `version` and `updatedAt`. `text` is unchanged, so existing callers keep working.
- Never the password, the access list or reader data.
- DETECTOR: `GET /api/artifacts/<id>` with the publish key answers no `markdown` field.
- REMEDY: update the host.
- Tests: `src/routes/artifacts.test.tsx` "GET returns the narration text and the markdown".

## 0.54.0 (2026-10-25)

**A page no longer records under a reader left on the browser by another page.** posthog-js keeps
the last identity it was given on an origin, and `PageAnalytics` never cleared it, so a browser that
opened one per-reader link sent every password or public page it opened afterward under that
reader's recipient id and label, and a per-reader page's init-time `$pageview` went out under the
previous reader before `identify()` switched it.

- `PageAnalytics` calls `posthog.reset()` when the browser is identified as anyone other than the
  page's own reader, before `register` (reset clears registered properties). An anonymous browser
  is not reset, so its first visit still joins the reader it becomes; the device id survives.
- `capture_pageview` is now `false`; the page captures `$pageview` itself once the reader is settled.
- DETECTOR: in PostHog, a `password` or `public` `page_kind` event whose `distinct_id` starts with
  `recipient:`, or whose person has a `name`, came from a host on an older version.
- REMEDY: update the host. Events already recorded keep the leftover identity; a dashboard should
  name a reader only by an id of the page's own kind (a recipient id on `per-reader`, an email on
  `gated`) and count everything else by device.
- Tests: `page-analytics-identity.test.tsx` mounts the component against a stand-in posthog-js
  holding a leftover identity and checks the call order on every page kind.

## 0.53.0 (2026-10-25)

**Every per-reader link can record who minted it, on whose authority, when, and the funnel step it
was sent for.** Superlinks: when an operator's agent sends a page, the link it makes names the
person it is for, and the founders asked that it also name who made it ("<person>'s Pluma, on
<person>'s explicit request, <time>"), so that a funnel move citing the link's opens has
provenance rather than a typed claim.

- `POST /recipients` `add` entries take `provenance: { actor, authority, at?, link?, funnel?, stage? }`.
  `at` defaults to now; a missing actor or authority, a malformed time, a non-https link, a funnel
  that is not a slug, or a stage without its funnel is refused (400) and nothing is added.
- `add`'s `added`, `GET /recipients` and `GET /views` carry `provenance` per reader (`null` when
  none). Stored on the reader's row by both stores; `Provenance` is exported with the store types.
- DETECTOR: a sender that posts `provenance` and reads `added[i].provenance` back as missing or
  `undefined` is talking to a host on 0.52.x or older, which drops the field.
- REMEDY: bump. Links made before this carry `provenance: null`; nothing is migrated.
- Tests: recipients-api.test.tsx (provenance kept and answered by add, the listing and views;
  stamped now when no time is given; each malformed shape refused with 400).

## 0.52.0 (2026-10-25)

**A render before the send is never counted as the reader opening the page.** A per-reader page
reported its reader as having opened it (first open 20:32:34Z, 647 active seconds) a minute before
the text carrying his link was sent (20:33:35Z). The page had been rendered from his link on the
sender's side while the send waited on approval, in a real browser, so the unfurl filter could not
see it and the render token treated it as a reader.

- `POST /recipients` takes `sent: { rids: [rid] or '*', at?: ISO }` and answers `sent`, the rids
  marked. Earliest mark wins; never the owner; a future time is refused (400).
- `GET /views` counts only sessions on devices that had not rendered the link before `sentAt`, and
  reports the rest as `beforeSend: { sessions, devices, activeSeconds, firstAt }`; both lines and
  `GET /recipients` carry `sentAt`. A reader with no `sentAt` reads exactly as before.
- `RecipientsStore.setSent` (optional; the memory and Firestore stores have it).
- DETECTOR: a reader whose `firstOpenAt` is earlier than the time the text carrying their link was
  sent. Any host on 0.51.x has no way to tell such a render from the reader.
- REMEDY: bump, then have the sender mark each per-reader link sent once delivery is confirmed
  (Supersuit's send-message does this from the next release). For a page already wrong, mark the
  link with the true send time: the views reclassify, nothing is deleted.
- Tests: recipients-store.test.ts (setSent on both stores; summarizeViews leaves out a pre-send
  session and every later session on its device, keeps the reader's own) and
  recipients-api.test.tsx (the `sent` mark, its refusals, and the views it changes).

## 0.51.0 (2026-10-23)

**Every page's session replay now masks all text and all inputs, not only a gated page's.** Since
0.50.0 a public, password or per-reader page recorded its replays with every word readable, so a
page shared by key or by link sat in full in the analytics provider's copy. `posthog.init` now gets
`session_recording: { maskAllInputs: true, maskTextSelector: '*' }` on every kind (these client
options override the PostHog project's own masking setting), and `mask_all_text: true` so
autocapture stops collecting a clicked element's text. There is no opt-out. Replays still show where
the reader went, how far and how fast.

- `posthogInitOptions(plan)` and `RECORDING_MASK`, exported: the exact init options, pure.
- DETECTOR: open a replay of a public or per-reader page in PostHog; readable page text means the
  host is on 0.50.x. Autocapture events carrying `$el_text` from page body are the same leak.
- REMEDY: bump. Replays recorded before the bump keep their text; delete them in PostHog (filter
  recordings by the `artifact_id` / `page_kind` event properties, then delete), and consider
  deleting old autocapture events' `$el_text` the same way.
- Tests: page-analytics-recording.test.tsx (mounts the component against a stand-in posthog-js and
  holds every page kind's init options to the mask; red on 0.50.0 for public, password and
  per-reader).

**A hub can no longer go live with a dead comments feed without being told.** The feed's Firestore
query needs a composite index (`<base>State`: `slot` ASC, `at` ASC) that 0.13.0 told hubs to create
by hand; a hub that never did answered every `GET /api/comments` with a bare 500 for five days.

- `firestoreIndexesFor(stateBases)`: every composite index the Firestore stores need, as the
  contents of `firestore.indexes.json`, so a hub deploys it with `firebase deploy --only
  firestore:indexes` and tests that its committed file still carries it.
- `COMMENTS_FEED` answers **503** `{ error: 'missing_firestore_index', index, create }` (create is
  Firestore's link) instead of throwing. Any other error still throws.
- New route `HEALTH` (`GET /api/health`, no key): probes the feed query for one comment after now;
  200 `{ ok: true, checks }`, or 503 naming the missing index. Another failure reports
  `query_failed` without its message.
- `missingIndexOf(err)` and `COMMENTS_FEED_INDEX`, exported for a host's own checks.
- DETECTOR: `curl <hub>/api/health` is 404 (no route), or 503 with `missing_firestore_index`.
- REMEDY: bump; add `app/api/health/route.ts` delegating GET to `HEALTH`; commit
  `firestore.indexes.json` from `firestoreIndexesFor([...your state bases])` with `firebase.json`
  pointing at it, add a test that the file contains it, and run `firebase deploy --only
  firestore:indexes --project <project>` once.
- Tests: firestore-indexes.test.ts, and six in comments-feed.test.tsx (503 with the link, other
  errors still throw, HEALTH red/green/other-failure/no-store).

## 0.50.0 (2026-10-19)

**Product analytics, with video of each visit.** A host that passes `analytics: { posthogKey,
posthogHost?, tenant? }` to `createArtifactRoutes` gets PostHog on its pages: session replay (text
fields masked, PostHog's default), heatmaps, autocapture, and `$pageleave` with scroll depth, plus
two kinds of reading PostHog cannot see on its own: `section_viewed` (the heading's id and text and
the visible seconds spent in it, timed by the contents rail's own rule, now `currentSection` in
`toc-spy.tsx`) and `narration_play` / `narration_pause` / `narration_complete` (the narration
`<audio>` now carries `data-artifact-narration`). Every event carries `artifact_id`, `page_kind`
and `tenant`. The rules live in one pure function, `analyticsPlan` (`reader/analytics-plan.ts`):
no key, no script at all (posthog-js is imported only by `PageAnalytics`, after mount); never the
owner or an admin, signed in, previewing `?as=reader`, or on the owner's own per-reader link; never
a link-preview fetcher; never a past version. A reader is identified only where the page already
knows them: a gated page by the signed-in email, a per-reader link as `recipient:<rid>` with its
label. Public and password pages stay anonymous, even for a signed-in reader. A gated page also
masks all text in its replays, because its body is confidential and a replay is a copy of it.

- DETECTOR: a host that wants analytics has none; with no `analytics` config nothing changes and
  no analytics code is downloaded.
- REMEDY: pass `analytics` per tenant (a public `phc_` project key). Turn on session replay and
  heatmaps in the PostHog project's settings, which is where PostHog switches them on.
- Tests: analytics-plan.test.ts (no key, owner, bot, anonymous kinds, gated and per-reader
  identity), page-analytics-mount.test.tsx (where it mounts on real routes, and as whom),
  page-analytics.test.ts (section timing, narration events).

## 0.49.0 (2026-10-16)

**The default look is Supersuit's, the Maison.** The product the default pack is named for became
Supersuit on 2026-10-14, and its maker's house look, the Maison, became the brand on 2026-10-15.
`freedomDefault` (the export keeps its name, so no host breaks) now reads "A page from Supersuit"
and names Supersuit in metadata (`siteName`); paints night `#17171a` with mist `#d8d1c4` and bronze
`#a8834f` by default and travertine `#e8e0d2` with ink `#1c1a17` and bronze deepened with ink in
light mode, each text and accent pairing at 4.5:1 or better; and sets DM Serif Display over DM Sans
by name (Georgia and the system face if a host does not load them; README, "The default look's
faces"). The default mark (`BrandMark` with no `Mark`) is a short rule in the accent instead of a
dove: the dove stood for the agent, and no figure stands in for her until her look is designed.
What a reader reads moves with the name: the confidential door's default line ("the Google account
your Supersuit account uses"), the member reason ("you are a Supersuit user"), and the share
sheet's "Any Supersuit account" and "Supersuit accounts get in without being on the list." The
`freedom` access level keeps its identifier. A pack of a host's own is untouched, and the share
card keeps the bundled Newsreader so no tracing config changes.

- DETECTOR: a host whose operators have no pack of their own (`freedomDefault`, or a spread of it
  with only the kicker changed) renders on the night ground with bronze, not the old near-black and
  gold, and its kicker says Supersuit.
- REMEDY: nothing required. To draw the default look in its own faces, load DM Serif Display and
  DM Sans in the host's root layout (README).
- Tests: pack.test.tsx (the default look: tokens only, 4.5:1 pairings, the house pair, no dove, no
  Freedom), the default-pages golden regenerated on purpose (palette, faces and kicker only), and
  the kicker, metadata and door expectations in artifacts, to, extension-points and gated.

## 0.48.0

**Unpublishing keeps the history.** `POST /api/artifacts?id=<id>&unpublish=1` takes a page off the
web and keeps everything that happened on it: the record, every version, every comment, every
file. Every reader-facing path (the page, its versions, its share card, comments, answers, per-reader
links) reads through a view of the store that does not see an unpublished page, so each answers
404; the publisher's own routes (publish, the narration GET, uploads, DELETE) still reach it. A
republish to the id puts the page back at the same link. Until now the only way to take a page
down was DELETE, which destroys every version and every comment for good. DELETE is unchanged,
and is now the explicit "destroy" rather than the only "take down". The new store method is
`setUnpublished(id, at | null)`; the Firestore store has it, and a store without it answers 501.
On the publish route rather than a new one, so no host has a route file to add, and a host older
than this answers the empty body with a 400 and changes nothing.

- DETECTOR: a publisher that sends `?unpublish=1` and gets a 400 is talking to a host before 0.48.0.
- REMEDY: update the dependency. Nothing to configure.
- Tests: unpublish.test.tsx.

## 0.47.0

**Figures and Helm scenes play inline, as two new embed fences.** A ```` ```figure ```` block
(`figure: <id>`, `caption:`, optional `height:`, default 560px) plays an interactive figure, and a
```` ```helm ```` block (`scene: <id>`, `caption:`, optional `height:`, default 760px, optional
`autoplay: true`) plays a scene on a Helm phone, both in the same fitted, lazy frame and under the
same caption as `simulator` and `messages`. They are rows in the one table of embed kinds, which
now also carries per-kind options (helm's `autoplay`, passed to the embed page only when true), so
a fifth kind is one line. Publish refuses a block with no id or no caption, naming the line. Embed
blocks, the old two included, no longer take a comment anchor: the player and its caption were
never selectable text. The host names the pages with two new config fields, `figureEmbed` and
`helmEmbed`; there is no default. `ArtifactMarkdown` takes every kind's page as `embeds`
(`simulator` and `messages` still work).

- DETECTOR: a page carrying a ```` ```figure ```` or ```` ```helm ```` block. Before, it drew as a code block.
- REMEDY: update the dependency, and set `figureEmbed` / `helmEmbed` in `createArtifactRoutes` to
  the host's figure and Helm embed pages. Without them the blocks show their caption only.
- Tests: simulator.test.ts ("the figure block", "the helm block", "every embed kind"),
  render.test.tsx ("the figure and helm blocks", "an embed block is not read aloud"),
  widgets.test.ts ("scanWidgets and the figure and helm blocks", "blocksOf and embed blocks").

## 0.46.1

0.46.0 republished: its tag's publish run refused on two settings-menu tests that still listed the
owner's items without "View as a reader". The tests now expect it; no code changed. Everything in
0.46.0 below ships in this version.

## 0.46.0

**View as a reader.** The owner and admins get "View as a reader" in the page menu: the page reloads
at `?as=reader`, rendered for no one signed in, so the owner sees exactly what the people they send it
to see (no version number or Version history unless the page shows them, no Copy the markdown, no
owner menu), with a bar at the top reading "Viewing as a reader · Back to your view". A preview is not
counted as a view. Anyone else asking for `?as=reader` gets the page they already get, byte for byte.
Not yet on `access:` pages, which keep rendering for the signed-in owner.

- DETECTOR: signed in as the owner, open the page menu. Before, no such item.
- REMEDY: update the dependency.
- Tests: routes/page-menu.test.tsx, "view as a reader" (3) and the owner's item list.

## 0.45.0

**The Comments button shows the comments.** Pressing it now opens a list of every comment on the
page, in page order with open threads first and resolved ones after: the quoted words, the first
lines of the comment, and who left it. Tapping one closes the list, scrolls to the comment and
opens its thread, the same jump a `#comment-<id>` link makes. A comment on an earlier version
jumps to its entry in "Comments on earlier versions". The help line and the Hide comments toggle
stay below the list.

- DETECTOR: on a page with comments, press "Comments · N". Before, only the help text showed.
- REMEDY: update the dependency.
- Tests: comment-layer.test.tsx, "the Comments button lists every comment, and a tap opens that thread".

## 0.44.3

**Escape closes a comment card.** Pressing Escape cancels the comment being written (nothing is
saved), or closes the open thread, or the comments panel, topmost first. It ignores an Escape
another layer already handled, so the definition popover and page menu keep theirs.

- DETECTOR: select text, press Comment, press Escape. Before, the card stayed open.
- REMEDY: update the dependency.
- Tests: comment-layer.test.tsx, "Escape cancels the comment being written, saving nothing".

## 0.44.2

**An embed's caption no longer throws the read-along out of step.** The caption under a
` ```simulator ` or ` ```messages ` block was wrapped as read-along words, but the narration skips
every fenced block, so each caption added words the voice never says and every word after it lit
early. A page carrying four embeds ran about sixty words ahead by its end. The embed's figure is now
`data-nospeak`: the caption still shows, and the highlighter skips it as the voice does.

- DETECTOR: on a narrated page with a simulator or messages block, play past the block. Before, the
  highlight ran ahead of the voice; now it stays on the spoken word.
- REMEDY: update the dependency. Nothing to change on a page.
- Tests: "an embed block is not read aloud" in render.test.tsx, both kinds, with and without a
  player, the wrapped words equal the narrated words.

## 0.44.1

**Highlighting text works like any page again.** A press in the gap between paragraphs, in a line's
empty end, around a table or a list used to start the dashed comment box, so dragging to highlight
or copy drew a box instead of selecting. A box now starts only on content with no text to select:
an image, an SVG diagram, a canvas, a video, an iframe, a rule, an empty block, or anything marked
`data-boxable`. Everywhere else the browser's own selection runs untouched, and a selection still
shows the Comment chip as before.

- DETECTOR: on a page with comments on, drag from the space between two paragraphs. Before, a
  dashed box drew; now the text highlights.
- REMEDY: update the dependency. A host that wants boxes on a custom element marks it
  `data-boxable`.
- Tests: `startsBox` in comment-layer.test.tsx, text and gaps select natively, image, diagram and
  empty block start a box.

## 0.44.0

**Voice notes with their own words, lit as they are spoken.** An audio line followed directly by a
` ```transcript ` fence of timed words (`<start> <end> <word>` per line, a blank line for a new
paragraph) now draws one card in the page's brand: the caption, a play button and a seek line
instead of the native bar, and the transcript beneath, where the word being spoken carries the
narration's highlight, words already said read normally and words to come are muted. Tapping a word
plays from there. Additive: a page with no transcript fence renders byte for byte as 0.43.0.

- Publish refuses, with the line in the file: a malformed transcript line, an end before its start,
  a start before the word above, an empty fence, a name after `transcript`, and a transcript with no
  audio line directly above it.
- The card is `data-nospeak` (the narration already skips images and fences), keeps
  `data-artifact-media` on its `<audio>` for play tracking and the audio line's comment anchor, and
  plays on iPhone with `preload="none"`, `playsinline` and no autoplay. Starting a note pauses any
  other audio on the page.
- The karaoke primitives moved to `src/reader/karaoke.ts` and are shared by the narration and the
  voice note: `litWordIndex` (same behaviour, still exported from `./reader`), new `begunCount`, and
  one highlight rule.
- New bin `supersuit-transcript-fence <audio>`: runs a local transcriber already on the machine
  (`mlx_whisper`, else `whisper`) with word timestamps and prints the fence. The package carries no
  transcriber. New exports from `./artifacts`: `parseTranscriptFence`, `scanVoiceNotes`,
  `transcriptFenceFromWords`, `wordsFromWhisperJson`, `isAudioSrc`, `TRANSCRIPT_LANG`,
  `MAX_TRANSCRIPT_WORDS`.

DETECTOR: a page whose body already holds a ` ```transcript ` fence (it rendered as a code block)
now publishes only when that fence parses and sits under an audio line: `rg -n '^```transcript' <pages>`.
A host whose Tailwind build does not scan this package's `lib/` would draw the card unstyled; the
existing widgets need the same scan.

REMEDY: none for most hosts; bump. A page that used `transcript` as a plain code label renames the
fence (```text).

Tests: `src/artifacts/voice-note.test.ts` (grammar, publish refusals with line numbers, comment
anchors, fence writer, whisper JSON), `src/widgets/voice-note.test.tsx` (the card's markup, iPhone
attributes, an audio line without a transcript byte-identical to 0.43.0, lighting, tap to seek,
seek before load).

## 0.43.0

**A comment's id per reader in `/views`, the comments feed for one page, and a limit on new browsers
through a group link.** A consumer that keeps a local copy of a page's comments could not tell exactly
which ones it lacked: `/views` listed each reader's comments as `{ at, text }` with no id, and
`GET /api/comments` is the whole host's feed. Everything here is additive; a caller that ignores the
new fields and the new parameter sees 0.42.0.

- `GET /api/artifacts/<id>/views`: each comment gains `id` (the entry id the feed calls `entryId`) and
  `parent` (the entry id it replies to, or null). Under `comment_name: required` every browser on a
  group link is still listed under the link, each with its own id. Publisher replies stay out.
- `GET /api/comments?artifact=<page id>`: only that page's rows, read from that page's entries rather
  than a scan of the host. `since`, `open`, `cursor` and `more` work over that page's comments. A value
  that is not a page id is a 400; a well-formed id with no page is an empty feed. Without the parameter
  the feed is unchanged.
- On a `comment_name: required` page, the first stored note of each new browser through one group
  link (a reader key with no entry on the page yet, with or without an `artifact_anon` cookie) is
  counted against the anonymous write limit, keyed by the link, and answers
  `429 { error: "too many new readers through this link; try again in a minute" }` past 30 a minute.
  Counted after validation, so a refused request spends nothing. A browser's later notes, a named link
  and a page without the line are not counted.
- `summarizeViews` (a public export) takes comments with `id` and `parent` OPTIONAL: a caller passing
  `{ readerKey, at, text }` compiles and runs as before, and gets `id: null, parent: null` on each item.
- README: the `id` and `parent` shapes, the `artifact` parameter, and the note that removing
  `comment_name: required` later turns a group link back into one shared reader and hides every
  per-browser note from its writer.

DETECTOR: a consumer that reads `comments[]` from `/views` and rebuilds each item field by field, or
that rejects unknown keys, meets two new ones: `rg -n "\.comments" <your consumer>`. A consumer that
paged the host-wide feed to find one page's comments can ask for that page alone. A group link handed
to a crowd that arrives all at once (more than 30 new browsers writing inside a minute) now sees 429 for
the rest of that minute. A caller already sending a stray `artifact=` parameter on the feed, ignored
until now, gets a filtered feed, or a 400 if it is not a page id.

REMEDY: read `id` and `parent` where present and tolerate them where not; add `&artifact=<id>` to a
per-page poll. Nothing is needed for the limit: the same people write again the next minute.

Tests: `src/routes/comment-ids.test.tsx` (ids equal the feed's `entryId`; a reply's `parent`; two
browsers on one group link under the link with distinct ids; no publisher reply; `artifact=` returns
one page's rows and composes with `since` and `open=1`; paging 300 comments of one page among 450 in
pages of 200 never returns another page's row; the unfiltered feed unchanged; a malformed id is 400
and an unknown page is empty; the limit trips for cookieless writes through one link, not for a
returning browser, a named link or a page without the line). Every test builds its own stores.

## 0.42.0

**One page can say who sees its version number and past versions: `history: everyone | admins` in
front matter.** 0.41.0 made the number follow the host's `history` setting, which is one answer for
every page on a host. A host carries both kinds of page: a letter to one person, where a version
number is noise, and a spec its readers follow from draft to draft, where it is the point. The
page's own line overrides the host's for that page; absent, nothing changes.

- `history: everyone` shows that page's readers "Version N · Updated <minute>", Version history in
  the page menu and every `/<id>/v/<n>`. `history: admins` keeps all three to admins on a host
  configured `history: 'everyone'`. Admins always see them.
- Content, like `toc:`: a republish without the line goes back to the host's setting.
- Refused with `links: per-reader` (and so on a broadcast), because a per-reader page serves no past
  versions and the list would be dead links. A page made per-reader by an earlier publish, whose
  file no longer repeats the line, has its `history: everyone` ignored at render for the same reason.
- `ArtifactMeta` and `ArtifactRecord` gain `history`; `PageHistory` and `PAGE_HISTORY` are exported
  from the front matter module. `CoverProps.showVersion` follows the page's line.

DETECTOR: a publisher that validates front matter keys itself, before the host does, refuses
`history:` as unknown until it learns the key: `rg -n "comment_name" <your publisher>` finds such a
list. A custom `ArtifactStore` that copies named fields drops `history` until it carries it.

REMEDY: add `history` to such a list and to a custom store's saved fields. Nothing else: a page
without the line behaves exactly as under 0.41.0.

Tests: `src/artifacts/front-matter.test.ts` (both values, an unknown value, the per-reader and
broadcast refusals), `src/artifacts/store.test.ts` (rides through; a republish without it clears
it), `src/routes/page-menu.test.tsx` (a page's `everyone` on a default host, a page's `admins` on
an `everyone` host, and who opens a past version). The three route tests fail when the route
ignores the page's line.

## 0.41.0

**A reader who may not see a page's history is no longer told its version number.** The line under
the summary read "Version N · Updated <minute>" to everyone. A page sent to someone reads as a
message, and "Version 9" on a message tells its reader about eight drafts they were never meant to
think about. The number now goes with the history: whoever `history` lets see past versions
(the owner and `admins` by default, every reader under `history: 'everyone'`) sees
"Version N · Updated <minute>", and everyone else sees "Updated <minute>". There is no new config
key; the existing `history` setting is the toggle, and its default is off for readers.

- `CoverProps` gains `showVersion: boolean`, true exactly when this reader may see the number. The
  `meta` node a Cover places already follows it. `version` is still handed over unchanged, so a
  Cover that draws the number itself keeps drawing it until it reads `showVersion`.
- A past version's page (`/<id>/v/<n>`) is unchanged: only a reader who may see the history reaches
  it, so it still names its version.

DETECTOR: a host whose pack has a `Cover` that renders `version`: `rg -n "version" <your packs>`.
Such a Cover still shows the number to every reader after this release, because the shell cannot
take a prop away from a pack. A host that relied on every reader seeing the version line and does
not set `history: 'everyone'` will find the number gone for signed-out readers.

REMEDY: in a Cover that draws the number, draw it only when `showVersion` is true. To show every
reader the number (and the history with it), set `history: 'everyone'`.

Tests: `src/routes/page-menu.test.tsx` (a visitor, a reader and a stranger get "Updated" with no
version number; an admin and `history: 'everyone'` get "Version 2 · Updated"),
`src/routes/extension-points.test.tsx` (a Cover is handed `showVersion` false for a reader and true
under `history: 'everyone'`), `src/routes/versions.test.tsx` and `src/routes/broadcast.test.tsx`
(the two tests that pinned the old line now pin the new one). All three new tests failed against
0.40.1.

## 0.40.1

**0.40.0 was tagged and never published: this is the first release carrying it.** The publish
workflow runs the tests before it publishes, and one test failed there, so nothing reached npm
under 0.40.0. Everything in the 0.40.0 entry below ships in this version, unchanged.

- The failing test was the comment card's, and the defect was in the tests, not the card: a name
  one test saved was still remembered by the next wherever the runtime has a working
  `localStorage` (Node 24, which the workflow uses) and gone where it does not (Node 25), so
  "asks for a first name before sending" passed on one and failed on the other. Every card test
  now starts with its own empty storage.

DETECTOR: `npm view @supersuit/artifacts versions --json` lists no `0.40.0`. A host pinned to
exactly `0.40.0` cannot install.

REMEDY: take `0.40.1`. There is no code difference from what 0.40.0 described.

Tests: `src/reader/comment-card.test.tsx` gives each test a fresh storage; the old file fails three
tests when storage persists between tests, and the new one passes either way.

## 0.40.0

**A per-reader page can be a feedback round: a window per reader, a name on every note where the
page asks for one, a reply the commenter can see.** Nothing changes for a page that uses none of it.

- A reader carries `closesAt`. The recipients route sets it (`add[].closes`), moves or clears it
  (`closes: { rids, at }`), and reports it (`closesAt` in the listing and in `/views`). Past it the
  state route refuses a new shared comment or an edit with `403 { closed: true }`; the page and the
  reader's own comments stay readable, and deleting their own still works. `RecipientsStore.setCloses`
  is optional, so a host's own store keeps working (the route answers 501 to a `closes` change
  without it).
- The page draws it: whose draft, the publisher's note to that reader, and a live countdown, in
  place of the `For <label>: <note>` line. A reader with no window sees what they saw before.
- `comment_name: required` (front matter, per-reader pages only): a group reader's shared comment
  needs a typed first name (`400 { needsName: true }` without one); a reader on a named link is
  never asked, in the card or the reply form, and a typed name is dropped.
- Under `comment_name: required`, and only there, **each browser on a group link is its own
  reader**. Until now a group link was one reader (`r:<rid>`): everyone holding it saw every note
  left through it as their own, could edit and delete them, and saw the publisher's reply to any of
  them. With the line, a browser's notes are stored under `r:<rid>.<24 hex>`, which the server
  derives (an HMAC keyed by the recipient secret) from the page, the link's verified rid and the
  anonymous-reader cookie (`artifact_anon`) it sets with that browser's first note. A client cannot
  name a key or work out another browser's, and the stored key is not the cookie. A browser that
  clears its cookies is a new reader. A named link is unchanged, and so is a group link on a page
  without the line (one shared reader, as in 0.39.0). The window, the feed's `reader.rid` and the
  `/views` comments stay per link.
- `POST /api/artifacts/<id>/reply` (publish key): the publisher's one reply in a thread, optionally
  pinned to the passage that changed. On a per-reader page only the thread's own writer is shown it
  (under `comment_name: required`, only the browser that wrote it). It never reopens a resolved
  thread under `open=1`.
- A `template: broadcast` page with comments on hands its comment layer the window and the name
  rule, as a document does: a group reader is asked for a first name, and a closed window stops
  offering Share. A broadcast draws no banner.
- An owner added with `closes` gets no window (the owner never has one).
- Feed rows gain `reader: { rid, label } | null`, `by` and `publisher`. No field is removed.

DETECTOR: on a page with at least one reader,
`curl -s -H "Authorization: Bearer $KEY" "$HOST/api/artifacts/<id>/recipients" | grep -c closesAt`
answers 0 on a host older than this (a page with no readers answers 0 on any version). For the
group link: a host is affected if it has sent one group link to people who should not read each
other's notes. `GET /api/artifacts/<id>/responses` shows it: rows in the `comments` slot whose
`reader` is the bare `r:<rid>` of a link `GET /recipients` lists with `group: true` were written as
the one shared reader.

REMEDY: take 0.40.0 and add the reply route file (README, "Replying as the publisher"). A host with
its own `RecipientsStore` adds `setCloses` to use feedback windows. A publisher that strips unknown
front matter keys lets `comment_name` through. To give the people on a group link their own notes,
republish the page with `comment_name: required`; the host needs nothing else (the cookie is the
one anonymous readers already get). Notes left through that link before the republish stay with
the publisher and are shown to no browser afterwards. Anything that matched a reader key to a link
with `key === 'r:' + rid` now reads the rid with `ridOfReaderKey(key)` instead, or it misses the
notes of a browser on a group link.

Tests: `recipients-store.test.ts`, `recipients-api.test.tsx`, `recipients.test.ts`,
`front-matter.test.ts`, `store.test.ts`, `comments.test.tsx` (closed window, names, reply
visibility, two browsers on one group link with and without the line), `comments-feed.test.tsx`,
`feedback-window.test.tsx`, `comment-card.test.tsx`, `comment-layer.test.tsx`,
`per-reader.test.tsx`, `broadcast-feedback.test.tsx`; `unchanged-default.test.tsx` and
`broadcast.test.tsx` unedited.

## 0.39.0

**A session demo's frame fits its player, and is wider than the reading column on a wide screen.**
A ```` ```simulator ```` block drew its player in a frame of one fixed height (`height:`, 720px
unless the block said). A session demo draws a different device for each viewer, a short laptop on
a desktop and a tall phone on a phone, so one height suited neither: on a desktop a band of
nothing, some 300px, sat between the laptop and the caption.

- The frame now asks its embed page `fit=content` (the address gains `&fit=content`), and a page
  that understands posts `{ type: 'embed:fit', height: <px> }` to its parent. The frame takes that
  height (`EmbedFrame`, a client component; `fitFrom`, `FIT_MESSAGE`): only that message, only from
  the frame's own window and the origin of the page it loaded, held between 240 and 2000px.
- `height:` still means what it meant: the height the frame opens at, and so the room the player is
  given. A page that posts nothing keeps it. No published page needs a change.
- From 1024px a framed session demo is up to 64rem wide, centred on the column and clear of the
  contents rail in the left margin from 1280px, with its caption centred under it. In a broadcast's
  card, below 1024px, for the Messages phone, and for a caption with no player, the column is the
  width, as before.

DETECTOR: open a page with a ```` ```simulator ```` block on a desktop. Affected: the frame is the
block's height whatever the device in it, with empty space under a laptop. Or
`curl -s <page> | grep -o 'simulator/embed[^"]*'` shows no `fit=content`.

REMEDY: take 0.39.0. A host whose embed page is not its own does nothing more: an unknown query key
is ignored and the frame keeps the block's height. A host that serves its own embed page makes it
answer `fit=content` in two steps, in this order: hold the player at the height the frame opened
with (inside a frame the viewport IS the frame, so a player sized from it shrinks as the frame
does and the two chase each other), then post its content's height as `embed:fit` whenever it
changes. Centre the player in the frame as well, for hosts that never listen.

Tests: `simulator.test.ts` (the address asks to fit and the Messages one does not; `fitFrom` takes
the message from the right origin, refuses every other shape, and clamps), `embed-frame.test.tsx`
(the frame opens at the block's height, takes a reported one, and ignores another window, origin
and message), `render.test.tsx` (the opening height with and without `height:`; the wide rule is on
a framed session demo only, never the Messages phone or a caption with no player). The wide rule
itself is CSS and is not run by a test here: it was checked in a browser at 390, 1100 and 1440px.

## 0.38.0

**Readers' voice memos live in the private bucket.** A memo left on a page (`comments/<memo>`, or a
reader's own `personal/<dir>/<memo>`) was written to the PUBLIC bucket. Every URL the package handed
out was signed, but that bucket carries a bucket-wide public read grant, so the memo itself answered
an unsigned GET to anyone holding its path. Memos are now written to and read from the private
bucket (`privateBucket`), under the same key. A host with no private bucket defines no memo method,
so memos stay on the reader's device instead of going anywhere public.

DETECTOR: an unsigned `curl -o /dev/null -w '%{http_code}'` of
`https://storage.googleapis.com/<public bucket>/<prefix>/<id>/comments/<memo>.webm` answers 200.

REMEDY: take 0.38.0, then move what is already there:
`node scripts/migrate-memos-private.mjs --public <bucket> --private <bucket> --prefix tenants/<t>/artifacts`
(copies each memo to the same key in the private bucket, confirms it arrived, then deletes the
public one; safe to re-run; `--dry-run` lists). Until a memo is moved the package reads it from the
public bucket, so nothing stops playing during the move. The same unsigned GET then answers 403.

Tests: `assets.test.ts` (memos sign, size, read and play in the private bucket and never touch the
public one; an unmoved memo is still read; no private bucket, no memo methods),
`migrate-memos.test.ts` (moves only memos, never deletes a public memo whose copy did not arrive,
dry run, same bucket refused).

## 0.37.0

**A broadcast is its own page kind.** `template: broadcast` in front matter makes a page one
message sent to several people, each through their own link, instead of a document with extra
lines. Documents are unchanged: an ordinary page renders byte for byte as before (the golden render
test is untouched) and lists as it always would have.

- The message card: the sender's words, then the media in the order written (a video with sound
  and controls, photos, a voice note's player, link cards), then the reader's own note. No table of
  contents, no version line, no read-along player, no page menu for a reader.
- The kind's defaults: per-reader links implied; private media implied wherever the body has a
  stored private file or a local one (a remote URL alone stores nothing); the kind is sticky like
  `links:` (a republish leaving `template:` out stays a broadcast, `template: document` is refused
  with 409); `access`, `password` and `comments_visible: readers` refused in words; comments off unless
  the file turns them on; no narration player (a voice note is its own audio). A body pointing at a
  local file without `media: private` is refused, because that line is what makes the publisher
  upload it privately.
- Expiry: `POST /api/artifacts` gives a broadcast with no date one 90 days out (`BROADCAST_TTL_MS`)
  and answers it as `expireAt`. A date already set stands; Keep holds.
- `GET /api/artifacts?kind=broadcast|document` (`LIST`, publish key or the owner or an admin signed
  in): the owner's two lists. A broadcast's line carries `readers` (live links) and `revoked`; a
  recipients store that fails fails the list. `ArtifactStore.list(kind)` (optional; the Firestore store has it),
  `kindOf`, `listOfKind`, `ARTIFACT_KINDS`.
- An unfurl fetcher never gets a signed media URL. DETECTOR: a per-reader page fetched with a
  preview agent's user agent rendered its private media's signed URLs into the HTML, which a
  preview service may cache. REMEDY: none in the host; the page now renders its text only to a
  known fetcher or a request with no agent (`readHeader`, default through `next/headers`).
- `DELETE /api/artifacts/<id>` removes the page's files from both buckets (`deletePage`), then its
  readers, their notes and views and every comment on it, before the record. DETECTOR: a deleted
  page's media stayed in the bucket, and a kept broadcast's per-person notes and comments outlived
  it. REMEDY: none; a failure to remove either answers 502 and keeps the record so the delete can be run again. An id that is not a
  page id is refused before the bucket is touched.
- `shutPageResponse(request)`: a revoked or expired per-reader link answers 410 Gone with the same
  quiet words. DETECTOR: a revoked link answered 200. REMEDY: call it from your `proxy.ts` (README,
  Broadcasts: skip requests with no link or rid cookie before loading anything, and catch every
  failure); without it the page still says the same words with a 200.
- Documents: the one output change is the bot rule above, on per-reader documents only.
- TESTS: `src/routes/broadcast.test.tsx`, `src/artifacts/store.test.ts` (listing one kind),
  `src/artifacts/index.test.ts`, `src/artifacts/front-matter.test.ts`.

## 0.36.0

**Private media moves to its own private bucket, and a host without one refuses it.** 0.35.0 kept
`media: private` files under `<prefix>/<id>/private/` in the same bucket as public assets and
never called `makePublic` on them. That is no protection on a bucket that carries a bucket-wide
public read grant: every "private" object was readable by anyone holding its URL.

- `createArtifactAssets(bucket, prefix, { privateBucket })`. With `privateBucket`, `putPrivate`,
  `signPrivateUpload`, `finishPrivateUpload` and `privateUrl` use it (same `<prefix>/<id>/private/`
  keys); `put`, `signUpload`, `finishUpload`, covers and narration stay on `bucket`. `deletePage`
  clears the page from both. Passing the public bucket again as the private one throws.
- Without `privateBucket` the four private methods are not defined, so the host fails closed:
  `POST /api/artifacts` refuses a page with `media: private` (or a republish of a page that already
  keeps private media) with 501 and saves nothing, and `?private=1` uploads answer 501, all with
  the same words naming `privateBucket`.
- `PRIVATE_READ_TTL_MS` (exported, `60 * 60 * 1000`): the life of a signed V4 read URL. One is
  minted per private file on every render that passed the per-reader gate, and none for a revoked
  or expired link.
- DETECTOR: your host passes `media: private` pages and calls `createArtifactAssets(bucket, prefix)`
  with two arguments; or `gcloud storage buckets get-iam-policy` on your bucket lists `allUsers`
  and you have objects under `*/private/`.
- REMEDY: create a separate bucket (uniform access, public access prevention enforced, object
  access for the host's service account only), pass it as `privateBucket`, give it CORS for `PUT`
  from your origin if browsers upload to it directly, and republish any page whose private media
  sits in the public bucket (then delete those old objects). A host that publishes no private
  media needs nothing; until it adds a private bucket, `media: private` is refused.
- TESTS: `src/artifacts/assets.test.ts` (private media), `src/routes/private-media.test.tsx`
  (publishing media: private), `src/routes/per-reader.test.tsx` (mints a fresh signed URL on every
  passing render), `src/artifacts/index.test.ts`.

## 0.35.0

**Per-reader links, private media, video with sound, quiet views, and expiry.** A page can now go
to several people at once with one link each, revocable one at a time, with a tailored note per
reader.

- `links: per-reader` in front matter: the page opens only through a link made for one reader
  (`?r=<rid>.<sig>`, signed with the host's recipient secret). Each link can be revoked alone.
  `createRecipientsStore(db, base)` and `memoryRecipientsStore()` hold the readers; the routes are
  `RECIPIENTS` (GET and POST: add, revoke, set a note), `VIEWS` (GET) and `SEEN` (POST).
- `media: private`: body media is stored under the page's private prefix and served only by signed
  URL to a valid reader. The cover stays public so the share card works.
- Video with sound: `![sound: caption](clip.mp4)` renders a clip with controls. `.m4a` voice notes
  are supported.
- A quiet view beacon. DETECTOR: an unfurl fetch or a background tab used to count as an open.
  REMEDY: a view is the page visible for two seconds with a single-use render token; known unfurl
  agents and the owner are dropped server side. TESTS: `src/routes/seen.test.tsx`,
  `src/reader/quiet-view.test.tsx`.
- `sweepExpired()` for dated pages: deletes the page, its media, readers, views and comments, and
  returns `{ pages, files, skipped, failed }`. Call it daily from a cron route.
- Config on `createArtifactRoutes`: `recipients` and `recipientSecret` (a function; at least 32
  characters, shorter is treated as unset).

## 0.34.0

**Commenters hear when their comments are resolved, in one email per page per burst** (the operator,
2026-10-12: "Can those notifications around resolved comments batch plz"). 0.33.0 let the owner
resolve threads, but the reader who asked never found out unless someone texted them.

- `createResolveDigests({ store, send, secret, siteUrl, brandName, ownerName?, ownerEmail?, admins?,
  quietMs?, maxWaitMs? })` returns `onResolve` (the route hook), `flush({ now?, dryRun? })` (run it on
  a schedule), `STOP` (the stop link's GET and POST) and `stopUrl`. The package composes and batches;
  the host's `send` delivers.
- `onResolve` on `createArtifactRoutes` (and the state routes): told after every resolve and reopen
  with the page, the whole thread, the resolution (null on reopen) and who did it (`actor.email` for
  a signed-in owner or admin, `actor.publisher` for the key or a pass). Awaited; a throw is logged and
  the resolve still lands.
- Who hears: each signed-in writer of a comment in the thread, about their own comments only; never
  an anonymous reader, the person resolving, the owner or the admins. A burst closes after 10 quiet
  minutes for that reader on that page (or 6 hours after its first resolution); a reopened thread
  drops out. Only resolutions recorded through `onResolve` queue anything, so threads resolved before
  a host wires it never produce an email.
- Sent once: claim and lease are transactions, and every retry of one digest carries the same
  `idempotencyKey` for the provider. Every email has a signed stop link (per reader, per page) and
  `List-Unsubscribe` headers.
- `createResolveDigestStore(db, base)` (Firestore, beside the state store: `<base>ResolveBursts`,
  `<base>ResolveDigests`, `<base>ResolveStops`; no composite index) and
  `createMemoryResolveDigestStore()`.
- DETECTOR: `createResolveDigests` is not exported, or `createArtifactRoutes` takes no `onResolve`:
  0.33.1 or earlier. Nothing changes for a host that does not wire it.
- REMEDY: to turn digests on, build `createResolveDigests` with your store, sender and a stop-link
  secret, pass `onResolve: digests.onResolve`, add `app/api/resolve-digest/stop/route.ts` (GET and
  POST = `digests.STOP`), and call `digests.flush()` from a scheduled job (every 5 minutes is plenty).
  Otherwise update the dependency; nothing else.
- Tests: `artifacts/resolve-digest.test.ts` (who hears: writer only, replies by others, anonymous,
  owner, admin and the resolver excluded; three threads make one digest; one per reader per page;
  resolving again replaces; the quiet window and its restart; the 6-hour cap; a new burst after a
  claim; reopen drops a thread and an emptied burst sends nothing; double and overlapping flushes send
  once; a failed send retried with the same idempotency key; an expired lease after a crash; no
  backfill; the stop link signed, refused when tampered, honoured for that page only, by GET and POST;
  no secret queues nothing; dry run changes nothing; the email's words, links, escaping and no em
  dash), `routes/resolve-digest.test.tsx` (the route hands the thread and the actor to `onResolve`,
  reopen and the publish key too, a throwing hook never costs the resolve, end to end through RESOLVE
  and flush, nothing for threads resolved before wiring), and `check-packed` (from the tarball: a
  signed-in comment resolved with the key, nothing due inside the window, the dry run, one digest
  sent once, its stop link).

## 0.33.1

**The player bar: the speed button no longer reflows the bar, 2x is a speed, and the narrator
line is gone** (the operator, 2026-10-12: "The bottom bar speed dial shouldn't cause reflow when clicked.
2x should be an option. And read by freedom should be removed."). Ships after 0.33.0, which was
already tagged when these were asked for.

- **No reflow.** The speed button sized itself to its label, so "1x" (30px) to "1.25x" (48px) made
  it grow and the seek line beside it shrink by 18px on every tap. It is now a fixed 56px
  (`w-14`), centred, never wrapping, with tabular figures, and a tap inserts nothing into the bar.
  Measured in Chromium at 390 and 1280 wide with the bar rendered at every speed: 0.32.0's button
  was 29.86, 47.56, 40.17 and 31.55px wide and the seek line moved with it; 0.33.1's bar, button
  and seek line have identical boxes at every speed.
- **2x.** The button steps 1x, 1.25x, 1.5x, 2x and back to 1x (`RATES`, exported beside
  `nextRate`).
- **No "Read aloud by Freedom".** The bar shows no narrator line. `PlayerBar`'s and
  `ArtifactReader`'s `label` and `BrandPack.narratorLabel` are optional and ignored, so a host or
  pack that still sets them compiles and shows nothing; `freedomDefault` no longer sets one. The
  narration itself is unchanged.
- DETECTOR: on a narrated page, a line above the seek bar reading "Read aloud by ...", or the
  speed button changing width as you tap it, or no 2x: 0.33.0 or earlier.
- REMEDY: update the dependency. A host may delete its own `narratorLabel` from its packs (it is
  ignored either way). Nothing else.
- Tests: `reader/player-bar.test.tsx` (no narrator text even when a label is passed; the 1, 1.25,
  1.5, 2 cycle; GUARD: one class list and one node count across every speed, with `w-14`,
  `whitespace-nowrap`, `tabular-nums` and no horizontal padding). jsdom has no layout, so the
  measured proof is the Chromium check above, run against the built `lib` with the host's Tailwind.

## 0.33.0

**A comment thread can be resolved** (the operator, 2026-10-12: "Are you going to resolve the comments at
some point?"). Until now a shared comment could only be replied to, so a page whose every comment
had been dealt with still read as a page full of open questions, and the publisher's notifier kept
listing them.

- `POST /api/artifacts/<id>/resolve` (`RESOLVE`), body `{ entry, resolved?, note?, by? }`: the
  publish key or a publisher pass (an agent resolves with the credential it publishes with), or a
  reader signed in as `ownerEmail` or one of `admins`, same-origin JSON. Nobody else: 401 signed
  out, 403 signed in, before the page is looked up. `entry` may name a reply; the thread's top
  comment is what is resolved. `resolved: false` reopens. `note` is one line of at most 280.
- Recorded on the top comment's value as `resolved: { at, by, note? }`, where `by` is a first name
  or what the publisher calls itself, never an email. A reader cannot write the field (the
  comment check refuses it), and an edit keeps it.
- On the page a resolved thread draws a muted check pin with no box, opens collapsed to
  "Resolved: <note>" with the comment and replies a tap away, and leaves the Comments count. The
  owner and admins get Resolve and Reopen in every shared thread.
- The comments feed carries `resolved` on every row (a reply carries its thread's), takes
  `&open=1` to leave resolved threads out (a reply written after the resolution stays in), and
  answers `cursor` and `more` so a filtered caller can page.
- `StateStore.setResolved` (optional), implemented by `createStateStore` and
  `createMemoryStateStore`.
- DETECTOR: `POST /api/artifacts/<id>/resolve` with the publish key answers 404 from the host's
  router (no route file), or the feed's rows have no `resolved` key: 0.32.0 or earlier.
- REMEDY: update the dependency and add `app/api/artifacts/[id]/resolve/route.ts` exporting
  `POST` delegating to `RESOLVE`. A host with its own `StateStore` implements `setResolved`, or the
  route answers 501. No index or data migration: an open thread is one with no `resolved`.
- Tests: `routes/resolve.test.tsx` (anonymous and signed-in non-admin refused, the comment's own
  writer refused; owner, admin, publish key and publisher pass allowed; origin and JSON for the
  cookie path; note length and lines; a reply resolves its thread; reopen; 501s; readers and the
  writer shown the resolution; a forged `resolved` refused; an edit keeps it; the feed's field,
  `open=1`, `cursor`), `artifacts/comments.test.ts` (note rules, `resolutionOf`),
  `reader/comment-layer.test.tsx` (muted pin, no box, open count, collapsed line, expand, owner
  Resolve and Reopen post the route, a reader gets neither, an edit never sends `resolved`),
  `routes/publisher-pass.test.tsx` (RESOLVE takes a pass exactly as the key), and `check-packed`
  (the tarball resolves through the fixture's route, the feed carries it, `open=1` drops it).

## 0.32.0

**The page's owner and the hub's admins always get past a locked page's door** (the operator, 2026-10-11).
Before, an admin who set a page to "only the list" without being on it landed on the door at their
next reload. `decide()` takes a fourth argument, `staff`, which opens the page with
`why: 'staff'`; the page, the agreement, the reading heartbeat and the state API all pass it.

**Play from here stays inside the page's text column.** 0.31.1 bounded the bar by clipping
ancestors, but the company host's card does not clip that way, so the pill still ran 2px past the
card's edge at iPhone width. It is now also bounded by the narration root, the page as the reader
sees it.

- DETECTOR: as a hub admin not on a list-only page's list, open it: the door means 0.31.1. At iPhone
  width on the company host, tap a word at the right edge: a pill past the card's edge means 0.31.1.
- REMEDY: update the dependency. A host passing `admins` or `ownerEmail` needs nothing else.
- Tests: `reader.test.ts` (staff opens signed in, never signed out), `gated.test.tsx` (an admin and
  the owner read a list-only page they are not on; anyone else is still refused),
  `artifact-reader-controls.test.tsx` (the bar stays 8px inside the text column).

## 0.31.1

**Play from here stays inside the page card, not only the screen.** 0.30.2 kept the bar inside
the screen, but the company host draws the page in a rounded card that clips its content, so the
bar's right end was still cut off at the card's edge.

- The bar is bounded by every ancestor that clips (any overflow other than visible) as well as the
  screen.
- DETECTOR: at iPhone width on the company host, pause and tap a word at the right edge. A pill
  whose right end is cut off means 0.30.2.
- REMEDY: update the dependency.
- Tests: `artifact-reader-controls.test.tsx` (a clipping card 10 to 380px keeps the bar's right edge
  at 372px or less).

## 0.31.0

**The owner and admins change a page's share and comment settings from the page menu, and a later
publish of the same file no longer undoes it.** Release 2 of the page menu design. Until now these
settings changed only by editing front matter and republishing, so an admin on a phone could see a
page's settings (on hosts that drew their own panel) but not change them.

- Two items for the owner and the hub's admins: **Share settings** (who can open it: anyone with the
  link, any Freedom account, only the list; the list, add or remove an email; a password on or off,
  with the link carrying the key and a Copy button; read-only lines on what a stranger and search
  engines see) and **Comment settings** (who can comment: anyone, signed-in readers, nobody; who
  reads them: the owner and admins, or every reader). Each opens a sheet on a phone, a panel on a
  desk. A save reloads the page and reopens the sheet saying "Saved".
- `GET|POST /api/artifacts/<id>/settings` (`SETTINGS`): the reader grant naming `ownerEmail` or
  one of `admins`, nobody else (401 signed out, 403 otherwise, before the page is looked up; the
  publish key is not accepted). A POST must be same-origin JSON. Validated; unknown fields refused.
- `ArtifactStore.setSettings(id, patch)`, implemented by `createArtifactStore`: access, password,
  comments and their visibility in place, the comments slot added to or removed from `state`, no
  new version.
- **Settings changed on the page win.** Each publish records what the file said about `access:`,
  `password:` (as a hash), `comments:` and `comments_visible:` (`declared`); the next publish
  changes a setting only when the file's line differs from that. Access already ignored a file that
  named none; this extends the idea to a line the file still carries, and to the password and
  comments. `settleOnPublish` and `applySettingsPatch` are exported.
- `shareFacts` (route config): a host's own read-only rows for the Share settings sheet, replacing
  the package's two.
- DETECTOR: signed in as an admin, open the page menu. No "Share settings" item means an older
  version, or a store without `setSettings`. A host route file is needed at
  `app/api/artifacts/[id]/settings/route.ts`; without it a save answers 404.
- REMEDY: update the dependency and add the route file (`GET` and `POST` delegating to `SETTINGS`).
  A host that drew its own share-settings panel on the page can remove it and pass its facts
  through `shareFacts`. Pages published before 0.31.0 behave as before until their next publish.
- Tests: `artifacts/settings.test.ts` (the page-wins rule, every setting, legacy records),
  `artifacts/store.test.ts` (setSettings round trips; a republish of the same file keeps the page's
  change; a changed line wins), `routes/settings.test.tsx` (visitor, reader, owner, admin; CSRF;
  validation; each setting round-trips; the list and key handed to nobody else; menu items by role;
  `shareFacts`), `reader/settings-sheet.test.tsx` (sheets show current values, a save posts only
  what moved, the list, reopen after reload), and `check-packed` (the tarball's endpoint, items and a
  password set from the menu shutting the page). Driven in headless Chrome at 390x844 and 1280x800
  against the packed fixture: open the menu, Share settings, change access, save, reopen, ⋯ still
  reachable.

## 0.30.2

**Play from here is kept inside the screen on a host that insets the page.** 0.30.1 clamped the
bar in page coordinates, but it is placed in its container's, so on the company host (whose card is
inset from the screen edge) a word near the right edge still pushed the pill past it.

- After it renders, the bar measures where it actually landed and moves back inside the screen, once
  per tap.
- DETECTOR: at iPhone width on a host with an inset card, pause and tap a word at the right edge.
  The pill running off the screen means 0.30.1.
- REMEDY: update the dependency.
- Tests: `artifact-reader-controls.test.tsx` (a bar landing 30px right of its placement is moved
  inside a 390px screen). Checked on the live page at iPhone size with Playwright.

## 0.30.1

**Play from here is one compact pill that stays on screen.** A word tapped near the right edge put
the bar half off the screen, so its label wrapped to three lines inside a pill inside a pill, with
an emoji play glyph that iOS draws as a picture.

- One pill in the page's accent color, the UI font, 13px, never wrapping, a drawn play triangle, and
  the close button inside the same pill.
- Placed under the tapped word and clamped inside the screen.
- DETECTOR: on a phone, pause and tap a word near the right edge. A three-line bubble means 0.30.0.
- REMEDY: update the dependency.
- Tests: `artifact-reader-controls.test.tsx` (no emoji, no wrapping, kept inside a 390px screen).

## 0.30.0

**Every page has a page menu: one small "⋯" button, top right, whose items depend on who you are
to the page.** Release 1 of the approved design. Things that floated around the page on their own
(the History link, the comments on/off switch, sign in) now also have one always-findable home.

- A 36px round button fixed top right on every page, past version and door, themed with the
  page's variables, labelled "Page menu". It opens a sheet on a phone and a popover on a desk;
  a tap outside or Escape closes it.
- First line, the role: "Not signed in", "Signed in as Dana", "… · not on this page's list" at a
  gated door, "… · owner of this page" (`ownerEmail`), "… · admin of this hub" (`admins`).
- Items, absent (never greyed) when a role cannot use them: **Share** (the phone's share sheet,
  else copy with "Link copied"; on `invite` pages with "Only people on the list can open it."; on
  password pages for the owner and admins only, the link carrying `?key=`), **Show / Hide
  comments** (only where shared comments are on, kept in sync with the comment panel's own toggle),
  **Sign in** (back to the exact address, hash included) / **Sign out**, **Version history**
  (whoever `history` allows, admins by default), **Copy the markdown** (owner and admins: the
  published front matter and body, ready to republish).
- The History control left the "Version N · Updated" line, which stays for everyone; the version
  list stays in the server markup, hidden, for readers with scripts off.
- The server passes the menu only what this reader may use: the markdown source, a keyed share
  link and the version list never reach a page rendered for anyone else.
- New exports from `/reader`: `PageMenu`, `roleLine`, `menuItems`, `HistoryPanel`, `VersionList`,
  `VersionHistory`, and the page bridge (`requestPins`, `announcePins`, `signInBack`).
- DETECTOR: open any page. No round "⋯" button in the top right means 0.29.0 or earlier.
- REMEDY: update the dependency. No config change; set `ownerEmail` and `admins` for the owner and
  admin items, `signInOrigin` for Sign in.
- Tests: `reader/page-menu.test.tsx` (role line per role, items per role, share copies on a desk
  and uses the sheet on a phone, a refused or hung share/clipboard still answers, invite note,
  copy markdown, sign-in returns with the hash, history panel, closing, two-way sync with the
  comment layer), `routes/page-menu.test.tsx` (role and items per role and access level, password
  share only for admins, the markdown source and version list never handed to non-admins). The
  0.15.0 golden was regenerated on purpose: the History control moved into the menu marker.
  `test:packed` green, with the menu marker checked in the built fixture.

## 0.29.0

**The "comment can't be shown" notice is a readable card with a way in.** 0.28.0 drew it as a pill
across the top of the page, over the title, and told a signed-out reader to sign in with nothing to
press.

- A card at the top of the screen, inset from the edges, at most 24rem wide, with the message, a
  close button and, for a signed-out reader, a **Sign in** button.
- Sign in returns to the exact address, `#comment-<id>` included, so the reader lands on the
  comment once signed in.
- DETECTOR: open a link to a comment you cannot see, signed out. A pill with no button means 0.28.0.
- REMEDY: update the dependency.
- Tests: `comment-layer.test.tsx` (the Sign in link returns to the comment's address). `test:packed`
  green.

## 0.28.0

**A link to a comment opens for the page's admins, and says so when it cannot.** On an owner-only
page (`comments_visible: owner`, the default) the state API showed every comment to exactly one
person, `ownerEmail`. An admin opening a comment's link (the link in every comment notification)
got the page with nothing to scroll to, and nothing said why.

- `StateRoutesContext.admins` (passed from `ArtifactRoutesConfig.admins`, which version history
  already used): admins, like the owner, read every comment with names and see the owner panel.
- The owner's view names an anonymous commenter by the name they declared (0.24.0's `by`),
  where it said "a reader".
- A `#comment-<id>` link to a comment this reader cannot see now shows a closable line: "That
  comment can't be shown to you. Comments on this page are visible to its owner and admins", with
  "sign in if that is you" when signed out. It used to do nothing.
- DETECTOR: as an admin who is not `ownerEmail`, open a comment notification's link on an
  owner-only page. No pin and no thread means 0.27.0 or earlier.
- REMEDY: update the dependency; a host that sets `admins` needs no other change.
- Tests: `comments.test.tsx` (an admin sees every comment with names; the owner sees a declared
  name), `comment-layer.test.tsx` (an unseeable link says so). `test:packed` green.

## 0.27.0

**A page can play a Messages-app phone of real threads inline: the ```messages block.** The
second embedded player after ```simulator, so both now run through one embed mechanism.

```messages
chat: fritz            # optional: open on one chat; without it the chat list
caption: Fritz, in his own words.
height: 760px          # optional, default 760px
```

- The HOST names the player: new `ArtifactRoutesConfig.messagesEmbed` (an https embed page). The
  block draws as a lazy frame on `<embed>?chat=<id>`, with the caption under it; a host without it
  draws the caption alone, never the block as code. Malformed blocks are refused at publish.
- `simulator` and `messages` share `parseEmbedFence` and `embedSrc` (new exports, with
  `EMBED_KINDS`, `EmbedBlock`, `EmbedKind`); `parseSimulatorFence` and `simulatorSrc` keep working.
  `ArtifactMarkdown` takes `messages?: { embed }`.
- DETECTOR: a page with a ```messages block showing `chat:` as code means 0.26.0 or earlier, or no
  `messagesEmbed`.
- REMEDY: update the dependency and set `messagesEmbed`.
- Tests: `simulator.test.ts` (messages parse, optional chat, refusals, src with and without a chat),
  `render.test.tsx`, `widgets.test.ts`. `test:packed` green.

## 0.26.0

**Read-along that leaves the reader in charge.** A tap on any word started the audio, and while it
played the page scrolled back to the lit word every time it left the screen, pulling a reader who
had scrolled ahead back to the voice.

- A tap on a word while the audio is paused shows a small **Play from here** bar beside the word
  (it moves with the page, closes with × or Escape); pressing it plays from that word. A tap while
  it plays jumps straight there.
- The page follows the voice until the reader scrolls on their own (wheel, touch, or a scrolling
  key: arrows, Page Up/Down, Home, End, space outside a text field). It then stays where they are,
  and a floating **Back to the voice** button scrolls back to the lit word and resumes following.
  Pressing play, or tapping a word while it plays, also resumes following.
- New export `isUserScrollKey`.
- DETECTOR: on a narrated page, pause and tap a word. Audio starting at once means 0.25.0 or
  earlier.
- REMEDY: update the dependency. No config change.
- Tests: `artifact-reader-controls.test.tsx` (offer when paused and play from the word; jump when
  playing; scrolling while playing releases the page and the button brings it back; scrolling while
  paused changes nothing; the scroll keys). `test:packed` green.

## 0.25.0

**A page can play a Supersuit Session demo inline: the ```simulator block.** A book or guide that
wanted to show a session had to send readers away to another site.

```simulator
scenario: diane-meeting-prep
caption: Step into the hour before Diane's first meeting. Press Start.
height: 760px            # optional, default 720px
```

- Same syntax as the Superskills book's reader, so one block works in both. `scenario` is
  lowercase letters, digits and dashes; `caption` is required; `height` is `NNNpx`. A malformed
  block is refused at publish with the line, like a checklist.
- The HOST names the demo: new `ArtifactRoutesConfig.simulatorEmbed` (an https embed page, e.g.
  `https://example.com/simulator/embed`). The block draws as a lazy-loaded frame on
  `<embed>?scenario=<id>&timeline=off`, with the caption under it. No default: a host without a
  demo draws the caption alone, never the block's source as code.
- New exports `parseSimulatorFence`, `simulatorSrc`, `SimulatorBlock`; `ArtifactMarkdown` takes
  `simulator?: { embed }`.
- DETECTOR: publish a page with a ```simulator block. A code block showing `scenario:` means the
  host is on 0.24.0 or earlier, or has not set `simulatorEmbed`.
- REMEDY: update the dependency and set `simulatorEmbed` in the host's routes config.
- Tests: `simulator.test.ts` (parse, defaults, refusals with lines, https-only embed),
  `widgets.test.ts` (refused at publish, passes when well formed), `render.test.tsx` (frame when the
  host names a demo, caption only when not, never a code block). `test:packed` green.

## 0.24.0

**A reader is asked for their name when they comment, so the owner can credit the feedback.**
Comments from readers without an account arrived as "a reader", with nothing to thank or follow up
with.

- The comment card shows `Your name, so <owner> can credit your feedback` above the share switch
  when the reader is not signed in and is sharing with the owner. It is optional; a comment
  without it still saves, as "a reader". The name is remembered on the device
  (`localStorage` key `artifacts:comment-name`), so the next comment is already signed.
- `CommentValue` gains `by?: string` (one line, at most 80 characters, trimmed; a blank one is
  dropped). New export `MAX_COMMENT_NAME_CHARS`. A signed-in reader's account name always wins.
- The shared thread shows the declared name where it used to show "a reader", and the publisher's
  `/responses` (JSON and CSV) carries it in `name` for an anonymous row, so feeds that already read
  `name` (an owner's comment notifications) credit the reader with no change of their own.
- DETECTOR: open a page with `comments: anyone` while signed out and select text. No name field
  in the card means the host is on 0.23.0 or earlier; a comment posted with `by` is refused as
  "a comment is { anchor, body, version, parent? }" on those versions.
- REMEDY: update the dependency. No route or front-matter change.
- Tests: `comments.test.ts` (keeps, trims, drops blank, refuses long or multi-line names),
  `state-view.test.ts` (declared name shown, account name wins, responses and CSV carry it, "a
  reader" when none), `comment-card.test.tsx` (asked when signed out and sharing, remembered,
  passed to save; not asked when signed in or for a personal note). `test:packed` green.

## 0.23.0

**A checklist can keep its ticks in the cloud, shared by everyone on the page.** Two people
walking one list on a call each saw only their own browser's ticks: 0.22.0 kept ticks in
`localStorage`, and Send hands one reader's set to the owner rather than to the other reader.

- New fence setting `sync: anyone | signed-in` (who may tick). One block saying it makes every
  checklist on the page one shared set, kept in the page's `checklist` slot declared `shared`
  (shape one). Blocks that disagree on `sync`, and `send` on a page that syncs, are refused.
- The server checks a synced set against every checklist item on the page (the 0.22.0 check took
  only the first block with `send`). New exports `checklistAnswerIds`, `checklistSyncs`.
- The widget holds one store per page, shared by all its blocks: reads the newest shared set on
  load, posts the whole page-wide set 400ms after a tick, polls every 4s while the tab is visible,
  and shows "Synced" / "Saving…" / the error after the count. Last write wins on the whole set.
  A host with no state store (501), a page with no slot (404) or a failed first read falls back
  to `localStorage` exactly as before.
- No route change: the route's existing `checklist.send` (host keeps answers, page declares the
  slot) turns sync on for a page whose checklists sync.
- DETECTOR: publish a page whose checklist says `sync: anyone`. "the checklist block has an unknown
  setting: sync" means the host is on 0.22.0 or earlier.
- REMEDY: bump. Pages without `sync` render and behave exactly as before.
- Tests: the grammar accepts and refuses `sync`; multi-block ids validated server-side (an id from
  the second block accepted, an id no block draws refused); disagreeing blocks and send-with-sync
  refused; the slot declared shared; an anonymous reader on an unlocked password page posts and a
  second browser reads the set, then the reverse; the widget reads the newest shared set into
  every block with one request, posts the page-wide set after a tick, takes another reader's
  untick on the next poll, and falls back to storage on 501. Picking the newest set and checking
  ids page-wide were each broken on purpose and went red.

## 0.22.0

**A page can carry a checklist a reader ticks off and comes back to.** A per-person Mac setup
page that remembers its ticks could not be published: the renderer escapes raw HTML (rightly),
and a ```` ```checklist ```` fence was refused at publish as a widget not yet drawn, so each prep
page went out as its own one-off site instead of on the operator's host.

- New widget `checklist`: items with stable ids (`{#id}` or the slug of the text, numbered on a
  repeat), indented descriptions drawn as markdown with raw HTML escaped, ticks kept in the
  reader's `localStorage` under `artifact-checklist:<page>:<item>` (storage that throws costs only
  the memory), "n of m done", and 44px rows. Several per page.
- Optional `send: signed-in | anyone` in the fence: a Send button writes `{ done: [ids] }` to the
  page's own `checklist` slot (shape one, private), which the owner reads through `/responses`.
  The server refuses ids that are not that checklist's. Drawn only on a host with a state store.
- `sms:` and `tel:` links now work on every page (react-markdown's default dropped them), and open
  without `target="_blank"`. Everything else still goes through the default transform.
- `ArtifactMarkdown` takes `checklist={{ artifactId, send, owner, accent }}`; the route passes it.
  New exports: `checklistsOf`, `checklistSendIds`, `mergeChecklistState`, `parseChecklistFence`,
  `checkChecklistValue`, `checklistStorageKey`, `CHECKLIST_SLOT`, `artifactUrlTransform`.
- DETECTOR: publish a page with a ```` ```checklist ```` fence. "the checklist widget is not
  available in this version" means the host is on 0.21.0 or earlier.
- REMEDY: bump. A page with no checklist renders byte for byte as before (the 0.15.0 golden still
  passes unchanged).
- Tests: the fence grammar and every refusal with its file line; ids page-wide; the slot a Send
  declares; the component's ids and count; raw HTML in an item and a description stays text; a
  page with no checklist identical with and without the new prop; ticks saved by page and item id
  and back after a remount; blocked storage; Send's body and its sign-in answer; the route taking
  only that checklist's ids and `/responses` reading it; sms/tel links and `javascript:` still
  dead; and the packed fixture drawing and posting one. Each was broken on purpose and went red.

## 0.21.0 (2026-10-08)

**A page's past versions are for its admins.** Every reader who could open a page could also open
its History and read every earlier version at `/<id>/v/<n>`, so a passage edited out of a page
(a name taken out, a figure corrected) stayed readable one click away.

- New config `admins` (sign-in emails) and `history: 'admins' | 'everyone'`. The default,
  `'admins'`, shows the History control and serves `/<id>/v/<n>` only to a signed-in reader whose
  email is `ownerEmail` or in `admins`, compared without case. To everyone else the control is
  absent and a past version is not found. "Version N · Updated <minute>" still shows to everyone.
- DETECTOR: after the bump, a reader who is not an admin no longer sees "History" under a page's
  summary. A host that configures neither `ownerEmail` nor `admins` hides history from everyone.
- REMEDY: pass `admins` (and `ownerEmail`) for the people who should keep seeing history, or
  `history: 'everyone'` to keep the 0.20.0 behaviour.
- Tests: signed out, a signed-in non-admin, the owner in another case and a listed admin, a past
  version 404ing for non-admins, nobody configured, and `'everyone'` restoring the old page. The
  earlier version and golden tests pin `history: 'everyone'`, so they still prove 0.20.0's page.

## 0.20.0 (2026-10-07)

**A host can hear when a confidential page is read.** The reader record answered `GET /reads`
when asked and told nobody when it changed. One generic hook and one pure function close that,
and the package still sends nothing anywhere.

- New config `onReaderEvent(event)`: called after a reading heartbeat is recorded (`visit`),
  after a signed-in person is refused at the door (`refused`, after the refusal is on the
  record), and for every listed reader of every gated page when the host calls the new
  `routes.sweepReaders()` (`sweep`, for a daily job). The event carries the page, the reader,
  their `summary`, their list `entry` (with `addedAt`), and the page's `words` and `readSeconds`.
  Awaited; anything it throws is swallowed.
- New pure `readAlertsDue(...)` and helpers (`readSecondsFor`, `wordCount`, `localDay`, the
  thresholds as constants): first-open, refused, finished (90% scroll AND a third of the reading
  time at 230 wpm), came-back (a later local day), quiet (listed 3 to 14 days ago, never opened),
  each once per reader per page, never for `ignore`d addresses. First-open and came-back only
  fire within a day of the visit, so a host turning alerts on over old history is not flooded.
- `ReaderSummary` gains `lastStarted`; `ReadersStore` gains optional `listed()` (the Firestore
  store implements it), so a store written earlier still type-checks.
- DETECTOR: a host that passes `onReaderEvent` and gets a type error is on 0.19.x.
- REMEDY: bump. Nothing changes for a host that does not pass the hook: no extra reads, and a
  refusal is recorded exactly as before.
- Tests: every alert rule, its once-only guard, the ignore list, the local-day zone, the quiet
  window; the hook's payload for a beat, a refusal (ordered after the flag) and a sweep; a
  throwing or rejecting sink costs the reader nothing; no extra reads without the hook. Each rule
  was broken on purpose and went red.

## 0.19.0 (2026-09-30)

**A code block has a copy button, and it wraps.** Both were found on one page: an operator
published a setup page to open on somebody else's laptop, where a paste-in briefing WAS the page,
and there was nothing to press and nothing readable to select. The block rendered 9,089px wide
with every line clipped at the right edge, because a fence here usually holds prose written as
one long line per paragraph and `white-space: pre` does not wrap those.

`render.test.tsx` had a case called *gives fenced code a copy affordance* that only ever checked
for the `data-artifact-code` attribute the affordance would hang on, so the host shipped with the
hook and no button and the suite stayed green.

- New client component `CodeCopy` (`reader/code-copy.js`), mounted by `ArtifactMarkdown` only when
  the markdown holds a fence. It reads the `<code>`, never `pre.textContent`, so its own label
  does not land in the paste, and it falls back to a hidden textarea where `navigator.clipboard`
  is undefined, which is any page served over plain http.
- Fences render `whitespace-pre-wrap [overflow-wrap:anywhere]` with `pr-16` to clear the button.
  Soft wrapping inserts no characters, so what a reader copies is byte for byte what was written.
- DETECTOR: open any page with a fenced block. No button in its top-right corner, or a long line
  running off the right edge, means this version is not deployed.
- REMEDY: bump.
- Tests: one copy button per block and it copies that block; the label stays out of the paste;
  the no-clipboard fallback; nothing added twice and everything removed on unmount; the fence
  carries `whitespace-pre-wrap`; and the mount happens only when a fence is present. The wrap
  test is red against 0.18.1.

## 0.18.1 (2026-09-29)

**On a phone, the Comment button sits at the top of the screen.** It used to appear just under
the selection, which is exactly where iOS draws its own Copy / Look Up menu, so the two fought for
the same tap (the operator, on an iPhone: *"I keep trying to fight with the Apple pop-up"*). With a
coarse pointer the button is fixed at the top, below the safe area; a mouse keeps it by the text.

- New export `onTouch()` from the comment layer (the `(pointer: coarse)` test it uses).
- DETECTOR: on a phone, the Comment button appears beside the selection.
- REMEDY: bump.
- Tests: a GUARD that a coarse pointer puts the button at the top (`data-comment-chip-at="top"`,
  fixed, below `safe-area-inset-top`); the mouse test asserts `selection`.

## 0.18.0 (2026-09-29)

**No page is ever read by the browser's own voice, and a page can turn its audio off.** 0.10.0
made a page with no recorded narration read itself with `speechSynthesis`, which on a phone is
Safari's built-in voice. The operator heard it on a letter going to a partner: *"NEVER PUT
DEFAULT SAFARI VOICE DICTATION. ALWAYS KOKORO OR IF I WANT TO SPEND MONEY 11LABS."* A page is
now read by the audio recorded at publish, or it has no player at all.

And *"add ability to disable audio"*: `voice: none` on a republish removes the page's stored
narration, timings and hash, so the player goes too. Before this, an update merged fields, so a
recording survived every republish that did not mention it and there was no way to take it off.

- Removed: `BrowserReader`, `planSentences`, `wordAt`, `sentenceOf`, `fromWord`,
  `MAX_SENTENCE_WORDS` from `./reader`. Nothing in a host should have mounted them directly.
- DETECTOR: an un-narrated page that shows a player bar, or any `speechSynthesis` in `lib/`.
- REMEDY: bump. To silence a page, republish it with `voice: none` (a publisher that sends it;
  Freedom's publish-artifact does from the release after this).
- Tests: route GUARDs that an un-narrated page, and one whose timings fail, mount no reader; store
  tests that audio survives a silent republish and `voice: none` clears it; `check-packed` fails if
  the tarball carries `speechSynthesis` or the fixture page mounts a player. The default-pages
  golden was regenerated on purpose: the only change is the removed browser-reader element.

## 0.17.0 (2026-09-29)

**A host can accept a signed, hour-long publisher pass wherever it accepts the publish key.** A
shared key cannot be self-served and cannot be revoked for one person without rotating it for
everyone. New routes config `publisherSecret` and `publisherHost`: when both are set, every
publish-key route (publish, read, delete, versions, access, reads, assets, upload, responses, the
comments feed) also accepts `Authorization: Bearer p1.<payload>.<sig>`, a pass naming one person
and this host, signed with the reader pass's HMAC scheme under its own domain
(`artifact-publisher`). New exports `mintPublisherPass`, `verifyPublisherPass`,
`PUBLISHER_PASS_TTL_SECONDS` (3600), `isPublisherAuthed`. `isPublishAuthed` is unchanged.

- DETECTOR: none needed. A host that sets neither field refuses every pass and takes its key
  exactly as on 0.16.0.
- REMEDY: nothing, unless you want admins to publish without the key: set both fields, and have
  your sign-in side mint passes for the people it vouches for.
- Tests: the pass vector pinned byte for byte; a valid pass for the right host gets exactly what
  the key gets on every publish-key handler; wrong host, expired, bad signature, a reader pass
  (`a1`) and a grant (`g1`) are refused on every handler; a `p1` pass never verifies as a reader
  pass or grant; a host missing either field refuses a pass and still takes its key. Broken on
  purpose twice and failed: the host check removed (11 failures), and the comments feed left on
  the bare key check (its pass case failed).

## 0.16.0 (2026-09-29)

**A brand pack can draw a page's structure, and one page can wear a pack of its own.** Four new
optional `BrandPack` fields: `Cover` (the title block), `Article` (what holds the cover and body),
`Section` (each top-level section, with its index, count and the outline, for a break before it
or a wrapper around it) and `figure(src, alt)` (a component in place of an image or embed). New
routes config `packs` (by name) and `packFor(artifact)`, and front matter `pack: <name>`.

- DETECTOR: none needed. A pack that uses none of the new fields renders exactly as on 0.15.0,
  pinned by a golden rendered from 0.15.0 itself (`src/routes/__golden__`).
- REMEDY: nothing, unless you want a page drawn differently: set the fields on a pack of your
  own and register it with `packs` or choose it with `packFor`.
- Tests: the golden (default and wrapped packs, current page and a past version); each extension
  point; a claimed image replacing its paragraph and an unclaimed one untouched; `pack:` by name,
  an unknown name, `packFor` ahead of front matter, other pages untouched, the share card following
  the page's pack; `pack:` parse and refusals and the store round trip; and the read-along: a page
  rendered through all four has exactly the narrated words. Each was broken on purpose once and
  failed (figure left speakable, sections not split, cover and article ignored, `packFor` and
  `pack:` ignored, `pack` not cleared on republish).

## 0.15.0 (2026-09-29)

**A reader signed in with the wrong Google account can change it.** Before, "Sign out" only
cleared this host's grant; the sign-in authority still held the Google session and vouched for
the same account again, so the reader looped back as the wrong person. Now:

- `GET /api/reader/leave?to=/<id>&switch=1` clears the grant and redirects to
  `<signInOrigin>/artifact/sign-in?to=<page>&switch=1`. Without `switch` it still lands on the page.
- `signInUrl(origin, page, { switchAccount: true })` builds that URL.
- The refusal door, the agreement and the confidential banner say "Use a different account" and
  link to the switch.
- An open page now shows a signed-in reader "Signed in as <email> · Use a different account ·
  Sign out" under the version line (not spoken). Before, it showed nothing at all.

- DETECTOR: a reader on a page of yours reports they cannot switch Google accounts.
- REMEDY: bump, AND make the host's `/artifact/sign-in` honor `switch=1` by signing its Firebase
  user out before vouching (and ask Google with `prompt: 'select_account'`). A host whose sign-in
  ignores `switch` still loops.
- Tests: the switch URL, LEAVE with and without switch (grant cleared, redirect, off-host `to`
  refused), the three gated surfaces linking the switch, the open-page reader line present when
  signed in and absent when not.

## 0.14.0 (2026-09-28)

**A page can say who it is for.** `to: Isaiah` in front matter reads "For Isaiah" in three
places: after the kicker on the page (not spoken), in the link preview's title ("For Isaiah:
<title>", og:title, twitter:title and <title>), and as a line above the title on the share card.
1 to 60 characters, one line; a republish without it clears it. Past versions keep the name they
were published with. `audience:` is unchanged: stored, never shown.

- DETECTOR: a page with `to:` whose preview does not name the reader.
- REMEDY: bump; publishers must forward `to`.
- Tests: parse and refusals, store round trip and clear-on-omit, the kicker on open, password,
  gated and version pages, the three metadata titles, the share card markup and PNG, narration
  leaving the name out. Metadata title, share card prop and clear-on-omit mutation-checked.

## 0.13.0 (2026-09-28)

**A publisher can hear about new comments, and every comment has a link to itself.**

- `COMMENTS_FEED`: `GET /api/comments?since=<ISO with zone>`, publish key only. Shared comments
  across the tenant's pages, oldest first, at most 200, `at > since`: `{ now, comments: [{
  artifactId, title, entryId, parent, name, quote, region, body, transcript, audioUrl, at, link }] }`.
  `name` null means an anonymous reader. Personal notes never appear (the privacy test calls it).
  Comments on deleted pages are left out. Callers keep the last row's `at` as their cursor and
  use `now` only on a first run.
- Deep link: `/<id>#comment-<entryId>` scrolls to the comment and opens its thread, on load and
  on `hashchange`; a reply opens its parent's thread; an earlier-versions comment is highlighted.
- New optional `StateStore.slotSince(slot, after, limit)`; a store without it answers 501.
- DETECTOR: a host with no `/api/comments` route.
- REMEDY: bump; add `app/api/comments/route.ts` delegating GET to `COMMENTS_FEED`; create the
  Firestore composite index on `<base>State` (collection scope): `slot` ascending, `at` ascending.
- Tests: `comments-feed.test.tsx`, five deep-link tests, the privacy test, and the packed
  fixture reading a comment back through the feed. Since-exclusivity, the slot filter, the
  personal-note exclusion, reply-to-parent and the hashchange listener are mutation-checked.

## 0.12.1 (2026-09-28)

**Tapping into a comment box no longer zooms the page on iPhone.** iOS Safari zooms the page
when a text field under 16px takes focus, and leaves it zoomed. The comment card, the thread
reply box and the notes widget are 16px now (`NO_ZOOM_FONT`). Pinch-zoom is untouched.

- DETECTOR: on an iPhone, tapping the comment box zooms the page in.
- REMEDY: bump.
- Tests: `no-zoom.test.ts` scans every text field the reader and widgets draw, so a new field
  without the size fails the suite (mutation-checked).

## 0.12.0 (2026-09-28)

**Say a comment instead of typing it.** The comment card has a microphone. While you speak, a
browser with speech recognition (Chrome, Edge, Safari) fills the box live; when you stop, a host
that configured transcription replaces it with a better transcript unless you already edited it.
With neither, the recording is kept and the box stays yours to type in. Memos cap at 3 minutes.
The recording travels with the comment and plays back from the pin, the thread and `/responses`.

- Host config: `transcribe?: Transcriber`, with `deepgramTranscriber(key)` (Nova-3) and
  `openaiTranscriber(key, model?)` from `./artifacts`. The key never reaches the browser and never
  appears in an error.
- New handler `TRANSCRIBE` (`POST /api/artifacts/<id>/transcribe`): 404 when the host passed no
  transcriber, so the reader falls back to the browser; only readers who may write comments, or
  signed-in readers on their own notes; 20 per reader per page per hour.
- Recordings upload through the existing `UPLOAD` route with a signed PUT (`audio` in the body),
  under `comments/` or `personal/<hashed reader>/`; a comment may only name a `comments/` path and
  a note only its own reader's. Playback is by signed URL (`audioUrl` on rows). Reader audio has
  its own allowlist (webm, m4a, mp3, ogg; iPhone `audio/mp4` is stored as `.m4a`).
- Anonymous personal memos stay in the browser (IndexedDB) and move to the account on sign-in.
- The privacy test now covers personal audio: no publisher route returns it or its URL.
- DETECTOR: a comment card with no microphone.
- REMEDY: bump; add `app/api/artifacts/[id]/transcribe/route.ts` delegating to `TRANSCRIBE`;
  pass `transcribe` to get server transcripts; the bucket's CORS must allow `PUT` from the site
  origin with `content-type`, `cache-control` and `x-goog-content-length-range`.
- Tests: adapters against a stubbed fetch, the transcribe route (404, rate limit, refusal),
  upload path guards, the recorder (live transcript, host transcript vs an edited box, no-support
  path, the 3-minute cap, device-only memos), the extended privacy test. All key rules
  mutation-checked.

## 0.11.1 (2026-09-28)

**The comment controls draw in the page's colours.** The comment overlay is portalled onto
`document.body`, outside the wrapper that sets the `--a-*` theme variables, so on a dark page the
Comment chip and the Comment button rendered black text on the dark ground. The overlay now
carries the variables it finds around the page root (`themeVarsAround`), re-read when a `system`
page changes scheme.

- DETECTOR: on a dark page, the Comment button bottom right is hard to read.
- REMEDY: bump.
- Tests: `comment-layer.test.tsx` pins the variables on the portalled overlay (mutation-checked).

## 0.11.0 (2026-09-28)

**Comment on any part of a page.** Select text, or drag a box over anything that is not text
(an image, a table, a heading), and a comment card opens pinned to that spot. Pins sit in the
margin; a toggle hides them. Threads take one level of replies.

- **Shared comments** are per page: `comments: anyone | signed-in | off` (default `off`) and
  `comments_visible: owner | readers` (default `owner`). They ride the state core as a `many`
  slot named `comments`, so caps, rate limits, CSRF, sign-in migration and the agreement gate on
  confidential pages apply unchanged. A gated page forces `signed-in`. The owner, signed in with
  `ownerEmail`, sees every comment with names on the page; `/responses` returns them.
- **Personal notes** work on every page, for every reader. When a reader cannot share, the card
  says before they type: "Only you will see this. <owner> has not opened this page to comments,
  so this is a personal note. They won't see it." Signed-in readers' notes are stored in a new
  store no publisher route reads; anonymous readers' notes never leave the device.
- **Anchors survive a republish**: text by quote plus 32 characters of context, regions by a
  content-hashed block id (`data-block` on every rendered block) and fractions of that block.
  A comment whose spot is gone is listed under "Comments on earlier versions".
- State API: `op: replace` edits your own entry (optional `StateStore.replace`; a store without
  it answers 501); deleting someone else's comment answers 404. Slots gained an internal
  per-slot `writers` so `comments: anyone` can sit beside signed-in-only answers.
- DETECTOR: a host on 0.10.x.
- REMEDY: bump; pass `personal: createPersonalStore(db, base)`, `ownerEmail`, and add
  `app/api/artifacts/[id]/personal/route.ts` delegating to `PERSONAL_GET`, `PERSONAL_POST`,
  `PERSONAL_DELETE`. Without `personal`, signed-in readers' notes stay on their device.
- Tests: anchors (re-find after insertions, duplicates and deletions; block ids stable across
  unrelated edits), comment validation, replies, owner view, `comments: off` refusing a write with
  the UI bypassed, the comment layer and card (the warning line, the share switch, device notes,
  pins, the earlier-versions list), and `personal-privacy.test.tsx`, which calls every handler the
  factory returns as publisher, owner and nobody and fails if any of them returns a personal note.
  The packed fixture posts a comment and reads it back through `/responses`.

## 0.10.0 (2026-09-28)

**Every page can be read aloud.** A page with no recorded narration, or whose timings will not
load, now shows the same player bar and reads itself with the browser's own voice
(`speechSynthesis`), lighting each word from the engine's word-boundary events. It speaks one
sentence at a time, so a drifting engine (Safari on long passages) re-syncs at every sentence.
Clicking a word starts reading there. Browsers without speech synthesis show no bar, as before.
Pages with recorded narration are unchanged.

- New exports from `./reader`: `BrowserReader`, `PlayerBar`, `planSentences`, `wordAt`,
  `sentenceOf`, `fromWord`. `./reader` is now a barrel (`src/reader/index.ts`); everything
  importable before still is.
- `wrapWords` is idempotent, so two readers can never wrap a page twice.
- DETECTOR: an un-narrated page with no player bar.
- REMEDY: bump; nothing to republish.
- Tests: `speech-plan.test.ts` (sentence plan, 60-word cap, block starts, boundary mapping),
  `browser-reader.test.tsx` against a stubbed `speechSynthesis`, route tests for which reader
  mounts, and the packed fixture's un-narrated page mounting the browser reader.

## 0.9.0 (2026-09-27)

**A host can word its own sign-in door.** `signInNote` on `createArtifactRoutes` replaces the
door's line on a gated page. The default still names the Freedom account, so every host that
passes nothing reads exactly as before. A host that signs readers in itself, rather than through
a Freedom account, needs the door to say so, or readers are told to use an account they do not
have.

- DETECTOR: a host whose `signInOrigin` is not a Freedom account service, and whose door still
  says "your Freedom account".
- REMEDY: bump and pass `signInNote`.
- Tests: `gated.test.tsx` pins the default line and a host's own line replacing it.

## 0.8.0 (2026-09-27)

**Pages play audio clips.** `![caption](clip.mp3)` renders a captioned player with native
controls, the way `![alt](x.mp4)` already renders a video. An annotated conversation, a voice
note, or a quote meant to be heard can now sit in the prose it belongs to, instead of on a
second page or a download link. mp3 was already an accepted asset type; nothing rendered it.

- `preload="none"`, never `autoplay`: a page of twenty clips fetches nothing until one is pressed.
- The alt is the clip's caption, shown above the player and escaped as text.
- DETECTOR: a page with an `.mp3` in image syntax that renders a broken image.
- REMEDY: bump; republishing is not needed, the markdown is rendered on request.
- Tests: `render.test.tsx` pins the audio element, its attributes, the caption and the escaping.

## 0.7.1 (2026-09-27)

**The narrator reads the subtitle.** `narrationText` built the spoken text from the title, the
summary and the body, while the page renders a `subtitle:` between the title and the summary with
no `data-nospeak`. So the audio skipped the page's first line under the title, and the highlighter
expected words the narration never said.

- `narrationText` takes an optional `subtitle` and reads it second; the narration-text route
  passes it.
- DETECTOR: a page with a `subtitle:` whose audio goes straight from the title to the summary.
- REMEDY: bump, then republish the page so its narration is regenerated (the spoken text changed,
  so the narration hash no longer matches and the publisher re-narrates).
- Tests: `narration.test.ts` pins title, subtitle, summary, body order.

## 0.7.0 (2026-09-27)

**A real version history: every page names its version, lists every version with its change note,
and serves each past version at its own URL.**

- The line under the summary reads "Version N · Updated <minute> · History". History opens a
  panel (`VersionHistory`, a client component) drawn through a portal on `document.body` like the
  definition layer, so it never reflows the page: a bottom sheet above the narration bar on a
  phone, a side panel on a desk. Each row is the version number, the exact minute in the reader's
  zone, and the note. Authors were hand-writing "Version history" sections at the end of their
  markdown; the store already kept every version, so the page now shows them.
- Past versions render read-only at `/<id>/v/<n>` (`VersionPage`, `generateVersionMetadata`) under
  a banner, "You are reading version N of M", linking the current page. Same password and
  confidential gate as the page, looked up only after the gate opens; no narration, no answers,
  no view counted. The current number redirects to the page; anything else missing is a 404.
- A change note travels with each version: `?note=` on the publish POST or `change:` in the
  front matter. None given, none stored. A note identical to the one it replaces is dropped as a
  stale front matter line.
- `?amend=1` finishes the same publish, so a publisher's image and narration POSTs no longer mint
  two or three versions per publish; a republish with an unchanged body and no note is not a new
  version either. History docs now keep the title, subtitle and summary they were published with.
- New store methods `history`, `version`, `setNote` (optional on the interface); new route
  `VERSIONS` (`GET` lists, `POST {version, note}` backfills a note); `safeReturnPath` accepts
  `/<id>/v/<n>` so signing in from a past version returns to it.
- **DETECTOR:** a page whose line under the summary has no "Version N", or a markdown file ending
  in a hand-written "Version history" section. A host with no `app/[id]/v/[n]/page.tsx` 404s
  every History link.
- **REMEDY:** take 0.7.0, and add two route files: `app/[id]/v/[n]/page.tsx` (default
  `VersionPage`, `generateMetadata` = `generateVersionMetadata`) and
  `app/api/artifacts/[id]/versions/route.ts` (`GET`, `POST` = `VERSIONS`). Publishers pass
  `note=` on the first POST and `amend=1` on the ones that follow it.
- **Tests:** `store.test.ts` (notes ride and move to history, none invented, stale note dropped,
  unchanged body and amend make no version, listing without bodies, one version, legacy array,
  backfill), `versions.test.tsx` (header line, banner, no narration or view, redirect, 404s, gate
  parity for password and confidential pages case by case, no history leaked through a door,
  sign-in returns to the version, the API, note and amend reach the store),
  `version-history.test.tsx` (portal on body, no text change, rows and links, close paths),
  `reader.test.ts` (return paths), `front-matter.test.ts` (`change:`). Mutation-checked: removing
  the gate for versions fails four parity tests; dropping the stale-note rule and the current
  redirect each fail their test.

## 0.6.0 (2026-09-27)

**"Updated" names the exact minute, in the reader's own time zone.**

- The line under an artifact's summary read "Updated September 27, 2026", so a page republished
  three times in one evening looked the same each time. It now reads "Updated September 27, 2026
  at 8:07 AM CDT": the server renders UTC, and a small client component, `UpdatedTime`, swaps in
  the viewer's zone once the page runs. The value is a `<time dateTime>` carrying the ISO stamp.
- New `formatUpdated(iso, timeZone?)` in `src/artifacts/updated-at.ts`; a bad value renders
  nothing rather than an invented time.
- DETECTOR: an artifact page whose "Updated" line has no clock time.
- REMEDY: take 0.6.0; nothing to configure.
- Tests: `updated-at.test.ts` (exact minute and zone, UTC default, bad input), verified red with
  the minute removed.

## 0.5.0 (2026-09-27)

**Inline definitions: a page can define its jargon, and a reader sees it in line.**

- New front matter key `definitions:`, a list of `Term | definition | optional link` (or a map).
  The first occurrence of each term in the prose renders with a dotted underline; hover (desk) or
  tap (phone) opens the definition, drawn by a new client component, `DefinitionLayer`, through a
  portal on `document.body`, so nothing in the paragraph opens or closes and nothing reflows. The
  store keeps the terms and a republish without the key removes them.
- The read-along reader skips `<style>` and `<script>` text (it used to wrap any text node, which
  would have turned an inline stylesheet into word spans) and a click on a defined term no longer
  seeks. Its bar carries `data-artifact-player` so an overlay can sit above it.
- Punctuation that continues a word across an element edge (`Edge` in a term, then `, which`;
  `**bold**,`) is wrapped as a tail of that word rather than a word of its own, so the
  highlighter's word sequence matches the narration's tokens. Found in WebKit, where a comma after
  a defined term had become an extra, clickable word.
- **DETECTOR:** a page with `definitions:` is refused as an unknown key before 0.5.0.
- **REMEDY:** update the dependency; no host change. A publisher that filters keys must pass
  `definitions` through.
- **Tests:** parsing both shapes and refusals; first occurrence only, whole words, case rules and
  every skipped context; the karaoke word spans are identical in number and order with and without
  definitions and equal the narrated words; a tap on a defined word is not a seek; the definition
  opens on `document.body` with the paragraph's markup unchanged, and closes on a second tap,
  Escape or a tap elsewhere; the store round-trips and clears the key.

## 0.4.7 (2026-09-27)

**A page of videos opens as fast as a page of text.**

- 0.4.6 marked every inline video `autoplay`, so all of them downloaded the moment the page opened
  (21 diagrams, 6.8 MB, competing with the text and narration on a phone). The markup now carries
  `preload="metadata"` and `data-artifact-video` instead, and a small client component,
  `VideoAutoplay`, mounted only on pages that embed an `.mp4`, loads and plays each video as it
  comes within a screen of view and pauses it when it leaves.
- **DETECTOR:** a page with many inline videos is slow to become readable on cellular.
- **REMEDY:** update the dependency; no host change.
- **Tests:** the markup no longer autoplays and preloads only metadata; `VideoAutoplay` plays a
  video only once it intersects, raises its preload, and pauses it when it leaves.

## 0.4.6 (2026-09-27)

**Pages play video: `![alt](x.mp4)` is a silent, looping, autoplaying inline video.**

- Animated WebP is decoded frame by frame on the CPU and stuttered on an iPhone at 24fps; video
  is decoded in hardware. Image syntax pointing at an `.mp4` now renders
  `<video autoplay muted loop playsinline>` with the alt text as its `aria-label`, in the same
  rounded frame an image gets. It is written as markup because React leaves `muted` out of
  server HTML, and iOS will not autoplay a video whose markup is not muted.
- `mp4` (`video/mp4`) joins the allowed asset types for `PUT_ASSET` and `UPLOAD`.
- **DETECTOR:** a published `.mp4` renders as a broken image, or its upload answers 415.
- **REMEDY:** update the dependency; no host change.
- **Tests:** an `.mp4` renders a muted, looping, inline, autoplaying video labelled by its alt
  text and a `.png` still renders an image; `d.mp4` maps to `video/mp4`.

## 0.4.5 (2026-09-27)

**The bubble ground looks as it did in 0.4.2, and stays smooth.**

- The palette and layout changes of 0.4.3 and 0.4.4 are reverted: the six original pastels, the
  original stacking and gradient. What stays is the performance fix, done differently: each bubble
  carries its own `filter: blur(40px)` on its own layer (`will-change: transform`), so it is
  rasterised once and slid, instead of one blur over the whole screen re-rasterised every frame.
  The hard-light blend stays off; side by side the render is indistinguishable.
- **DETECTOR:** the ground shows saturated magenta, teal or pink bubbles (0.4.3/0.4.4).
- **REMEDY:** update the dependency.
- **Tests:** the blur sits on the bubble, never on a full-screen wrapper; no blend; one bubble per
  default colour.

## 0.4.4 (2026-09-26)

**The glow stays on the cool-to-magenta arc.**

- 0.4.3's nine colours included coral, amber and lime, which put the warm half of the spectrum on
  the page and read as a rainbow. `GLOW_PASTELS` is now brand blue, magenta, teal, purple, pink,
  cyan, violet, sky and lavender: as many colours, none of them red, orange, yellow or green.
- **DETECTOR:** the animated ground shows orange, yellow or green.
- **REMEDY:** update the dependency. A pack that passes its own `backdrop.colors` keeps them.
- **Tests:** every default colour's hue sits between cyan and pink.

## 0.4.3 (2026-09-26)

**The bubble ground runs smooth on a phone, and the glow runs the whole spectrum.**

- The backdrop blurred the whole viewport (`filter: blur(40px)`) and hard-light blended every
  bubble, so each frame re-rasterised the full screen and stuttered on a phone. Both are gone:
  only `transform` animates, on its own layer (`will-change`, `translate3d`). The softness now
  comes from the gradient itself (`closest-side`, fading to zero inside the bubble), which also
  stops the gradients showing hard edges without the blur.
- `GLOW_PASTELS` grows from six washed pastels to nine saturated hues (blue, violet, magenta,
  rose, coral, amber, lime, mint, cyan), one bubble each, spread over the page so neighbours
  overlap at their edges instead of averaging to grey in the middle.
- **DETECTOR:** the animated ground stutters on a phone, or reads as grey-beige rather than colour.
- **REMEDY:** update the dependency. A pack that passes its own `backdrop.colors` keeps them.
- **Tests:** no full-screen blur or blend in the backdrop and `will-change:transform` present; the
  default palette has at least nine colours and renders one bubble per colour.

## 0.4.2 (2026-09-26)

**The read-along highlight waits for play.**

- The first word's timing starts at 0, so an untouched page sat with its first word lit before
  anything played. `ArtifactReader` now lights nothing until the first play or seek. The word
  choice is exported as `litWordIndex(words, now, started)`.
- **DETECTOR:** a narrated page shows its first word highlighted at 0:00 before play.
- **REMEDY:** update the dependency; no host change.
- **Tests:** nothing lit before start; the word under the playhead once started; nothing in a
  gap after a word ends.

## 0.4.1 (2026-09-26)

**Big files upload straight to the bucket.**

- A route handler on Vercel refuses a body over 4.5 MB (`FUNCTION_PAYLOAD_TOO_LARGE`), about five
  minutes of narration, so a long page's audio could never publish; `PUT_ASSET`'s own 16 MiB cap
  was never reached. New route `UPLOAD` (`POST /api/artifacts/<id>/uploads/<name>`, publish key,
  JSON `{ digest }`) returns a v4 signed URL and the headers to send; the publisher PUTs the bytes
  there, then calls again with `{ digest, done: true }`, which makes the object readable and
  returns its URL (409 if nothing arrived). The key is the same hashed name `put()` writes, with
  the same `immutable` cache header. `ArtifactAssets` gains optional `signUpload` and
  `finishUpload`; `createArtifactAssets` implements both. `storedName`, `hashedName` and
  `ASSET_DIGEST` are exported.
- **DETECTOR:** publishing a page whose narration is longer than about five minutes fails with
  `narration upload failed 413: ... FUNCTION_PAYLOAD_TOO_LARGE`.
- **REMEDY:** add `app/api/artifacts/[id]/uploads/[name]/route.ts` exporting `POST` that calls
  the routes' `UPLOAD`, the same shape as the assets route. The bucket's service account needs no
  new permission when the host signs with a service-account key. Until the route exists the
  publisher gets a 404 and falls back to `PUT_ASSET`.
- **Tests:** signing targets put()'s key with its cache header; finishing refuses a missing
  object; the route's refusals match `PUT_ASSET`'s, a bad digest is 400, and a host whose assets
  cannot sign answers 501.

## 0.4.0 (2026-09-26)

**Light and dark modes, a table of contents, and an animated ground.**

- **Modes.** `BrandPack` gains `light` (a second palette), `mode` (`light`, `dark` or `system`,
  default `dark`) and `backdrop`. A page may override the mode with `theme:` in its front matter.
  Every colour the page draws is now a CSS variable set by `BrandGround` for the mode, so `system`
  follows the reader's device. `freedomDefault` carries a light palette.
- **Table of contents.** Built from the page's `##` headings: a sticky rail in the left margin at
  `xl` widths, highlighting the section being read, and a closed "Contents" list above the body
  below that. Both are `data-nospeak`. It appears once a page has four sections; `toc: false`
  removes it and `toc: true` draws it from one. Every heading now carries its slug as an `id`,
  with or without the notes widget.
- **Bubbles.** `backdrop: { kind: 'bubbles' }` draws drifting colour behind the page in plain CSS,
  held still under `prefers-reduced-motion`. A pack with its own `Wrapper` draws its own ground
  and ignores `backdrop`.
- **Long words wrap.** The body is `break-words`, so a bare URL in prose no longer pushes a phone
  sideways (a 390px screen scrolled 7px on the first page checked).
- **DETECTOR:** a page's root carries `data-artifact-theme`; an open page with four sections
  carries `data-artifact-toc`. A host whose pages still show zinc-on-black text in a light mode is
  building from a Tailwind `content` list that does not scan this package's `lib/`.
- **REMEDY:** none required. A pack with no `mode` keeps its dark look, and `theme`/`toc` are new
  optional keys. A host whose publisher strips unknown front matter keys must forward `theme` and
  `toc` for pages to set them.
- **Tests:** theme CSS per mode and the fallback light palette; the ground, the wrapper-pack path
  and the backdrop; `theme` and `toc` parsed, refused, stored and cleared on republish; heading ids
  without notes; the route's mode and both contents placements.

## 0.3.0 (2026-09-25)

**Notes, the first widget.** A ```` ```notes ```` block in a page puts a small "note" control
beside every heading, so readers can leave notes on a section and, on a `shared` page, read each
other's. Poll, form and checklist follow in a later release.

- **Fence:** ```` ```notes ```` with an optional `visibility: private | shared` line. At most one
  per page. It declares slot `notes` of shape `many` itself, merged into `state:` at parse time
  (a page with no `state:` gets `writers: signed-in`, `visibility: private`), so the 0.2.0 state
  API takes notes unchanged. Refused at publish with the file's line number: a second block, a
  name, an unknown key, `tally`, a `notes` slot declared `one`, a visibility that disagrees with
  `state:`. `poll`, `form` and `checklist` fences are refused until they ship.
- **A note is `{ slug, heading, note }`**, checked by the server on a page with a notes block.
  Headings carry their GitHub-style slug as an `id`; the renderer finds each heading by its source
  line, so the slug on the page and the slug a note stores come from one derivation.
- **A renamed or removed heading keeps its notes**, shown under "Notes on earlier versions" with
  the heading they were left under, never attached to another section.
- **Narration skips the widget**: the fence is not spoken and everything drawn is `data-nospeak`.
- **Password pages with `state:`** now set the answer API's unlock cookie on every open, not only
  on `?key=`. Readers who unlocked such a page before 0.2.0 are no longer refused (the item parked
  in 0.2.0).
- **The replace-at-cap check** reads one document (`StateStore.hasOne`, optional, implemented by
  both shipped stores) instead of every answer on the page.
- **DETECTOR:** a page with a notes block published to a host with no state store gets `warning:
  this host keeps no answers` and draws no controls. A notes page whose readers see no "note"
  button beside its headings is on 0.2.0 or earlier.
- **REMEDY (hosts):** take 0.3.0. No new routes: the notes widget uses the 0.2.0 state routes
  (`app/api/artifacts/[id]/state/route.ts`), which a host must already mount. A host with its own
  `StateStore` may add `hasOne`; without it the old full read is used.
- **Tests:** `widgets.test.ts` (slugs, fence parsing, one per page, reserved widgets, merge,
  note shape, placement), `front-matter.test.ts` (line numbers in the file, the first real page's
  front matter), `render.test.tsx` (controls beside headings, fence never drawn as code),
  `widgets/notes.test.tsx` (jsdom: shared notes under their heading, earlier versions, posting
  appends `{ slug, heading, note }`, sign-in offer, removal, no-store host), `narration.test.ts`,
  `state.test.tsx` (note shape refused, shared read, `hasOne` path), `artifacts.test.tsx` (API
  cookie on every open, page wiring, publish refusal), `state-store.test.ts` (`hasOne`), and the
  packed fixture (a notes page draws its controls, a note posts and reads back, a malformed one is
  refused, the compiled widget keeps `'use client'`).

## 0.2.0 (2026-09-24)

**Reader answers.** A page can now take input from the people reading it. It declares named
slots under `state:` in its front matter, and readers' answers are kept per reader, beside the
pages, and handed back to the publisher. Nothing renders an answer UI yet: widgets (poll, form,
checklist, notes) and HTML pages are the next releases, and they are the first callers.

- `state:` in front matter: `writers` (`signed-in`, default, or `anyone`), `visibility`
  (`private`, default, `tally` or `shared`), and `slots` of shape `one` (one value per reader,
  replaced) or `many` (an append-only list per reader). A write to an undeclared slot is refused.
- Routes: `GET`/`POST /api/artifacts/<id>/state` for the reader, `GET`/`DELETE
  /api/artifacts/<id>/responses` for the publisher (publish key; JSON or `?format=csv`).
- A reader never receives an email or another reader's key. Shared `one` entries carry an
  opaque id. Tallies count signed-in and anonymous answers apart, because anyone can answer
  again by clearing a cookie. The publisher's CSV escapes cells a spreadsheet would run.
- Anonymous writers (on `writers: anyone` pages) get an HttpOnly `artifact_anon` cookie, limited
  to 30 writes a minute per page per client; their answers move to them when they sign in, on
  every page. A gated page (`access:`) always requires a signed-in reader the page is open to
  who has accepted the agreement. A password page needs its unlock cookie, which is now also
  set for the page's answer API.
- Limits: 8 KB per value, 16 KB per request, 200 `many` entries per reader per slot, 2000
  answers per slot per page, the newest 100 shared entries returned. Cross-origin posts refused.
- Republishing keeps answers; changing a slot's shape is refused (against the previous file and
  against stored answers). Adding and removing slots is allowed.
- **DETECTOR:** a page with `state:` published to a host without a state store gets
  `warning: this host keeps no answers` in the publish response, and its readers get 501.
- **REMEDY (hosts):** pass `state: createStateStore(db, '<base>')` to `createArtifactRoutes`,
  add `app/api/artifacts/[id]/state/route.ts` (GET, POST to `STATE_GET`/`STATE_POST`) and
  `app/api/artifacts/[id]/responses/route.ts` (GET, DELETE to `RESPONSES`), set a Firestore TTL
  policy on `expireAt` in `<base>StateRate`, and pass `clientIp` when not on Vercel. README,
  "Reader answers".
- **Known, fixed next release:** a reader who unlocked a password page before this version holds
  only the page's cookie and must reopen the `?key=` link before answering there.
- **Tests:** `state.test.ts`, `state-store.test.ts` (memory contract), `state-view.test.ts`,
  `routes/state.test.tsx`, and the packed fixture's anonymous answer round trip (`npm run
  test:packed`). The Firestore store has no emulator test; it is proven on a live host.

## 0.1.0 (2026-09-24)

**The site shell behind Freedom's `artifacts.<name>` pages, published as a package.** It was a
private workspace package (`@freedom/site-shell`) inside the one deployment that serves every
operator's pages; it now ships from its own public repository so a fix is one release that every
host picks up, and anyone can file one.

- Everything the host had: the Firestore artifact store with version history, the route factory
  (`createArtifactRoutes`), the read-along reader, brand packs with `freedomDefault`, password
  pages, confidential pages (`access: freedom | invite`) with the readers store, the agreement,
  the watermark and the read record, and the share card.
- **Compiled ESM with declarations** (`lib/`), so a host no longer needs `transpilePackages`.
  Relative imports carry `.js`; `next/*` imports deliberately do NOT. `next/navigation.js` skips
  the alias Next applies per layer, and every route handler then fails to build on a missing
  app-router context module. Plain Node ESM cannot resolve the extensionless form, so a host's
  Vitest inlines the package (README).
- **No sign-in service is assumed.** `signInOrigin` used to default to one company's sign-in
  host. It now has no default, and a confidential page on a host that sets none shows its door
  with no way through: it fails closed rather than sending readers somewhere the host never named.
- **The share-card font ships in the tarball** at `fonts/Newsreader-600.ttf` and is found from a
  host's `node_modules`, where it used to be read from the host's own source tree. Next's tracer
  does not follow it there, so a host names it in `outputFileTracingIncludes` under a key that is
  a glob (`'/*/share.png'`; `'/[id]/share.png'` is a character class and matches nothing).
- **DETECTOR:** a host importing `@freedom/site-shell` is on the pre-package copy.
- **REMEDY:** depend on `@supersuit/artifacts`, rename the imports, drop the package from
  `transpilePackages`, point Tailwind `content` and any `outputFileTracingIncludes` for the font
  at `node_modules/@supersuit/artifacts/`, inline the package in Vitest, and pass `signInOrigin`
  explicitly if the host serves confidential pages.
- 92 tests, including one for the fail-closed door, plus `npm run test:packed`, which packs the
  tarball into a small Next.js app (`test/fixture`), builds it, checks the share route's trace
  carries the font, then serves it and fetches a page, a share card and the publish route. It was
  verified to fail on a `next/navigation.js` import and on a tarball without `fonts/`.
