/**
 * HistoryView — the HTML pages behind the info button's "History" tab: the
 * list of the player's past rounds, each with a Replay button. It only builds
 * elements; loading the rounds and starting a replay is the scene's job.
 */
import { BONUS_BUY_COST, GOLDEN_BET_COST } from "../features/game";
import type { HistoryRound } from "../server/history";
import { fmt } from "../util/format";

function el(tag: string, style: Partial<CSSStyleDeclaration>, text?: string): HTMLElement {
  const e = document.createElement(tag);
  Object.assign(e.style, style);
  if (text !== undefined) e.textContent = text;
  return e;
}

const ACCENT = "#ff8531";

function button(label: string, onClick: () => void, active = false): HTMLElement {
  const b = el(
    "button",
    {
      font: "inherit",
      fontSize: "0.75em",
      padding: "0.35em 0.9em",
      borderRadius: "0.6em",
      border: `2px solid ${ACCENT}`,
      background: active ? ACCENT : "transparent",
      color: active ? "#000" : "#fff",
      cursor: "pointer",
      flexShrink: "0",
    },
    label,
  );
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

export type InfoTab = "rules" | "history";

/** The popup frame: a tab row above one page. A click inside never closes the popup. */
export function buildInfoFrame(tab: InfoTab, page: HTMLElement, onTab: (tab: InfoTab) => void): HTMLElement {
  const root = el("div", { display: "flex", flexDirection: "column", width: "100%", height: "100%", boxSizing: "border-box" });
  root.addEventListener("click", (e) => e.stopPropagation());
  const tabs = el("div", { display: "flex", gap: "0.6em", justifyContent: "center", padding: "0.6em 0.6em 0", flexShrink: "0" });
  tabs.append(
    button("Rules", () => onTab("rules"), tab === "rules"),
    button("History", () => onTab("history"), tab === "history"),
  );
  const body = el("div", { flex: "1", minHeight: "0", position: "relative" });
  body.append(page);
  root.append(tabs, body);
  return root;
}

export function buildMessagePage(text: string): HTMLElement {
  return el("div", { padding: "1.5em", textAlign: "center", fontSize: "0.8em", fontWeight: "normal" }, text);
}

const kindOf = (r: HistoryRound): string =>
  (r.price > r.bet * (BONUS_BUY_COST - 1) ? "Bonus Buy" : r.price > r.bet * (GOLDEN_BET_COST - 0.5) ? "Golden Bet" : "Spin") +
  (r.hasBonus && r.price <= r.bet * (BONUS_BUY_COST - 1) ? " + bonus" : "");

const timeOf = (unixSeconds: number): string =>
  new Date(unixSeconds * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** `canReplay` is false while the game is busy (a round or autoplay is running). */
export function buildHistoryPage(rounds: HistoryRound[], canReplay: boolean, onReplay: (round: HistoryRound) => void): HTMLElement {
  const page = el("div", {
    display: "flex",
    flexDirection: "column",
    gap: "0.45em",
    padding: "0.8em",
    boxSizing: "border-box",
    overflowY: "auto",
    width: "100%",
    height: "100%",
    fontSize: "0.7em",
    fontWeight: "normal",
  });
  if (!rounds.length) {
    page.append(buildMessagePage("No rounds played yet."));
    return page;
  }
  if (!canReplay) page.append(el("div", { color: ACCENT, textAlign: "center" }, "Finish the current round to replay a past one."));
  for (const r of rounds) {
    const row = el("div", {
      display: "flex",
      alignItems: "center",
      gap: "0.6em",
      padding: "0.45em 0.6em",
      borderRadius: "0.6em",
      background: "rgba(255,255,255,0.08)",
      flexShrink: "0",
    });
    const info = el("div", { flex: "1", minWidth: "0" });
    info.append(
      el("div", { fontWeight: "bold" }, `${kindOf(r)} · ${timeOf(r.createdAt)}`),
      el("div", { opacity: "0.8" }, `Paid ${fmt(r.price)} · Won ${fmt(r.win)}${r.complete ? "" : " · bonus in progress"}`),
    );
    row.append(info);
    if (r.complete && canReplay) row.append(button("Replay", () => onReplay(r)));
    page.append(row);
  }
  return page;
}

/** The strip shown over the game while a past round is being replayed. */
export class ReplayBanner {
  private readonly node = el("div", {
    display: "none",
    position: "fixed",
    top: "0.6em",
    left: "50%",
    transform: "translateX(-50%)",
    padding: "0.35em 1em",
    borderRadius: "0.8em",
    background: "rgba(0,0,0,0.8)",
    border: `2px solid ${ACCENT}`,
    color: "#fff",
    font: "bold 14px Arial, sans-serif",
    zIndex: "9996",
    pointerEvents: "none",
    whiteSpace: "nowrap",
  });

  constructor() {
    document.body.append(this.node);
  }

  show(round: HistoryRound): void {
    this.node.textContent = `REPLAY · ${timeOf(round.createdAt)} · balance and bet shown are from that round`;
    this.node.style.display = "block";
  }

  hide(): void {
    this.node.style.display = "none";
  }
}
