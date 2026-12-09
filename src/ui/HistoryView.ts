/**
 * HistoryView — the frame of the info popup (tab row, close button) and
 * the "History" tab: the player's past rounds as
 * rows (kind badge, time, paid, won with its multiple, Replay). It only builds
 * elements; loading the rounds and starting a replay is the scene's job.
 */
import { BONUS_BUY_COST, GOLDEN_BET_COST } from "../features/game";
import type { HistoryRound } from "../server/history";
import { fmt } from "../util/format";
import { h, injectInfoStyle } from "./infoStyle";

export type InfoTab = "paytable" | "features" | "rules" | "history";

const TABS: { tab: InfoTab; label: string }[] = [
  { tab: "paytable", label: "Paytable" },
  { tab: "features", label: "Features" },
  { tab: "rules", label: "Rules" },
  { tab: "history", label: "History" },
];

/** The popup frame: the tab row and the close button above one page. */
export function buildInfoFrame(tab: InfoTab, page: HTMLElement, onTab: (tab: InfoTab) => void, onClose?: () => void): HTMLElement {
  injectInfoStyle();
  const root = h("div");
  Object.assign(root.style, { display: "flex", flexDirection: "column", width: "100%", height: "100%" });
  root.addEventListener("click", (e) => e.stopPropagation());

  const head = h("div", "pp-head");
  const tabs = h("div", "pp-tabs");
  for (const t of TABS) {
    const b = h("button", `pp-tab${t.tab === tab ? " pp-on" : ""}`, t.label);
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      if (t.tab !== tab) onTab(t.tab);
    });
    tabs.append(b);
  }
  const close = h("button", "pp-close");
  close.setAttribute("aria-label", "Close");
  close.addEventListener("click", (e) => {
    e.stopPropagation();
    onClose?.();
  });
  head.append(tabs, close);

  const body = h("div", "pp-body");
  if (!page.classList.contains("pp-page")) page.classList.add("pp-page");
  body.append(page);
  root.append(head, body);
  return root;
}

export function buildMessagePage(text: string, title?: string): HTMLElement {
  const page = h("div", "pp-page");
  const box = h("div", "pp-msg");
  if (title) box.append(h("span", "pp-t", title));
  box.append(document.createTextNode(text));
  page.append(box);
  return page;
}

type Kind = { label: string; color: string };

function kindOf(r: HistoryRound): Kind {
  if (r.price > r.bet * (BONUS_BUY_COST - 1)) return { label: "Bonus Buy", color: "linear-gradient(180deg,#ffd84a,#c88a10)" };
  const bonusBet = r.price > r.bet * (GOLDEN_BET_COST - 0.5);
  if (r.hasBonus) return { label: bonusBet ? "Bet + Bonus" : "Spin + Bonus", color: "linear-gradient(180deg,#ff6fc4,#b8238a)" };
  if (bonusBet) return { label: "Bonus Bet", color: "linear-gradient(180deg,#ffa33a,#d8461a)" };
  return { label: "Spin", color: "linear-gradient(180deg,#6a5a78,#3a2c48)" };
}

const timeOf = (unixSeconds: number): string =>
  new Date(unixSeconds * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** `canReplay` is false while the game is busy (a round or autoplay is running). */
export function buildHistoryPage(rounds: HistoryRound[], canReplay: boolean, onReplay: (round: HistoryRound) => void): HTMLElement {
  const page = h("div", "pp-page");
  if (!rounds.length) {
    const box = h("div", "pp-msg");
    box.append(h("span", "pp-t", "No rounds yet"), document.createTextNode("Your last rounds show up here, ready to replay."));
    page.append(box);
    return page;
  }

  if (!canReplay) page.append(h("div", "pp-note", "Finish the current round to replay a past one."));

  for (const r of rounds) {
    const kind = kindOf(r);
    const mult = r.bet > 0 ? r.win / r.bet : 0;
    const row = h("div", `pp-row${mult >= 20 ? " pp-big" : ""}`);
    const badge = h("div", "pp-badge", kind.label);
    badge.style.background = kind.color;
    const when = h("div", "pp-when");
    when.append(h("div", "", timeOf(r.createdAt)), h("div", "", `Bet ${fmt(r.bet)} · Paid ${fmt(r.price)}`));
    const amt = h("div", "pp-amt");
    const winLine = h("div", "", r.win > 0 ? fmt(r.win) : "—");
    winLine.style.color = r.win > 0 ? "#ffd84a" : "#9c86a8";
    amt.append(winLine, h("div", "", r.complete ? (r.win > 0 ? `${mult >= 10 ? mult.toFixed(0) : mult.toFixed(1)}x bet` : "no win") : "bonus in progress"));
    row.append(badge, when, amt);
    if (r.complete && canReplay) {
      const b = h("button", "pp-btn", "Replay");
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        onReplay(r);
      });
      row.append(b);
    }
    page.append(row);
  }
  return page;
}

/** The strip shown over the game while a past round is being replayed. */
export class ReplayBanner {
  private readonly node: HTMLElement;

  constructor() {
    injectInfoStyle();
    this.node = h("div");
    Object.assign(this.node.style, {
      display: "none",
      position: "fixed",
      top: "0.6em",
      left: "50%",
      transform: "translateX(-50%)",
      padding: "0.4em 1.1em",
      borderRadius: "999px",
      background: "linear-gradient(180deg, rgba(90,26,114,.92), rgba(28,6,40,.92))",
      border: "2px solid #e0a23a",
      boxShadow: "0 4px 14px rgba(0,0,0,.5)",
      color: "#fff3e6",
      font: "bold 14px Arial, sans-serif",
      zIndex: "9996",
      pointerEvents: "none",
      whiteSpace: "nowrap",
    });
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
