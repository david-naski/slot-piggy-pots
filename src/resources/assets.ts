/**
 * Asset manifest + loading. Everything goes through Pixi `Assets` with the
 * standard loaders (spritesheet JSON, Spine .json/.atlas via spine-pixi-v8,
 * BMFont .xml, web fonts). The art is the Piggy Show theme: Scenario sheets
 * cut into layers and rigged in Spine by `art/rigs.py` (see art/README.md).
 *
 * Two phases: `loadLoadingAssets()` (what the loading scene draws) and
 * `loadGameAssets(progress)` (everything else, driving the loading bar).
 * Audio loads separately through the AudioManager.
 */
import { Assets, type Spritesheet, type Texture } from "pixi.js";
import { Spine } from "@esotericsoftware/spine-pixi-v8";

const BASE = `${import.meta.env.BASE_URL}assets/`;

/** Spine rigs: alias → file stem under assets/spine. */
const SPINE_RIGS = {
  h1: "h1_boss",
  h2: "h2_limo",
  h3: "h3_watch",
  champagne: "champagne",
  dice: "dice",
  hearts: "hearts",
  diamonds: "diamonds",
  spades: "spades",
  clubs: "clubs",
  wild: "wild",
  piggyBank: "piggy_bank",
  coin: "coin",
  scatterRed: "scatter_red",
  scatterBlue: "scatter_blue",
  scatterGreen: "scatter_green",
  potRed: "chest_red",
  potBlue: "chest_blue",
  potGreen: "chest_green",
  jpGrand: "grand",
  jpMajor: "major",
  jpMinor: "minor",
  jpMini: "mini",
  logo: "logo",
  bigWin: "big_win",
  megaWin: "mega_win",
  epicWin: "epic_win",
  totalWin: "total_win",
} as const;
export type SpineKey = keyof typeof SPINE_RIGS;

export const SHEETS = {
  /** The loading screen's bar frame. */
  loading: "loadingAtlas",
  /** The Gannicus control-bar art (bottomBar, spin/stop, buttons). */
  ui: "uiAtlas",
  /** Marquee signs with their lit-bulb layers (art/signs.py). */
  signs: "signsAtlas",
  /** The artist's stage: reel frame, bonus panels, scoreboard (scripts/import-ui-psd.py). */
  stage: "stageAtlas",
} as const;
export type SheetKey = keyof typeof SHEETS;

export const TEXTURES = {
  bgMain: "Background1",
  bgBonus: "Background2",
  loadingBar: "loadingBar",
} as const;
export type TextureKey = keyof typeof TEXTURES;

/** High-resolution scatter stills for the intro cards (scripts/import-intro-coins.py), by bonus type. */
const INTRO_COINS = [1, 2, 3] as const;

/** The Bonus Buy popup's banner (from art/cut/BONUS_BANNER.png). The cards are built from the live art (ui/BonusCard.ts). */
const BUY_BANNER = "buyBanner";

export const FONTS = {
  ui: "UIFont",
  text: "TextFont",
  /** BMFont family name baked into winFont.xml. */
  win: "winFont",
} as const;

let loadingLoaded = false;
let gameLoaded = false;

const jpg = (key: TextureKey): { alias: string; src: string } => ({ alias: TEXTURES[key], src: `${BASE}textures/${TEXTURES[key]}.jpg` });

export async function loadLoadingAssets(): Promise<void> {
  if (loadingLoaded) return;
  Assets.addBundle("loading", [
    jpg("bgMain"),
    jpg("loadingBar"),
    { alias: SHEETS.loading, src: `${BASE}atlas/loading.json` },
    { alias: FONTS.ui, src: `${BASE}fonts/Roboto_Condensed-Regular.ttf`, data: { family: FONTS.ui } },
    // Lilita One (Google Fonts, OFL): the rounded casino display face of titles and coin values.
    { alias: FONTS.text, src: `${BASE}fonts/LilitaOne-Regular.ttf`, data: { family: FONTS.text } },
  ]);
  await Assets.loadBundle("loading");
  loadingLoaded = true;
}

export async function loadGameAssets(onProgress?: (p: number) => void): Promise<void> {
  if (gameLoaded) return;
  const entries: { alias: string; src: string }[] = [
    jpg("bgBonus"),
    ...INTRO_COINS.map((t) => ({ alias: `introCoin${t}`, src: `${BASE}textures/introCoin${t}.webp` })),
    { alias: BUY_BANNER, src: `${BASE}textures/${BUY_BANNER}.webp` },
    { alias: SHEETS.ui, src: `${BASE}atlas/ui.json` },
    { alias: SHEETS.signs, src: `${BASE}atlas/signs.json` },
    { alias: SHEETS.stage, src: `${BASE}atlas/stage.json` },
    { alias: FONTS.win, src: `${BASE}fonts/winFont.xml` },
  ];
  for (const [alias, stem] of Object.entries(SPINE_RIGS)) {
    entries.push({ alias: `${alias}Data`, src: `${BASE}spine/${stem}.json` });
    entries.push({ alias: `${alias}Atlas`, src: `${BASE}spine/${stem}.atlas` });
  }
  Assets.addBundle("game", entries);
  await Assets.loadBundle("game", onProgress);
  gameLoaded = true;
}

export function sheet(key: SheetKey): Spritesheet {
  return Assets.get<Spritesheet>(SHEETS[key]);
}

/** A frame from a spritesheet. Throws a readable error for a typo instead of rendering nothing. */
export function tex(key: SheetKey, frame: string): Texture {
  const s = sheet(key);
  // A multi-page sheet keeps its other pages in `linkedSheets`.
  const t = s?.textures[frame] ?? s?.linkedSheets.find((p) => p.textures[frame])?.textures[frame];
  if (!t) throw new Error(`assets: frame "${frame}" not in sheet "${key}"`);
  return t;
}

export function introCoin(bonus: number): Texture {
  return Assets.get<Texture>(`introCoin${bonus}`);
}

export function buyBanner(): Texture {
  return Assets.get<Texture>(BUY_BANNER);
}

export function texture(key: TextureKey): Texture {
  return Assets.get<Texture>(TEXTURES[key]);
}

/** Build a Spine instance for a rig declared in SPINE_RIGS. */
export function createSpine(key: SpineKey): Spine {
  return Spine.from({ skeleton: `${key}Data`, atlas: `${key}Atlas` });
}
