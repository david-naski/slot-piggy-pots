/**
 * GameRules — the HTML pages behind the info button: Paytable, Features and
 * Rules. Pays come from /init (paytable × current bet, paylines, max win),
 * feature text from `features/game.ts`, so the pages cannot disagree with what
 * the client presents.
 *
 * `extractRulesImages()` renders the symbol stills from the game's own rigs
 * into data URLs once; the pages are rebuilt on every open so the amounts
 * follow the bet. Styling: `infoStyle.ts`.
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
import { css, h, injectInfoStyle } from "./infoStyle";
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

// ── small builders ────────────────────────────────────────────────────────────

function page(): HTMLElement {
  injectInfoStyle();
  return h("div", "pp-page");
}
const title = (text: string): HTMLElement => h("h3", "pp-h", text);
/** A paragraph; `**bold**` spans are drawn in gold. */
function para(text: string, cls = "pp-p"): HTMLElement {
  const p = h("p", cls);
  text.split(/(\*\*[^*]+\*\*)/).forEach((part) => {
    if (part.startsWith("**") && part.endsWith("**")) p.append(h("b", "", part.slice(2, -2)));
    else if (part) p.append(document.createTextNode(part));
  });
  return p;
}
function img(src: string | undefined, alt: string): HTMLElement {
  const i = document.createElement("img");
  i.src = src ?? "";
  i.alt = alt;
  i.draggable = false;
  return i;
}
function chip(label: string, value: string): HTMLElement {
  const c = h("span", "pp-chip");
  c.append(document.createTextNode(`${label} `), h("b", "", value));
  return c;
}

/** One symbol with its pays (5 / 4 / 3 of a kind) at the current bet. */
function payCard(id: string, init: InitResponse, bet: number, images: Record<string, string>): HTMLElement {
  const lineBet = bet / Math.max(1, init.paylines?.length ?? 1);
  const card = h("div", "pp-card");
  card.append(img(images[id], id));
  const pays = h("div", "pp-pays");
  const table = init.paytable[id] ?? [];
  for (let count = table.length; count >= 1; count--) {
    const pay = table[count - 1];
    if (!pay) continue;
    pays.append(h("span", "pp-n", String(count)), h("span", "pp-v", fmt(pay * lineBet)));
  }
  card.append(pays);
  return card;
}

// ── Paytable ──────────────────────────────────────────────────────────────────

export function buildPaytablePage({ init, bet, images }: GameRulesOptions): HTMLElement {
  const root = page();
  const lines = init.paylines?.length ?? 40;

  root.append(title("PAYTABLE"));
  const chips = h("div", "pp-chips");
  chips.append(chip("Pays for a bet of", fmt(bet)), chip(`${REELS} reels ·`, `${ROWS} rows`), chip("Paylines", String(lines)));
  root.append(chips);

  const wild = h("div", "pp-card pp-wide");
  const wildText = h("div");
  wildText.append(
    h("div", "pp-t", "WILD"),
    para("Wild substitutes for every paying symbol."),
  );
  const wildPays = payCard(WILD_SYMBOL, init, bet, images).querySelector(".pp-pays");
  if (wildPays) wildText.append(wildPays);
  (wildPays as HTMLElement | null)?.style.setProperty("margin", ".4em 0 0");
  wild.append(img(images[WILD_SYMBOL], WILD_SYMBOL), wildText);
  root.append(wild);

  root.append(title("HIGH SYMBOLS"));
  const high = h("div", "pp-grid");
  high.append(...HIGH_SYMBOLS.map((id) => payCard(id, init, bet, images)));
  root.append(high);

  root.append(title("LOW SYMBOLS"));
  const low = h("div", "pp-grid");
  low.append(...LOW_SYMBOLS.map((id) => payCard(id, init, bet, images)));
  root.append(low);

  root.append(para(`Wins pay left to right on adjacent reels, starting from the first reel. Line pays are shown for the current total bet.`));
  return root;
}

// ── Features ──────────────────────────────────────────────────────────────────

export function buildFeaturesPage({ init, bet, images }: GameRulesOptions): HTMLElement {
  const root = page();

  root.append(title("COIN COLLECT"));
  const collect = h("div", "pp-card pp-wide");
  const pics = h("div");
  Object.assign(pics.style, { display: "flex", gap: ".3em", flexShrink: "0" });
  pics.append(img(images[COIN_SYMBOL], COIN_SYMBOL), img(images[COLLECT_SYMBOL], COLLECT_SYMBOL));
  const ct = h("div");
  ct.append(h("div", "pp-t", "Coins & the Piggy Bank"), para("Coins carry a cash value. A Chest on the last reel collects the value of every coin on the reels."));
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
  const stack = h("div", "pp-stack");
  for (const t of POT_ORDER) {
    const meta = BONUS[t];
    const card = h("div", "pp-card pp-bonus");
    card.style.borderColor = `${css(meta.tint)}88`;
    card.style.background = `linear-gradient(90deg, ${css(meta.tint)}2e, rgba(255,255,255,.03) 60%)`;
    const txt = h("div");
    const name = h("div", "pp-t", `${meta.name.toUpperCase()} BONUS`);
    name.style.color = css(meta.tint);
    txt.append(name, para(meta.blurb.replace(/\n/g, " ")));
    card.append(img(images[cardKey(t)], meta.name), txt);
    stack.append(card);
  }
  root.append(stack);
  root.append(para("The pots growing is decoration only — the chance to trigger does not change."));

  root.append(title("BONUS BET & BONUS BUY"));
  const modes = h("div", "pp-stack");
  const bonusBet = h("div", "pp-card pp-text");
  const bt = h("div");
  bt.append(
    h("div", "pp-t", "Bonus Bet"),
    para(
      `Costs **${GOLDEN_BET_COST}x the bet** (${fmt(GOLDEN_BET_COST * bet)}). The reels carry more wilds, coins, chests and scatters` +
        `${init.bonusBet ? `, and a bonus is **${init.bonusBet.bonusChanceMultiplier} times more likely**` : ""}. Wins stay multiples of the base bet.`,
    ),
  );
  bonusBet.append(bt);
  const buy = h("div", "pp-card pp-text");
  const by = h("div");
  by.append(
    h("div", "pp-t", "Bonus Buy"),
    para(`Costs **${BONUS_BUY_COST}x the bet** (${fmt(BONUS_BUY_COST * bet)}) and starts the bonus you pick.`),
  );
  buy.append(by);
  modes.append(bonusBet, buy);
  root.append(modes);
  return root;
}

// ── Rules ─────────────────────────────────────────────────────────────────────

export function buildRulesPage({ init, rtpPercent }: GameRulesOptions): HTMLElement {
  const root = page();
  const lines = init.paylines ?? [];

  root.append(title("GAME RULES"));
  const list = h("ol", "pp-list");
  const item = (text: string): void => {
    const li = h("li");
    li.append(...Array.from(para(text, "").childNodes));
    list.append(li);
  };
  item(`**${REELS} reels, ${ROWS} rows, ${lines.length || 40} fixed paylines.** Wins pay left to right on adjacent reels, starting from the first reel.`);
  item("Wild substitutes for every paying symbol.");
  item("Coins carry a cash value. A Chest on the last reel collects the value of every coin on the reels.");
  item(`Each bonus starts with **${BONUS_RESPINS} respins**. Every new coin or special symbol resets them; the bonus ends when they run out or the board is full.`);
  item(`The maximum win of a round is **${init.maxWin}x the bet**.`);
  item(`Theoretical return to player: **${rtpPercent.toFixed(2)}%**.`);
  item("Malfunction voids all pays and plays.");
  root.append(list);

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
