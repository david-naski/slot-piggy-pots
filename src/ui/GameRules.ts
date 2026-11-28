/**
 * GameRules — builds the HTML paytable / rules page. Pays come from /init
 * (paytable × current bet, max win), feature text from `features/game.ts`, so
 * the page cannot disagree with what the client presents.
 *
 * `extractRulesImages()` renders the symbol stills from the game's own atlas
 * into data URLs once; `buildGameRules()` is rebuilt on every open so the
 * amounts follow the bet.
 */
import * as PIXI from "pixi.js";
import { tex } from "../assets/assets";
import {
  BONUS,
  BONUS_BUY_COST,
  BONUS_RESPINS,
  BONUS_TYPES,
  COIN_SYMBOL,
  COLLECT_SYMBOL,
  GOLDEN_BET_COST,
  HIGH_SYMBOLS,
  JACKPOTS,
  LOW_SYMBOLS,
  WILD_SYMBOL,
} from "../features/game";
import type { InitResponse } from "../server/types";
import { fmt } from "../util/format";

/** Engine symbol id → the atlas still shown for it. */
const FRAME: Record<string, string> = {
  H1: "symbols-H1",
  H2: "symbols-H2",
  H3: "symbols-H3",
  H4: "symbols-H4",
  H5: "symbols-H5",
  L1: "symbols-L1",
  L2: "symbols-L2",
  L3: "symbols-L3",
  L4: "symbols-L4",
  [WILD_SYMBOL]: "symbols-wild",
  [COIN_SYMBOL]: "symbols-qh",
  [COLLECT_SYMBOL]: "symbols-chest",
  S1: "symbols-sc1",
  S2: "symbols-sc2",
  S3: "symbols-sc3",
};

export async function extractRulesImages(renderer: PIXI.Renderer): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [id, frame] of Object.entries(FRAME)) {
    const sprite = new PIXI.Sprite(tex("main", frame));
    try {
      out[id] = await renderer.extract.base64({ target: sprite, format: "png" });
    } catch (err) {
      console.warn(`GameRules: could not extract ${frame}`, err);
    } finally {
      sprite.destroy();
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

function el(tag: string, style: Partial<CSSStyleDeclaration>, text?: string): HTMLElement {
  const n = document.createElement(tag);
  Object.assign(n.style, style);
  if (text !== undefined) n.textContent = text;
  return n;
}

export function buildGameRules({ init, bet, images, rtpPercent }: GameRulesOptions): HTMLElement {
  const root = el("div", {
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box",
    alignItems: "center",
    padding: "20px",
    overflowY: "auto",
    overflowX: "hidden",
    width: "100%",
    height: "100%",
  });
  // A click inside the page must not close the popup (its backdrop does that).
  root.addEventListener("click", (e) => e.stopPropagation());

  const hr = (): HTMLElement =>
    el("hr", {
      flexShrink: "0",
      width: "100%",
      height: "2px",
      border: "0",
      background: "linear-gradient(to right, #00000000 0%, #555 33%, #555 66%, #00000000 100%)",
    });
  const h = (text: string): HTMLElement => el("h4", { margin: "0.25em 0", color: "rgb(255, 133, 49)" }, text);
  const p = (text: string): HTMLElement => el("p", { fontSize: "0.7em", textAlign: "center", color: "white", margin: "0.4em 0", whiteSpace: "pre-line" }, text);
  const img = (id: string, height = "4.5em"): HTMLElement => {
    const i = document.createElement("img");
    i.src = images[id] ?? "";
    i.alt = id;
    Object.assign(i.style, { display: "block", height, width: "auto", objectFit: "contain" });
    return i;
  };
  const row = (nodes: HTMLElement[]): HTMLElement => {
    const r = el("div", { display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "flex-start", width: "100%", gap: "0.6em" });
    r.append(...nodes);
    return r;
  };

  /** One symbol with its pays for 5 / 4 / 3 of a kind at the current bet. */
  const lineBet = bet / Math.max(1, init.paylines?.length ?? 1);
  const payCard = (id: string): HTMLElement => {
    const card = el("div", { display: "flex", flexDirection: "column", alignItems: "center", minWidth: "5.5em" });
    card.append(img(id));
    const pays = init.paytable[id] ?? [];
    for (let count = pays.length; count >= 1; count--) {
      const pay = pays[count - 1];
      if (!pay) continue;
      const line = el("div", { fontSize: "0.6em", color: "white" });
      line.append(el("span", { color: "rgb(255, 133, 49)" }, `${count}  `), document.createTextNode(fmt(pay * lineBet)));
      card.append(line);
    }
    return card;
  };

  root.append(h("3 PIGGY POTS"), p(`5 reels, 4 rows, ${init.paylines?.length ?? 40} fixed paylines. Wins pay left to right on adjacent reels, starting from the first reel.`), hr());

  root.append(h("PAYTABLE"), p(`Pays for a bet of ${fmt(bet)}.`));
  root.append(row(HIGH_SYMBOLS.map(payCard)), row(LOW_SYMBOLS.map(payCard)), hr());

  root.append(h("WILD"), row([payCard(WILD_SYMBOL)]), p("Wild substitutes for every paying symbol. A stack of mystery symbols on the reels always reveals the same symbol."), hr());

  root.append(
    h("COIN COLLECT"),
    row([img(COIN_SYMBOL), img(COLLECT_SYMBOL)]),
    p("Coins carry a cash value. A Chest on the last reel collects the value of every coin on the reels."),
    hr(),
  );

  root.append(
    h("JACKPOT COINS"),
    p(
      "The four highest coins carry a name instead of a number, in the base game and in every bonus:\n" +
        JACKPOTS.map((j) => `${j.name} = ${j.multiplier}x the bet (${fmt(j.multiplier * bet)})`).join("\n"),
    ),
    hr(),
  );

  root.append(h("THE THREE BONUSES"));
  root.append(
    p(
      `Each scatter coin flies into its own pot and may start that pot's hold & spin bonus. ` +
        `Every bonus starts on an empty 5x4 board with ${BONUS_RESPINS} respins; coins stick, and every new coin or special symbol resets the respins. ` +
        `The bonus ends when the respins run out or the board is full. The pots growing is decoration only — the chance to trigger does not change.`,
    ),
  );
  for (const t of BONUS_TYPES) {
    root.append(row([img(BONUS[t].scatter, "3.5em")]), h(`${BONUS[t].name.toUpperCase()} BONUS`), p(BONUS[t].blurb));
  }
  root.append(hr());

  root.append(
    h("GOLDEN BET"),
    p(`Costs ${GOLDEN_BET_COST}x the bet (${fmt(GOLDEN_BET_COST * bet)}). The reels carry more wilds, coins, chests and scatters. Wins stay multiples of the base bet.`),
    h("BONUS BUY"),
    p(`Costs ${BONUS_BUY_COST}x the bet (${fmt(BONUS_BUY_COST * bet)}) and starts one of the three bonuses — a random one, or the one you pick.`),
    hr(),
  );

  root.append(
    h("GENERAL"),
    p(
      `The maximum win of a round is ${init.maxWin}x the bet.\n` +
        `Theoretical return to player: ${rtpPercent.toFixed(2)}%.\n` +
        `Malfunction voids all pays and plays.`,
    ),
  );
  return root;
}
