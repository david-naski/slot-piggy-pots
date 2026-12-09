/**
 * Sound catalog: the names of `src/audio/Piggy Casino - Sound Documentation (v3).xlsx`.
 * Every sound is a region of the audiosprite (`npm run audio`); a documented sound whose .wav has not
 * been delivered stays silent (the kit warns when it is played).
 */
import gsap from "gsap";
import { audio } from "./AudioManager";
import { BONUS, COIN_SYMBOL, COLLECT_SYMBOL, WILD_SYMBOL, type BonusType } from "../features/game";

export const SFX = {
  anticipation: "SND_Anticipation",
  bonusCoinLand: "SND_Bonus_CoinLand",
  columnCoinCollect: "SND_Bonus_Column_CoinCollect",
  columnCoinLand: "SND_Bonus_Column_CoinLand",
  jackpotLand: "SND_Bonus_JackpotLand",
  jackpotCollect: "SND_Bonus_JackpotCollect",
  multiplierLand: "SND_Bonus_MultiplierLand",
  multiplierTrigger: "SND_Bonus_MultiplierTrigger",
  multyShoot: "SND_Bonus_Multy_MultiplierShoot",
  multyUpdate: "SND_Bonus_Multy_MultiplierUpdate",
  spinCounter: "SND_Bonus_SpinCounterValueUpdate",
  bonusTrigger: "SND_Bonus_Trigger",
  bonusCollect: "SND_BonusCollect",
  countUpTick: "SND_CountUp_SingleTick",
  countUp: "SND_CountUp",
  countUpEnd: "SND_CountUpEnd",
  feature: "SND_CSL_Generic",
  button: "SND_CSL_Spin",
  stopButton: "SND_CSL_Stop",
  coinLand: "SND_InstantCash_CoinLand",
  coinCollect: "SND_InstantCashCollect",
  chestLand: "SND_InstantCashLand",
  entryButton: "SND_Introduction_EntryButton",
  reelSpin: "SND_Spin",
  reelStop: "SND_Stop",
  wildLand: "SND_WildLand",
  win1: "SND_Win1",
  win2: "SND_Win2",
  win2End: "SND_Win2End",
  win3: "SND_Win3",
  win3End: "SND_Win3End",
  winBig: "SND_WinBig",
  winBigEnd: "SND_WinBigEnd",
  winMega: "SND_WinMega",
  winMegaEnd: "SND_WinMegaEnd",
  winEpic: "SND_WinEpic",
  winEpicEnd: "SND_WinEpicEnd",
  winHighlight: "SND_WinHighlight",
} as const;

/** Per bonus (1 Column, 2 Collect, 3 Multy): its coin landing, and its pig upgrading / collecting. */
export const BONUS_LAND: Record<BonusType, string> = {
  1: "SND_BonusLand_ColumnFeature",
  2: "SND_BonusLand_CollectFeature",
  3: "SND_BonusLand_MultyFeature",
};
export const BONUS_UPGRADE: Record<BonusType, string> = {
  1: "SND_BonusUpgrade_ColumnFeature",
  2: "SND_BonusUpgrade_CollectFeature",
  3: "SND_BonusUpgrade_MultyFeature",
};

/** Base-game symbols with their own landing sound. */
export const LAND_SFX: Record<string, string> = {
  [WILD_SYMBOL]: SFX.wildLand,
  [COIN_SYMBOL]: SFX.coinLand,
  [COLLECT_SYMBOL]: SFX.chestLand,
  [BONUS[1].scatter]: BONUS_LAND[1],
  [BONUS[2].scatter]: BONUS_LAND[2],
  [BONUS[3].scatter]: BONUS_LAND[3],
};

export const MUSIC = {
  main: "SND_Background",
  bonusIdle: "SND_Bonus_Idle",
  bonus: "SND_Bonus_Background",
  summary: "SND_Bonus_Summary",
} as const;
export type MusicKey = (typeof MUSIC)[keyof typeof MUSIC];

export const SPRITE_JSON = "audioSprite.json";
const MUSIC_VOLUME = 0.6;
const SFX_VOLUME = 0.45;
/** Win tracks are music in the spec. */
const MUSIC_KEYS = new Set<string>([...Object.values(MUSIC), SFX.winBig, SFX.winMega, SFX.winEpic]);
/** Loops = the "Looping Sounds" sheet of the sound documentation. */
const LOOPS = new Set<string>([MUSIC.main, MUSIC.bonusIdle, MUSIC.bonus, MUSIC.summary, SFX.countUp]);
export const SPRITE_SOUNDS: Record<string, { loop?: boolean; volume?: number }> = Object.fromEntries(
  [...Object.values(SFX), ...Object.values(BONUS_LAND), ...Object.values(BONUS_UPGRADE), ...MUSIC_KEYS].map((key) => [
    key,
    { loop: LOOPS.has(key), volume: MUSIC_KEYS.has(key) ? MUSIC_VOLUME : SFX_VOLUME },
  ]),
);

/** Two plays of the same sound closer than this are one (things landing together, a slam stop). */
const STACK_GAP_S = 0.12;
const lastPlayed = new Map<string, number>();

/** Play `key` unless it already started within STACK_GAP_S. */
export function playSingle(key: string): void {
  const now = gsap.ticker.time;
  if (now - (lastPlayed.get(key) ?? -Infinity) < STACK_GAP_S) return;
  lastPlayed.set(key, now);
  audio.play(key);
}

/** Region lengths of the loaded audiosprite, in seconds (filled by `loadSounds`). */
const lengths = new Map<string, number>();

/** Load the audiosprite and remember each region's length. */
export async function loadSounds(onProgress: (p: number) => void): Promise<void> {
  const defs = await audio.loadSprite(SPRITE_JSON, SPRITE_SOUNDS);
  for (const d of defs) if (d.sprite) lengths.set(d.key, d.sprite[1] / 1000);
  await audio.load(defs, onProgress);
}

/** How long `key` plays, in seconds; `fallback` when the sprite did not load. */
export function soundSeconds(key: string, fallback: number): number {
  return lengths.get(key) ?? fallback;
}
