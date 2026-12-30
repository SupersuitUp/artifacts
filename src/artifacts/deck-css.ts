// How a deck looks, in the page's own colours and faces. The first part is every deck, also one with no
// scripts and one on paper: all its slides in order. The second is only a screen with the player on,
// `html[data-deck-on]`: one slide at a time, fixed to the screen, with a claim's page beside it on a wide
// screen and over it on a phone. Whatever hides something belongs in the second.
//
// `--soft` is darker than the page's `--a-muted`, which is under 4.5:1 on its ground: here it is whole
// paragraphs, read from the back of a room. Sizes follow the stage, not the window (cqw, cqh), so a slide keeps its proportions beside an open page.

const NUMBER = 'display:inline-grid;place-items:center;font-family:var(--body);font-weight:600;font-style:normal;line-height:1;letter-spacing:0;min-width:1.75em;height:1.75em;border-radius:1em;background:var(--accent);color:var(--on-accent);box-sizing:border-box'

const EVERY_DECK = `
[data-deck]{--bg:var(--a-ground);--fg:var(--a-ink);--accent:var(--a-accent);--line:var(--a-line);--card:var(--a-surface);--soft:color-mix(in srgb,var(--a-ink) 70%,var(--a-ground));--on-accent:var(--a-on-accent);--tone:var(--accent);--ease:cubic-bezier(.22,.8,.24,1);background:var(--bg);color:var(--fg);font:400 17px/1.5 var(--body);overflow-wrap:break-word;-webkit-tap-highlight-color:transparent}
@supports (color:oklch(from red l c h)){
[data-deck]{--tone:oklch(from var(--a-accent) max(l,.63) calc(c*max(l,.63)/max(l,.01)) h)}
}
[data-artifact-theme="light"] [data-deck]{--card:color-mix(in srgb,#fff 80%,var(--a-ground))}
@media (prefers-color-scheme:light){[data-artifact-theme="system"] [data-deck]{--card:color-mix(in srgb,#fff 80%,var(--a-ground))}}
[data-deck] *,[data-deck] ::before,[data-deck] ::after{box-sizing:border-box}
[data-deck] :focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:6px}
[data-deck] .s:focus{outline:none}
[data-page-menu-button]::after{content:"";position:absolute;inset:-5px;border-radius:50%}
[data-deck] [data-deck-notice]{margin:0;background:var(--card);border-bottom:1px solid var(--line);font-size:13px;line-height:20px;color:var(--fg)}
[data-deck] p[data-deck-notice],[data-deck] [data-deck-notice]>summary{position:relative;height:30px;padding:5px 60px 5px clamp(12px,2vw,24px);white-space:nowrap}
[data-deck] [data-deck-notice]>summary{display:flex;font-weight:600;cursor:pointer;list-style:none}
[data-deck] [data-deck-notice]>summary b{min-width:0;overflow:hidden;text-overflow:ellipsis;font-weight:600}
[data-deck] [data-deck-notice]>summary span{flex:none;white-space:pre}
[data-deck] [data-deck-notice]>summary span::after{content:"";display:inline-block;width:.42em;height:.42em;margin:0 0 .22em .6em;border:solid;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
[data-deck] [data-deck-notice][open]>summary span::after{transform:rotate(225deg);margin-bottom:0}
[data-deck] [data-deck-notice]>summary::after,[data-deck] p[data-deck-notice] a::after{content:"";position:absolute;inset:0 0 -14px}
[data-deck] p[data-deck-notice] a{position:relative;text-decoration:underline;text-underline-offset:2px}
[data-deck] p[data-deck-notice] a::after{inset:-5px -8px -19px}
[data-deck] [data-deck-notice]>div{padding:4px clamp(12px,2vw,24px) 14px;max-width:62em;font-size:14px;line-height:1.5}
[data-deck] [data-deck-notice]>div p{margin:0}
[data-deck] [data-deck-notice]>div p+p{margin-top:.6em;color:var(--soft)}
[data-deck] [data-deck-notice]>div a{text-decoration:underline;text-underline-offset:2px}
[data-deck] #stage{container-type:inline-size;background:var(--bg)}
[data-deck] .s{position:relative;padding:clamp(24px,7cqh,80px) clamp(24px,7cqw,120px);break-inside:avoid}
[data-deck] .s+.s{border-top:1px solid var(--line)}
[data-deck] .in{width:100%}
[data-deck] .in :is(h1,h2){margin:0;font-family:var(--display);font-weight:400;font-size:clamp(33px,min(5.3cqw,9cqh),84px);line-height:1.1;letter-spacing:-.005em;text-wrap:balance;max-width:17em;color:var(--fg)}
[data-deck] .in :is(h3,h4,h5,h6)[data-own]{margin:1em 0 0;font-family:var(--display);font-weight:400;font-size:clamp(22px,2.6cqw,40px);line-height:1.2;color:var(--fg)}
[data-deck] .in [data-kicker]{margin:0 0 .8em;font-family:var(--body);font-weight:600;font-size:clamp(15px,1.5cqw,23px);line-height:1.5;letter-spacing:0;max-width:none;color:var(--accent)}
[data-deck] .in :is(.lead,.sub,.who,[data-for-reader],[data-feedback-left],[data-own]:where(p,ul,ol)){margin:1em 0 0;font-size:clamp(18px,2cqw,30px);line-height:1.45;max-width:32em;color:var(--soft)}
[data-deck] .in :is(ul,ol)[data-own] :is(p,ul,ol)[data-own]{font-size:1em;margin-top:.3em}
[data-deck] ul[data-own]{list-style:disc;padding-left:1.1em}
[data-deck] ol[data-own]{list-style:decimal;padding-left:1.4em}
[data-deck] ul[data-tasks]{list-style:none;padding-left:0}
[data-deck] [data-tasks] input{width:1em;height:1em;margin:0 .4em 0 0;vertical-align:-.1em;accent-color:var(--accent)}
[data-deck] [data-own]>li{margin:0}
[data-deck] [data-own]>li+li{margin-top:.45em}
[data-deck] [data-own]>li::marker{color:var(--accent)}
[data-deck] [data-shape="list"] .in :is(ul,ol)[data-own]{color:var(--fg)}

/* A very long word on a narrow phone is cut with a hyphen, and a shorter one never is. */
@container (max-width:400px){
[data-deck] .in :is(h1,h2,[data-quote] p){hyphens:auto;-webkit-hyphens:auto;hyphenate-limit-chars:14 6 4;-webkit-hyphenate-limit-before:6;-webkit-hyphenate-limit-after:4}
}

[data-deck] #cover h1{font-size:clamp(40px,min(6.4cqw,11cqh),104px)}
[data-deck] #cover .sub{font-family:var(--display);font-size:clamp(22px,2.8cqw,42px);line-height:1.2;margin-top:.6em;color:var(--fg)}
[data-deck] #cover [data-translations]{display:flex;flex-wrap:wrap;justify-content:flex-start;gap:8px;margin:1.4em 0 0;padding:0;max-width:none}
[data-deck] #cover [data-to]{margin:0 0 .8em;font-weight:600;font-size:clamp(15px,1.5cqw,23px);line-height:1.5;color:var(--accent)}
[data-deck] #cover [data-page-mark]{display:block;position:relative;width:fit-content;max-width:100%;margin:0 0 1.2em}
[data-deck] #cover [data-page-mark]::after{content:"";position:absolute;inset:-8px}
[data-deck] #cover [data-feedback-left]{font-size:clamp(15px,1.5cqw,23px)}
[data-deck] [data-picture]{--fg:#f4f1ec;--soft:#e2dccf;--accent:#f4f1ec;--tone:#f4f1ec;--on-accent:#17110d;background:#17110d;color:var(--fg);isolation:isolate}
[data-deck] [data-deck-picture]{position:absolute;inset:0;z-index:-1;pointer-events:none}
[data-deck] [data-deck-picture] img{display:block;width:100%;height:100%;max-width:none;object-fit:cover}
[data-deck] [data-deck-picture]::after{content:"";position:absolute;inset:0;background:#120c08b8}

[data-deck] [data-shape="split"] .in{display:grid;gap:clamp(20px,4cqw,64px);align-items:center}
[data-deck] .in .media :is(p,span){display:block;margin:0;max-width:none;border:0;border-radius:18px;font-size:1em}
[data-deck] .media :is(img,video){display:block;width:auto;height:auto;max-width:100%;max-height:42cqh;margin:0;border:1px solid var(--line);border-radius:18px}
@container (min-width:600px){
[data-deck] [data-shape="split"] .in{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
[data-deck] .media :is(img,video){max-height:72cqh;margin-inline:auto}
[data-deck] [data-shape="split"] .in h2{font-size:clamp(33px,min(4.2cqw,9cqh),68px)}
}

[data-deck] .in [data-quote]{margin:0;padding:0;border:0;font-style:normal}
[data-deck] .in :not([data-kicker])+[data-quote]{margin-top:clamp(24px,4cqh,48px)}
[data-deck] .in [data-quote] p[data-own]{font-family:var(--display);font-size:clamp(33px,min(5.3cqw,9cqh),84px);line-height:1.1;letter-spacing:-.005em;text-wrap:balance;max-width:17em;margin:0;color:var(--fg)}
[data-deck] .in [data-quote] p+p[data-own]{margin-top:.4em}
[data-deck] .in .who{color:var(--soft);font-size:clamp(16px,1.8cqw,26px);margin-top:1em}
[data-deck] .in .paper{margin:1.3em 0 0;padding:1.3em 1.5em;max-width:36em;border:1px solid var(--line);border-radius:18px;background:var(--card);box-shadow:0 14px 40px -22px #0004;font-size:clamp(17px,1.9cqw,27px);font-style:normal}
[data-deck] .in .paper :is([data-own],[data-paper-top]):is(p,ul,ol){margin:0;max-width:none;font-size:1em;line-height:1.5;color:var(--fg)}
[data-deck] .in .paper *+:is(p,ul,ol)[data-own]{margin-top:.6em}
[data-deck] .in .paper p[data-paper-top]{color:var(--soft);font-size:.78em;border-bottom:1px solid var(--line);padding-bottom:.7em;margin-bottom:1em}

[data-deck] .chat{display:grid;gap:.7em;margin:1.4em 0 0;max-width:40em;width:100%;font-size:clamp(17px,1.9cqw,27px)}
[data-deck] .chat p{margin:0;padding:.65em 1em;border-radius:1.2em;max-width:84%;background:var(--card);border:1px solid var(--line);justify-self:start;font-size:1em;line-height:1.5;color:var(--fg)}
[data-deck] .chat .me{background:var(--accent);color:var(--on-accent);justify-self:end;border:0}

[data-deck] table{width:100%;border-collapse:collapse;margin:0;font-size:1em;line-height:1.45}
[data-deck] :is(th,td){padding:.7em .7em .7em 0;border:0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
[data-deck] th{color:var(--soft);font-weight:600}
[data-deck] .s div:has(>table){margin:1.2em 0 0;overflow-x:auto;font-size:clamp(17px,1.9cqw,27px)}
@container (max-width:599px){
[data-deck] .s div[data-own]>table,[data-deck] .s div[data-own]>table :is(tbody,tr,td){display:block}
[data-deck] .s div[data-own]:not([data-headings])>table>thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
[data-deck] .s div[data-own][data-headings]>table>thead{display:block}
[data-deck] .s div[data-own][data-headings]>table>thead>tr{padding:.8em 0;display:flex;flex-wrap:wrap;gap:.5em 1.4em;border:0}
[data-deck] .s [data-headings] th{padding:0;border:0}
[data-deck] .s [data-headings] th:empty{display:contents}
[data-deck] .s div[data-own]>table tr{padding:.8em 0;border-bottom:1px solid var(--line)}
[data-deck] .s div[data-own]>table tbody tr:first-child{border-top:1px solid var(--line)}
[data-deck] .s div[data-own]>table td{padding:0;border:0}
[data-deck] .s div[data-own]>table td+td{margin-top:.45em}
[data-deck] .s div[data-own]>table td:first-child{font-weight:600}
[data-deck] .s div[data-own]>table td[data-label]:not([data-label=""])::before{content:attr(data-label);display:block;font-weight:400;font-size:.82em;color:var(--soft)}
}

[data-deck] a.artifact-claim{color:inherit;text-decoration:none;background:linear-gradient(var(--tone),var(--tone)) 0 94%/100% 1.5px no-repeat;-webkit-box-decoration-break:clone;box-decoration-break:clone;transition:background-size .3s,background-color .2s}
[data-deck] a.artifact-claim[data-open]{background-size:100% 1.05em;background-image:linear-gradient(color-mix(in srgb,var(--accent) 18%,transparent),color-mix(in srgb,var(--accent) 18%,transparent))}
@media (hover:hover){[data-deck] a.artifact-claim:hover{background-size:100% 1.05em;background-image:linear-gradient(color-mix(in srgb,var(--accent) 18%,transparent),color-mix(in srgb,var(--accent) 18%,transparent))}}
[data-deck] .artifact-claim-n{${NUMBER};vertical-align:super;font-size:clamp(13px,.34em,22px);margin-left:.3em;transition:transform .25s var(--ease)}
[data-deck] .artifact-claim-n::after{content:attr(data-run);margin:0;font-size:1em;line-height:1;vertical-align:baseline;color:inherit}
@media (hover:hover){[data-deck] a.artifact-claim:hover .artifact-claim-n{transform:scale(1.14)}}
[data-deck] :is([data-seen] .artifact-claim-n,.artifact-claim-n[data-seen]){background:none;color:var(--accent);box-shadow:inset 0 0 0 1.5px var(--tone)}

[data-deck] [data-claim-pages]{margin:0;border-top:1px solid var(--line)}
[data-deck] [data-claim-page]{margin:0;padding:28px clamp(24px,7vw,120px)}
[data-deck] [data-claim-page]::before{content:none}
[data-deck] [data-claim-head]{display:flex;gap:14px;align-items:flex-start}
[data-deck] [data-claim-head]::before{${NUMBER};content:attr(data-run);flex:none;font-size:15px;margin-top:3px}
[data-deck] [data-claim-words]{flex:1;min-width:0;margin:0;font:400 clamp(21px,1.75vw,31px)/1.2 var(--display);color:var(--fg)}
[data-deck] [data-claim-body]{font-size:clamp(17px,1.25vw,22px);color:var(--fg)}
[data-deck] [data-claim-body]>:is(h1,h2,h3,h4,h5,h6){margin:22px 0 .45em;font:400 1.45em/1.2 var(--display);color:var(--fg)}
[data-deck] [data-claim-body]>*+:is(h1,h2,h3){border-top:1px solid var(--line);padding-top:22px}
[data-deck] [data-claim-body] [data-own]:is(p,ul,ol){margin:.6em 0 0;line-height:1.5}
[data-deck] [data-claim-body]>:is(p,ul,ol)[data-own]:first-child{margin-top:22px}
[data-deck] [data-claim-body] div:has(>table){margin:12px 0 0;overflow-x:auto;font-size:.92em}
[data-deck] [data-claim-body] span:has(>video){margin:14px 0 0;border:0;border-radius:14px}
[data-deck] [data-claim-body] video{display:block;width:auto;max-width:100%;max-height:min(68vh,620px);margin-inline:auto;border-radius:14px;background:#000}
[data-deck] [data-claim-body] img{display:block;max-width:100%;height:auto;margin:14px 0 0;border-radius:14px}
[data-deck] [data-claim-body] .chat{font-size:1em}
`

// The line over a deck that is confidential, or seen as a reader. The page menu's button and its list
// stand under it.
const NOTICE = 'html[data-deck-on] [data-deck]>[data-deck-notice]'
const NOTED = 'html[data-deck-on]:has([data-deck]>[data-deck-notice])'

// The wide bar, and the bar of two rows on a phone. Every control is 44 high: on a phone the scrub bar
// reaches up over the edge of the slide, so that its row can stay thin.
const BAR = 'html[data-deck-on] [data-deck]>footer'
const PAGES = 'html[data-deck-on] [data-deck] [data-claim-pages]'
const PAGE = 'html[data-deck-on] [data-deck] [data-claim-page]'
const HEAD = 'html[data-deck-on] [data-deck] [data-claim-head]'
const SLIDE = 'html[data-deck-on] [data-deck] .s'
const LIST = 'html[data-deck-on] [data-deck]>dialog'
const ASK = `${LIST}[data-deck-question]`
// A slide that is full is drawn at 0.8 of its size at the least, so 55 px in this list is 44 on the screen.
const ASKED = 'html[data-deck-on] [data-deck] [data-deck-asked]'
const ROOM = 'html[data-deck-on] [data-deck] [data-deck-room]'

// On a phone the box is at the top, and as high as what the keyboard leaves in sight (deck-questions.tsx sets
// both numbers), so that nothing has to move when the keyboard comes.
// A picture has a shade behind the words, as wide as the slide, however high they climb: a border image's
// outset, because that never makes a slide scroll.
const PLAYER_ON = `
html[data-deck-on],html[data-deck-on] body{height:100%;overflow:hidden;overscroll-behavior:none}
html[data-deck-on] body{margin:0}
html[data-deck-on] [data-by-hand] :focus-visible:not(input,textarea){outline:none}
html[data-deck-on] [data-brand-ground],html[data-deck-on] .min-h-screen{min-height:0}
html[data-deck-on] [data-deck]{position:fixed;inset:0;z-index:1;display:flex;flex-direction:column}
html[data-deck-on]:has([data-deck-room][data-deep]) [data-page-menu-button],html[data-deck-on]:has([data-deck-notice][open]) [data-page-menu-button]{visibility:hidden}
${NOTICE}{flex:none;position:relative;z-index:6;margin-top:env(safe-area-inset-top,0px)}
${NOTICE}>div{position:absolute;top:100%;left:0;right:0;max-width:none;max-height:60vh;overflow:hidden auto;overscroll-behavior:contain;background:var(--card);border-bottom:1px solid var(--line);box-shadow:0 20px 40px -24px #0006}
${NOTICE}~[data-deck-room]{--top:0px}
${NOTED} [data-page-menu-button]{top:calc(env(safe-area-inset-top,0px) + 38px)!important}
@media (min-width:640px){
${NOTED} [data-page-menu]{top:calc(env(safe-area-inset-top,0px) + 82px)!important}
}
${ROOM}{flex:1;min-height:0;display:flex;position:relative;overflow:hidden;overflow:clip}
${ROOM}>.footnotes{display:none}
html[data-deck-on] [data-deck] #stage{flex:1;min-width:0;position:relative;container-type:size;transition:transform .45s var(--ease),filter .45s}
${SLIDE}{position:absolute;inset:0;display:none;flex-direction:column;justify-content:safe center;border:0;overflow:hidden auto;overscroll-behavior:contain;padding-top:max(calc(56px + var(--top,env(safe-area-inset-top,0px))),min(7cqh,80px))}
${SLIDE}.on{display:flex;animation:deck-in .5s var(--ease)}
html[data-deck-on] [data-deck] #stage[data-back]>.s.on{animation-name:deck-in-back}
${SLIDE}[data-picture]{justify-content:safe flex-end}
${SLIDE} [data-deck-picture]::after{background:linear-gradient(#0000 20%,#120c08e6 88%)}
${SLIDE}[data-picture]>.in{border-image:linear-gradient(#120c0800,#120c08b8 72px) fill 0/0/72px 100vw 100vh}
${SLIDE}>.in{flex:none;transform-origin:0 0!important}
html[data-deck-on] [data-deck] .artifact-claim-n::after,${HEAD}::before{content:attr(data-n)}
@keyframes deck-in{from{opacity:0;transform:translateX(3%)}}
@keyframes deck-in-back{from{opacity:0;transform:translateX(-3%)}}

${PAGES}{flex:none;width:0;position:relative;overflow:hidden;border:0;background:var(--card);transition:width .48s var(--ease)}
${ROOM}[data-deep] [data-claim-pages]{width:min(46vw,860px)}
${PAGE}{position:absolute;inset:0 auto 0 0;width:min(46vw,860px);padding:0;display:none;flex-direction:column;background:var(--card);border-left:1px solid var(--line);transition:display .48s allow-discrete,transform .48s var(--ease)}
${PAGE}[data-open]{display:flex;z-index:1}
${HEAD}{flex:none;padding:20px 20px 16px 30px;border-bottom:1px solid var(--line)}
html[data-deck-on] [data-deck] [data-claim-body]{flex:1;min-height:0;overflow:hidden auto;overscroll-behavior:contain;padding:8px 30px 40px}
html[data-deck-on] [data-deck] [data-claim-body]:has([data-web-page]){container-type:size}
html[data-deck-on] [data-claim-body] [data-web-page]>[data-web-head]{top:-8px}
html[data-deck-on] [data-claim-page]:not([data-open]) [data-web-page]>figure{display:none}
html[data-deck-on] [data-deck] [data-claim-close]{flex:none;width:44px;height:44px;padding:0;border:0;border-radius:50%;background:var(--bg);color:inherit;display:grid;place-items:center;font-size:20px;cursor:pointer}
html[data-deck-on] [data-deck] [data-claim-done]{display:none}

${BAR}{flex:none;position:relative;z-index:1;display:grid;grid-template-columns:auto auto auto 1fr auto auto;gap:8px;align-items:center;padding:8px max(14px,2vw,env(safe-area-inset-right,0px)) calc(8px + env(safe-area-inset-bottom,0px)) max(14px,2vw,env(safe-area-inset-left,0px));border-top:1px solid var(--line);background:var(--bg)}
${BAR} button{min-width:44px;min-height:44px;margin:0;padding:0 15px;border:1.5px solid var(--line);border-radius:12px;background:var(--card);color:inherit;font:600 16px/1.5 var(--body);white-space:nowrap;cursor:pointer}
${BAR} button:disabled{opacity:.4;cursor:default}
${BAR} :is(#prev,#next){width:52px;padding:0;text-align:center;font-size:19px}
${BAR} #no{font-weight:600;font-size:18px;padding:0 6px 0 10px;font-variant-numeric:tabular-nums;white-space:nowrap}
${BAR} [data-deck-said]{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
${BAR} #scrub{position:relative;height:44px;margin:0 10px;cursor:pointer;touch-action:none}
${BAR} #scrub::before,${BAR} #scrub .fill{content:"";position:absolute;left:0;top:19px;height:6px;border-radius:3px}
${BAR} #scrub::before{right:0;background:var(--line)}
${BAR} #scrub .fill{background:var(--tone);transition:width .3s var(--ease)}
${BAR} #scrub .thumb{position:absolute;top:13px;width:18px;height:18px;border-radius:50%;background:var(--tone);border:3px solid var(--bg);box-shadow:0 1px 5px #0004;transform:translateX(-50%);transition:left .3s var(--ease)}
${BAR} #scrub .pill{position:absolute;bottom:46px;max-width:min(70vw,420px);padding:6px 12px;border-radius:9px;background:var(--fg);color:var(--bg);font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transform:translateX(-50%);opacity:0;pointer-events:none;transition:opacity .2s}
${BAR} #scrub.seeking .pill{opacity:1}

${LIST}{border:0;border-radius:20px;padding:0;margin:auto;width:min(720px,calc(100vw - 24px));max-width:none;max-height:86vh;max-height:86dvh;overflow:hidden;background:var(--card);color:var(--fg);box-shadow:0 30px 90px #0006}
${LIST}::backdrop{background:#1c1a1788}
${LIST}[open]>div{display:flex;flex-direction:column;max-height:86vh;max-height:86dvh}
${LIST} header{flex:none;display:flex;align-items:center;justify-content:space-between;padding:16px 16px 8px 24px}
${LIST} h2{margin:0;font:400 27px/1.2 var(--display);color:inherit}
${LIST} button{margin:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
${LIST} header button{flex:none;display:grid;place-items:center;width:44px;height:44px;padding:0;border-radius:50%;background:var(--bg);font-size:20px}
${LIST} input{flex:none;appearance:none;-webkit-appearance:none;margin:0 24px 10px;min-height:48px;padding:10px 16px;border:1.5px solid var(--line);border-radius:12px;background:var(--bg);color:inherit;font:inherit}
${LIST} input::placeholder{color:var(--soft);opacity:1}
${LIST} [data-deck-list]{flex:1;min-height:0;overflow:hidden auto;overscroll-behavior:contain;padding:0 12px 18px}
${LIST} [data-deck-list] button{display:flex;gap:14px;align-items:baseline;width:100%;min-height:44px;padding:9px 12px;border-radius:12px}
${LIST} [data-deck-list] :is(button:hover,[aria-current]){background:var(--bg)}
${LIST} [data-deck-list] span{min-width:0;flex:1}
${LIST} [data-deck-list] b{flex:none;width:1.6em;font-weight:600;color:var(--accent);font-variant-numeric:tabular-nums}
${LIST} [data-deck-list] [data-of-claim]{padding-left:48px;color:var(--soft)}
${LIST} [data-deck-list] [data-of-claim] b{${NUMBER};width:auto;font-size:12px}
${LIST} [data-deck-list] p{margin:0;padding:12px}
${LIST} a{flex:none;display:flex;align-items:center;min-height:48px;padding:8px 24px;border-top:1px solid var(--line);color:inherit;text-decoration:underline;text-underline-offset:3px}

${ASK}{top:var(--ask-top,0px);bottom:calc(100% - var(--ask-top,0px) - var(--ask-room,100%));height:fit-content}
${ASK},${ASK}>form{max-height:min(86vh,calc(var(--ask-room,100vh) - 24px))}
${ASK}[open]>form{display:flex;flex-direction:column}
${ASK} [data-ask-words]{flex:0 1 auto;min-height:0;overflow:hidden auto;overscroll-behavior:contain;padding:0 24px 8px;display:flex;flex-direction:column;gap:12px}
${ASK} [data-ask-words]>*{flex:none;margin:0}
${ASK} :is([data-ask-who],[data-ask-other]){color:var(--soft)}
${ASK} [data-ask-about] b{font-weight:600}
${ASK} [data-ask-move]{align-self:flex-start;min-height:44px;text-decoration:underline;text-underline-offset:3px}
${ASK} :is(textarea,input){display:block;width:100%;margin:0;padding:12px 16px;border:1.5px solid var(--line);border-radius:12px;background:var(--bg);color:inherit;font:inherit;line-height:1.45;resize:none}
${ASK} textarea{height:7.4em}
${ASK} :is(textarea,input)::placeholder{color:var(--soft);opacity:1}
${ASK} [data-ask-send]{flex:none;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 24px 22px}
${ASK} [data-ask-send] p{margin:0;min-width:0;font-size:15px;line-height:1.4}
${ASK} [data-ask-send] p :is(a,button){display:inline-flex;align-items:center;min-height:44px;padding:0 4px;border:0;font-weight:600;text-decoration:underline;text-underline-offset:3px}
${ASK} [type=submit]{flex:none;margin-left:auto;min-height:48px;padding:0 22px;border-radius:13px;background:var(--fg);color:var(--bg);font-weight:600}
${ASK} [type=submit]:disabled{opacity:.4;cursor:default}
${ASK} [data-ask-short]{display:none}
${ASK}[data-tight] [data-ask-words]>[data-ask-who]{display:none}
${ASK}[data-tight] [data-ask-send]>[data-ask-short]{display:block;flex:1 0 100%;color:var(--soft)}
${ASK}[data-tight] header{padding:6px 8px 2px 16px}
${ASK}[data-tight] h2{font-size:21px}
${ASK}[data-tight] [data-ask-words]{padding:0 16px 8px;gap:6px;font-size:15px;line-height:1.35}
${ASK}[data-tight] textarea{height:4.1em;padding:8px 12px}
${ASK}[data-tight] [data-ask-send]{flex-wrap:wrap;gap:4px 14px;padding:2px 16px 8px}
${ASK}[data-tight] [data-ask-send]>[role=status]{flex:1}
${ASK}[data-tight] [data-ask-send] p{font-size:14px;line-height:1.3}
${ASK}[data-tight] [type=submit]{min-height:44px}

${ASKED}{grid-column:1/-1;margin-top:clamp(24px,4cqh,48px);max-width:44em;font-size:clamp(17px,1.7cqw,25px);line-height:1.4;color:var(--fg)}
${ASKED} :is(h3,p,ol,li){margin:0;padding:0;list-style:none}
${ASKED} h3{font:600 1em/1.4 var(--body);color:var(--accent)}
${ASKED} li{display:flex;align-items:flex-start;gap:10px;padding:.6em 0;border-bottom:1px solid var(--line)}
${ASKED} li>div{flex:1;min-width:0}
${ASKED} li p{white-space:pre-line}
${ASKED} small{display:block;margin-top:.15em;font-size:max(16px,.85em);color:var(--soft)}
${ASKED}>p{margin-top:.7em;font-size:max(16px,.85em);color:var(--soft)}
${ASKED} :is(button,a){display:inline-flex;align-items:center;justify-content:center;min-width:55px;min-height:55px;margin:0;padding:0 6px;border:0;background:none;color:inherit;font:inherit;font-size:max(17px,.85em);text-decoration:underline;text-underline-offset:3px;cursor:pointer}
${ASKED} li button{flex:none;text-decoration:none}
${ASKED} [data-asked-copy]{margin-top:.9em;padding:0 18px;border:1.5px solid var(--line);border-radius:12px;font-weight:600;text-decoration:none}
${ASKED} [role=status]{margin-left:12px;font-size:max(16px,.85em)}
${ASKED} form{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px}
${ASKED} input{flex:1 1 9em;min-width:0;min-height:55px;padding:10px 14px;border:1.5px solid var(--line);border-radius:12px;background:none;color:inherit;font:inherit}
${ASKED} textarea{display:block;width:100%;margin-top:10px;padding:12px 14px;border:1.5px solid var(--line);border-radius:12px;background:none;color:inherit;font:inherit;line-height:1.4;resize:none}

@media (max-width:820px){
${ASK}{margin:max(12px,env(safe-area-inset-top,0px)) auto auto}
${ASK}[data-tight]{margin-top:8px}
${ASK}[data-tight],${ASK}[data-tight]>form{max-height:calc(var(--ask-room,100vh) - 16px)}
${BAR}{grid-template-columns:auto auto 1fr auto auto;grid-template-rows:26px 44px;gap:4px 7px;padding:7px 12px calc(7px + env(safe-area-inset-bottom,0px))}
${BAR} #no{grid-area:1/1/2/3;padding:0 4px;font-size:16px}
${BAR} #scrub{grid-area:1/3/2/-1;align-self:end;margin:0 9px 0 0}
${BAR} #scrub::before,${BAR} #scrub .fill{top:28px}
${BAR} #scrub .thumb{top:22px}
${BAR} #prev{grid-area:2/1}
${BAR} #next{grid-area:2/2}
${BAR} [data-deck-contents]{grid-area:2/4}
${BAR} [data-deck-ask]{grid-area:2/5}
${BAR} :is(#prev,#next){width:54px}
${BAR} :is([data-deck-contents],[data-deck-ask]){font-size:15px;padding:0 13px}
${PAGES},${ROOM}[data-deep] [data-claim-pages]{position:absolute;inset:0;width:100%;background:none;pointer-events:none;z-index:5;overflow:visible}
${ROOM}[data-deep] [data-claim-pages]{pointer-events:auto}
${PAGE}{inset:26px 0 0;width:100%;border:0;border-radius:22px 22px 0 0;overflow:hidden;transform:translateY(105%)}
${PAGE}[data-open]{transform:none;box-shadow:0 -20px 60px #0005}
${ROOM}[data-deep] #stage{transform:scale(.94);filter:brightness(.62)}
${HEAD}{position:relative;padding:22px 12px 14px 20px}
${HEAD}::after{content:"";position:absolute;top:8px;left:50%;width:42px;height:4px;margin-left:-21px;border-radius:2px;background:var(--line)}
html[data-deck-on] [data-deck] [data-claim-body]{padding:0 20px 28px}
html[data-deck-on] [data-claim-body] [data-web-page]>[data-web-head]{top:0}
html[data-deck-on] [data-deck] [data-claim-done]{display:block;flex:none;margin:10px 20px 12px;min-height:50px;padding:0;border:0;border-radius:15px;background:var(--fg);color:var(--bg);font:600 16px/1.5 var(--body);text-align:center;cursor:pointer}
@starting-style{
${PAGE}[data-open]{transform:translateY(105%)}
}
}
@media (max-width:374px){
${BAR} [data-deck-ask] span{display:none}
}
@media (max-height:480px) and (min-width:560px){
${SLIDE}{padding-block:18px}
${PAGE}{top:8px}
${HEAD}{padding:16px 12px 8px 20px}
html[data-deck-on] [data-deck] [data-claim-done]{margin:6px 20px 8px;min-height:44px}
}
@media (prefers-reduced-motion:reduce){
html[data-deck-on] [data-deck] *,html[data-deck-on] [data-deck] ::before,html[data-deck-on] [data-deck] ::after{animation:none!important;transition:none!important}
}
`

// On paper: ink on white, whatever the deck's own ground, because a printer leaves backgrounds out. The
// cover's words stand under its picture, and a wide table is whole.
const PAPER = `
[data-deck]{color-scheme:light;--bg:#fff;--fg:#1c1a17;--soft:#4c4843;--card:#fff;--line:#1c1a1733;--accent:color-mix(in srgb,var(--a-accent) 40%,#1c1a17);--tone:var(--accent);--a-ink:#1c1a17;--a-strong:#1c1a17;--a-body:#1c1a17;--a-muted:#4c4843;--a-ground:#fff;--a-surface:#fff;--a-surface-strong:#fff;--a-code:#fff;--a-line:#1c1a1733;--a-line-strong:#1c1a1766}
[data-artifact-theme] [data-deck]{--card:#fff}
[data-deck]>footer,[data-deck] :is([data-claim-close],[data-claim-done]){display:none}
[data-deck] [data-deck-asked] :is(button,textarea,a,[role=status]){display:none}
[data-deck] [data-deck-room]{--a-accent:var(--accent)}
[data-deck] [data-picture]{--fg:inherit;--soft:inherit;--accent:inherit;--tone:inherit;background:none}
[data-deck] [data-deck-picture]{position:static;margin:0 0 24px}
[data-deck] [data-deck-picture] img{height:auto;max-height:100mm}
[data-deck] [data-deck-picture]::after{content:none}
[data-deck] .in .chat .me{background:none;border:1.5px solid var(--accent);color:var(--fg)}
[data-deck] .artifact-claim .artifact-claim-n,[data-deck] [data-claim-head]::before{background:none;border:1.5px solid var(--accent);box-shadow:none;color:var(--accent)}
[data-deck] .in{width:100%!important;max-width:none!important;margin-bottom:0!important;transform:none!important}
[data-deck] :is(.s,[data-claim-body]) div:has(>table){overflow:visible}
[data-deck] :is(th,td){overflow-wrap:anywhere;hyphens:auto;-webkit-hyphens:auto}
`

// With no script the bar moves nothing, so it is not shown.
const NO_SCRIPT = 'html:not([data-deck-on]) [data-deck]>footer{display:none}\n'

export const DECK_CSS: string = `${EVERY_DECK}@media print{${PAPER}}@media screen{${NO_SCRIPT}${PLAYER_ON}}/* screen */\n`
