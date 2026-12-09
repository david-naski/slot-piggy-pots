/**
 * Wire types — mirror what the Piggy Show engine (`3-piggy-pots`) actually sends
 * (C:\Projects\engine\src\engines\3-piggy-pots\engine.ts). Keep in sync.
 *
 * Money (`win`, `roundWin`, `totalWin`, `balance`) is plain currency numbers.
 * Coin values (`value`, `baseValue`, `total`, `cells`, `collectors`) are BET
 * MULTIPLES. Panels are `panel[reel][row]`.
 *
 * Flow protocol: stateful multi-call. The triggering spin answers
 * MAIN_TO_HOLD; each following /spin plays ONE respin (HOLD, no bet taken);
 * the last one answers HOLD_TO_MAIN and pays the bonus.
 */

export const GameState = {
  MAIN: "MAIN",
  MAIN_TO_HOLD: "MAIN_TO_HOLD",
  HOLD: "HOLD",
  HOLD_TO_MAIN: "HOLD_TO_MAIN",
} as const;
export type GameState = (typeof GameState)[keyof typeof GameState];

/** The next /spin from this state is a bonus respin: no bet is taken. */
export function isBonusState(state: string): boolean {
  return state === GameState.MAIN_TO_HOLD || state === GameState.HOLD;
}

export type Coordinate = { reel: number; row: number };

export type Win = {
  symbol: string;
  /** Final currency amount. */
  win: number;
  /** Run length. */
  odd: number;
  coordinates: Coordinate[];
  /** 0-based payline index. */
  payline?: number;
};

/** A coin: `value` in bet multiples. */
export type Coin = Coordinate & { value: number };
/** A collect chest paying `win` (currency). */
export type CollectWin = Coordinate & { win: number };

export interface BaseSubResult {
  kind: "base";
  reelset: string;
  panel: string[][];
  lineWins: Win[];
  qhValues: Coin[];
  collectWins: CollectWin[];
  /** Uncapped line + collect win of this spin (currency). */
  spinWin: number;
}

/** What one bonus respin did. */
export interface BonusStep {
  spinsLeft: number;
  /** B3: `value` already includes the column multiplier, `baseValue` is the drawn one. */
  newCoins: (Coin & { baseValue?: number })[];
  /** B3: one multiplier per column for this respin's new coins. */
  columnMultipliers?: number[];
  /** B1: columns whose collector fired this respin (their 4 cells were emptied). */
  columnCollects?: { reel: number; value: number }[];
  /** B1: multiplies every coin on its column (old + new), then leaves. */
  multiplierSymbol?: Coordinate & { multiplier: number };
  /** B2: swallows every coin (their cells are emptied) and stays holding the sum. */
  collect?: Coin;
  /** B2: 1-based tier the new coins were drawn from, and its value range. */
  tier?: number;
  tierRange?: { min: number; max: number };
  /** B3: sticky coin worth every coin on the panel; the others stay. */
  collectSymbol?: Coin;
}

export interface BonusData {
  type: number;
  name: string;
  /** Respins played so far. */
  respin: number;
  spinsLeft: number;
  /** Bonus win so far, in bet multiples. */
  total: number;
  /** [reel][row] AFTER this respin; null = empty. */
  cells: (number | null)[][];
  /** B1: value banked per column, null = not fired yet. */
  collectors?: (number | null)[];
  step: BonusStep;
}

export type Paytable = Record<string, number[]>;
export type RigEntry = { panel: string[][]; reelset?: string; bonus?: number };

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
  rigData?: Record<string, RigEntry>;
  wildSymbol?: string;
  /** Bonus Bet: its price (x bet) and how many times likelier a bonus is with it. */
  bonusBet?: { cost: number; bonusChanceMultiplier: number };
}

export interface SpinResponse {
  roundId?: string;
  panel: string[][];
  panelNew: string[][];
  balance: number;
  /** This request's win (currency). On HOLD_TO_MAIN: the bonus win. */
  roundWin: number;
  /** Base spin: roundWin. Bonus: trigger spin win + bonus win paid so far. */
  totalWin: number;
  odd: number;
  state: string;
  wins: Win[];
  /** Base spins: exactly one `base` sub-result. */
  bocSubSpins?: BaseSubResult[];
  /** Set on the triggering spin. */
  bonusType?: number;
  /** Respins left (trigger spin and bonus respins). */
  holdspins?: number;
  bought?: boolean;
  /** Bonus respins only. */
  bonus?: BonusData;
}

/** The base sub-result of a spin response, tolerant of a missing/odd payload. */
export function baseOf(data: SpinResponse): BaseSubResult {
  const sub = data.bocSubSpins?.find((s) => s.kind === "base");
  return {
    kind: "base",
    reelset: sub?.reelset ?? "",
    panel: sub?.panel ?? data.panel,
    lineWins: sub?.lineWins ?? data.wins ?? [],
    qhValues: sub?.qhValues ?? [],
    collectWins: sub?.collectWins ?? [],
    spinWin: sub?.spinWin ?? data.roundWin,
  };
}
