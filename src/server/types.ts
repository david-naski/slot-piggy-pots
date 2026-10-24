/**
 * Wire types — mirror the engine's `src/types.ts` (C:\Projects\engine) for the
 * fields the Gannicus client consumes. Keep in sync with the engine.
 *
 * Money on the wire is plain numbers in currency units. Panels are `panel[reel][row]`.
 */

/** Engine session states the Gannicus engine actually emits. */
export const GameState = {
  MAIN: "MAIN",
  MAIN_TO_BONUS: "MAIN_TO_BONUS",
  BONUS: "BONUS",
  BONUS_TO_MAIN: "BONUS_TO_MAIN",
} as const;
export type GameState = (typeof GameState)[keyof typeof GameState];

/** Spins the engine charges the bet for (free spins are unpaid). */
export function isPaidState(state: string): boolean {
  return state === GameState.MAIN || state === GameState.BONUS_TO_MAIN;
}

/** The spin requested from this state is a free spin (bonus-mode presentation). */
export function isFreeSpinState(state: string): boolean {
  return state === GameState.MAIN_TO_BONUS || state === GameState.BONUS;
}

export type Coordinate = { reel: number; row: number };

/** A roaming wild: `symbol` is "10_<multiplier>" (e.g. "10_5"). */
export type RandomWild = { symbol: string; coordinates: Coordinate };

export type Win = {
  symbol: string;
  /** Final currency amount (already multiplied, already × bet). */
  win: number;
  /** Run length for line wins; 0 for the scatter entry. */
  odd: number;
  coordinates: Coordinate[];
  /** 0-based payline index for line wins. */
  payline?: number;
  multiplier?: number;
};

export type Paytable = Record<string, number[]>;

export type CheatEntry = { panel: string[][]; randomWilds?: RandomWild[] };

export interface InitResponse {
  gameId: string;
  playerId: string;
  balance: number;
  bet: number;
  bets: number[];
  state: string;
  currencyCode: string;
  maxWin: number;
  panel: string[][];
  panelNew: string[][];
  paylines?: number[][];
  paytable: Paytable;
  rigData: Record<string, CheatEntry>;
  wildSymbol?: string;
  scatterSymbols?: string[];
}

export interface SpinResponse {
  roundId?: string;
  /** Reel symbols as they LAND (before wild overlays). */
  panel: string[][];
  /** Panel with roaming wilds applied — what wins are evaluated on. */
  panelNew: string[][];
  balance: number;
  /** This spin's win (currency). */
  roundWin: number;
  /** Session accumulator: equals roundWin in the base game, the running bonus total in free spins. */
  totalWin: number;
  /** roundWin / bet. */
  odd: number;
  state: string;
  wins: Win[];
  /** Scatter hits (coordinates may be empty). In MAIN only populated when it is a trigger (3+). */
  scatters?: Win;
  randomWilds?: RandomWild[];
  /** Free spins remaining AFTER this spin. */
  freespins?: number;
  /** Scatters collected so far in the bonus (drives the multiplier ladder). */
  scattersCollected?: number;
  multiplier?: number;
}
