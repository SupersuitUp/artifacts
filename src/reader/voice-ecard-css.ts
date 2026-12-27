// The voice eCard's stylesheet, shipped as a string the scene renders in one <style>, the way the
// package ships every other piece of CSS it owns (wordStateCss, NO_PRINT_CSS): no CSS module, no
// file a host has to import, nothing Tailwind has to see.
//
// PORTED FROM BlessOut's styles/BlessingDetail.module.css, KaraokeScript.module.css and
// BlessingContent.module.css (page mode), rule for rule: the class names gained a `ve-` prefix, the
// envelope and paper images became variables (--ve-env, --ve-liner, --ve-paper), and BlessOut's
// navy and gold became --ve-navy and --ve-foil so `envelope: brand` can repaint them. Where a
// BlessOut rule was declared twice (`.letterImage`, `.animatedMail`), the later one is the one the
// browser applied, so it is the one kept. Additions are marked ADDED.

/** The flap's clock, in seconds (0.92.0). `turn` is the whole swing and is symmetric, so the paper stands edge-on at half
 *  of it. `under` is when the raised flap drops behind the letter: past edge-on, where it covers nothing, and before
 *  `rise`, when the letter starts up. Closing waits (`wait`) for the letter to go down, then comes back `over` the folds
 *  before it is edge-on again. No timer picks which side of the paper shows: the turn does. */
export const FLAP = { turn: 0.7, under: 0.5, rise: 0.54, lift: 0.55, wait: 0.34, over: 0.44 } as const
const TURN_EASE = 'cubic-bezier(0.45, 0, 0.55, 1)'
/** The shadows, from one soft light above (0.92.0). What stands in front throws its shadow DOWN: the envelope's falls
 *  under it and never rims its top, and the pocket's falls behind the pocket, so its open edge shows only the thin dark
 *  line of two papers touching (FoldDepth), the same on both sides. The lifted card has a shadow and a little warmth. */
const UNDER = '0 26px 34px -18px rgba(0, 0, 0, 0.5), 0 5px 10px -3px rgba(0, 0, 0, 0.3)'
const UNDER_PHONE = '0 13px 17px -9px rgba(0, 0, 0, 0.5), 0 3px 5px -2px rgba(0, 0, 0, 0.3)'
const LIFTED = '0 1px 3px rgba(0, 0, 0, 0.3), 0 5px 14px -2px rgba(0, 0, 0, 0.26), 0 0 26px rgba(255, 246, 214, 0.2)'
const FLAP_DOWN = +(FLAP.wait + FLAP.turn).toFixed(2)

export const VOICE_ECARD_CSS = String.raw`
@keyframes ve-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-10px); } }
@keyframes ve-fade-in { 0% { opacity: 0; } 100% { opacity: 1; } }

.ve-root { position: fixed; inset: 0; z-index: 1; overflow: hidden; color: #09164d; -webkit-tap-highlight-color: transparent; }
.ve-root *, .ve-root *::before, .ve-root *::after { box-sizing: border-box; }

/* The scene */
.ve-bg { position: fixed; inset: 0; z-index: 0; user-select: none; pointer-events: none; opacity: 0; animation: ve-fade-in 1s ease-in-out 0.3s forwards; background: radial-gradient(ellipse at 50% 30%, #1b2a6b 0%, #0a1240 55%, #050a26 100%); }
.ve-bg img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; -webkit-user-drag: none; user-select: none; }
.ve-night { position: fixed; inset: 0; z-index: 1; pointer-events: none; background: linear-gradient(to bottom, rgba(0, 0, 51, 0.2), rgba(0, 0, 102, 0.2)); }
.ve-cinemagraph { position: absolute; inset: 0; overflow: hidden; }
.ve-cinemagraph-inner { position: relative; height: 100%; width: 177.78vh; min-width: 100%; min-height: 56.25vw; left: 50%; top: 50%; transform: translate(-50%, -50%); }
.ve-cinemagraph-inner iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: none; opacity: 0; animation: ve-cinemagraph-in 2.5s forwards; }
@keyframes ve-cinemagraph-in { 0% { opacity: 0; } 40% { opacity: 0; } 100% { opacity: 1; } }

.ve-stage { position: fixed; inset: 0; z-index: 2; display: flex; flex-direction: column; justify-content: center; align-items: center; }

/* The envelope arrives whole: the lining and the letter used to fade in on their own, for up to 2.5s, so a quick tap opened
   an envelope whose inside was still appearing (0.92.0). Only .ve-li fades, once its papers are drawn (.is-waiting). */
.ve-hover { display: inline-block; transition: transform 1s ease-in-out; width: 0; }
.ve-container { display: flex; justify-content: center; align-items: center; height: 100%; min-height: fit-content; }
.ve-li { position: relative; width: 600px; height: 400px; cursor: pointer; opacity: 0; animation: ve-float 3s ease-in-out infinite, ve-fade-in 1s ease-in-out; animation-delay: 0.5s, 0.5s; animation-fill-mode: forwards; outline: none; }
.ve-li.is-waiting { visibility: hidden; animation-play-state: paused; }
/* The envelope sinks as it opens. While it is hovered its top reaches up, so a pointer at the edge stays on it and the flap never flutters. */
.ve-li::before { content: ''; position: absolute; inset: 0; }
.ve-mail { position: absolute; height: 300px; width: 400px; max-width: 100vw; left: 50%; top: 50%; transform: translate(-50%, -50%); }
.ve-env-back { position: absolute; top: 100px; left: 0; width: 100%; min-width: 400px; height: calc(100% - 100px); background-color: #ffcccb; background-image: var(--ve-env); background-size: cover; filter: brightness(1.1); z-index: 1; box-shadow: ${UNDER}; }
.ve-env-inner { position: absolute; top: 0; left: 20px; right: 20px; width: calc(100% - 40px); min-width: 320px; height: 100%; background-color: #fff0ee; background-image: var(--ve-liner); background-size: cover; z-index: 2; transform: rotateY(180deg) scaleX(-1); }
.ve-left-fold { position: absolute; bottom: 0; width: 200px; height: 200px; transform: rotate(180deg); background-color: #e35449; background-image: var(--ve-env); background-size: cover; z-index: 6; clip-path: polygon(0 49%, 100% 0, 100% 100%); }
.ve-right-fold { position: absolute; bottom: 0; right: 0; width: 400px; height: 200px; transform: scale(-1, 1); background-color: #e35449; background-image: var(--ve-env); background-size: cover; z-index: 7; clip-path: polygon(0 100%, 100% 100%, 0 0); }
/* The flap is one sheet of paper with two sides (0.92.0): .ve-top-fold is the paper's outside, .ve-flap-in its inside
   with the liner on it, each on a .ve-flap-side, and .ve-flap-turn swings the sheet on its fold. The eye is level with
   the fold, so the sides change over exactly edge-on. WebKit keeps the 3D only while nothing on .ve-flap or
   .ve-flap-turn clips, fades or filters: that belongs inside a side. The layers exist before the first tap
   (will-change), so nothing is drawn while the flap moves. A browser draws a layer that turns in perspective at its own
   size and stretches it, so a side is laid out at twice the size and halved: the paper stays sharp on the way up. A side is only as tall as the
   flap's point (112% of 200%), which nearly halves what the phone keeps in memory. */
.ve-flap { position: absolute; top: 100px; left: 0; width: 400px; height: 100%; z-index: 8; pointer-events: none; -webkit-perspective: 1300px; perspective: 1300px; -webkit-perspective-origin: 50% 0; perspective-origin: 50% 0; transition: z-index 0s ${FLAP.over}s; }
.ve-flap-turn { position: absolute; inset: 0; transform-origin: 50% 0; -webkit-transform-style: preserve-3d; transform-style: preserve-3d; will-change: transform; transition: transform ${FLAP.turn}s ${FLAP.wait}s ${TURN_EASE}; }
.ve-flap-side { position: absolute; top: 0; left: 0; width: 200%; height: 112%; overflow: hidden; transform-origin: 0 0; -webkit-transform: translateZ(0.1px) scale(0.5); transform: translateZ(0.1px) scale(0.5); -webkit-backface-visibility: hidden; backface-visibility: hidden; will-change: transform; }
.ve-flap-side.is-inside { -webkit-transform: translateX(50%) rotateY(180deg) translateZ(0.1px) scale(0.5); transform: translateX(50%) rotateY(180deg) translateZ(0.1px) scale(0.5); }
.ve-top-fold, .ve-flap-in, .ve-flap-light i { position: absolute; top: 0; left: 0; width: 50%; height: calc(100% / 1.12); transform: scale(2); transform-origin: 0 0; clip-path: path('M 0 0 L 400 0 C 350 30, 250 150, 200 150 C 150 150, 50 30, 0 0'); }
.ve-top-fold, .ve-flap-in { pointer-events: auto; background-color: #e35449; background-image: linear-gradient(rgba(0, 0, 0, 0.08), rgba(0, 0, 0, 0.08)), var(--ve-env); background-size: auto, cover; }
.ve-top-fold { display: flex; justify-content: center; align-items: center; }
.ve-top-fold-back { position: absolute; inset: 0; background-color: #fff0ee; background-image: var(--ve-liner); background-size: cover; clip-path: path('M 20 0 L 380 0 C 335 27, 245 135, 200 135 C 155 135, 65 27, 20 0'); }
/* The light is above: the outside catches it as it tips up, and the inside comes round out of shadow. */
.ve-flap-light { position: absolute; inset: 0; pointer-events: none; will-change: opacity; opacity: 0; transition: opacity ${FLAP.turn / 2}s ${+(FLAP.wait + FLAP.turn / 2).toFixed(2)}s ease-out; }
.ve-flap-light i { background: linear-gradient(to bottom, rgba(255, 244, 226, 0.03), rgba(255, 244, 226, 0.16) 52%); }
.is-inside .ve-flap-light { opacity: 1; transition: opacity ${FLAP.turn / 2}s ${FLAP.wait}s ease-in; }
.is-inside .ve-flap-light i { background: linear-gradient(to bottom, rgba(14, 4, 6, 0.66), rgba(14, 4, 6, 0.38) 52%); }
/* The pocket holds the letter and cuts it off at the envelope's bottom edge, so a letter longer than the envelope is hidden
   while it rests, and only its transform moves (its height used to grow as it rose, which laid the page out every frame). */
.ve-pocket { position: absolute; inset: 0; z-index: 2; pointer-events: none; -webkit-clip-path: inset(-400px -80px 0); clip-path: inset(-400px -80px 0); }
.ve-pocket > * { pointer-events: auto; }
.ve-letter { position: absolute; top: 40%; bottom: 0; left: 40px; width: 320px; height: 232px; background: white; background-image: var(--ve-paper); background-size: cover; padding: 20px; transform: translateZ(1px); z-index: 2; overflow: hidden; box-shadow: ${LIFTED}; will-change: transform; transition: transform 0.4s cubic-bezier(0.4, 0, 0.6, 1); font-family: var(--ve-face); font-style: var(--ve-face-style); color: #09164d; }
.ve-letter p { margin: 0.2rem 0; }
.ve-hover-text { margin-bottom: 100px; font-size: 18px; color: white; white-space: nowrap; pointer-events: none; opacity: 1; font-family: var(--ve-title); font-style: italic; will-change: opacity; transition: opacity 1.2s ease ${FLAP_DOWN}s; text-shadow: 0 0 10px rgba(0, 0, 0, 0.5), 0 0 20px rgba(0, 0, 0, 0.3), 0 0 30px rgba(0, 0, 0, 0.1); }
.ve-shadow { display: none; }

/* Opening the flap: hover where there is a mouse; a tap (.is-open) where there is not. Keyboard
   focus opens it too (ADDED: BlessOut could not be opened from a keyboard). */
.ve-hover.is-open { transform: translateY(40px); }
.ve-li.is-open .ve-flap, .ve-li:focus-visible .ve-flap { z-index: 1; transition: z-index 0s ${FLAP.under}s; }
.ve-li.is-open .ve-flap-turn, .ve-li:focus-visible .ve-flap-turn { transform: rotateX(180deg); transition: transform ${FLAP.turn}s ${TURN_EASE}; }
.ve-li.is-open .ve-flap-light, .ve-li:focus-visible .ve-flap-light { opacity: 1; transition: opacity ${FLAP.turn / 2}s ease-in; }
.ve-li.is-open .is-inside .ve-flap-light, .ve-li:focus-visible .is-inside .ve-flap-light { opacity: 0; transition: opacity ${FLAP.turn / 2}s ${FLAP.turn / 2}s ease-out; }
.ve-li.is-open .ve-letter, .ve-li:focus-visible .ve-letter { transform: translateY(-132px); transition: transform ${FLAP.lift}s ${FLAP.rise}s cubic-bezier(0.22, 0.8, 0.3, 1); }
.ve-li.is-open .ve-hover-text, .ve-li:focus-visible .ve-hover-text { opacity: 0; transition: opacity 0.2s ease; }
@media (hover: hover) {
  .ve-hover:hover { transform: translateY(40px); }
  .ve-li:hover .ve-flap { z-index: 1; transition: z-index 0s ${FLAP.under}s; }
  .ve-li:hover .ve-flap-turn { transform: rotateX(180deg); transition: transform ${FLAP.turn}s ${TURN_EASE}; }
  .ve-li:hover .ve-flap-light { opacity: 1; transition: opacity ${FLAP.turn / 2}s ease-in; }
  .ve-li:hover .is-inside .ve-flap-light { opacity: 0; transition: opacity ${FLAP.turn / 2}s ${FLAP.turn / 2}s ease-out; }
  .ve-li:hover .ve-letter { transform: translateY(-132px); transition: transform ${FLAP.lift}s ${FLAP.rise}s cubic-bezier(0.22, 0.8, 0.3, 1); }
  .ve-li:hover::before { top: -56px; }
  .ve-li:hover .ve-hover-text { opacity: 0; transition: opacity 0.2s ease; }
}

/* ADDED: the sender's brand mark as a wax seal on the flap's point, lifted off as the flap opens. On close it is pressed on
   once the flap is down (FLAP.wait + FLAP.turn), never before it. */
.ve-seal { position: absolute; left: 50%; top: 222px; width: 46px; height: 46px; margin-left: -23px; z-index: 9; border-radius: 50%; display: flex; align-items: center; justify-content: center; pointer-events: none;
  background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--ve-foil) 70%, white) 0%, var(--ve-foil) 45%, color-mix(in srgb, var(--ve-foil) 60%, black) 100%);
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.45), inset 0 0 0 3px color-mix(in srgb, var(--ve-foil) 75%, black), inset 0 1px 2px rgba(255, 255, 255, 0.5);
  color: color-mix(in srgb, var(--ve-foil) 35%, black); will-change: transform, opacity; transition: opacity 0.12s ${FLAP_DOWN}s ease, transform 0.26s ${FLAP_DOWN}s cubic-bezier(0.3, 0, 0.3, 1); }
.ve-seal svg, .ve-seal img { width: 24px; height: 24px; max-width: 24px; max-height: 24px; filter: drop-shadow(0 1px 0 rgba(255, 255, 255, 0.35)); }
.ve-seal > * { max-width: 26px; max-height: 26px; overflow: hidden; }
.ve-li.is-open .ve-seal, .ve-li:focus-visible .ve-seal { opacity: 0; transform: translateY(-6px) scale(1.22); transition: opacity 0.2s ease, transform 0.3s ease; }
@media (hover: hover) { .ve-li:hover .ve-seal { opacity: 0; transform: translateY(-6px) scale(1.22); transition: opacity 0.2s ease, transform 0.3s ease; } }

/* ADDED: the small line under the closed envelope. */
.ve-made { position: fixed; left: 50%; bottom: calc(20px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 3; font: 500 11px/1 system-ui, -apple-system, sans-serif; letter-spacing: 0.32em; text-transform: uppercase; color: rgba(255, 246, 222, 0.92); text-decoration: none; white-space: nowrap; opacity: 0; animation: ve-fade-in 1s ease 2.2s forwards;
  /* A soft dark pill, so the line reads over light art as well as dark (the right padding is the
     tracking after the last letter, which keeps the word centred in the pill). */
  padding: 8px calc(14px - 0.32em) 8px 14px; border-radius: 999px; background: rgba(9, 22, 77, 0.42); border: 1px solid color-mix(in srgb, var(--ve-foil) 30%, transparent);
  backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45); }
.ve-made:hover { color: var(--ve-foil); background: rgba(9, 22, 77, 0.6); }

@media (max-width: 767px) {
  .ve-li { width: 300px !important; height: 200px !important; }
  .ve-mail { height: 150px !important; width: 200px !important; }
  .ve-env-back { top: 50px !important; height: calc(100% - 50px) !important; min-width: 200px !important; width: 200px !important; max-width: 200px !important; box-shadow: ${UNDER_PHONE}; }
  .ve-env-inner { top: 1px !important; min-width: 160px !important; width: calc(100% - 20px) !important; left: 10px !important; height: calc(100% - 4px) !important; }
  .ve-flap { top: 50px; width: 200px; -webkit-perspective: 650px; perspective: 650px; }
  .ve-top-fold, .ve-flap-in, .ve-flap-light i { clip-path: path('M 0 0 L 200 0 C 175 20, 125 75, 100 75 C 75 75, 25 20, 0 0') !important; }
  .ve-top-fold-back { clip-path: path('M 10 0 L 190 0 C 167.5 18, 122.5 67.5, 100 67.5 C 77.5 67.5, 32.5 18, 10 0') !important; }
  .ve-left-fold { width: 100px !important; height: 100px !important; }
  .ve-right-fold { width: 200px !important; height: 100px !important; }
  .ve-letter { left: 20px !important; width: 160px !important; height: 116px !important; padding: 8px !important; }
  .ve-li.is-open .ve-letter, .ve-li:focus-visible .ve-letter { transform: translateY(-71px) !important; }
  .ve-hover-text { margin-bottom: 60px !important; font-size: 0.8rem !important; }
  .ve-seal { top: 111px; width: 30px; height: 30px; margin-left: -15px; }
  .ve-seal svg, .ve-seal img { width: 16px; height: 16px; }
  .ve-seal > * { max-width: 17px; max-height: 17px; }
}
@media (max-width: 767px) and (hover: hover) {
  .ve-li:hover .ve-letter { transform: translateY(-71px) !important; }
}

/* The envelope scene falls away while the letter flies, and returns on close */
.ve-receding { opacity: 0; transform: translateY(70px) scale(0.96); transition: opacity 0.55s ease, transform 0.55s ease; pointer-events: none; }
.ve-returning { animation: ve-fade-in 0.45s ease-out forwards; }
.ve-resizing { visibility: hidden; }

/* --- The rise-fold-zoom opening (BlessOut, 2026-07-16, v2). The card IS the inside-right page;
   the fold swings open round the left spine: the front cover on one face, the inside-left on the other. */
.ve-card3d { position: fixed; z-index: 4; pointer-events: none; perspective: 2000px; }
.ve-rising { transition: top 0.8s cubic-bezier(0.22, 0.9, 0.35, 1), left 0.8s cubic-bezier(0.22, 0.9, 0.35, 1), width 0.8s cubic-bezier(0.22, 0.9, 0.35, 1), height 0.8s cubic-bezier(0.22, 0.9, 0.35, 1); }
.ve-opening { transition: left 0.95s cubic-bezier(0.45, 0.05, 0.25, 1), top 0.95s ease; }
.ve-zooming { transition: top 0.7s cubic-bezier(0.165, 0.84, 0.44, 1), left 0.7s cubic-bezier(0.165, 0.84, 0.44, 1), width 0.7s cubic-bezier(0.165, 0.84, 0.44, 1), height 0.7s cubic-bezier(0.165, 0.84, 0.44, 1); }
.ve-closing { transition: opacity 0.35s ease; opacity: 0; }
.ve-base { position: absolute; inset: 0; background: #fffaf0; background-image: var(--ve-paper); background-size: cover; border-radius: 4px 12px 12px 4px; box-shadow: 0 25px 60px rgba(0, 0, 0, 0.45); }
.ve-base::before { content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 26px; background: linear-gradient(to right, rgba(0, 0, 0, 0.16), rgba(0, 0, 0, 0)); border-radius: 4px 0 0 4px; }
.ve-fold { position: absolute; inset: 0; transform-origin: left center; transform: rotateY(0deg); transition: transform 0.95s cubic-bezier(0.45, 0.05, 0.25, 1); transform-style: preserve-3d; }
.ve-fold.is-open { transform: rotateY(-180deg); }
.ve-front, .ve-back { position: absolute; inset: 0; backface-visibility: hidden; -webkit-backface-visibility: hidden; overflow: hidden; }
.ve-front { border-radius: 4px 12px 12px 4px; background-color: #f7f3ea; box-shadow: 0 25px 60px rgba(0, 0, 0, 0.4), 0 0 25px rgba(255, 248, 211, 0.6); display: flex; flex-direction: column; align-items: center; justify-content: center; }
.ve-back { transform: rotateY(180deg); border-radius: 12px 4px 4px 12px; background: #fffdf5; background-image: var(--ve-paper); background-size: cover; box-shadow: -12px 20px 50px rgba(0, 0, 0, 0.3); }
.ve-back::after { content: ''; position: absolute; top: 0; bottom: 0; right: 0; width: 26px; background: linear-gradient(to left, rgba(0, 0, 0, 0.16), rgba(0, 0, 0, 0)); }
/* The front of a card with no cover: its paper, a foil rule and the sender's mark, or their initial, pressed in foil. */
.ve-bare-front { position: absolute; inset: 0; container-type: size; display: flex; align-items: center; justify-content: center; border-radius: inherit; background: #fffaf0; background-image: var(--ve-paper); background-size: cover; }
.ve-bare-front::before { content: ''; position: absolute; inset: 4cqmin; border: max(1px, 0.7cqmin) double color-mix(in srgb, var(--ve-foil) 80%, #5a3d10); border-width: max(3px, 1.6cqmin); border-radius: 3cqmin; }
.ve-bare-mark { display: flex; align-items: center; justify-content: center; width: 36cqmin; height: 36cqmin; border-radius: 50%; font: italic 400 21cqmin/1 var(--ve-title); color: color-mix(in srgb, var(--ve-foil) 35%, black);
  background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--ve-foil) 60%, white) 0%, var(--ve-foil) 48%, color-mix(in srgb, var(--ve-foil) 72%, black) 100%); box-shadow: 0 1px 2px rgba(60, 40, 10, 0.4), inset 0 0 0 max(1px, 0.9cqmin) color-mix(in srgb, var(--ve-foil) 72%, black); }
.ve-bare-mark > * { width: 56%; height: 56%; object-fit: contain; }

/* The open card's letter, pinned over the inside-right page */
.ve-page-host { position: fixed; z-index: 5; transform-origin: 0 0; box-sizing: border-box; overflow-y: auto; overflow-x: hidden; pointer-events: auto; display: flex; flex-direction: column; animation: ve-fade-in 0.45s ease-out forwards; overscroll-behavior: contain; scrollbar-width: thin; }
.ve-close { position: fixed; z-index: 6; width: 42px; height: 42px; border-radius: 50%; background: #fffaf0; border: 2px solid var(--ve-foil); color: var(--ve-navy); display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35), 0 0 12px rgba(255, 236, 179, 0.35); transition: transform 0.15s ease, box-shadow 0.15s ease; animation: ve-fade-in 0.45s ease-out forwards; }
.ve-close:hover { transform: scale(1.1); box-shadow: 0 8px 22px rgba(0, 0, 0, 0.4), 0 0 16px rgba(255, 236, 179, 0.55); }
.ve-close:focus-visible, .ve-btn:focus-visible { outline: 2px solid var(--ve-foil); outline-offset: 3px; }

/* Portrait phones: tilt to see the whole spread */
.ve-tilt { position: fixed; z-index: 6; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); display: flex; align-items: center; gap: 10px; background: rgba(10, 16, 44, 0.8); color: #ffe9b8; border: 1px solid rgba(212, 165, 63, 0.55); border-radius: 999px; padding: 8px 16px; font: 0.85rem/1.2 system-ui, -apple-system, sans-serif; white-space: nowrap; pointer-events: none; backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); animation: ve-tilt-life 9s ease forwards; }
.ve-tilt-phone { flex: none; width: 13px; height: 21px; border: 2px solid #ffe9b8; border-radius: 4px; display: inline-block; animation: ve-tilt-phone 2.6s ease-in-out infinite; }
@keyframes ve-tilt-phone { 0%, 22% { transform: rotate(0deg); } 45%, 72% { transform: rotate(90deg); } 95%, 100% { transform: rotate(0deg); } }
@keyframes ve-tilt-life { 0% { opacity: 0; transform: translate(-50%, 10px); } 8%, 82% { opacity: 1; transform: translate(-50%, 0); } 100% { opacity: 0; transform: translate(-50%, 0); } }

/* The letter on the page (BlessingContent, page mode), inside a gold-foil frame (ADDED: the
   Gilded Stationer's frame, from docs/design-language.md, in place of BlessOut's clip-art corners). */
.ve-page { position: relative; margin: auto 0; width: 100%; padding: 2.75rem 2.75rem 2.4rem; color: var(--ve-navy); }
.ve-frame { position: absolute; inset: 12px; border: 1px solid color-mix(in srgb, var(--ve-foil) 55%, transparent); border-radius: 10px; pointer-events: none; }
.ve-frame i { position: absolute; width: 20px; height: 20px; border-color: var(--ve-foil); border-style: solid; border-width: 0; }
.ve-frame i:nth-child(1) { top: -4px; left: -4px; border-top-width: 2px; border-left-width: 2px; border-top-left-radius: 6px; }
.ve-frame i:nth-child(2) { top: -4px; right: -4px; border-top-width: 2px; border-right-width: 2px; border-top-right-radius: 6px; }
.ve-frame i:nth-child(3) { bottom: -4px; left: -4px; border-bottom-width: 2px; border-left-width: 2px; border-bottom-left-radius: 6px; }
.ve-frame i:nth-child(4) { bottom: -4px; right: -4px; border-bottom-width: 2px; border-right-width: 2px; border-bottom-right-radius: 6px; }
.ve-kicker { margin: 0 0 0.9rem; font: 600 0.68rem/1 system-ui, -apple-system, sans-serif; letter-spacing: 0.42em; text-indent: 0.42em; text-transform: uppercase; text-align: center; color: color-mix(in srgb, var(--ve-foil) 70%, var(--ve-navy)); }
.ve-names { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 0.2rem 1rem; margin-bottom: 1rem; }
.ve-names p { margin: 0.2rem 0; font: 400 1rem/1.3 system-ui, -apple-system, sans-serif; color: var(--ve-navy); }
.ve-names b { font-family: var(--ve-face); font-style: var(--ve-face-style); font-weight: 700; font-size: 1.5rem; }
.ve-names span { font-style: italic; }
.ve-controls { display: flex; flex-wrap: wrap; gap: 0.6rem; margin: 0 0 1.1rem; }
.ve-btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.55rem; padding: 0.75rem 1.4rem; border-radius: 50px; font: 700 1rem/1 system-ui, -apple-system, sans-serif; cursor: pointer; transition: transform 0.3s ease-in-out, box-shadow 0.3s ease-in-out, filter 0.2s; user-select: none; -webkit-user-select: none; outline: none; }
.ve-btn svg { width: 14px; height: 14px; flex: none; }
.ve-listen { background: var(--ve-navy); color: #fff; border: 2px solid var(--ve-foil); }
.ve-listen:hover { transform: scale(1.02); box-shadow: 0 0 10px var(--ve-foil); }
.ve-reply { background: linear-gradient(160deg, color-mix(in srgb, var(--ve-foil) 55%, white) 0%, var(--ve-foil) 45%, color-mix(in srgb, var(--ve-foil) 82%, black) 100%); color: var(--ve-navy); border: 1px solid rgba(255, 243, 207, 0.65); box-shadow: 0 6px 16px rgba(0, 0, 0, 0.22); }
.ve-reply:hover { transform: translateY(-2px); filter: brightness(1.05); box-shadow: 0 6px 16px rgba(0, 0, 0, 0.22), 0 0 22px color-mix(in srgb, var(--ve-foil) 55%, transparent); }
.ve-script { margin: 0; padding: 0.4rem 0.1rem; font-family: var(--ve-face); font-style: var(--ve-face-style); font-weight: 400; font-size: 24px; line-height: 1.34; color: var(--ve-navy); text-align: left; }
.ve-para { margin: 0 0 0.85em; }
/* The card's face is DECLARED on every element that holds its words, with a selector a pack's own
   "[data-pack] p { font-family: <reading face> }" cannot beat (0,2,0+ against 0,1,1): inherited,
   the letter took the pack's sans on CW Maison whatever font: said (issue #18, 0.74.1). */
[data-voice-ecard] .ve-script, [data-voice-ecard] .ve-script .ve-para, [data-voice-ecard] .ve-names b { font-family: var(--ve-face); font-style: var(--ve-face-style); }
.ve-para:last-child { margin-bottom: 0; }
.ve-word { transition: color 140ms ease-out, opacity 140ms ease-out; border-radius: 2px; }
.ve-following .ve-coming { opacity: 0.38; }
.ve-following .ve-said { opacity: 1; }
.ve-following .ve-saying { opacity: 1; color: var(--ve-navy); background: linear-gradient(transparent 58%, color-mix(in srgb, var(--ve-foil) 72%, transparent) 58%); }
.ve-foot { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-top: 1.2rem; font: italic 400 0.8rem/1.3 system-ui, -apple-system, sans-serif; color: var(--ve-navy); }
.ve-foot a { color: inherit; opacity: 0.7; text-decoration: none; font-style: normal; letter-spacing: 0.18em; text-transform: uppercase; font-size: 0.62rem; }
/* "Reply with your voice" draws with VOICE_REPLY_CSS (voice-reply.tsx), rendered beside this. */

/* The page is laid out at one reference size and scaled as a unit (REF_PAGE in voice-ecard.ts), so
   nothing here answers to the screen's width: no media query sizes the letter. */
.ve-page-host .ve-btn { flex: 1 1 auto; }
/* "Back to the voice": once the reader scrolls the letter themselves, a small navy pill sits at the
   bottom of the letter's page (sticky in its scroller), taking no room in the letter. */
.ve-follow-dock { position: sticky; bottom: 0; height: 0; display: flex; justify-content: center; z-index: 3; }
.ve-page-host .ve-follow { position: absolute; bottom: 0.9rem; flex: none; padding: 0.55rem 1.1rem; font-size: 0.85rem; background: var(--ve-navy); color: #fff; border: 2px solid var(--ve-foil); box-shadow: 0 6px 16px rgba(0, 0, 0, 0.22); white-space: nowrap; }

/* ADDED: reduced motion. One gentle cross-fade in, one out; nothing flies, floats or flips. */
@media (prefers-reduced-motion: reduce) {
  .ve-li { animation: ve-fade-in 0.6s ease forwards; }
  .ve-hover, .ve-flap, .ve-flap-turn, .ve-flap-light, .ve-flap-shade, .ve-hover-text, .ve-letter, .ve-seal { transition: none !important; }
  .ve-word { transition: none; }
  .ve-tilt-phone { animation: none; }
  .ve-card3d, .ve-rising, .ve-opening, .ve-zooming { transition: opacity 0.32s ease !important; }
  .ve-fold { transition: none; }
  .ve-receding { transition: opacity 0.32s ease; transform: none; }
  .ve-card3d.ve-zooming { animation: ve-fade-in 0.32s ease both; }
}
html[data-voice-ecard-open] [data-page-menu-button] { opacity: 0; pointer-events: none; }
`

/** ADDED: the gift (after 0.81.0). Rendered only on a card that carries one, so a card without a gift
 *  draws exactly the stylesheet it drew before. The pocket and the card are laid out at reference
 *  sizes (REF_POCKET, giftFaceBox) and scaled as units; the face's type is in em of a size set from
 *  its width, so nothing here answers to the screen's width either. */
export const GIFT_CSS = String.raw`
@keyframes ve-gift-glint { 0% { transform: translateX(-130%) skewX(-18deg); } 22%, 100% { transform: translateX(230%) skewX(-18deg); } }
@keyframes ve-gift-breathe { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }

/* The pocket: a slip of the letter's paper glued to the inside-left page, with a thumb notch. */
.ve-gift-pocket { position: fixed; z-index: 5; transform-origin: 0 0; padding: 0; margin: 0; border: 0; background: none; cursor: pointer; font: inherit; color: inherit; outline: none; opacity: 0; animation: ve-fade-in 0.6s ease-out 0.35s forwards; -webkit-tap-highlight-color: transparent; }
.ve-gift-pocket:focus-visible .ve-gift-slip { outline: 2px solid var(--ve-foil); outline-offset: 4px; }
.ve-gift-peek { position: absolute; z-index: 1; border-radius: 9px; overflow: hidden; box-shadow: 0 2px 6px rgba(9, 22, 77, 0.25); transition: transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1); }
.ve-gift-pocket:hover .ve-gift-peek, .ve-gift-pocket:focus-visible .ve-gift-peek { transform: translateY(-7px); }
.ve-gift-pocket[data-glint] .ve-gift-peek { animation: ve-gift-breathe 5.5s ease-in-out 1.2s infinite; }
.ve-gift-pocket[data-glint] .ve-gift-peek::after { content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 34%; pointer-events: none;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0) 0%, rgba(255, 250, 230, 0.55) 50%, rgba(255, 255, 255, 0) 100%); mix-blend-mode: screen; animation: ve-gift-glint 5.5s ease-in-out infinite; }
.ve-gift-sleeve { position: absolute; inset: 0; z-index: 2; pointer-events: none; filter: drop-shadow(0 3px 5px rgba(9, 22, 77, 0.22)) drop-shadow(0 1px 1px rgba(9, 22, 77, 0.18)); }
.ve-gift-slip { position: absolute; left: 0; right: 0; bottom: 0; border-radius: 0 0 8px 8px;
  background-color: #f3ead6; background-image: linear-gradient(to bottom, rgba(9, 22, 77, 0.10), rgba(9, 22, 77, 0) 14px), linear-gradient(rgba(231, 203, 117, 0.10), rgba(231, 203, 117, 0.10)), var(--ve-paper); background-size: auto, auto, cover;
  clip-path: path('M 0 0 L 112 0 C 120 0, 122 24, 150 24 C 178 24, 180 0, 188 0 L 300 0 L 300 114 L 0 114 Z'); }
.ve-gift-stitch { position: absolute; inset: 30px 9px 9px; border: 1px dashed color-mix(in srgb, var(--ve-foil) 75%, var(--ve-navy)); border-top: 0; border-radius: 0 0 5px 5px; opacity: 0.75; }

/* The gift card's decorated side: navy, a fine foil guilloche, a ribbon. */
.ve-gift-front { position: absolute; inset: 0; border-radius: 0.55em; overflow: hidden; color: var(--ve-foil);
  background-color: var(--ve-navy);
  background-image: radial-gradient(ellipse at 50% 0%, color-mix(in srgb, var(--ve-foil) 22%, transparent) 0%, transparent 60%),
    repeating-linear-gradient(60deg, color-mix(in srgb, var(--ve-foil) 14%, transparent) 0 1px, transparent 1px 0.55em),
    repeating-linear-gradient(-60deg, color-mix(in srgb, var(--ve-foil) 14%, transparent) 0 1px, transparent 1px 0.55em); }
.ve-gift-front::before { content: ''; position: absolute; inset: 0.45em; border: 1px solid color-mix(in srgb, var(--ve-foil) 70%, transparent); border-radius: 0.35em; }
.ve-gift-front-rule { position: absolute; left: 0; right: 0; top: 0; height: 0.35em; background: linear-gradient(90deg, color-mix(in srgb, var(--ve-foil) 55%, black), var(--ve-foil) 30%, color-mix(in srgb, var(--ve-foil) 55%, white) 50%, var(--ve-foil) 70%, color-mix(in srgb, var(--ve-foil) 55%, black)); }
.ve-gift-front-word { position: absolute; left: 0; right: 0; top: 0.95em; margin: 0; text-align: center; font-family: var(--ve-title); font-style: italic; font-size: 1.55em; line-height: 1; letter-spacing: 0.01em; color: var(--ve-foil); text-shadow: 0 1px 0 rgba(0, 0, 0, 0.35); }
.ve-gift-front-knot { position: absolute; left: 50%; top: 58%; width: 2.6em; height: 2.6em; margin: -1.3em 0 0 -1.3em; border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--ve-foil) 70%, white) 0%, var(--ve-foil) 45%, color-mix(in srgb, var(--ve-foil) 60%, black) 100%); box-shadow: 0 0.15em 0.4em rgba(0, 0, 0, 0.45); }
.ve-gift-front-knot i { position: absolute; top: 50%; width: 5em; height: 0.5em; margin-top: -0.25em; background: linear-gradient(to bottom, color-mix(in srgb, var(--ve-foil) 70%, white), var(--ve-foil) 50%, color-mix(in srgb, var(--ve-foil) 70%, black)); z-index: -1; }
.ve-gift-front-knot i:nth-child(1) { right: 1.6em; }
.ve-gift-front-knot i:nth-child(2) { left: 1.6em; }

/* The lifted card and the dim behind it. */
.ve-gift-dim { position: fixed; inset: 0; z-index: 10; background: rgba(5, 10, 38, 0.55); opacity: 0; pointer-events: none; transition: opacity 0.5s ease; -webkit-backdrop-filter: blur(2px); backdrop-filter: blur(2px); }
.ve-gift-dim.is-on { opacity: 1; pointer-events: auto; }
.ve-gift-flyer { position: fixed; z-index: 11; transform-origin: 0 0; will-change: transform; }
/* WebKit keeps a 3D context only where nothing on the stage or the turning card clips, hides
   overflow, fades or filters (the flyer above clips; the stage below it holds the perspective), and
   hides a side's back only when that side is a layer of its own (translateZ). The sides also swap
   visibility at half the turn, so the right side shows even where backface-visibility fails. */
.ve-gift-stage { position: absolute; inset: 0; -webkit-perspective: 1600px; perspective: 1600px; }
.ve-gift-lifting { transition: transform 0.52s cubic-bezier(0.2, 0.8, 0.2, 1), clip-path 0.52s cubic-bezier(0.2, 0.8, 0.2, 1); }
.ve-gift-turning { transition: transform 0.76s cubic-bezier(0.22, 0.9, 0.35, 1); }
.ve-gift-returning { transition: transform 0.56s cubic-bezier(0.45, 0.05, 0.3, 1); }
.ve-gift-sinking { transition: transform 0.38s cubic-bezier(0.5, 0, 0.75, 0), clip-path 0.38s cubic-bezier(0.5, 0, 0.75, 0); }
.ve-gift-turn { position: absolute; inset: 0; -webkit-transform-style: preserve-3d; transform-style: preserve-3d; transition: transform 0.76s cubic-bezier(0.45, 0, 0.55, 1); }
.ve-gift-returning .ve-gift-turn { transition-duration: 0.56s; }
.ve-gift-turn.is-turned { transform: rotateY(180deg); }
.ve-gift-side { position: absolute; inset: 0; -webkit-backface-visibility: hidden; backface-visibility: hidden; border-radius: 0.55em; box-shadow: 0 1.4em 3em rgba(0, 0, 0, 0.45), 0 0 1.4em rgba(255, 248, 211, 0.25); transition: visibility 0s linear 0.38s; }
.ve-gift-side-front { border-radius: 9px; -webkit-transform: translateZ(0.1px); transform: translateZ(0.1px); }
.ve-gift-turn.is-turned .ve-gift-side-front { visibility: hidden; }
.ve-gift-turn.is-turned .ve-gift-face { visibility: visible; }
.ve-gift-returning .ve-gift-side { transition-delay: 0.28s; }
.ve-gift-calm .ve-gift-side { transition: none; }
.ve-gift-face { -webkit-transform: rotateY(180deg) translateZ(0.1px); transform: rotateY(180deg) translateZ(0.1px); visibility: hidden; display: flex; flex-direction: column; justify-content: center; gap: 0.32em; padding: 1.25em 1.55em; overflow: hidden; color: var(--ve-navy); text-align: left;
  background-color: #fffaf0; background-image: var(--ve-paper); background-size: cover; }
.ve-gift-face p { margin: 0; }
.ve-gift-frame { position: absolute; inset: 0.55em; border: 1px solid color-mix(in srgb, var(--ve-foil) 55%, transparent); border-radius: 0.4em; pointer-events: none; }
.ve-gift-frame i { position: absolute; width: 0.9em; height: 0.9em; border-color: var(--ve-foil); border-style: solid; border-width: 0; }
.ve-gift-frame i:nth-child(1) { top: -3px; left: -3px; border-top-width: 2px; border-left-width: 2px; border-top-left-radius: 5px; }
.ve-gift-frame i:nth-child(2) { top: -3px; right: -3px; border-top-width: 2px; border-right-width: 2px; border-top-right-radius: 5px; }
.ve-gift-frame i:nth-child(3) { bottom: -3px; left: -3px; border-bottom-width: 2px; border-left-width: 2px; border-bottom-left-radius: 5px; }
.ve-gift-frame i:nth-child(4) { bottom: -3px; right: -3px; border-bottom-width: 2px; border-right-width: 2px; border-bottom-right-radius: 5px; }
.ve-gift-kicker { font: 600 0.58em/1 system-ui, -apple-system, sans-serif; letter-spacing: 0.34em; text-transform: uppercase; color: color-mix(in srgb, var(--ve-foil) 70%, var(--ve-navy)); padding-right: 2.2em; }
[data-voice-ecard] .ve-gift-title { font-family: var(--ve-face); font-style: var(--ve-face-style); font-weight: 600; font-size: 1.3em; line-height: 1.12; }
[data-voice-ecard] .ve-gift-amount { font-family: var(--ve-title); font-size: 2.3em; line-height: 1; font-weight: 700; letter-spacing: -0.01em; color: var(--ve-navy); }
[data-voice-ecard] .ve-gift-note { font-family: var(--ve-face); font-style: var(--ve-face-style); font-size: 0.98em; line-height: 1.25; }
.ve-gift-foot { display: flex; align-items: flex-end; justify-content: space-between; gap: 0.9em; margin-top: 0.35em; }
.ve-gift-how { flex: 1 1 auto; font: 400 0.66em/1.3 system-ui, -apple-system, sans-serif; opacity: 0.78; }
.ve-gift-link { flex: none; display: inline-flex; align-items: center; min-height: 2.3em; padding: 0 1.1em; border-radius: 999px; background: var(--ve-navy); color: #fff; border: 2px solid var(--ve-foil); font: 700 0.74em/1 system-ui, -apple-system, sans-serif; text-decoration: none; white-space: nowrap; }
.ve-gift-link:hover { box-shadow: 0 0 10px var(--ve-foil); }
/* "Add to Apple Wallet": Apple's badge look, black with white words and the wallet glyph at left. */
.ve-gift-link.ve-gift-wallet { gap: 9px; min-height: 44px; padding: 6px 16px 6px 11px; border: 1px solid #a6a6a6; border-radius: 9px; background: #000; color: #fff; font: 400 16px/1 -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro", "Helvetica Neue", system-ui, sans-serif; justify-content: center; }
.ve-gift-link.ve-gift-wallet:hover { box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.25); }
.ve-wallet-glyph { flex: none; display: block; }
.ve-wallet-words { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; text-align: left; }
.ve-wallet-small { font-size: 11px; line-height: 1.1; letter-spacing: 0.01em; }
.ve-wallet-big { font-size: 19px; line-height: 1.05; font-weight: 500; letter-spacing: -0.01em; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro", "Helvetica Neue", system-ui, sans-serif; }
@media (max-width: 767px) { .ve-gift-foot.has-wallet { flex-direction: column; align-items: stretch; gap: 0.55em; } .ve-gift-foot.has-wallet .ve-gift-wallet { width: 100%; } }
.ve-gift-link:focus-visible, .ve-gift-close:focus-visible { outline: 2px solid var(--ve-foil); outline-offset: 3px; }
.ve-gift-close { position: absolute; top: 0.6em; right: 0.6em; width: 44px; height: 44px; border-radius: 50%; padding: 0; border: 0; background: transparent; color: var(--ve-navy); display: flex; align-items: center; justify-content: center; cursor: pointer; opacity: 0.7; }
.ve-gift-close:hover { opacity: 1; }

/* Reduced motion: no glint, no lift, no turn. The face fades in where it ends, and out. */
.ve-gift-calm.ve-gift-flyer { animation: ve-fade-in 0.32s ease both; }
.ve-gift-calm.ve-gift-flyer.ve-gift-sinking { animation: none; opacity: 0; transition: opacity 0.32s ease; }
.ve-gift-calm .ve-gift-turn { transition: none; }
@media (prefers-reduced-motion: reduce) {
  .ve-gift-pocket[data-glint] .ve-gift-peek, .ve-gift-pocket[data-glint] .ve-gift-peek::after { animation: none; }
  .ve-gift-peek, .ve-gift-turn, .ve-gift-flyer { transition: none !important; }
  .ve-gift-dim { transition: opacity 0.32s ease; }
}
`

/** The dark line where two papers touch: each lies UNDER the paper that makes it, so no shadow falls on the paper in front. */
const FOLD_DEPTH_CSS = `.ve-mouth-shade, .ve-seam-shade { position: absolute; left: 0; bottom: 0; width: 100%; height: auto; pointer-events: none; overflow: hidden; }
.ve-mouth-shade { z-index: 5; }
.ve-seam-shade { z-index: 6; }`

/** An envelope drawn as stationery (`envelope: royal-red`, 0.85.0), on top of VOICE_ECARD_CSS and only on
 *  a card that has one. The paper is one sheet: every fold draws it at one size from one corner, so the
 *  embossing runs across the folds and its light never turns. The wax is a picture; the mark is pressed
 *  into it by two copies, a light one a hair below a dark one. */
export const STATIONERY_CSS = `
.ve-stationery { --ve-sheet: 420px; }
.ve-stationery .ve-container { transform: scale(1.3); }
.ve-stationery .ve-env-back { filter: none; background-size: var(--ve-sheet); }
.ve-stationery .ve-env-back { background-color: #7d0f1d; border-radius: 3px; }
.ve-stationery .ve-env-inner, .ve-stationery .ve-top-fold-back { background-size: calc(var(--ve-sheet) * 0.62); background-color: #6b4a14; }
.ve-stationery .ve-env-inner { box-shadow: inset 0 14px 22px -14px rgba(20, 2, 6, 0.5); }
.ve-stationery .ve-left-fold, .ve-stationery .ve-right-fold { transform: none; background-color: #8a1020; background-size: auto, var(--ve-sheet); }
.ve-stationery .ve-left-fold { background-image: linear-gradient(100deg, rgba(20, 0, 5, 0.05), rgba(20, 0, 5, 0.3)), var(--ve-env); clip-path: polygon(0 0, 100% 50.5%, 0 100%); }
.ve-stationery .ve-right-fold { background-image: linear-gradient(165deg, rgba(255, 210, 190, 0.1), rgba(20, 0, 5, 0.16) 70%), var(--ve-env); clip-path: polygon(0 100%, 100% 100%, 100% 0); }
.ve-stationery .ve-top-fold, .ve-stationery .ve-flap-in { background-color: #9a1426; background-size: auto, var(--ve-sheet); background-image: linear-gradient(180deg, rgba(255, 220, 200, 0.02), rgba(255, 214, 190, 0.17) 46%), var(--ve-env); }
.ve-flap-foil, .ve-fold-foil, .ve-flap-shade { position: absolute; left: 0; width: 100%; height: auto; aspect-ratio: 2 / 1; pointer-events: none; overflow: visible; }
${FOLD_DEPTH_CSS}
.ve-flap-foil { top: 0; }
.ve-fold-foil, .ve-flap-shade { bottom: 0; z-index: 7; }
.ve-fold-foil { overflow: hidden; }
.ve-flap-shade { will-change: opacity; transition: opacity 0.3s ${+(FLAP_DOWN - 0.3).toFixed(2)}s ease-in; }
.ve-stationery .ve-hover-text { margin-bottom: 178px; color: #fbe7b0; letter-spacing: 0.02em; text-shadow: 0 1px 2px rgba(30, 0, 6, 0.8), 0 0 14px rgba(30, 0, 6, 0.5); }
.ve-stationery.ve-pale .ve-hover-text { color: #3a2412; text-shadow: 0 0 8px rgba(255, 250, 235, 0.9); }
.ve-stationery .ve-wax { top: 192px; width: 92px; height: 92px; margin-left: -46px; background: none; box-shadow: none; }
.ve-stationery .ve-wax > * { max-width: none; max-height: none; }
.ve-stationery .ve-wax .ve-wax-body { position: absolute; inset: 0; width: 100%; height: 100%; filter: drop-shadow(0 5px 6px rgba(18, 0, 4, 0.6)) drop-shadow(0 1px 1px rgba(18, 0, 4, 0.5)); }
.ve-wax-press { position: absolute; left: 24%; top: 24%; width: 52%; height: 52%; display: flex; align-items: center; justify-content: center; font: 400 34px/1 var(--ve-title); }
.ve-stationery .ve-wax-press img, .ve-stationery .ve-wax-press svg { width: 100%; height: 100%; max-width: 100%; max-height: 100%; object-fit: contain; }
.ve-wax-light { transform: translate(0.7px, 1.1px); filter: brightness(0) invert(1) sepia(0.5); opacity: 0.55; }
.ve-wax-dark { filter: brightness(0) invert(0.17) sepia(1) saturate(2.6) hue-rotate(-12deg); opacity: 0.92; }
.ve-stationery .ve-wax-press img, .ve-stationery .ve-wax-press svg { filter: none; }
.ve-stationery .ve-li.is-open .ve-flap-shade, .ve-stationery .ve-li:focus-visible .ve-flap-shade { opacity: 0; transition: opacity ${FLAP.turn / 2}s ease-out; }
@media (hover: hover) { .ve-stationery .ve-li:hover .ve-flap-shade { opacity: 0; transition: opacity ${FLAP.turn / 2}s ease-out; } }
@media (max-width: 767px) {
  .ve-stationery { --ve-sheet: 260px; }
  .ve-stationery .ve-container { transform: scale(1.55); }
  .ve-stationery .ve-hover-text { margin-bottom: 92px !important; font-size: 0.7rem !important; }
  .ve-stationery .ve-wax { top: 95px; width: 48px; height: 48px; margin-left: -24px; }
  .ve-wax-press { font-size: 18px; }
  .ve-wax-light { transform: translate(0.4px, 0.7px); }
}
@media (max-width: 349px) { .ve-stationery .ve-container { transform: scale(1.4); } }
@media (prefers-reduced-motion: reduce) { .ve-flap-shade { transition: none; } }
`

/** A card with a cover lies in its envelope the way a real one does (0.85.0): on its side, fold down, in an
 *  envelope cut to fit it, and it turns upright as it is lifted out. Only a card with a cover gets this.
 *  `u` is the size of one unit: the envelope is drawn 400 units wide, 1 px each, half that on a phone. */
export const FITTED = { w: 400, h: 290, flap: 205, card: { left: 14, top: 6, w: 372, h: 279 }, rise: 138 } as const
const fitted = (u: number): string => {
  const px = (n: number) => `${+(n * u).toFixed(2)}px !important`
  const { w, h, flap, card, rise } = FITTED
  const curve = (y: number, inset: number, tip: number) => `path('M ${inset * u} 0 L ${(w - inset) * u} 0 C ${(350 - inset * 0.75) * u} ${y * u}, ${(250 - inset / 4) * u} ${tip * u}, ${200 * u} ${tip * u} C ${(150 + inset / 4) * u} ${tip * u}, ${(50 + inset * 0.75) * u} ${y * u}, ${inset * u} 0') !important`
  const risen = `transform: translateY(${-rise * u}px) !important;`
  return `
  .ve-fitted .ve-li { height: ${px(h + 200)}; }
  .ve-fitted .ve-mail { height: ${px(h + 100)}; }
  .ve-fitted .ve-left-fold { height: ${px(h)}; }
  .ve-fitted .ve-right-fold { height: ${px(h)}; }
  .ve-fitted .ve-top-fold, .ve-fitted .ve-flap-in, .ve-fitted .ve-flap-light i { clip-path: ${curve(41, 0, flap)}; }
  .ve-fitted .ve-top-fold-back { clip-path: ${curve(37, 20, flap - 20)}; }
  .ve-fitted .ve-letter { top: ${px(100 + card.top)}; bottom: auto; left: ${px(card.left)}; width: ${px(card.w)}; height: ${px(card.h)}; padding: 0 !important; background: none; border-radius: ${12 * u}px ${12 * u}px ${4 * u}px ${4 * u}px; }
  .ve-fitted .ve-letter-front { left: ${(card.w - card.h) / 2 * u}px; top: ${(card.h - card.w) / 2 * u}px; width: ${card.h * u}px; height: ${card.w * u}px; }
  .ve-fitted .ve-li.is-open .ve-letter, .ve-fitted .ve-li:focus-visible .ve-letter { ${risen} }
  @media (hover: hover) { .ve-fitted .ve-li:hover .ve-letter { ${risen} } }
  .ve-fitted .ve-hover-text { margin-bottom: ${px(238)}; }
  .ve-fitted .ve-seal { top: ${100 * u + flap * u - 28 * u}px; }`
}
export const FITTED_CSS = `
.ve-letter-front { position: absolute; transform: rotate(-90deg); background-size: 200% 100%; background-position: 100% 50%; background-repeat: no-repeat; }
.ve-fitted .ve-rising { transition: top 0.8s cubic-bezier(0.22, 0.9, 0.35, 1), left 0.8s cubic-bezier(0.22, 0.9, 0.35, 1), width 0.8s cubic-bezier(0.22, 0.9, 0.35, 1), height 0.8s cubic-bezier(0.22, 0.9, 0.35, 1), transform 0.72s cubic-bezier(0.4, 0, 0.2, 1) 0.06s, clip-path 0.4s ease-out; }
@media (min-width: 768px) {${fitted(1)}
}
@media (max-width: 767px) {${fitted(0.5)}
}
@media (min-width: 768px) and (max-height: 640px) { .ve-fitted .ve-container { transform: scale(0.85); } }
`
/** The two together: the wax sits on the deeper flap's point, and the bigger envelope still fits a laptop. */
export const FITTED_STATIONERY_CSS = `
.ve-fitted.ve-stationery .ve-wax { top: ${100 + FITTED.flap - 58}px; }
.ve-fitted.ve-stationery .ve-container { transform: scale(1.2); }
@media (max-width: 767px) {
  .ve-fitted.ve-stationery .ve-wax { top: ${(100 + FITTED.flap - 58) / 2}px; }
  .ve-fitted.ve-stationery .ve-container { transform: scale(1.55); }
}
@media (max-width: 349px) { .ve-fitted.ve-stationery .ve-container { transform: scale(1.4); } }
@media (min-width: 768px) and (max-height: 640px) { .ve-fitted.ve-stationery .ve-container { transform: scale(0.85); } }
`
/** An envelope in plain matte paper (`envelope: matte-red`), on top of the rest and only on a card that has one: fine
 *  cotton paper with soft light on its folds and a shadow under the flap, no foil and no pattern, closed by a small
 *  ivory wax seal with the mark pressed into it. */
export const MATTE_CSS = `
.ve-matte { --ve-sheet: 380px; }
.ve-matte .ve-env-back { filter: none; background-size: var(--ve-sheet); }
.ve-matte .ve-env-back { background-color: #8a1c18; border-radius: 4px; }
.ve-matte .ve-env-inner, .ve-matte .ve-top-fold-back { background-image: linear-gradient(180deg, rgba(90, 70, 50, 0.16), rgba(90, 70, 50, 0) 60%); background-color: #f1ece1; }
.ve-matte .ve-env-inner { box-shadow: inset 0 14px 22px -14px rgba(60, 30, 20, 0.34); clip-path: inset(1px 0 3px); }
.ve-matte .ve-left-fold, .ve-matte .ve-right-fold { transform: none; filter: none; background-color: #a3241f; background-size: auto, var(--ve-sheet); }
.ve-matte .ve-left-fold { background-image: linear-gradient(100deg, rgba(40, 4, 2, 0.02), rgba(40, 4, 2, 0.24)), var(--ve-env); clip-path: polygon(0 0, 100% 50.5%, 0 100%); }
.ve-matte .ve-right-fold { background-image: linear-gradient(165deg, rgba(255, 220, 200, 0.06), rgba(40, 4, 2, 0.13) 75%), var(--ve-env); clip-path: polygon(0 100%, 100% 100%, 100% 0); }
.ve-matte .ve-top-fold, .ve-matte .ve-flap-in { background-color: #b22d27; background-size: auto, var(--ve-sheet); background-image: linear-gradient(180deg, rgba(255, 225, 210, 0.01), rgba(255, 220, 200, 0.13) 60%), var(--ve-env); }
${FOLD_DEPTH_CSS}
.ve-fold-foil, .ve-flap-shade { position: absolute; left: 0; bottom: 0; z-index: 7; width: 100%; height: auto; aspect-ratio: 2 / 1; pointer-events: none; overflow: visible; }
.ve-fold-foil { overflow: hidden; }
.ve-flap-shade { will-change: opacity; transition: opacity 0.3s ${+(FLAP_DOWN - 0.3).toFixed(2)}s ease-in; }
.ve-matte .ve-li.is-open .ve-flap-shade, .ve-matte .ve-li:focus-visible .ve-flap-shade { opacity: 0; transition: opacity ${FLAP.turn / 2}s ease-out; }
@media (hover: hover) { .ve-matte .ve-li:hover .ve-flap-shade { opacity: 0; transition: opacity ${FLAP.turn / 2}s ease-out; } }
.ve-matte .ve-hover-text { color: #f8efe4; font-style: normal; font-weight: 400; letter-spacing: 0.04em; text-shadow: 0 1px 2px rgba(50, 5, 3, 0.45); }
.ve-matte .ve-wax { width: 72px; height: 72px; margin-left: -36px; background: none; box-shadow: none; }
.ve-matte .ve-wax > * { max-width: none; max-height: none; }
.ve-matte .ve-wax .ve-wax-body { position: absolute; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none; filter: drop-shadow(0 4px 5px rgba(40, 4, 2, 0.5)) drop-shadow(0 1px 1px rgba(40, 4, 2, 0.4)); }
.ve-matte .ve-wax-press { position: absolute; left: 21%; top: 21%; width: 58%; height: 58%; display: flex; align-items: center; justify-content: center; font: 400 26px/1 var(--ve-title); }
.ve-matte .ve-wax-press img, .ve-matte .ve-wax-press svg { width: 100%; height: 100%; max-width: 100%; max-height: 100%; object-fit: contain; filter: none; }
.ve-matte .ve-wax-light { transform: translate(0.8px, 1px); filter: brightness(0) invert(1); opacity: 0.9; }
.ve-matte .ve-wax-dark { filter: brightness(0) invert(0.4) sepia(1) saturate(1.25) hue-rotate(-8deg); opacity: 0.8; }
.ve-matte.ve-fitted .ve-container { transform: scale(1.2); }
@media (min-width: 768px) { .ve-matte.ve-fitted .ve-seal { top: ${100 + FITTED.flap - 46}px; } }
@media (max-width: 767px) {
  .ve-matte { --ve-sheet: 240px; }
  .ve-matte .ve-wax { width: 38px; height: 38px; margin-left: -19px; }
  .ve-matte .ve-wax-press { font-size: 14px; }
  .ve-matte .ve-wax-light { transform: translate(0.4px, 0.5px); }
  .ve-matte.ve-fitted .ve-seal { top: ${(100 + FITTED.flap - 46) / 2}px; }
  .ve-matte.ve-fitted .ve-container { transform: scale(1.55); }
}
@media (max-width: 349px) { .ve-matte.ve-fitted .ve-container { transform: scale(1.4); } }
@media (min-width: 768px) and (max-height: 640px) { .ve-matte.ve-fitted .ve-container { transform: scale(0.85); } }
@media (prefers-reduced-motion: reduce) { .ve-matte .ve-flap-shade { transition: none; } }
`
/** `paper: plain`: the open page carries no gold frame, and its small lines stand upright. */
export const PLAIN_CSS = `
.ve-plain .ve-frame { display: none; }
.ve-plain .ve-close { border-color: transparent; }
.ve-plain .ve-foot { font-family: var(--ve-face); font-style: normal; }
`
/** The flying card at the start of its lift: on its side, with what the envelope's folds still cover cut
 *  away, as [x, y] percentages of the upright card (its left edge, the fold, is the edge that is down). */
const FOLDS_OVER = (() => {
  const { h, w, card, rise } = FITTED
  const out = rise - card.top
  const y = (s: number) => ((s - card.left) / card.w) * 100
  const x = (d: number) => (1 - d / card.h) * 100
  // Where the left fold's edge (from the mouth's corner to the middle) crosses the card's side and its foot.
  const slope = (h / 2) / (w / 2)
  const side = out + slope * card.left
  const foot = Math.min(w / 2, (card.h - out) / slope)
  return [[130, -30], [130, 130], [x(side), 130], [x(side), y(w - card.left)], [x(card.h), y(w - foot)], [x(card.h), y(foot)], [x(side), y(card.left)], [x(side), -30]]
})()
const polygon = (pts: number[][]) => `polygon(${pts.map(([a, b]) => `${a.toFixed(1)}% ${b.toFixed(1)}%`).join(', ')})`
export const LIFT_CLIP = { start: polygon(FOLDS_OVER), end: polygon(FOLDS_OVER.map(([a, b], i) => (i < 2 ? [a, b] : [-30, b]))) }

/** The light on a cover's foil (`foil:`, 0.91.0), only on a card that has one. The mask is cut from the same wrap as
 *  the cover, so it takes the cover's own size and place. Still, at rest, for a reader who asked for less motion. */
export const SHEEN_CSS = `
@keyframes ve-sheen { 0% { background-position: 130% 0; } 55%, 100% { background-position: -40% 0; } }
.ve-sheen { position: absolute; inset: 0; pointer-events: none; border-radius: inherit;
  mask-size: 200% 100%; -webkit-mask-size: 200% 100%; mask-position: 100% 50%; -webkit-mask-position: 100% 50%; mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat;
  background-image: linear-gradient(115deg, rgba(255, 252, 235, 0) 36%, rgba(255, 252, 235, 0.95) 50%, rgba(255, 252, 235, 0) 64%); background-size: 260% 100%; background-repeat: no-repeat; background-position: 130% 0;
  animation: ve-sheen 4.2s ease-in-out 1.2s infinite; }
@media (prefers-reduced-motion: reduce) { .ve-sheen { animation: none; } }
`
