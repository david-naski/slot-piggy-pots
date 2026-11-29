/**
 * PanelView — the 5x4 reel panel and every base-game presentation hook the
 * flow states await. It owns the reels, coin value labels, win highlighting
 * and the win loop, but it never reads game state and never decides
 * anything: the states sequence these hooks.
 *
 * Coordinates: the view's origin is the CENTRE of the reel window, in
 * panel-art pixels (one cell = 118x110). `reelLayer` and `topLayer` share a
 * space whose origin is the top centre of the window; `topLayer` sits above
 * the dim layer, so a symbol lifted into it reads as highlighted.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS, tex, texture } from "../assets/assets";
import { audio, type SoundHandle } from "../audio/AudioManager";
import { SFX } from "../audio/sounds";
import { ALL_SYMBOLS, REELS, ROWS, randomFillerType } from "../features/game";
import type { Coordinate, Win } from "../server/types";
import type { Pool } from "../util/Pool";
import { SYMBOL_H, SYMBOL_W, SymbolPool, type SymbolView } from "./SymbolView";
import { ReelView } from "./ReelView";
import { createPaylinePool, type PaylineView } from "./PaylineView";

export const PANEL_W = SYMBOL_W * REELS;
export const PANEL_H = SYMBOL_H * ROWS;
/** Where the reel-window centre sits inside the `panelFront` frame (art pixels from its centre). */
const FRONT_OFFSET = { x: 0, y: 48 };
const SPIN_STAGGER_S = 0.04;
const STOP_INTERVAL_S = 0.28;
const WIN_LOOP_GAP_S = 0.8;
/** Pause between the end of the round's win presentation and the first line of the win loop. */
const WIN_LOOP_DELAY_S = 1;

export interface CoinLabel extends Coordinate {
  text: string;
}

export default class PanelView extends PIXI.Container {
  private readonly reelLayer = new PIXI.Container();
  private readonly topLayer = new PIXI.Container();
  private readonly paylineLayer = new PIXI.Container();
  private readonly dimLayer: PIXI.Graphics;

  private readonly reels: ReelView[] = [];
  private readonly pool = new SymbolPool();
  private readonly paylinePool: Pool<PaylineView>;

  private activePaylines: PaylineView[] = [];
  /** "Line N pays X" under the reel window while the win loop shows that line. */
  private readonly lineAmount: PIXI.Text;
  private lifted: SymbolView[] = [];

  private quick = false;
  private quickWaiters: (() => void)[] = [];
  private spinLoopSfx: SoundHandle | null = null;
  private winLoop: { wins: Win[]; index: number; running: boolean; timer: gsap.core.Tween | null } | null = null;

  constructor() {
    super();
    this.pool.prewarm(4, ALL_SYMBOLS);
    this.paylinePool = createPaylinePool(8);

    const back = new PIXI.Sprite(texture("panelBack"));
    back.anchor.set(0.5);
    back.width = PANEL_W + 30;
    back.height = PANEL_H + 30;

    const front = new PIXI.Sprite(tex("main", "panelFront"));
    front.anchor.set(0.5);
    front.position.set(FRONT_OFFSET.x, FRONT_OFFSET.y);

    const windowRect = (): PIXI.Graphics => new PIXI.Graphics().rect(-PANEL_W / 2, 0, PANEL_W, PANEL_H).fill(0xffffff);
    const mask = windowRect();
    this.reelLayer.mask = mask;
    this.reelLayer.addChild(mask);
    this.dimLayer = windowRect();
    this.dimLayer.tint = 0x000000;
    this.dimLayer.alpha = 0.65;
    this.dimLayer.visible = false;
    for (const layer of [this.reelLayer, this.dimLayer, this.topLayer, this.paylineLayer]) layer.position.set(0, -PANEL_H / 2);

    for (let i = 0; i < REELS; i++) {
      const reel = new ReelView(i, ROWS, Array.from({ length: ROWS }, randomFillerType), this.pool);
      reel.x = this.reelX(i);
      this.reelLayer.addChild(reel);
      this.reels.push(reel);
    }

    this.lineAmount = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontSize: 30, fill: 0xffe27a, stroke: { color: 0x2a1405, width: 6, join: "round" } },
    });
    this.lineAmount.anchor.set(0.5);
    // On the stone step below the window: a caption, never on a symbol (it must not read as a coin value).
    this.lineAmount.position.set(0, PANEL_H / 2 + 30);
    this.lineAmount.visible = false;

    this.addChild(back, this.reelLayer, this.dimLayer, front, this.topLayer, this.paylineLayer, this.lineAmount);
  }

  // ── geometry ──────────────────────────────────────────────────────────────
  private reelX(reel: number): number {
    return reel * SYMBOL_W - PANEL_W / 2 + SYMBOL_W / 2;
  }

  symbolAt(c: Coordinate): SymbolView | undefined {
    return this.reels[c.reel]?.symbolAt(c.row);
  }

  /** Global centre of a cell — the launch point for effects that leave the panel. */
  cellGlobal(c: Coordinate): PIXI.Point {
    return this.toGlobal({ x: this.reelX(c.reel), y: (c.row + 0.5) * SYMBOL_H - PANEL_H / 2 });
  }

  /** Seed the reels instantly (boot / failed-spin recovery). */
  setPanel(panel: string[][], labels: CoinLabel[] = []): void {
    const byReel = this.labelsByReel(labels);
    this.reels.forEach((reel, i) => reel.setSymbols(panel[i] ?? [], byReel[i]));
  }

  /** `labels` as one sparse row-indexed array per reel. */
  private labelsByReel(labels: CoinLabel[]): string[][] {
    const out: string[][] = this.reels.map(() => []);
    for (const l of labels) if (out[l.reel]) out[l.reel][l.row] = l.text;
    return out;
  }

  // ── quick stop ────────────────────────────────────────────────────────────
  get isQuick(): boolean {
    return this.quick;
  }

  /** A wait the quick-stop cuts short. */
  waitQuick(seconds: number): Promise<void> {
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

  /**
   * Fast-forward everything in flight for this round: reels and every
   * `waitQuick`. One flag per round, reset by `beginSpin`. Safe to call repeatedly.
   */
  quickStop(): void {
    if (this.quick) return;
    this.quick = true;
    for (const r of this.reels) r.quickStop();
    const waiters = this.quickWaiters;
    this.quickWaiters = [];
    for (const w of waiters) w();
  }

  // ── spin cycle ────────────────────────────────────────────────────────────

  /** Start a round: clear last round's highlights and get every reel turning. */
  beginSpin(): void {
    this.quick = false;
    this.stopWinLoop();
    this.reels.forEach((reel, i) => reel.spin(i * SPIN_STAGGER_S));
    this.spinLoopSfx?.stop();
    this.spinLoopSfx = audio.play(SFX.reelSpinLoop);
  }

  /**
   * Land the server's panel reel by reel (left → right); `labels` are the
   * coin values, which ride their coins as each reel lands. Resolves when the
   * last reel has settled.
   */
  async stopReels(panel: string[][], labels: CoinLabel[] = []): Promise<void> {
    const byReel = this.labelsByReel(labels);
    const landings: Promise<void>[] = [];
    for (let i = 0; i < this.reels.length; i++) {
      if (this.quick) {
        for (let j = i; j < this.reels.length; j++) landings.push(this.reels[j].stop(panel[j] ?? [], true, byReel[j]));
        break;
      }
      landings.push(
        this.reels[i].stop(panel[i] ?? [], false, byReel[i]).then(() => {
          if (!this.quick) audio.play(SFX.reelStop);
        }),
      );
      if (i < this.reels.length - 1) await this.waitQuick(STOP_INTERVAL_S);
    }
    await Promise.all(landings);
    if (this.quick) audio.play(SFX.reelStop);
    this.spinLoopSfx?.stop();
    this.spinLoopSfx = null;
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

  /** Dim the reels and lift `cells` above the dim layer. */
  spotlight(cells: Coordinate[]): SymbolView[] {
    this.dimLayer.visible = true;
    const views = cells.map((c) => this.symbolAt(c)).filter((v): v is SymbolView => !!v);
    for (const v of views) this.lift(v);
    return views;
  }

  clearSpotlight(): void {
    this.dropLifted();
    this.releasePaylines();
    this.dimLayer.visible = false;
    this.lineAmount.visible = false;
  }

  /**
   * Highlight one win (symbols lifted + matched, payline drawn); resolves after
   * the match animation. With `caption`, that text shows under the reel window.
   */
  private highlight(win: Win, quick: boolean, caption?: string): Promise<void> {
    const views = this.spotlight(win.coordinates);
    if (caption) {
      this.lineAmount.text = caption;
      this.lineAmount.visible = true;
    }
    if (win.payline !== undefined) {
      const line = this.paylinePool.acquire();
      this.paylineLayer.addChild(line);
      line.show(win.payline);
      this.activePaylines.push(line);
    }
    return Promise.all(views.map((v) => v.playMatch(quick))).then(() => undefined);
  }

  /** All line wins at once over the dim layer, then back to normal. */
  async showWins(wins: Win[]): Promise<void> {
    if (!wins.length) return;
    audio.play(SFX.paylineShow);
    await Promise.all(wins.map((w) => this.highlight(w, this.quick)));
    this.clearSpotlight();
  }

  /**
   * After a settled win: cycle the paylines one at a time until the next spin,
   * each with its caption under the reels (`captions[i]` belongs to `wins[i]`).
   */
  startWinLoop(wins: Win[], captions: string[] = []): void {
    this.stopWinLoop();
    if (!wins.length) return;
    const loop = { wins, index: 0, running: true, timer: null as gsap.core.Tween | null };
    this.winLoop = loop;
    const step = async (): Promise<void> => {
      if (!loop.running) return;
      this.clearSpotlight();
      await this.highlight(loop.wins[loop.index], false, captions[loop.index]);
      if (!loop.running) return;
      loop.index = (loop.index + 1) % loop.wins.length;
      loop.timer = gsap.delayedCall(WIN_LOOP_GAP_S, () => void step());
    };
    // The first line shows WIN_LOOP_DELAY_S after the round's win presentation ended; the timer lives on
    // the loop, so a new spin (beginSpin → stopWinLoop) cancels a loop that has not started yet.
    loop.timer = gsap.delayedCall(WIN_LOOP_DELAY_S, () => void step());
  }

  stopWinLoop(): void {
    const loop = this.winLoop;
    if (loop) {
      loop.running = false;
      loop.timer?.kill();
      this.winLoop = null;
    }
    this.clearSpotlight();
  }
}
