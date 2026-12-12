#!/bin/bash
# Makes the demo's voice: macOS `say` reads the sample letter and macOS `afconvert` makes it AAC (ffmpeg
# 9.1 hung on every AAC encode here, 2026-12-11, so the voices no longer use it; they start at 0 s),
# and the word timings are spread over the spoken length (fake timings, real enough to watch).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p public
TEXT="Dear Robin, this year you carried more than anyone saw. Thank you for every early morning and every late night. I am grateful for you, today and always. With love, Sam."
say -v Samantha -r 165 -o public/voice.aiff "$TEXT"
afconvert -f m4af -d aac public/voice.aiff public/card.m4a
DUR=$(afinfo public/voice.aiff | awk '/estimated duration/ {print $3}')
node -e '
const text = process.argv[1], dur = Number(process.argv[2]), lead = 0
const words = text.split(/\s+/)
const weight = words.map((w) => w.length + (/[,.]$/.test(w) ? 4 : 1))
const total = weight.reduce((a, b) => a + b, 0)
let t = lead
const out = words.map((w, i) => { const d = dur * weight[i] / total; const r = { w, s: +t.toFixed(2), e: +(t + d * 0.85).toFixed(2) }; t += d; return r })
for (const i of [1, 9, 19, 27]) out[i].br = 1
require("fs").writeFileSync("public/timings.json", JSON.stringify(out))
' "$TEXT" "$DUR"
echo "voice $(printf %.1f "$DUR")s -> public/card.m4a, public/timings.json"
# A short poem for ?poem=1 (layout: verse): its lines in public/poem.txt, a paragraph (br) at each stanza end.
cat > public/poem.txt <<'POEM'
Dear Robin,
the year ran long and loud,
and still you kept the porch light on.

So here is a table set for two,
an evening that asks nothing of you.

With love,
Sam.
POEM
say -v Samantha -r 150 -o public/poem.aiff "$(tr '\n' ' ' < public/poem.txt)"
afconvert -f m4af -d aac public/poem.aiff public/poem.m4a
PDUR=$(afinfo public/poem.aiff | awk '/estimated duration/ {print $3}')
node -e '
const fs = require("fs"), dur = Number(process.argv[1]), lead = 0
const stanzas = fs.readFileSync("public/poem.txt", "utf8").trim().split(/\n\s*\n/)
const words = [], ends = new Set()
for (const s of stanzas) { for (const w of s.split(/\s+/).filter(Boolean)) words.push(w); ends.add(words.length - 1) }
const weight = words.map((w) => w.length + (/[,.]$/.test(w) ? 4 : 1))
const total = weight.reduce((a, b) => a + b, 0)
let t = lead
const out = words.map((w, i) => { const d = dur * weight[i] / total; const r = { w, s: +t.toFixed(2), e: +(t + d * 0.85).toFixed(2) }; t += d; return r })
for (const i of ends) if (i < words.length - 1) out[i].br = 1
fs.writeFileSync("public/poem.timings.json", JSON.stringify(out))
' "$PDUR"
echo "poem $(printf %.1f "$PDUR")s -> public/poem.m4a, public/poem.timings.json"
# A soft chord for the recorder demo's music bed.
ffmpeg -nostdin -loglevel error -y -f lavfi -i "sine=f=220:d=20" -f lavfi -i "sine=f=277:d=20" -f lavfi -i "sine=f=330:d=20" -filter_complex "amix=inputs=3,volume=0.6" -c:a libmp3lame -b:a 96k public/bed.mp3
echo "bed -> public/bed.mp3"
