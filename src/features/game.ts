/**
 * The Piggy Show — the rules the client needs to PRESENT (never to decide).
 *
 * The engine (C:\Projects\engine\src\engines\3-piggy-pots) is authoritative for
 * every outcome. This file names symbols and mirrors the few config numbers
 * /init does not carry (mode prices, bonus names) for labels and rules text.
 *
 * The game: 5x4, 40 lines, plus
 *   COIN COLLECT  QH coins carry a value (in bets). A C chest pays the sum of
 *                 every coin in view.
 *   3 BONUSES     hold & spin, one per scatter / pot: S1 Column, S2 Collect,
 *                 S3 Multy. A scatter in view may convert into its bonus.
 *   BONUS BET     costs 2x bet: richer reels, more scatters.
 *   BONUS BUY     costs 50x bet: starts a bonus directly.
 */

export const REELS = 5;
export const ROWS = 4;

export const WILD_SYMBOL = "W";
/** Carries a value in bet multiples; collected by C. */
export const COIN_SYMBOL = "QH";
/** Pays the sum of every QH value in view. */
export const COLLECT_SYMBOL = "C";

export const HIGH_SYMBOLS = ["H1", "H2", "H3", "H4", "H5"] as const;
export const LOW_SYMBOLS = ["L1", "L2", "L3", "L4"] as const;
export const PAY_SYMBOLS: readonly string[] = [...HIGH_SYMBOLS, ...LOW_SYMBOLS];

export type BonusType = 1 | 2 | 3;
export const BONUS_TYPES: readonly BonusType[] = [1, 2, 3];

export interface BonusMeta {
  type: BonusType;
  /** Engine `bonus.names`. */
  name: string;
  /** Engine `scatterSymbols[type]`. */
  scatter: string;
  /** Legacy art key of this bonus (raven = pink showgirl, wolf = blue Elvis, bull = green boss). */
  animal: "raven" | "wolf" | "bull";
  tint: number;
  /** One-line description for the intro popup and the rules page. */
  blurb: string;
}

export const BONUS: Record<BonusType, BonusMeta> = {
  1: {
    type: 1,
    name: "Column",
    scatter: "S1",
    animal: "raven",
    tint: 0xff5ab4,
    blurb: "Fill a column and its collector banks all four coins, freeing the cells.\nMultiplier symbols boost every coin on their column.",
  },
  2: {
    type: 2,
    name: "Collect",
    scatter: "S2",
    animal: "wolf",
    tint: 0x4db8ff,
    blurb: "The Collect coin swallows every coin on the board and frees the cells.\nEach Collect raises the coin value level.",
  },
  3: {
    type: 3,
    name: "Multy",
    scatter: "S3",
    animal: "bull",
    tint: 0x66e04a,
    blurb: "Every spin each column draws its own multiplier for new coins.\nThe Collect symbol adds up the whole board and stays.",
  },
};

/** Left to right on screen (the pig hosts above the reels, intro cards): Elvis (Collect) · the showgirl (Column) · the boss (Multy). */
export const POT_ORDER: readonly BonusType[] = [2, 1, 3];

/**
 * How many scatters a pot must have swallowed to reach level 2 and 3
 * (it starts on level 1). Decoration only — see PotsView.
 */
export const POT_LEVEL_THRESHOLDS: readonly number[] = [10, 25];
export function potLevelFor(scatters: number): number {
  return 1 + POT_LEVEL_THRESHOLDS.filter((t) => scatters >= t).length;
}

export const SCATTER_SYMBOLS: readonly string[] = BONUS_TYPES.map((t) => BONUS[t].scatter);

export function bonusOfScatter(symbol: string): BonusType | null {
  return BONUS_TYPES.find((t) => BONUS[t].scatter === symbol) ?? null;
}

export function isBonusType(v: unknown): v is BonusType {
  return v === 1 || v === 2 || v === 3;
}

/** Every symbol id the engine can put on the base panel. */
export const ALL_SYMBOLS: readonly string[] = [...PAY_SYMBOLS, WILD_SYMBOL, COIN_SYMBOL, COLLECT_SYMBOL, ...SCATTER_SYMBOLS];

/** Reels cycle these while spinning — never a wild, scatter, coin or chest (no teasing). */
export function randomFillerType(): string {
  return PAY_SYMBOLS[Math.floor(Math.random() * PAY_SYMBOLS.length)];
}

// ── jackpot coins ────────────────────────────────────────────────────────────
/**
 * A coin worth exactly one of these values (in bets) is that jackpot coin:
 * it shows the name instead of digits. The engine has no separate jackpot
 * mechanic — these are simply the named top values of the coin table.
 */
export interface Jackpot {
  key: "grand" | "major" | "minor" | "mini";
  name: string;
  multiplier: number;
  /** Colour of the name on a coin — the colour of its plaque. */
  color: number;
}
/** Engine `qhMultipliers.values` (bet multiples), mirrored for the Collect level strip: /init does not carry them. */
export const COIN_VALUES: readonly number[] = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 100, 200, 500];

/** Engine `qhMultipliers.Bonus1` weights (per COIN_VALUES), mirrored for the spinning cells' passing coins only. */
const COIN_WEIGHTS: readonly number[] = [401184, 396000, 144000, 108000, 36000, 30000, 24000, 18000, 12000, 9600, 6000, 4800, 3600, 2400, 1200, 960, 600, 480, 360, 330, 312, 140, 34];
/** Passing coins lean towards high values: weight x value^ROLL_VALUE_TILT (jackpot faces ~1 % of gold faces instead of ~0.06 %). */
const ROLL_VALUE_TILT = 0.5;

/** The coin values a spinning bonus cell shows in passing (never a result), from `min` up. */
export function rollFaceWeights(min = 0): { value: number; weight: number }[] {
  return COIN_VALUES.map((value, i) => ({ value, weight: COIN_WEIGHTS[i] * value ** ROLL_VALUE_TILT })).filter((f) => f.value >= min);
}

export const JACKPOTS: readonly Jackpot[] = [
  { key: "grand", name: "GRAND", multiplier: 500, color: 0xff4d3d },
  { key: "major", name: "MAJOR", multiplier: 200, color: 0xdc86ff },
  { key: "minor", name: "MINOR", multiplier: 100, color: 0x62ccff },
  { key: "mini", name: "MINI", multiplier: 50, color: 0x86ff5c },
];
/** The colour a coin label is drawn in: a jackpot name takes its jackpot's colour. */
export function coinLabelColor(text: string): number | null {
  return JACKPOTS.find((j) => j.name === text)?.color ?? null;
}
export function jackpotOfValue(value: number): Jackpot | null {
  return JACKPOTS.find((j) => Math.abs(j.multiplier - value) < 1e-6) ?? null;
}

// ── config mirrors (/init does not carry these) ──────────────────────────────
/** Engine `goldenBet.cost`. */
export const GOLDEN_BET_COST = 2;
/** Engine `buy.cost`. */
export const BONUS_BUY_COST = 50;
/** Engine `bonus.initialSpins`. */
export const BONUS_RESPINS = 3;
/** Engine `maxWin`; shown on the intro before /init answers. */
export const MAX_WIN_MULTIPLIER = 5000;
/** Engine `expected["960"].main.rtp`. Display only. */
export const THEORETICAL_RTP = 0.9651;

// ── request modes (sent in the `rig` field of /spin) ─────────────────────────
export const MODE_GOLDEN = "bet";
export function buyMode(type: BonusType): string {
  return `buy:${type}`;
}
/** A bare `"buy"` is the history replay's marker (the bought type is not in the history row). */
export function isBuyMode(mode: string | null): boolean {
  return !!mode && /^buy(:[123])?$/.test(mode);
}
/** What one round requested with `mode` costs, in bets. Rig cheats cost a normal bet. */
export function costOfMode(mode: string | null): number {
  if (isBuyMode(mode)) return BONUS_BUY_COST;
  if (mode === MODE_GOLDEN) return GOLDEN_BET_COST;
  return 1;
}

/** "x2", "x10" … */
export function multLabel(m: number): string {
  return `x${m}`;
}
