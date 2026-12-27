# Checking the envelope by eye

The unit tests hold the timings and the markup. They cannot see a flash. Before a release that touches the envelope, look at it.

Start the demo (`npx vite demo/voice-ecard --port 5199`) and a Chrome with `--remote-debugging-port=9333`.

| Script | What it shows |
|---|---|
| `flap-frames.mjs <url> <out> 390 844 open 0,200,330,380,560,1150` | The opening, stopped at each moment. A slow computer cannot blur or skip a frame. |
| `taps.mjs <url> <out>` | One tap, fast taps, late taps, and motion turned off. |
| `ios.sh <out> -1 200 345 400 560 1150` | The same moments in iPhone Safari, from the booted simulator. |

- **Do not judge the flap in Playwright's WebKit.** Its screenshots flatten 3D, so a closed envelope shows its lining. Safari does not do that.
- `flap-frames.mjs` sets the open class itself. On a live page, a redraw can take that class away, so a late frame can show the envelope closed. `taps.mjs` is the proof there.
