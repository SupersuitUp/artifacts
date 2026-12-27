# Make a voice eCard

This guide is for a coding agent that makes greeting cards for one person. A card arrives in a sealed envelope. The reader taps it, the flap opens, the card lifts out, and the letter lights up word by word while **the sender's own voice reads it**.

You need a hub first: [Set up your own superartifact hub](https://github.com/SupersuitUp/artifacts/blob/main/docs/set-up-your-own-hub.md). Every line a card can carry is in the [README, under "Voice eCards"](https://github.com/SupersuitUp/artifacts#voice-ecards-template-voice-ecard).

## 1. The letter

Ask the person who the card is for, what that person did or means to them, and one true detail nobody else would know. Write a short letter in the person's own words. Show it to them, and change it until they say it is right. Never send a card whose words they have not read.

## 2. The voice

A card works with no voice. It is a different thing with one. Ask the person which they want:

| Way | How |
|---|---|
| **Their own recording** (best) | They read the letter into any recorder on their phone and give you the file. |
| **The hub's recorder** | For many cards at once: the person opens `/record/<batch>` on their hub and reads each letter there. It needs sign-in on the hub. See "The recorder" in the README. |
| **A made voice** | A text-to-speech service reads the letter. Use a copy of a real person's voice only when that person agreed to it. |

Then make two files.

**`card.m4a`**, the sound. Trim the silence at both ends and level it. Soft music under the voice is optional, and use only music the person has the right to use:

```bash
ffmpeg -i voice.m4a -af "loudnorm=I=-16:TP=-1.5" -c:a aac -b:a 160k card.m4a
ffmpeg -i voice.m4a -stream_loop -1 -i music.mp3 -filter_complex \
  "[1:a]volume=0.12[m];[0:a][m]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5" -c:a aac -b:a 160k card.m4a
```

**`card.timings.json`**, when each word is said, in seconds, measured on the finished `card.m4a`:

```json
[{ "w": "Dear", "s": 0.42, "e": 0.71 }, { "w": "Robin,", "s": 0.74, "e": 1.2, "br": 1 }, { "w": "Thank", "s": 1.9, "e": 2.15 }]
```

- `w` is the word as the **letter** spells it, with its punctuation. `br: 1` marks the last word of a paragraph.
- Get the times from any speech-to-text tool that gives word times (Whisper with word timestamps runs on a laptop). It will mishear some words. Walk its words and the letter's words in order, keep the letter's spelling, and take the tool's times.
- The person may say a line differently from the letter. Then change the letter to what they said, or ask them to record it again. The timings and the letter must hold the same words.

## 3. The art

Three images make one set. Give all three the same palette and the same style line, and say "no people, no faces, no logos, no text":

| File | Shape | What it is |
|---|---|---|
| `background.webp` | 16:9 | The scene behind the envelope. It fills the frame to every edge, with a calm, darker middle where the envelope floats. No envelope in it. |
| `cover.webp` | 3:2 | The card's wrap, lying flat and seen straight on, edge to edge. **The right half is the front.** The left half is the back, nearly empty. |
| `inner.webp` | 3:4 | The page beside the letter. |

The front is what the reader sees first, standing out of the open envelope. Make it work alone. Look at every image before you use it, and make again the one that is wrong. Save them as WebP, at most 2400 pixels on the long side.

Name an envelope that suits the art with `envelope:` (`red`, `green`, `gold`, `navy`, `royal-red` and more). Or give your own: `envelope_paper:` and `liner:` each take an image of flat paper that tiles, with no folds and no shadows. The envelope should stand out from the scene behind it.

## 4. Publish

Write `card.md` with no media lines and publish it once, to get its id:

```markdown
---
title: For Robin
summary: A card from Sam
template: voice-ecard
to: Robin
from: Sam
occasion: thanksgiving
envelope: gold
links: per-reader
---
Dear Robin,

Thank you for this year.

Love, Sam
```

```bash
# P is the Google Cloud project, HOST the hub's address
KEY=$(gcloud secrets versions access latest --secret=hub-publish-key --project $P)
auth=(-H "Authorization: Bearer $KEY")
curl -sS -X POST "https://$HOST/api/artifacts" "${auth[@]}" -H "Content-Type: text/markdown" --data-binary @card.md
```

Send each file, with the id from that answer. Each answer holds the file's `url`:

```bash
for f in background.webp cover.webp inner.webp card.m4a card.timings.json; do
  curl -sS -X PUT "https://$HOST/api/artifacts/$ID/assets/$f" "${auth[@]}" --data-binary @$f
done
```

Add the addresses to the front matter, and publish again to the same page:

```markdown
background: https://…
cover: https://…
inner: https://…
audio: https://…
timings: https://…
goal: listen
```

```bash
curl -sS -X POST "https://$HOST/api/artifacts?id=$ID&amend=1" "${auth[@]}" -H "Content-Type: text/markdown" --data-binary @card.md
```

A refusal says in words what is wrong with the file. Files can be up to 16 MB each. Anything at an `https` address works too.

## 5. Look at it, then make the link

With `links: per-reader` the plain address opens for nobody. Make one link for the sender to check the card, and one for the reader:

```bash
curl -sS -X POST "https://$HOST/api/artifacts/$ID/recipients" "${auth[@]}" -H "Content-Type: application/json" \
  -d '{"add":[{"label":"Sam","owner":true},{"label":"Robin"}]}'
```

The answer holds each person's `url`. The one marked `owner` counts nothing. **Open that one on a phone first**: tap the envelope, take the card out, play the voice, and read along to the last word.

Give the reader's link to the person, and let them send it. Do not open the reader's link yourself, because it counts as the reader opening the card.

`GET /api/artifacts/<id>/views` says who opened their card and whether they listened to the end. A reader can answer from the card in writing or with their own voice.

## A few things worth knowing

- To leave out the small "Made with Supersuit" line, add `mark: false`.
- `names: off` hides the "To:" and "From:" labels when the letter already greets and signs off.
- `gift:` tucks a gift card in a pocket on the open card. See the README.
- Republish with the same `id` to change a card that is already out. Its links keep working.
