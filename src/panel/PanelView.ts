/**
 * PanelView — the reel panel and every presentation hook the flow states
 * await. It owns the reels, roaming-wild overlays, win highlighting, scatter
 * collection and the bonus popups, but it never reads game state and never
 * decides anything: StateSpin & friends sequence these hooks.
 *
 * Coordinate spaces: the panel is centred on its own origin; `reelLayer`
 * (scaled 0.6, masked) holds the reels in symbol space (210x245 cells).
 * `topLayer` shares that transform and sits ABOVE the dark win layer, so a
 * symbol lifted into it reads as highlighted.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, tex } from "../assets/assets";
import { audio, type SoundHandle } from "../audio/AudioManager";
import { SFX } from "../audio/sounds";
import { REELS, ROWS, SCATTER_SYMBOL, WILD_SYMBOL, wildsMultiplier } from "../features/stages";
import type { Coordinate, RandomWild, Win } from "../server/types";
import type { Layout } from "../util/Layout";
import type { Pool } from "../util/Pool";
import { SYMBOL_H, SYMBOL_W, SymbolPool, SymbolView, randomFillerType } from "./SymbolView";
import { ReelView } from "./ReelView";
import { createPaylinePool, type PaylineView } from "./PaylineView";
import TorchView from "../views/TorchView";
import ScatterProjectile, { createProjectilePool } from "../views/ScatterProjectile";
import MultiplierPanelView from "../views/MultiplierPanelView";
import BonusCounterView from "../views/BonusCounterView";
import BonusIntroView from "../views/BonusIntroView";
import BonusWinView from "../views/BonusWinView";
import RetriggerView from "../views/RetriggerView";
import WinPresenter from "../views/WinPresenter";

const PANEL_W = 1100;
const REEL_LAYER_SCALE = 0.6;
const REEL_LAYER_Y = -143;
const SPIN_STAGGER_S = 0.03;
const STOP_INTERVAL_S = 0.4;
const STOP_INTERVAL_AFTER_ANTICIPATION_S = 2;
const ANTICIPATION_S = 3;
const WIN_LOOP_GAP_S = 1;
const WILD_DROP_OFFSET = -1000;

export type WildMode = "main" | "bonus";

function key(c: Coordinate): string {
  return `${c.reel},${c.row}`;
}

export default class PanelView extends PIXI.Container {
  readonly multiplierPanel: MultiplierPanelView;
  readonly bonusCounter: BonusCounterView;
  readonly bonusIntro: BonusIntroView;
  readonly bonusWin: BonusWinView;
  readonly retrigger: RetriggerView;
  readonly winPresenter: WinPresenter;

  private readonly content = new PIXI.Container();
  private readonly reelLayer = new PIXI.Container();
  private readonly topLayer = new PIXI.Container();
  private readonly paylineLayer = new PIXI.Container();
  private readonly darkLayer: PIXI.Graphics;
  private readonly winLayer: PIXI.Graphics;
  private readonly panelFront: PIXI.Sprite;
  private readonly logo: PIXI.Sprite;
  private readonly curtains: Spine;
  private readonly torches: TorchView[] = [];

  private readonly reels: ReelView[] = [];
  private readonly pool = new SymbolPool();
  private readonly paylinePool: Pool<PaylineView>;
  private readonly projectilePool: Pool<ScatterProjectile>;

  private activePaylines: PaylineView[] = [];
  private lifted: SymbolView[] = [];
  private wilds: SymbolView[] = [];
  private wildAt = new Map<string, SymbolView>();

  private quick = false;
  private quickWaiters: (() => void)[] = [];
  private spinLoopSfx: SoundHandle | null = null;
  private anticipationSfx: SoundHandle | null = null;
  private winLoop: { wins: Win[]; index: number; running: boolean; timer: gsap.core.Tween | null } | null = null;

  constructor() {
    super();
    this.addChild(this.content);
    this.pool.prewarm(6);
    this.paylinePool = createPaylinePool(10);
    this.projectilePool = createProjectilePool(6);

    const panelBack = new PIXI.Sprite(tex("game", "panelBack.png"));
    panelBack.anchor.set(0.5);
    panelBack.position.set(0, 10);

    this.panelFront = new PIXI.Sprite(tex("game", "panelMain.png"));
    this.panelFront.anchor.set(0.5);
    this.panelFront.position.set(0, 10);

    this.logo = new PIXI.Sprite(tex("game", "logoPortrait.png"));
    this.logo.anchor.set(0.5);

    this.curtains = createSpine("panelCurtains");
    this.curtains.state.setAnimation(0, "idle", true);
    this.curtains.position.set(0, -190);
    this.curtains.scale.set(0.2);

    const reelRect = (): PIXI.Graphics => new PIXI.Graphics().rect(-PANEL_W / 2, 0, PANEL_W, SYMBOL_H * ROWS).fill(0xffffff);
    const mask = reelRect();
    this.reelLayer.mask = mask;
    this.reelLayer.addChild(mask);
    this.reelLayer.scale.set(REEL_LAYER_SCALE);
    this.reelLayer.position.set(0, REEL_LAYER_Y);

    this.darkLayer = new PIXI.Graphics().rect(-PANEL_W / 2, 0, PANEL_W, SYMBOL_H * ROWS).fill(0x000000);
    this.darkLayer.alpha = 0.5;
    this.darkLayer.scale.set(REEL_LAYER_SCALE);
    this.darkLayer.position.set(0, REEL_LAYER_Y);

    this.winLayer = new PIXI.Graphics().rect(-PANEL_W / 2, 0, PANEL_W, SYMBOL_H * ROWS).fill(0x000000);
    this.winLayer.alpha = 0.7;
    this.winLayer.visible = false;
    this.winLayer.scale.set(REEL_LAYER_SCALE);
    this.winLayer.position.set(0, REEL_LAYER_Y);

    this.topLayer.scale.set(REEL_LAYER_SCALE);
    this.topLayer.position.set(0, REEL_LAYER_Y);

    this.paylineLayer.scale.set(1.1);
    this.paylineLayer.position.set(10, 10);

    this.bonusIntro = new BonusIntroView();
    this.bonusIntro.y = 70;
    this.bonusWin = new BonusWinView();
    this.bonusWin.y = 70;
    this.bonusCounter = new BonusCounterView();
    this.retrigger = new RetriggerView();
    this.retrigger.y = 70;
    this.multiplierPanel = new MultiplierPanelView();
    this.multiplierPanel.endBonus();
    this.winPresenter = new WinPresenter();

    for (const x of [-420, 420]) {
      const torch = new TorchView();
      torch.position.set(x, 60);
      if (x > 0) torch.scale.x = -1;
      this.torches.push(torch);
    }

    for (let i = 0; i < REELS; i++) {
      const reel = new ReelView(i, ROWS, Array.from({ length: ROWS }, randomFillerType), this.pool);
      reel.x = this.reelX(i);
      this.reelLayer.addChild(reel);
      this.reels.push(reel);
    }

    this.content.addChild(
      panelBack,
      this.darkLayer,
      this.reelLayer,
      this.winLayer,
      this.bonusIntro,
      this.bonusWin,
      this.bonusCounter,
      this.panelFront,
      this.logo,
      this.curtains,
      this.topLayer,
      this.paylineLayer,
      ...this.torches,
      this.multiplierPanel,
      this.retrigger,
      this.winPresenter,
    );
  }

  // ── geometry ──────────────────────────────────────────────────────────────
  private reelX(reel: number): number {
    return reel * SYMBOL_W - (REELS * SYMBOL_W) / 2 + SYMBOL_W / 2;
  }

  private cellY(row: number): number {
    return (row + 0.5) * SYMBOL_H;
  }

  /** The view occupying a cell: the roaming wild on top of it, else the reel symbol. */
  private symbolFor(c: Coordinate): SymbolView | undefined {
    return this.wildAt.get(key(c)) ?? this.reels[c.reel]?.symbolAt(c.row);
  }

  layout(l: Layout): void {
    if (l.portrait) {
      const maxRatio = 0.65;
      const maxScale = 1.7;
      if (l.ratio >= maxRatio) {
        this.scale.set(maxScale);
        this.y = -270;
      } else {
        this.scale.set((l.ratio / maxRatio) * maxScale);
        this.y = -270 + (1 - l.ratio / maxRatio) * 100;
      }
      this.logo.texture = tex("game", "logoPortrait.png");
      this.logo.position.set(0, -300);
      this.logo.scale.set(1);
    } else {
      this.scale.set(1.3);
      this.y = -150;
      const k = Math.max(1.7 / l.ratio, 1) * 1.1;
      this.logo.texture = tex("loading", "gameLogo.png");
      this.logo.position.set(-580 / k, -170);
      this.logo.scale.set(0.4);
    }
    // The win celebration is centred on the SCREEN, not the panel: the stage origin
    // (screen centre) expressed in panel-local units is (0, -y / scale).
    this.winPresenter.position.set(0, -this.y / this.scale.x);
    this.winPresenter.layout(l);
    this.bonusCounter.layout(l);
  }

  /** Seed the reels instantly (boot). */
  setPanel(panel: string[][]): void {
    this.reels.forEach((reel, i) => reel.setSymbols(panel[i] ?? Array.from({ length: ROWS }, randomFillerType)));
  }

  setBonusFrame(on: boolean): void {
    this.panelFront.texture = tex("game", on ? "panelFs.png" : "panelMain.png");
  }

  get isQuick(): boolean {
    return this.quick;
  }

  /** A wait the quick-stop cuts short. */
  private waitQuick(seconds: number): Promise<void> {
    if (this.quick) return Promise.resolve();
    return new Promise((resolve) => {
      const done = (): void => {
        this.quickWaiters = this.quickWaiters.filter((w) => w !== done);
        resolve();
      };
      this.quickWaiters.push(done);
      gsap.delayedCall(seconds, done);
    });
  }

  // ── spin cycle ────────────────────────────────────────────────────────────

  /**
   * Start a spin: clear last round's highlights (and, in the base game, the
   * roaming wilds), shake the curtains and get every reel turning.
   * `keepWilds` keeps the overlays on screen so a free spin can roam them.
   */
  beginSpin(opts: { keepWilds: boolean }): void {
    this.quick = false;
    this.stopWinLoop();
    this.dropLifted();
    this.releasePaylines();
    this.winLayer.visible = false;
    if (!opts.keepWilds) {
      // A base-game random-wild feature ends when the next spin starts: wilds
      // drop out, torches go out and the lit multiplier brazier resets.
      this.clearWilds(0.5);
      for (const t of this.torches) t.extinguish();
      this.multiplierPanel.turnOff();
    }
    this.curtains.state.setAnimation(0, "shake_start", false);
    this.curtains.state.addAnimation(0, "shake_loop", true, 0);
    this.reels.forEach((reel, i) => reel.spin(i * SPIN_STAGGER_S));
    this.spinLoopSfx?.stop();
    this.spinLoopSfx = audio.play(SFX.reelSpinLoop);
  }

  /**
   * Fast-forward everything in flight for this spin (reels, waits, win
   * celebration). Safe to call repeatedly: a later tap during the win
   * celebration still skips it even if the reels were already quick-stopped.
   */
  quickStop(): void {
    this.winPresenter.skip();
    if (this.quick) return;
    this.quick = true;
    for (const r of this.reels) r.quickStop();
    this.anticipationSfx?.stop();
    this.anticipationSfx = null;
    const waiters = this.quickWaiters;
    this.quickWaiters = [];
    for (const w of waiters) w();
  }

  /**
   * Present this spin's roaming wilds while the reels are still turning.
   * Base game: torches, the "Random Wilds!" announcement, then the wilds drop
   * in. Free spins: existing wilds roam to their new cells (or drop in on the
   * first free spin) and the ladder brazier for their multiplier lights.
   */
  async presentWilds(wilds: RandomWild[], mode: WildMode): Promise<void> {
    if (!wilds.length) return;
    const m = wildsMultiplier(wilds) ?? 1;
    if (mode === "main") {
      for (const t of this.torches) t.light();
      await this.multiplierPanel.announceMain(m, this.quick);
      await this.waitQuick(0.5);
      await this.dropInWilds(wilds, m);
      await this.waitQuick(1);
    } else {
      this.multiplierPanel.turnOn(m);
      if (this.wilds.length === wilds.length) await this.roamWilds(wilds, m);
      else await this.dropInWilds(wilds, m);
      await this.waitQuick(0.5);
    }
  }

  private indexWilds(wilds: RandomWild[]): void {
    this.wildAt.clear();
    wilds.forEach((w, i) => this.wildAt.set(key(w.coordinates), this.wilds[i]));
  }

  private dropInWilds(wilds: RandomWild[], multiplier: number): Promise<void> {
    this.clearWilds(0);
    const tweens = wilds.map((w, i) => {
      const view = this.pool.acquire(WILD_SYMBOL);
      view.setMultiplier(multiplier);
      const x = this.reelX(w.coordinates.reel);
      const y = this.cellY(w.coordinates.row);
      view.position.set(x, y + WILD_DROP_OFFSET);
      this.reelLayer.addChild(view);
      this.wilds.push(view);
      return new Promise<void>((resolve) => {
        gsap.to(view, {
          y,
          duration: 0.5,
          delay: this.quick ? 0 : 0.5 * i,
          onStart: () => audio.play(SFX.randomWildMovement),
          onComplete: resolve,
        });
      });
    });
    this.indexWilds(wilds);
    return Promise.all(tweens).then(() => undefined);
  }

  private roamWilds(wilds: RandomWild[], multiplier: number): Promise<void> {
    const tweens = wilds.map((w, i) => {
      const view = this.wilds[i];
      view.setMultiplier(multiplier);
      const x = this.reelX(w.coordinates.reel);
      const y = this.cellY(w.coordinates.row);
      const moved = Math.abs(view.x - x) > 1 || Math.abs(view.y - y) > 1;
      return new Promise<void>((resolve) => {
        gsap.to(view, {
          x,
          y,
          duration: 0.5,
          delay: this.quick ? 0 : 0.5 * i,
          onStart: () => {
            if (moved) audio.play(SFX.randomWildMovement);
          },
          onComplete: resolve,
        });
      });
    });
    this.indexWilds(wilds);
    return Promise.all(tweens).then(() => undefined);
  }

  /** Drop the roaming wilds out of the panel (0 = instant). */
  clearWilds(duration: number): void {
    const views = this.wilds;
    this.wilds = [];
    this.wildAt.clear();
    for (const view of views) {
      gsap.killTweensOf(view);
      if (duration <= 0) {
        this.pool.release(view);
        continue;
      }
      gsap.to(view, {
        y: view.y + 3 * SYMBOL_H,
        duration,
        ease: "back.in(1)",
        onComplete: () => this.pool.release(view),
      });
    }
  }

  /**
   * Land the server's panel reel by reel (left → right). With
   * `anticipationAllowed`, two scatters already landed slow the next reel
   * down for a tease. Resolves when the last reel has settled.
   */
  async stopReels(panel: string[][], panelNew: string[][], opts: { anticipationAllowed: boolean }): Promise<void> {
    const hideRowsFor = (reel: number): number[] =>
      [...this.wildAt.keys()].map((k) => k.split(",").map(Number)).filter(([r]) => r === reel).map(([, row]) => row);
    const landings: Promise<void>[] = [];
    let scatters = 0;

    for (let i = 0; i < this.reels.length; i++) {
      if (this.quick) {
        for (let j = i; j < this.reels.length; j++) {
          landings.push(this.reels[j].stop(panel[j] ?? [], { quick: true, anticipation: false, hideRows: hideRowsFor(j) }));
        }
        break;
      }
      const anticipation = opts.anticipationAllowed && scatters >= 2;
      if (anticipation) {
        this.reels[i].startAnticipation();
        this.spinLoopSfx?.stop();
        this.spinLoopSfx = null;
        this.anticipationSfx = audio.play(SFX.anticipation);
        await this.waitQuick(ANTICIPATION_S);
      }
      landings.push(
        this.reels[i]
          .stop(panel[i] ?? [], { quick: this.quick, anticipation: anticipation && !this.quick, hideRows: hideRowsFor(i) })
          .then(() => {
            if (!this.quick) audio.play(SFX.reelStop);
          }),
      );
      scatters += (panelNew[i] ?? []).filter((s) => s === SCATTER_SYMBOL).length;
      if (i < this.reels.length - 1) await this.waitQuick(anticipation ? STOP_INTERVAL_AFTER_ANTICIPATION_S : STOP_INTERVAL_S);
    }

    await Promise.all(landings);
    this.spinLoopSfx?.stop();
    this.spinLoopSfx = null;
    this.anticipationSfx?.stop();
    this.anticipationSfx = null;
    this.curtains.state.setAnimation(0, "shake_end", false);
    this.curtains.state.addAnimation(0, "idle", true, 0);
  }

  // ── wins ──────────────────────────────────────────────────────────────────

  private lift(view: SymbolView): void {
    if (!view.parent || view.parent === this.topLayer) return;
    view.home = { parent: view.parent, x: view.x, y: view.y };
    const global = view.getGlobalPosition();
    this.topLayer.addChild(view);
    view.position.copyFrom(this.topLayer.toLocal(global));
    this.lifted.push(view);
  }

  private dropLifted(): void {
    for (const view of this.lifted) {
      if (view.home) {
        view.home.parent.addChild(view);
        view.position.set(view.home.x, view.home.y);
        view.home = null;
      }
    }
    this.lifted = [];
  }

  private releasePaylines(): void {
    for (const p of this.activePaylines) {
      this.paylineLayer.removeChild(p);
      this.paylinePool.release(p);
    }
    this.activePaylines = [];
  }

  /** Highlight one win (symbols lifted + matched, payline drawn); resolves after the match animation. */
  private highlight(win: Win, quick: boolean): Promise<void> {
    const views = win.coordinates.map((c) => this.symbolFor(c)).filter((v): v is SymbolView => !!v);
    for (const v of views) this.lift(v);
    if (win.payline !== undefined) {
      const line = this.paylinePool.acquire();
      this.paylineLayer.addChild(line);
      line.show(win.payline);
      this.activePaylines.push(line);
    }
    return Promise.all(views.map((v) => v.playMatch(quick))).then(() => undefined);
  }

  /** All line wins at once over the dark layer, then back to normal. */
  async showWins(wins: Win[]): Promise<void> {
    if (!wins.length) return;
    audio.play(SFX.paylineShow);
    this.winLayer.visible = true;
    await Promise.all(wins.map((w) => this.highlight(w, this.quick)));
    this.dropLifted();
    this.releasePaylines();
    this.winLayer.visible = false;
  }

  /** Base game after a win: cycle the paylines one at a time until the next spin. */
  startWinLoop(wins: Win[]): void {
    this.stopWinLoop();
    if (!wins.length) return;
    const loop = { wins, index: 0, running: true, timer: null as gsap.core.Tween | null };
    this.winLoop = loop;
    const step = async (): Promise<void> => {
      if (!loop.running) return;
      this.dropLifted();
      this.releasePaylines();
      this.winLayer.visible = true;
      await this.highlight(loop.wins[loop.index], false);
      if (!loop.running) return;
      loop.index = (loop.index + 1) % loop.wins.length;
      loop.timer = gsap.delayedCall(WIN_LOOP_GAP_S, () => void step());
    };
    void step();
  }

  stopWinLoop(): void {
    const loop = this.winLoop;
    if (!loop) return;
    loop.running = false;
    loop.timer?.kill();
    this.winLoop = null;
    this.dropLifted();
    this.releasePaylines();
    this.winLayer.visible = false;
  }

  /** Base-game scatter trigger: the bonus symbols celebrate. */
  async showScatterHit(scatters: Win): Promise<void> {
    if (!scatters.coordinates.length) return;
    audio.play(SFX.wildBonus);
    this.winLayer.visible = true;
    await this.highlight(scatters, this.quick);
    this.dropLifted();
    this.winLayer.visible = false;
  }

  /**
   * Free spins: each landed scatter flies into the ladder, then the ladder is
   * reconciled to the server's `scattersCollected` (the truth, always).
   */
  async collectScatters(scatters: Win | undefined, scattersCollected: number): Promise<void> {
    for (const c of scatters?.coordinates ?? []) {
      if (this.multiplierPanel.isFull) break;
      const view = this.symbolFor(c);
      if (!view) continue;
      void view.playMatch(this.quick);
      await this.waitQuick(0.5);
      this.lift(view);
      const projectile = this.projectilePool.acquire();
      projectile.position.copyFrom(this.content.toLocal(view.getGlobalPosition()));
      this.content.addChild(projectile);
      const target = this.content.toLocal(this.multiplierPanel.fireGlobalPosition);
      await projectile.fly(target.x, target.y, () => {
        this.content.removeChild(projectile);
        this.projectilePool.release(projectile);
      });
      this.dropLifted();
      this.multiplierPanel.collectOne();
    }
    const unlocked = this.multiplierPanel.collectTo(scattersCollected);
    if (unlocked.length) audio.play(SFX.upgradeTheMultiplier);
  }

  // ── bonus popups ──────────────────────────────────────────────────────────

  async showBonusIntro(freeSpins: number): Promise<void> {
    this.setBonusFrame(true);
    audio.play(SFX.freeSpinPopup);
    await this.bonusIntro.show(freeSpins);
  }

  async hideBonusIntro(): Promise<void> {
    await this.bonusIntro.hide();
  }

  /** Reels fall away, the ladder dims and the total-win screen plays. */
  async showBonusWin(total: number): Promise<void> {
    this.clearWilds(1);
    this.bonusCounter.visible = false;
    this.reels.forEach((reel, i) => gsap.to(reel, { y: 1000, ease: "back.in(1)", duration: 1, delay: i * 0.1 }));
    gsap.to(this.darkLayer, { alpha: 0, duration: 1 });
    await this.bonusWin.show(total);
  }

  /** Back to the base game look: ladder off, main frame, reels drop back in. */
  async hideBonusWin(): Promise<void> {
    this.multiplierPanel.turnOff();
    await this.bonusWin.hide();
    this.multiplierPanel.endBonus();
    this.setBonusFrame(false);
    gsap.to(this.darkLayer, { alpha: 0.5, duration: 1 });
    await Promise.all(
      this.reels.map(
        (reel, i) =>
          new Promise<void>((resolve) => {
            reel.y = -1000;
            reel.showAllRows();
            gsap.to(reel, { y: 0, ease: "back.out(1)", duration: 1, delay: i * 0.1, onComplete: resolve });
          }),
      ),
    );
  }

  /** Emergency teardown of every popup (a state exited mid-presentation). */
  hidePopupsNow(): void {
    this.bonusIntro.hideNow();
    this.bonusWin.hideNow();
    this.retrigger.hideNow();
  }
}
