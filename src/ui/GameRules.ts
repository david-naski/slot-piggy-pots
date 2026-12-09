/**
 * GameRules — the HTML pages behind the info button: Paytable, Features and
 * Rules. Pays come from /init (paytable × current bet, paylines, max win),
 * feature text from `features/game.ts`, so the pages cannot disagree with what
 * the client presents.
 *
 * `extractRulesImages()` renders the symbol stills from the game's own rigs
 * into data URLs once; the pages are rebuilt on every open so the amounts
 * follow the bet. Styling: the kit (`sk-` classes) plus the local jackpot / payline / bonus rules.
 */
import * as PIXI from "pixi.js";
import { SymbolView } from "../panel/SymbolView";
import { tex } from "../resources/assets";
import {
  BONUS,
  BONUS_BUY_COST,
  BONUS_RESPINS,
  COIN_SYMBOL,
  COLLECT_SYMBOL,
  GOLDEN_BET_COST,
  HIGH_SYMBOLS,
  JACKPOTS,
  LOW_SYMBOLS,
  POT_ORDER,
  REELS,
  ROWS,
  WILD_SYMBOL,
  type BonusType,
} from "../features/game";
import type { InitResponse } from "../server/types";
import { fmt } from "../util/format";
import {
  FONTS,
  addInfoStyle,
  css,
  h,
  infoChips,
  infoImg,
  infoPage,
  infoPara,
  infoTitle,
  payCard as kitPayCard,
  rulesList,
  textCard,
} from "@naskistudios/slot-kit";
import { buildBonusCard } from "./BonusCard";

const RULE_SYMBOLS = [...HIGH_SYMBOLS, ...LOW_SYMBOLS, WILD_SYMBOL, COIN_SYMBOL, COLLECT_SYMBOL];

/** Key of a bonus card picture in the extracted images (the Bonus Buy card, rendered from the live art). */
const cardKey = (t: BonusType): string => `card${t}`;

export async function extractRulesImages(renderer: PIXI.Renderer): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const id of RULE_SYMBOLS) {
    const sprite = new PIXI.Sprite(SymbolView.still(renderer, id));
    try {
      out[id] = await renderer.extract.base64({ target: sprite, format: "png" });
    } catch (err) {
      console.warn(`GameRules: could not extract ${id}`, err);
    } finally {
      sprite.destroy();
    }
  }
  // the jackpot coins as they land (the coin rig's jackpot skin) and the scoreboard's name art
  for (const j of JACKPOTS) {
    const coin = new PIXI.Sprite(SymbolView.still(renderer, COIN_SYMBOL, j.name));
    const label = new PIXI.Sprite(tex("stage", `jackpots/label_${j.key}`));
    for (const [key, target] of [[`jpCoin_${j.key}`, coin], [`jpLabel_${j.key}`, label]] as const) {
      try {
        out[key] = await renderer.extract.base64({ target, format: "png" });
      } catch (err) {
        console.warn(`GameRules: could not extract ${key}`, err);
      }
    }
    coin.destroy();
    label.destroy();
  }
  for (const t of [1, 2, 3] as const) {
    const card = buildBonusCard(t, false);
    card.scale.set(0.8);
    try {
      out[cardKey(t)] = await renderer.extract.base64({ target: card, format: "png" });
    } catch (err) {
      console.warn(`GameRules: could not render the card of bonus ${t}`, err);
    } finally {
      card.destroy({ children: true });
    }
  }
  return out;
}

export interface GameRulesOptions {
  init: InitResponse;
  bet: number;
  images: Record<string, string>;
  rtpPercent: number;
}

const LOCAL_CSS = `
.pp-bonus { display: flex; gap: 1.1em; align-items: center; padding: .9em 1.1em; text-align: left; }
.pp-bonus > img { height: 9em; width: auto; flex-shrink: 0; margin: 0; filter: drop-shadow(0 6px 10px rgba(0,0,0,.5)); }
.pp-bonus .sk-p { text-align: left; margin: .35em 0 0; max-width: none; }
.pp-jps { display: grid; grid-template-columns: repeat(4, 1fr); gap: .6em; }
.pp-jp { border-radius: 16px; padding: .6em .4em .7em; text-align: center; border: 2px solid; display: flex; flex-direction: column; align-items: center; }
.pp-jp img { margin: 0; filter: drop-shadow(0 4px 6px rgba(0,0,0,.45)); }
.pp-jp img.pp-jp-coin { height: 8.5em; width: auto; margin: -.8em 0 -.9em; }
.pp-jp img.pp-jp-name { height: 1.9em; width: auto; max-width: 92%; object-fit: contain; margin-top: -.2em; }
.pp-jp-value { font-family: "${FONTS.text}", sans-serif; font-size: 1.3em; color: #fff3c4; margin-top: .25em; text-shadow: 0 2px 0 #2a0a2a; }
.pp-jp-mult { font-size: .8em; color: #cdb6d8; }
.pp-lines { display: grid; grid-template-columns: repeat(auto-fill, minmax(5.2em, 1fr)); gap: .5em; }
.pp-line { padding: .3em; border-radius: 9px; background: rgba(0,0,0,.3); border: 1px solid rgba(255,210,120,.2); }
.pp-line span { display: block; font-size: .7em; color: #ffd84a; text-align: center; margin-bottom: .15em; font-weight: bold; }
.pp-cells { display: grid; grid-template-columns: repeat(5, 1fr); gap: 2px; }
.pp-cells i { aspect-ratio: 1.1; border-radius: 2px; background: rgba(255,255,255,.1); }
.pp-cells i.on { background: linear-gradient(180deg,#ffa33a,#d8461a); box-shadow: 0 0 4px rgba(255,140,40,.8); }
.sk-narrow .pp-bonus { flex-direction: column; text-align: center; }
.sk-narrow .pp-bonus .sk-p { text-align: center; }
.sk-narrow .pp-bonus > img { height: 8em; }
.sk-narrow .pp-jps { grid-template-columns: repeat(2, 1fr); }
`;

function page(): HTMLElement {
  addInfoStyle(LOCAL_CSS);
  return infoPage();
}
const title = infoTitle;
const para = infoPara;
const img = infoImg;

/** One symbol with its pays (5 / 4 / 3 of a kind) at the current bet. */
function payCard(id: string, init: InitResponse, bet: number, images: Record<string, string>): HTMLElement {
  const lineBet = bet / Math.max(1, init.paylines?.length ?? 1);
  const table = init.paytable[id] ?? [];
  const pays: [number, string][] = [];
  for (let count = table.length; count >= 1; count--) if (table[count - 1]) pays.push([count, fmt(table[count - 1] * lineBet)]);
  return kitPayCard(images[id], id, pays);
}

// ── Paytable ──────────────────────────────────────────────────────────────────

export function buildPaytablePage({ init, bet, images }: GameRulesOptions): HTMLElement {
  const root = page();
  const lines = init.paylines?.length ?? 40;

  root.append(title("PAYTABLE"));
  root.append(infoChips([["Pays for a bet of", fmt(bet)], [`${REELS} reels ·`, `${ROWS} rows`], ["Paylines", String(lines)]]));

  const wild = h("div", "sk-card sk-wide");
  const wildText = h("div");
  wildText.append(
    h("div", "sk-t", "WILD"),
    para("Wild substitutes for every paying symbol."),
  );
  const wildPays = payCard(WILD_SYMBOL, init, bet, images).querySelector(".sk-pays");
  if (wildPays) wildText.append(wildPays);
  (wildPays as HTMLElement | null)?.style.setProperty("margin", ".4em 0 0");
  wild.append(img(images[WILD_SYMBOL], WILD_SYMBOL), wildText);
  root.append(wild);

  root.append(title("HIGH SYMBOLS"));
  const high = h("div", "sk-grid");
  high.append(...HIGH_SYMBOLS.map((id) => payCard(id, init, bet, images)));
  root.append(high);

  root.append(title("LOW SYMBOLS"));
  const low = h("div", "sk-grid");
  low.append(...LOW_SYMBOLS.map((id) => payCard(id, init, bet, images)));
  root.append(low);

  root.append(para(`Wins pay left to right on adjacent reels, starting from the first reel. Line pays are shown for the current total bet.`));
  return root;
}

// ── Features ──────────────────────────────────────────────────────────────────

export function buildFeaturesPage({ init, bet, images }: GameRulesOptions): HTMLElement {
  const root = page();

  root.append(title("COIN COLLECT"));
  const collect = h("div", "sk-card sk-wide");
  const pics = h("div");
  Object.assign(pics.style, { display: "flex", gap: ".3em", flexShrink: "0" });
  pics.append(img(images[COIN_SYMBOL], COIN_SYMBOL), img(images[COLLECT_SYMBOL], COLLECT_SYMBOL));
  const ct = h("div");
  ct.append(h("div", "sk-t", "Coins & the Piggy Bank"), para("Coins carry a cash value. A Chest on the last reel collects the value of every coin on the reels."));
  collect.append(pics, ct);
  root.append(collect);

  root.append(title("JACKPOT COINS"));
  root.append(para("The four highest coins carry a name instead of a number, in the base game and in every bonus."));
  const jps = h("div", "pp-jps");
  for (const j of JACKPOTS) {
    const box = h("div", "pp-jp");
    box.style.borderColor = `${css(j.color)}aa`;
    box.style.background = `radial-gradient(ellipse at 50% 30%, ${css(j.color)}33, rgba(0,0,0,.35) 70%)`;
    const coin = img(images[`jpCoin_${j.key}`], `${j.name} coin`);
    coin.className = "pp-jp-coin";
    const name = img(images[`jpLabel_${j.key}`], j.name);
    name.className = "pp-jp-name";
    const value = h("div", "pp-jp-value", fmt(j.multiplier * bet));
    const mult = h("div", "pp-jp-mult", `${j.multiplier}x bet`);
    box.append(coin, name, value, mult);
    jps.append(box);
  }
  root.append(jps);

  root.append(title("THE THREE BONUSES"));
  root.append(
    para(
      `Each scatter coin flies into its own pot and may start that pot's **hold & spin** bonus. ` +
        `Every bonus starts on an empty 5x4 board with **${BONUS_RESPINS} respins**; coins stick, and every new coin or special symbol resets the respins. ` +
        `The bonus ends when the respins run out or the board is full.`,
    ),
  );
  const stack = h("div", "sk-stack");
  for (const t of POT_ORDER) {
    const meta = BONUS[t];
    const card = h("div", "sk-card pp-bonus");
    card.style.borderColor = `${css(meta.tint)}88`;
    card.style.background = `linear-gradient(90deg, ${css(meta.tint)}2e, rgba(255,255,255,.03) 60%)`;
    const txt = h("div");
    const name = h("div", "sk-t", `${meta.name.toUpperCase()} BONUS`);
    name.style.color = css(meta.tint);
    txt.append(name, para(meta.blurb.replace(/\n/g, " ")));
    card.append(img(images[cardKey(t)], meta.name), txt);
    stack.append(card);
  }
  root.append(stack);
  root.append(para("The pots growing is decoration only — the chance to trigger does not change."));

  root.append(title("BONUS BET & BONUS BUY"));
  const modes = h("div", "sk-stack");
  modes.append(
    textCard("Bonus Bet", [
      `Costs **${GOLDEN_BET_COST}x the bet** (${fmt(GOLDEN_BET_COST * bet)}). The reels carry more wilds, coins, chests and scatters` +
        `${init.bonusBet ? `, and a bonus is **${init.bonusBet.bonusChanceMultiplier} times more likely**` : ""}. Wins stay multiples of the base bet.`,
    ]),
    textCard("Bonus Buy", [`Costs **${BONUS_BUY_COST}x the bet** (${fmt(BONUS_BUY_COST * bet)}) and starts the bonus you pick.`]),
  );
  root.append(modes);
  return root;
}

// ── Rules ─────────────────────────────────────────────────────────────────────

export function buildRulesPage({ init, rtpPercent }: GameRulesOptions): HTMLElement {
  const root = page();
  const lines = init.paylines ?? [];

  root.append(title("GAME RULES"));
  const items: string[] = [];
  const item = (text: string): number => items.push(text);
  item(`**${REELS} reels, ${ROWS} rows, ${lines.length || 40} fixed paylines.** Wins pay left to right on adjacent reels, starting from the first reel.`);
  item("Wild substitutes for every paying symbol.");
  item("Coins carry a cash value. A Chest on the last reel collects the value of every coin on the reels.");
  item(`Each bonus starts with **${BONUS_RESPINS} respins**. Every new coin or special symbol resets them; the bonus ends when they run out or the board is full.`);
  item(`The maximum win of a round is **${init.maxWin}x the bet**.`);
  item(`Theoretical return to player: **${rtpPercent.toFixed(2)}%**.`);
  item("Malfunction voids all pays and plays.");
  root.append(rulesList(items));

  if (lines.length) {
    root.append(title("PAYLINES"));
    const grid = h("div", "pp-lines");
    lines.forEach((rows, i) => {
      const cell = h("div", "pp-line");
      cell.append(h("span", "", String(i + 1)));
      const cells = h("div", "pp-cells");
      for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < REELS; c++) cells.append(h("i", rows[c] === r ? "on" : ""));
      cell.append(cells);
      grid.append(cell);
    });
    root.append(grid);
  }
  return root;
}
