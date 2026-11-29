/**
 * main — Pixi bootstrap, the single layout owner, and the scene sequence:
 *
 *   loading bundle → LoadingScene (game bundle + audio + the engine's /init drive its bar)
 *                  → IntroScene   (tap = the gesture that unlocks audio)
 *                  → GameScene    (the flow state machine takes over)
 *
 * The canvas fills #game-stage; a ResizeObserver turns its size into the
 * logical Layout (stage centred, scaled by height) and broadcasts it.
 */
import * as PIXI from "pixi.js";
import { configureKit, loadAndConnect } from "@naskistudios/slot-kit";
import { FONTS, loadGameAssets, loadLoadingAssets, tex } from "./assets/assets";
import { audio } from "./audio/AudioManager";
import { GAME_SOUNDS, LOADING_SOUNDS, SFX, SPRITE_JSON, SPRITE_SOUNDS } from "./audio/sounds";
import { MAX_WIN_MULTIPLIER } from "./features/game";
import { computeLayout, pushLayout } from "./util/Layout";
import { showScene } from "./scenes/Scene";
import LoadingScene from "./scenes/LoadingScene";
import IntroScene from "./scenes/IntroScene";
import GameScene from "./scenes/GameScene";
import { Connector } from "./server/Connector";

async function boot(): Promise<void> {
  // the shared kit draws its control bar with this game's fonts, UI sheet and sounds
  configureKit({ fonts: FONTS, tex, sfx: { buttonClick: SFX.buttonClick }, audioBase: `${import.meta.env.BASE_URL}assets/audio/` });
  const stageEl = document.getElementById("game-stage")!;
  const app = new PIXI.Application();
  await app.init({
    background: 0x000000,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
    resizeTo: stageEl,
  });
  stageEl.appendChild(app.canvas);

  // ── Single resize owner ───────────────────────────────────────────────────
  const push = (): void => {
    const w = stageEl.clientWidth;
    const h = stageEl.clientHeight;
    if (w <= 0 || h <= 0) return;
    const layout = computeLayout(w, h);
    app.renderer.resize(w, h);
    app.stage.position.set(w / 2, h / 2);
    app.stage.scale.set(layout.scale);
    pushLayout(layout);
  };
  new ResizeObserver(push).observe(stageEl);
  push();

  // ── Loading + engine connection (slot-kit loadAndConnect): the loading scene's own small
  // bundle first, then the game bundle, the sounds AND /init behind the bar. The intro only
  // shows once the game is connected and knows its panel; a failed /init stays on this screen.
  await Promise.all([loadLoadingAssets(), audio.load(LOADING_SOUNDS)]);
  await loadAndConnect({
    stage: app.stage,
    loading: new LoadingScene(),
    connector: new Connector(),
    parts: [
      { weight: 3, load: (p) => loadGameAssets(p) },
      // The single sounds plus the audiosprite's regions (the main music), one progress bar.
      { weight: 1, load: async (p) => audio.load([...GAME_SOUNDS, ...(await audio.loadSprite(SPRITE_JSON, SPRITE_SOUNDS))], p) },
    ],
  });

  // ── Intro ─────────────────────────────────────────────────────────────────
  const intro = new IntroScene(MAX_WIN_MULTIPLIER);
  const closeIntro = showScene(app.stage, intro);
  await intro.whenContinued(); // the user gesture that unlocks WebAudio
  audio.play(SFX.startGame);
  closeIntro();

  // ── Game ──────────────────────────────────────────────────────────────────
  const game = new GameScene(app);
  showScene(app.stage, game);
  game.start();
}

void boot();
