/**
 * main — Pixi bootstrap, the single layout owner, and the scene sequence:
 *
 *   loading bundle → LoadingScene (game bundle + audio drive its bar)
 *                  → IntroScene   (tap = the gesture that unlocks audio)
 *                  → GameScene    (the flow state machine takes over)
 *
 * The canvas fills #game-stage; a ResizeObserver turns its size into the
 * logical Layout (stage centred, scaled by height) and broadcasts it.
 */
import * as PIXI from "pixi.js";
import { configureKit } from "@naskistudios/slot-kit";
import { FONTS, loadGameAssets, loadLoadingAssets, tex } from "./assets/assets";
import { audio } from "./audio/AudioManager";
import { GAME_SOUNDS, LOADING_SOUNDS, SFX } from "./audio/sounds";
import { MAX_WIN_MULTIPLIER } from "./features/game";
import { computeLayout, pushLayout } from "./util/Layout";
import { showScene } from "./scenes/Scene";
import LoadingScene from "./scenes/LoadingScene";
import IntroScene from "./scenes/IntroScene";
import GameScene from "./scenes/GameScene";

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

  // ── Loading: its own small bundle first, then everything else behind the bar ──
  await Promise.all([loadLoadingAssets(), audio.load(LOADING_SOUNDS)]);
  const loading = new LoadingScene();
  const closeLoading = showScene(app.stage, loading);

  let assetP = 0;
  let audioP = 0;
  const progress = (): void => loading.setProgress(assetP * 0.75 + audioP * 0.25);
  await Promise.all([
    loadGameAssets((p) => {
      assetP = p;
      progress();
    }),
    audio.load(GAME_SOUNDS, (p) => {
      audioP = p;
      progress();
    }),
  ]);
  loading.setProgress(1);
  closeLoading();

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
