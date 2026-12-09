/**
 * Round history — wire shapes of the engine's /history and /round endpoints,
 * and the grouping of its rows into whole game rounds.
 *
 * The engine stores one row per /spin request. In this game a bonus is played
 * one respin per request, so a round is its opening spin plus every respin up
 * to the one that pays the bonus (state HOLD_TO_MAIN).
 */
import { BONUS_BUY_COST, GOLDEN_BET_COST, MODE_GOLDEN } from "../features/game";
import { GameState, type SpinResponse } from "./types";

/** One stored /spin request (newest first in a /history page). */
export interface HistoryRow {
  id: string;
  gameId: string;
  bet: number;
  balanceBefore: number;
  balanceAfter: number;
  roundWin: number;
  state: string;
  /** Unix seconds. */
  createdAt: number;
}

export interface HistoryPage {
  playerId: string;
  rounds: HistoryRow[];
  total: number;
}

export interface RoundDetail extends HistoryRow {
  roundData: SpinResponse;
}

export interface HistoryRound {
  /** Row ids in play order: the opening spin first. */
  ids: string[];
  createdAt: number;
  bet: number;
  /** What the round cost (bet, Bonus Bet or Bonus Buy price). */
  price: number;
  win: number;
  /** Request mode that replays the opening spin's presentation: null, "bet" or "buy". */
  mode: string | null;
  hasBonus: boolean;
  /** False while its bonus is still being played (or its start scrolled out of the page). */
  complete: boolean;
  /** The badge text: "Spin", "Bonus Bet", "Spin + Bonus", "Bet + Bonus" or "Bonus Buy". */
  kind: string;
  pendingNote?: string;
}

function kindOf(price: number, bet: number, hasBonus: boolean): string {
  if (price > bet * (BONUS_BUY_COST - 1)) return "Bonus Buy";
  const bonusBet = price > bet * (GOLDEN_BET_COST - 0.5);
  if (hasBonus) return bonusBet ? "Bet + Bonus" : "Spin + Bonus";
  return bonusBet ? "Bonus Bet" : "Spin";
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.011;

/** Groups a /history page (newest first) into rounds, newest first. */
export function groupRounds(rows: HistoryRow[]): HistoryRound[] {
  const rounds: HistoryRound[] = [];
  let open: HistoryRound | null = null;
  for (const row of [...rows].reverse()) {
    const respin = row.state === GameState.HOLD || row.state === GameState.HOLD_TO_MAIN;
    if (!respin) {
      const price = row.balanceBefore - row.balanceAfter + row.roundWin;
      const hasBonus = row.state === GameState.MAIN_TO_HOLD;
      open = {
        ids: [row.id],
        createdAt: row.createdAt,
        bet: row.bet,
        price,
        win: row.roundWin,
        mode: near(price, row.bet * BONUS_BUY_COST) ? "buy" : near(price, row.bet * GOLDEN_BET_COST) ? MODE_GOLDEN : null,
        hasBonus,
        complete: !hasBonus,
        kind: kindOf(price, row.bet, hasBonus),
        pendingNote: "bonus in progress",
      };
      rounds.push(open);
    } else if (open && open.hasBonus && !open.complete) {
      open.ids.push(row.id);
      open.win += row.roundWin;
      if (row.state === GameState.HOLD_TO_MAIN) open.complete = true;
    }
    // a respin whose opening spin is older than this page is skipped
  }
  return rounds.reverse();
}
