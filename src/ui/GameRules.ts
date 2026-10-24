/**
 * GameRules — builds the HTML paytable / rules page. Everything numeric comes
 * from /init (paytable × current bet, bet levels, max win) and from the
 * engine-mirrored stage table, so the page can never disagree with the math.
 *
 * `images` maps logical keys (see RULE_IMAGE_KEYS) to data URLs rendered
 * from the game's own textures (see rulesImages.ts).
 */
import type { InitResponse } from "../server/types";
import { FREE_SPINS_PER_STAGE, MAIN_WILD_MULTIPLIERS, SCATTERS_TO_TRIGGER, STAGES } from "../features/stages";
import { fmt } from "../util/format";

/** Engine symbol id → display name + symbol-sheet frame. */
export const SYMBOL_INFO: Record<string, { name: string; frame: string }> = {
  "1": { name: "Gannicus", frame: "Gannicus.webp" },
  "2": { name: "Gladiator", frame: "Gladiator.webp" },
  "3": { name: "Flail", frame: "Weapon1.webp" },
  "4": { name: "Lion", frame: "Lion.webp" },
  "5": { name: "Sword & Shield", frame: "Weapon2.webp" },
  "6": { name: "A", frame: "A.webp" },
  "7": { name: "K", frame: "K.webp" },
  "8": { name: "Q", frame: "Q.webp" },
  "9": { name: "J", frame: "J.webp" },
  "10": { name: "Wild", frame: "Wild.webp" },
  "11": { name: "Bonus", frame: "Bonus.webp" },
};

export const RULE_IMAGE_KEYS = {
  symbols: Object.values(SYMBOL_INFO).map((s) => s.frame),
  ui: ["spinButton.webp", "autoplayButton.webp", "fastOn.webp", "soundOn.webp", "betButton.webp", "info.webp"],
  textures: ["wildsDemo", "betDemo", "betwaysDemo"],
} as const;

export interface GameRulesOptions {
  init: InitResponse;
  bet: number;
  images: Record<string, string>;
  rtpPercent: number;
  cheatsEnabled: boolean;
}

export function buildGameRules({ init, bet, images, rtpPercent, cheatsEnabled }: GameRulesOptions): HTMLElement {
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

  const hr = (): HTMLElement =>
    el("hr", {
      flexShrink: "0",
      width: "100%",
      height: "2px",
      border: "0",
      background: "linear-gradient(to right, #00000000 0%, #555 33%, #555 66%, #00000000 100%)",
    });
  const h = (text: string): HTMLElement => el("h4", { margin: "0.25em 0", color: "rgb(255, 133, 49)" }, text);
  const p = (html: string): HTMLElement => {
    const n = el("p", { fontSize: "0.7em", textAlign: "center", color: "white" });
    n.innerHTML = html;
    return n;
  };
  const img = (key: string, height = "6em", margin = "0"): HTMLElement => {
    const i = document.createElement("img");
    i.src = images[key] ?? "";
    i.alt = key;
    Object.assign(i.style, { display: "block", height, width: "auto", margin, objectFit: "contain" });
    return i;
  };
  const row = (nodes: HTMLElement[]): HTMLElement => {
    const r = el("div", { display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "flex-start", width: "100%", gap: "0.5em" });
    for (const n of nodes) r.append(n);
    return r;
  };
  const card = (nodes: HTMLElement[], width = "22%"): HTMLElement => {
    const c = el("div", { display: "flex", flexDirection: "column", alignItems: "center", width, fontSize: "0.7em" });
    for (const n of nodes) c.append(n);
    return c;
  };
  const list = (items: string[], bullets = true): HTMLElement => {
    const ul = el("ul", { fontSize: "0.7em", color: "white", textAlign: bullets ? "left" : "center", listStyleType: bullets ? "disc" : "none", padding: bullets ? "0 1em" : "0", margin: "0" });
    for (const t of items) {
      const li = document.createElement("li");
      li.innerHTML = t;
      ul.append(li);
    }
    return ul;
  };

  const lines = init.paylines?.length ?? 20;
  const maxWin = init.maxWin;
  const topStage = STAGES[STAGES.length - 1];

  root.append(hr(), h("Gannicus"));
  root.append(
    p(
      `Gannicus is a 5x3 video slot with ${lines} bet lines.<br>` +
        `The game features Random Multiplier Wilds and a Free Spins Bonus with a five-stage multiplier ladder.<br>` +
        `The maximum win is ${maxWin}x bet.`,
    ),
  );

  root.append(hr(), h("Wild Symbol"), img("Wild.webp"));
  root.append(
    p(
      `On any base-game spin two Roaming Wilds can appear and land on random reel positions.<br>` +
        `Each carries a multiplier of x${MAIN_WILD_MULTIPLIERS.join(", x")}.<br>` +
        `Wild substitutes for every symbol except Bonus. A Multiplier Wild on a winning bet line multiplies that line win; ` +
        `two or more Multiplier Wilds on the same line add their multipliers together.`,
    ),
  );

  root.append(hr(), h("Free Spins Bonus"), row([img("Bonus.webp", "5em"), img("Bonus.webp", "5em"), img("Bonus.webp", "5em")]));
  root.append(
    p(
      `Landing ${SCATTERS_TO_TRIGGER} or more Bonus symbols on a single spin awards ${FREE_SPINS_PER_STAGE} Free Spins.<br>` +
        `Every Free Spin has two Roaming Multiplier Wilds that move to new positions before each spin.<br>` +
        `Bonus symbols landing during the Free Spins are collected to climb the multiplier ladder; the symbols that triggered the bonus count too.`,
    ),
  );
  root.append(img("wildsDemo", "3em"));
  root.append(
    p(
      STAGES.map((s, i) =>
        i === 0
          ? `Stage 1 (${s.threshold} Bonus symbols): x${s.multiplier} Roaming Wilds.`
          : `Stage ${i + 1} (${s.threshold} Bonus symbols): +${FREE_SPINS_PER_STAGE} Free Spins with x${s.multiplier} Roaming Multiplier Wilds.`,
      ).join("<br>") + `<br><br>Each unlocked stage plays after the previous one ends. The ladder tops out at x${topStage.multiplier}.`,
    ),
  );

  const controls: [string, string][] = [
    ["spinButton.webp", "Spin. While the reels turn it becomes Stop: press (or tap the screen) to skip to the result."],
    ["autoplayButton.webp", "Autoplay: choose how many spins to play automatically, then press Spin. Press Stop to end it."],
    ["fastOn.webp", "Turbo: every spin stops as soon as the result arrives."],
    ["soundOn.webp", "Sound on/off."],
    ["betButton.webp", `Bet: pick a bet level. It cannot be changed during a spin. Bet levels: ${init.bets.map((b) => fmt(b)).join(", ")}.`],
  ];
  for (const [frame, text] of controls) root.append(hr(), card([img(frame, "3em", "0.5em"), p(text)], "100%"));
  if (cheatsEnabled) root.append(hr(), card([p("Cheat button (development builds only): forces a predefined outcome on the next spin.")], "100%"));

  root.append(hr(), h(`Symbol Pays (bet ${fmt(bet)})`));
  const payCards: HTMLElement[] = [];
  const paying = Object.keys(init.paytable).filter((id) => init.paytable[id].some((v) => v > 0));
  for (const id of ["10", ...paying.filter((id) => id !== "10")]) {
    const info = SYMBOL_INFO[id];
    const pays = init.paytable[id] ?? [];
    if (!info) continue;
    const linesHtml = [5, 4, 3]
      .map((n) => ({ n, v: pays[n - 1] ?? 0 }))
      .filter(({ v }) => v > 0)
      .map(({ n, v }) => `${n}: <span style="color: orange">${fmt(v * bet)}</span>`);
    payCards.push(card([img(info.frame, "5em", "0.2em"), list([info.name, ...linesHtml], false)]));
  }
  payCards.push(card([img("Bonus.webp", "5em", "0.2em"), list(["Bonus", "Scatter — triggers Free Spins"], false)]));
  root.append(row(payCards));
  root.append(p("Pays shown for the current bet. Line wins are multiplied by the sum of the Multiplier Wilds on the line."));

  root.append(hr(), h("Bet Lines"), img("betwaysDemo", "8em"));
  root.append(p(`Winning combinations pay left to right on adjacent reels, starting from the leftmost reel.<br>Only the highest winning combination is paid per line.`));

  root.append(
    hr(),
    h("Rules & Information"),
    list([
      `Gannicus is a 5x3 video slot with ${lines} bet lines.`,
      "Wild symbols substitute for all symbols except Bonus.",
      `The theoretical return to player (RTP) is ${rtpPercent.toFixed(2)}% and the maximum win is ${maxWin}x bet.`,
      `If the total win of a game round reaches ${maxWin}x bet, the round ends and the capped amount is paid.`,
      `Bets are placed in the casino currency; there are ${init.bets.length} bet levels. The bet level cannot be changed during a game round.`,
      "All wins are displayed and paid in the casino currency according to the paytable.",
      "If a game round is interrupted, the outcome is settled by the server and shown on relaunch.",
      "Malfunction voids all plays and pays.",
    ]),
  );

  return root;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, style: Partial<CSSStyleDeclaration>, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  Object.assign(n.style, style);
  if (text !== undefined) n.textContent = text;
  return n;
}
