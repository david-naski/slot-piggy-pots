/**
 * Asset manifest + loading. Everything goes through Pixi `Assets` with the
 * standard loaders (spritesheet JSON, Spine .json/.atlas via spine-pixi-v8,
 * BMFont .xml, web fonts). The art is the Piggy Casino theme: Scenario sheets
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
  h1: "h1",
  h2: "h2",
  h3: "h3",
  hammer: "hammer",
  axe: "axe",
  lows: "low_symbols",
  wild: "wild",
  chest: "chest",
  coins: "coins",
  potRed: "chest_red",
  potBlue: "chest_blue",
  potGreen: "chest_green",
  trail: "trail_fx",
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
  /** The art drop's atlas: panels, static symbols, boards, titles. */
  main: "mainAtlas",
  /** The Gannicus control-bar art (bottomBar, spin/stop, buttons). */
  ui: "uiAtlas",
} as const;
export type SheetKey = keyof typeof SHEETS;

export const TEXTURES = {
  bgMain: "Background1",
  bgBonus: "Background2",
  panelBack: "panelBack",
  loadingBar: "loadingBar",
} as const;
export type TextureKey = keyof typeof TEXTURES;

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
    { alias: SHEETS.main, src: `${BASE}atlas/main.json` },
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
    jpg("panelBack"),
    { alias: SHEETS.ui, src: `${BASE}textures/uiAtlas.json` },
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
  const t = sheet(key)?.textures[frame];
  if (!t) throw new Error(`assets: frame "${frame}" not in sheet "${key}"`);
  return t;
}

export function texture(key: TextureKey): Texture {
  return Assets.get<Texture>(TEXTURES[key]);
}

/** Build a Spine instance for a rig declared in SPINE_RIGS. */
export function createSpine(key: SpineKey): Spine {
  return Spine.from({ skeleton: `${key}Data`, atlas: `${key}Atlas` });
}
