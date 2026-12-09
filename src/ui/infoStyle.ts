/**
 * The stylesheet of the info popup (paytable, features, rules, history): the
 * Piggy Show look — deep plum glass, gold rims, Lilita titles, the control
 * bar's orange for anything you can press. Injected once, all classes `pp-`.
 */
import { FONTS } from "../resources/assets";

const CSS = /* css */ `
.pp-backdrop { position: fixed; inset: 0; z-index: 9997; display: none;
  background: radial-gradient(ellipse at 50% 45%, rgba(46,8,58,.55), rgba(4,0,8,.82));
  backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); }
.pp-panel { position: fixed; top: 50%; left: 50%; transform: translate(-50%,-50%); z-index: 9998; display: none;
  box-sizing: border-box; padding: 4px; border-radius: 26px; color: #fff3e6;
  font-family: "${FONTS.ui}", "Roboto Condensed", Arial, sans-serif;
  background: linear-gradient(145deg, #fff1a0 0%, #e0a23a 35%, #8a5310 70%, #f4c562 100%);
  box-shadow: 0 0 0 2px rgba(0,0,0,.6), 0 20px 60px rgba(0,0,0,.65), 0 0 50px rgba(255,170,60,.25); }
.pp-panel.pp-open { display: block; animation: pp-pop .22s cubic-bezier(.2,1.4,.4,1); }
@keyframes pp-pop { from { transform: translate(-50%,-50%) scale(.92); opacity: 0 } to { transform: translate(-50%,-50%) scale(1); opacity: 1 } }
.pp-inner { width: 100%; height: 100%; border-radius: 22px; overflow: hidden; display: flex; flex-direction: column;
  background: radial-gradient(ellipse at 50% -10%, #6a2386 0%, #3a0e50 38%, #1a0526 100%); }

/* header: tabs, close */
.pp-head { flex-shrink: 0; display: flex; align-items: center; gap: .8em; padding: .7em 1em .55em;
  background: linear-gradient(180deg, rgba(255,255,255,.08), rgba(0,0,0,0)); border-bottom: 1px solid rgba(255,210,120,.25); }
.pp-tabs { flex: 1; display: flex; justify-content: center; gap: .35em; padding: .25em; border-radius: 999px; min-width: 0;
  background: rgba(0,0,0,.35); box-shadow: inset 0 1px 3px rgba(0,0,0,.6); }
.pp-tab { font: inherit; font-family: "${FONTS.text}", sans-serif; font-size: .95em; letter-spacing: .04em; color: #e6d2f0; cursor: pointer;
  border: 0; border-radius: 999px; padding: .4em 1.1em; background: transparent; white-space: nowrap; transition: background .15s, color .15s; }
.pp-tab:hover { color: #fff; background: rgba(255,255,255,.08); }
.pp-tab.pp-on { color: #fff8ee; background: linear-gradient(180deg,#ffa33a,#f2701f 55%,#d8461a);
  box-shadow: 0 2px 0 #7a2a05, inset 0 1px 0 rgba(255,255,255,.45); text-shadow: 0 1px 0 #7a2a05; }
.pp-close { flex-shrink: 0; width: 2.5em; height: 2.5em; border-radius: 50%; cursor: pointer; padding: 0; position: relative;
  border: 2px solid #9a9a9a; background: radial-gradient(circle at 50% 30%, #4a4a4a, #1a1a1a 70%); box-shadow: 0 3px 6px rgba(0,0,0,.5); }
.pp-close::before, .pp-close::after { content: ""; position: absolute; left: 50%; top: 50%; width: 50%; height: 3px; border-radius: 2px;
  background: #fff3e6; transform: translate(-50%,-50%) rotate(45deg); }
.pp-close::after { transform: translate(-50%,-50%) rotate(-45deg); }
.pp-close:hover { border-color: #ffa33a; }

.pp-body { flex: 1; min-height: 0; position: relative; }
.pp-page { position: absolute; inset: 0; overflow-y: auto; overflow-x: hidden; padding: 1em 1.2em 1.6em; box-sizing: border-box;
  scrollbar-width: thin; scrollbar-color: #e0a23a rgba(0,0,0,.3); }
.pp-page::-webkit-scrollbar { width: 8px } .pp-page::-webkit-scrollbar-thumb { background: #e0a23a; border-radius: 4px }

/* section titles and text */
.pp-h { font-family: "${FONTS.text}", sans-serif; font-weight: normal; text-align: center; margin: 1.1em 0 .55em; font-size: 1.45em; letter-spacing: .04em;
  color: #ffd84a; text-shadow: 0 2px 0 #3a0a4a, 0 0 18px rgba(255,180,60,.35); display: flex; align-items: center; gap: .6em; }
.pp-h::before, .pp-h::after { content: ""; flex: 1; height: 2px; background: linear-gradient(90deg, transparent, rgba(255,210,120,.7), transparent); }
.pp-h:first-child { margin-top: .2em }
.pp-p { text-align: center; font-size: .95em; line-height: 1.45; color: #f0e2f6; margin: .35em auto; max-width: 46em; }
.pp-p b { color: #ffd84a; font-weight: bold }
.pp-chips { display: flex; justify-content: center; flex-wrap: wrap; gap: .5em; margin: .2em 0 .4em; }
.pp-chip { font-size: .85em; padding: .3em .9em; border-radius: 999px; background: rgba(0,0,0,.35); border: 1px solid rgba(255,210,120,.35); color: #f0e2f6; }
.pp-chip b { color: #ffd84a }

/* glass cards */
.pp-grid { display: grid; gap: .8em; grid-template-columns: repeat(auto-fill, minmax(9.5em, 1fr)); }
.pp-card { position: relative; border-radius: 16px; padding: .7em .6em .75em; text-align: center;
  background: linear-gradient(180deg, rgba(255,255,255,.10), rgba(255,255,255,.03)); border: 1px solid rgba(255,210,120,.28);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.12), 0 6px 14px rgba(0,0,0,.25); }
.pp-card img { display: block; margin: 0 auto .35em; height: 6.6em; width: auto; max-width: 100%; object-fit: contain; filter: drop-shadow(0 4px 6px rgba(0,0,0,.45)); }
.pp-pays { display: grid; grid-template-columns: auto 1fr; gap: .18em .5em; align-items: center; width: max-content; margin: 0 auto; font-size: .95em; }
.pp-n { font-family: "${FONTS.text}", sans-serif; min-width: 1.6em; padding: .05em .35em; border-radius: 7px; text-align: center; color: #3a1a02;
  background: linear-gradient(180deg,#fff1a0,#f2b134); box-shadow: 0 1px 0 #7a4a05; }
.pp-v { text-align: left; font-weight: bold; letter-spacing: .02em; }

.pp-wide { display: flex; align-items: center; gap: 1.1em; text-align: left; padding: .9em 1.1em; }
.pp-wide img { height: 6.4em; margin: 0; flex-shrink: 0; }
.pp-wide .pp-p { text-align: left; margin: .3em 0; max-width: none; }
.pp-t { font-family: "${FONTS.text}", sans-serif; font-size: 1.3em; letter-spacing: .03em; text-shadow: 0 2px 0 rgba(0,0,0,.45); }
.pp-stack { display: flex; flex-direction: column; gap: .8em; }

/* text-only feature cards (Bonus Bet, Bonus Buy) */
.pp-text { text-align: left; padding: .8em 1.2em; }
.pp-text .pp-p { text-align: left; margin: .3em 0 0; max-width: none; }

/* bonus cards with the buy art */
.pp-bonus { display: flex; gap: 1.1em; align-items: center; padding: .9em 1.1em; text-align: left; }
.pp-bonus > img { height: 9em; width: auto; flex-shrink: 0; margin: 0; filter: drop-shadow(0 6px 10px rgba(0,0,0,.5)); }
.pp-bonus .pp-p { text-align: left; margin: .35em 0 0; max-width: none; }

/* jackpots */
.pp-jps { display: grid; grid-template-columns: repeat(4, 1fr); gap: .6em; }
.pp-jp { border-radius: 16px; padding: .6em .4em .7em; text-align: center; border: 2px solid; display: flex; flex-direction: column; align-items: center; }
.pp-jp img { margin: 0; filter: drop-shadow(0 4px 6px rgba(0,0,0,.45)); }
.pp-jp img.pp-jp-coin { height: 8.5em; width: auto; margin: -.8em 0 -.9em; }
.pp-jp img.pp-jp-name { height: 1.9em; width: auto; max-width: 92%; object-fit: contain; margin-top: -.2em; }
.pp-jp-value { font-family: "${FONTS.text}", sans-serif; font-size: 1.3em; color: #fff3c4; margin-top: .25em; text-shadow: 0 2px 0 #2a0a2a; }
.pp-jp-mult { font-size: .8em; color: #cdb6d8; }

/* paylines */
.pp-lines { display: grid; grid-template-columns: repeat(auto-fill, minmax(5.2em, 1fr)); gap: .5em; }
.pp-line { padding: .3em; border-radius: 9px; background: rgba(0,0,0,.3); border: 1px solid rgba(255,210,120,.2); }
.pp-line span { display: block; font-size: .7em; color: #ffd84a; text-align: center; margin-bottom: .15em; font-weight: bold; }
.pp-cells { display: grid; grid-template-columns: repeat(5, 1fr); gap: 2px; }
.pp-cells i { aspect-ratio: 1.1; border-radius: 2px; background: rgba(255,255,255,.1); }
.pp-cells i.on { background: linear-gradient(180deg,#ffa33a,#d8461a); box-shadow: 0 0 4px rgba(255,140,40,.8); }

/* rules list */
.pp-list { max-width: 48em; margin: 0 auto; padding: 0; list-style: none; counter-reset: r; }
.pp-list li { position: relative; padding: .55em .8em .55em 2.6em; margin: .4em 0; border-radius: 12px; line-height: 1.45; font-size: .95em;
  background: rgba(255,255,255,.05); border: 1px solid rgba(255,210,120,.15); color: #f0e2f6; }
.pp-list li::before { counter-increment: r; content: counter(r); position: absolute; left: .7em; top: .55em; width: 1.45em; height: 1.45em; line-height: 1.45em;
  text-align: center; border-radius: 50%; font-family: "${FONTS.text}", sans-serif; font-size: .9em; color: #3a1a02; background: linear-gradient(180deg,#fff1a0,#f2b134); }
.pp-list b { color: #ffd84a }

/* history */
.pp-row { display: flex; align-items: center; gap: .9em; padding: .6em .9em; margin: .45em 0; border-radius: 14px;
  background: linear-gradient(90deg, rgba(255,255,255,.08), rgba(255,255,255,.03)); border: 1px solid rgba(255,210,120,.18); }
.pp-row.pp-big { border-color: rgba(255,210,80,.7); box-shadow: 0 0 14px rgba(255,190,60,.25); }
.pp-badge { flex-shrink: 0; font-family: "${FONTS.text}", sans-serif; font-size: .85em; letter-spacing: .04em; padding: .35em .8em; border-radius: 999px;
  min-width: 6.5em; text-align: center; color: #fff; text-shadow: 0 1px 0 rgba(0,0,0,.5); }
.pp-when { flex: 1; min-width: 0; }
.pp-when div:first-child { font-weight: bold } .pp-when div:last-child { font-size: .82em; color: #cdb6d8; margin-top: .1em }
.pp-amt { text-align: right; flex-shrink: 0; }
.pp-amt div:first-child { font-family: "${FONTS.text}", sans-serif; font-size: 1.2em; letter-spacing: .02em }
.pp-amt div:last-child { font-size: .78em; color: #cdb6d8 }
.pp-btn { font: inherit; font-family: "${FONTS.text}", sans-serif; letter-spacing: .04em; cursor: pointer; flex-shrink: 0; color: #fff8ee;
  border: 2px solid #9a9a9a; border-radius: 999px; padding: .35em 1.05em; text-shadow: 0 1px 0 #7a2a05;
  background: linear-gradient(180deg,#ffa33a,#f2701f 55%,#d8461a); box-shadow: inset 0 1px 0 rgba(255,255,255,.45), 0 3px 6px rgba(0,0,0,.4); }
.pp-btn:hover { filter: brightness(1.1) }
.pp-note { text-align: center; color: #ffb36a; margin: .2em 0 .6em; font-size: .9em }
.pp-msg { padding: 3em 1em; text-align: center; color: #e6d2f0; font-size: 1.05em }
.pp-msg .pp-t { display: block; color: #ffd84a; margin-bottom: .3em; font-size: 1.6em }

/* narrow (portrait) */
.pp-narrow .pp-head { padding: .6em .7em .5em; gap: .5em; }
.pp-narrow .pp-tab { padding: .4em .5em; flex: 1; }
.pp-narrow .pp-page { padding: .8em .7em 1.4em; }
.pp-narrow .pp-grid { grid-template-columns: repeat(2, 1fr); }
.pp-narrow .pp-bonus { flex-direction: column; text-align: center; }
.pp-narrow .pp-bonus .pp-p, .pp-narrow .pp-wide .pp-p, .pp-narrow .pp-text .pp-p { text-align: center; }
.pp-narrow .pp-text { text-align: center; }
.pp-narrow .pp-bonus > img { height: 8em; }
.pp-narrow .pp-wide { flex-direction: column; text-align: center; }
.pp-narrow .pp-wide .pp-pays { margin: .4em auto 0 !important; }
.pp-narrow .pp-jps { grid-template-columns: repeat(2, 1fr); }
.pp-narrow .pp-row { display: grid; grid-template-columns: 1fr auto; grid-template-areas: "badge amt" "when btn"; gap: .45em .8em; align-items: center; }
.pp-narrow .pp-badge { grid-area: badge; justify-self: start; }
.pp-narrow .pp-amt { grid-area: amt; }
.pp-narrow .pp-when { grid-area: when; }
.pp-narrow .pp-btn { grid-area: btn; }
`;

let injected = false;
export function injectInfoStyle(): void {
  if (injected) return;
  injected = true;
  const style = document.createElement("style");
  style.id = "pp-info-style";
  style.textContent = CSS;
  document.head.append(style);
}

/** A small element helper: tag.class1.class2, optional text. */
export function h(tag: string, className = "", text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

/** CSS colour of a 0xRRGGBB number. */
export const css = (c: number): string => `#${c.toString(16).padStart(6, "0")}`;
