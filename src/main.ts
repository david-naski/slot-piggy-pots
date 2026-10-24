/**
 * main — Pixi bootstrap and the single layout owner.
 *
 * The canvas fills #game-stage; a ResizeObserver turns its size into the
 * logical Layout (stage centred, scaled by height) and broadcasts it. Then:
 * loading assets → intro screen → game assets + audio → tap → Game.
 */
import * as PIXI from "pixi.js";
import { loadGameAssets, loadLoadingAssets } from "./assets/assets";
import { audio } from "./audio/AudioManager";
import { GAME_SOUNDS, LOADING_SOUNDS, SFX } from "./audio/sounds";
import { MAX_WIN_MULTIPLIER } from "./features/stages";
import IntroView from "./scenes/IntroView";
import { computeLayout, onLayout, pushLayout } from "./util/Layout";
import Game from "./Game";

async function boot(): Promise<void> {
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

  // ── Phase 1: the loading screen's own art ─────────────────────────────────
  await Promise.all([loadLoadingAssets(), audio.load(LOADING_SOUNDS)]);
  const intro = new IntroView(MAX_WIN_MULTIPLIER);
  app.stage.addChild(intro);
  const stopIntroLayout = onLayout((l) => intro.layout(l));

  // ── Phase 2: everything else, driving the bar (assets 75%, audio 25%) ─────
  let assetP = 0;
  let audioP = 0;
  const progress = (): void => intro.setProgress(assetP * 0.75 + audioP * 0.25);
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
  intro.setProgress(1);
  intro.showContinue();
  await intro.whenContinued(); // the user gesture that unlocks WebAudio
  audio.play(SFX.startGame);

  stopIntroLayout();
  app.stage.removeChild(intro);
  intro.destroy({ children: true });

  new Game(app).start();
}

void boot();
