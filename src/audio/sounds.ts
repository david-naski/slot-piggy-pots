/** Sound catalog: key → file under assets/audio, with loop/volume defaults. */
export interface SoundDef {
  key: string;
  file: string;
  loop?: boolean;
  volume?: number;
}

export const SFX = {
  startGame: "startGame",
  buttonClick: "buttonClick",
  reelSpinLoop: "reelSpinLoop",
  reelStop: "reelStop",
  anticipation: "anticipation",
  paylineShow: "paylineShow",
  winSmall: "winSmall",
  winNormal: "winNormal",
  winNormalEnd: "winNormalEnd",
  winBig: "winBig",
  winBigEnd: "winBigEnd",
  winSuper: "winSuper",
  winSuperEnd: "winSuperEnd",
  winMega: "winMega",
  winMegaEnd: "winMegaEnd",
  coinLoop: "coinLoop",
  crowdChantingLoop: "crowdChantingLoop",
  swordHit: "swordHit",
  swordBattle: "swordBattle",
  lionBattle: "lionBattle",
  wildBonus: "wildBonus",
  randomWildMovement: "randomWildMovement",
  upgradeTheMultiplier: "upgradeTheMultiplier",
  collectBonus: "collectBonus",
  freeSpinPopup: "freeSpinPopup",
  freeSpinCounterDecrease: "freeSpinCounterDecrease",
  win5MoreSpins: "win5MoreSpins",
  totalWin: "totalWin",
} as const;

export const MUSIC = {
  main: "musicMain",
  bonus: "musicBonus",
} as const;
export type MusicKey = (typeof MUSIC)[keyof typeof MUSIC];

/**
 * The audiosprite (built from art/audio/*.wav by `npm run audio`): its regions load as one file.
 * Per-key loop / volume on top of the sprite JSON.
 */
export const SPRITE_JSON = "audioSprite.json";
export const SPRITE_SOUNDS: Record<string, { loop?: boolean; volume?: number }> = {
  [MUSIC.main]: { loop: true, volume: 0.6 },
};

/** Loaded before the intro screen (plays on "tap to continue"). */
export const LOADING_SOUNDS: SoundDef[] = [{ key: SFX.startGame, file: "startGame.m4a" }];

export const GAME_SOUNDS: SoundDef[] = [
  { key: MUSIC.bonus, file: "musicBonus.m4a", loop: true, volume: 0.6 },
  { key: SFX.buttonClick, file: "buttonClick.m4a" },
  { key: SFX.reelSpinLoop, file: "reelSpinLoop.m4a", loop: true },
  { key: SFX.reelStop, file: "reelStop.m4a", volume: 0.5 },
  { key: SFX.anticipation, file: "anticipation.m4a" },
  { key: SFX.paylineShow, file: "payLine.m4a" },
  { key: SFX.winSmall, file: "winSmall.m4a" },
  { key: SFX.winNormal, file: "winNormal.m4a" },
  { key: SFX.winNormalEnd, file: "winNormalEnd.m4a" },
  { key: SFX.winBig, file: "winBig.m4a" },
  { key: SFX.winBigEnd, file: "winBigEnd.m4a" },
  { key: SFX.winSuper, file: "winSuper.m4a" },
  { key: SFX.winSuperEnd, file: "winSuperEnd.m4a" },
  { key: SFX.winMega, file: "winMega.m4a" },
  { key: SFX.winMegaEnd, file: "winMegaEnd.m4a" },
  { key: SFX.coinLoop, file: "coinLoop.m4a", loop: true },
  { key: SFX.crowdChantingLoop, file: "crowdChantingLoop.m4a", loop: true },
  { key: SFX.swordHit, file: "swordHit.m4a" },
  { key: SFX.swordBattle, file: "swordBattle.m4a" },
  { key: SFX.lionBattle, file: "lionBattle.m4a" },
  { key: SFX.wildBonus, file: "wildBonus.m4a" },
  { key: SFX.randomWildMovement, file: "randomWildMovement.m4a" },
  { key: SFX.upgradeTheMultiplier, file: "upgradeTheMultiplier.m4a" },
  { key: SFX.collectBonus, file: "collectBonus.m4a" },
  { key: SFX.freeSpinPopup, file: "freeSpinPopup.m4a" },
  { key: SFX.freeSpinCounterDecrease, file: "freeSpinCounterDecrease.m4a" },
  { key: SFX.win5MoreSpins, file: "win5MoreSpins.m4a" },
  { key: SFX.totalWin, file: "totalWin.m4a" },
];
