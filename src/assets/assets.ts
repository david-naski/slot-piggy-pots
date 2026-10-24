/**
 * Asset manifest + loading. Everything goes through Pixi `Assets` with the
 * standard loaders (spritesheet JSON, Spine .json/.atlas via spine-pixi-v8,
 * BMFont .xml, web fonts); no hand-rolled atlas parsing.
 *
 * Two phases: `loadLoadingAssets()` (what the intro screen draws) and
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
  h4: "h4",
  h5: "h5",
  lows: "lows",
  bonus: "bonus",
  wild: "wild_mult",
  antic: "antic",
  curtains: "curtains",
  panelCurtains: "panel_curtains",
  counter: "counter",
  paylines: "paylines",
  projectile: "projectile",
  wins: "wins",
  multHole: "mult_hole",
} as const;
export type SpineKey = keyof typeof SPINE_RIGS;

export const SHEETS = {
  loading: "loadingAtlas",
  game: "gameAtlas",
  ui: "uiAtlas",
  symbols: "symbolsAtlas",
  coin: "coinAtlas",
} as const;
export type SheetKey = keyof typeof SHEETS;

export const FONTS = {
  ui: "UIFont",
  text: "TextFont",
  /** BMFont family name baked into winFont.xml. */
  win: "winFont",
} as const;

let loadingLoaded = false;
let gameLoaded = false;

export async function loadLoadingAssets(): Promise<void> {
  if (loadingLoaded) return;
  Assets.addBundle("loading", [
    { alias: "introBg", src: `${BASE}textures/introBg.jpg` },
    { alias: SHEETS.loading, src: `${BASE}textures/atlas/loadingAtlas.json` },
    { alias: FONTS.ui, src: `${BASE}fonts/Roboto_Condensed-Regular.ttf`, data: { family: FONTS.ui } },
    { alias: FONTS.text, src: `${BASE}fonts/GermaniaOne-Regular.ttf`, data: { family: FONTS.text } },
  ]);
  await Assets.loadBundle("loading");
  loadingLoaded = true;
}

export async function loadGameAssets(onProgress?: (p: number) => void): Promise<void> {
  if (gameLoaded) return;
  const entries: { alias: string; src: string }[] = [
    { alias: "mainBg", src: `${BASE}textures/mainBg.jpg` },
    { alias: "fsBg", src: `${BASE}textures/fsBg.jpg` },
    { alias: SHEETS.game, src: `${BASE}textures/atlas/gameAtlas.json` },
    { alias: SHEETS.ui, src: `${BASE}textures/uiAtlas.json` },
    { alias: SHEETS.symbols, src: `${BASE}symbols/symbols.json` },
    { alias: SHEETS.coin, src: `${BASE}textures/coin/coin_atlas.json` },
    { alias: FONTS.win, src: `${BASE}fonts/winFont.xml` },
    { alias: "wildsDemo", src: `${BASE}ui/WildsDemonstration.webp` },
    { alias: "betDemo", src: `${BASE}ui/BetDemonstration.webp` },
    { alias: "betwaysDemo", src: `${BASE}ui/Betways.webp` },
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
  const t = sheet(key).textures[frame];
  if (!t) throw new Error(`assets: frame "${frame}" not in sheet "${key}"`);
  return t;
}

export function texture(alias: string): Texture {
  return Assets.get<Texture>(alias);
}

/** Build a Spine instance for a rig declared in SPINE_RIGS. */
export function createSpine(key: SpineKey): Spine {
  return Spine.from({ skeleton: `${key}Data`, atlas: `${key}Atlas` });
}

/** Spritesheet animation frames (e.g. the coin). */
export function frames(key: SheetKey, animation: string): Texture[] {
  const a = sheet(key).animations[animation];
  if (!a) throw new Error(`assets: animation "${animation}" not in sheet "${key}"`);
  return a;
}
