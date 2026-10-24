/**
 * Gannicus feature rules the client needs to PRESENT (never to decide).
 *
 * The multiplier ladder mirrors the engine's `_checkMultiplier()`
 * (C:\Projects\engine\src\engines\gannicus\engine.ts): scatters collected
 * during the bonus unlock stages, each with a roaming-wild multiplier.
 * The engine is authoritative — this table only drives the ladder art and
 * the rules text; the multiplier actually applied always arrives on the wire
 * in each roaming wild's symbol ("10_<m>").
 */
export const WILD_SYMBOL = "10";
export const SCATTER_SYMBOL = "11";
export const SCATTERS_TO_TRIGGER = 3;
export const REELS = 5;
export const ROWS = 3;
export const FREE_SPINS_PER_STAGE = 5;
/** Engine config `maxWin` — shown on the intro screen before /init has answered (the rules page uses /init's value). */
export const MAX_WIN_MULTIPLIER = 5000;
/** Engine config `targets.totalRTP` (designed 96% model, 2026-08-02). Display only. */
export const THEORETICAL_RTP = 0.96;

export interface Stage {
  /** Total scatters collected at which this stage is reached. */
  threshold: number;
  /** Roaming-wild multiplier while this stage is active. */
  multiplier: number;
}

/** Stage 1 is active on trigger (3 scatters); each later stage adds 5 free spins. */
export const STAGES: readonly Stage[] = [
  { threshold: 3, multiplier: 1 },
  { threshold: 6, multiplier: 2 },
  { threshold: 9, multiplier: 3 },
  { threshold: 13, multiplier: 5 },
  { threshold: 17, multiplier: 20 },
];

/** Scatters that fill each ladder step (3,3,3,4,4). */
export const STAGE_STEPS: readonly number[] = STAGES.map(
  (s, i) => s.threshold - (i > 0 ? STAGES[i - 1].threshold : 0),
);

/** Random-wild multipliers the base game can draw (engine `weights.multiplierWeights`). */
export const MAIN_WILD_MULTIPLIERS: readonly number[] = [2, 3, 5];

/** 0-based index of the stage active for `collected` scatters (0 below the first threshold). */
export function stageIndexFor(collected: number): number {
  let idx = 0;
  for (let i = 0; i < STAGES.length; i++) if (collected >= STAGES[i].threshold) idx = i;
  return idx;
}

export function multiplierFor(collected: number): number {
  return STAGES[stageIndexFor(collected)].multiplier;
}

/** "10_5" → 5, "10" → 1. Unknown/garbage → 1 (never NaN into the art). */
export function parseWildMultiplier(symbol: string): number {
  const raw = symbol.split("_")[1];
  const m = raw === undefined ? 1 : Number.parseInt(raw, 10);
  return Number.isFinite(m) && m > 0 ? m : 1;
}

/** The multiplier shared by this spin's roaming wilds (they always match), or null when there are none. */
export function wildsMultiplier(wilds: readonly { symbol: string }[] | undefined): number | null {
  return wilds && wilds.length ? parseWildMultiplier(wilds[0].symbol) : null;
}
