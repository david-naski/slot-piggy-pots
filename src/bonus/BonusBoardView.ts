/**
 * BonusBoardView — the 5x4 hold & spin board shared by the three bonuses,
 * with every awaitable presentation hook StateBonusSpin sequences.
 *
 * It shows what it is told and decides nothing. Amount texts arrive already
 * formatted; after each respin the state calls `reconcile()` with the server's
 * cells so the board can never drift from the truth.
 *
 * Coordinates: origin = centre of the grid, in panel-art pixels; the same
 * window and cells as the base panel, dressed with the artist's bonus panel.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { STAGE } from "../resources/stageArt";
import { audio, type SoundHandle } from "../resources/AudioManager";
import { BONUS_LAND, BONUS_UPGRADE, SFX, playSingle } from "../resources/sounds";
import { BONUS_TYPES, COIN_SYMBOL, REELS, ROWS, type BonusType } from "../features/game";
import { COLLECT_BLUE, COLLECT_GREEN, MULT_COIN, SYMBOL_H, SYMBOL_W, SymbolPool, type SymbolView } from "../panel/SymbolView";
import type { Coordinate } from "../server/types";
import type { Layout } from "../util/Layout";
import type FxLayer from "../views/FxLayer";
import { fitText, pulse, stageGroup, stageSprite, stageText, stageWindowBg, STAGE_UNIT } from "../views/stageSprite";
import CellRoller from "./CellRoller";
import CollectLevelView from "./CollectLevelView";

const CELL_W = SYMBOL_W;
const CELL_H = SYMBOL_H;
const GRID_W = CELL_W * REELS;
const GRID_H = CELL_H * ROWS;
/** Portrait: the respin badge stands right of the title arch, this size and this far (export px) from the window's top right corner. */
const PORTRAIT_BADGE = { scale: 0.75, dx: -60, dy: -170 };
/** Coins on the bonus board are drawn this much larger than on the reels. */
const COIN_SCALE = 1.14;
const FACE_SCALE = COIN_SCALE;

/**
 * Respin pacing, in seconds from the moment the cells start turning: the
 * first cell stops at FIRST, the last at LAST, the others evenly in between —
 * so a respin takes the same ~4 s whether 20 cells are turning or 2.
 */
const FIRST_STOP_S = 0.9;
const LAST_STOP_S = 3.6;
/** Column bonus: how long the last empty cell of a column takes to slow down and stop. */
const ANTICIPATION_S = 1;
/** Size of the comet from a column multiplier to its coin. */
const MULTIPLIER_COMET_SIZE = 0.6;
const GOLD = 0xffc83a;
/** Multy: gap between two coins leaving for the collect symbol (a slam stop sends the rest at once). */
const COLLECT_INTERVAL_S = 0.18;
/** A slam stop still lets the cells turn for this long, so the stop is seen. */
const SLAM_MIN_S = 0.25;

/** A vertical soft light column (white, alpha falling off to the sides and the ends). Tint it. */
let beamTex: PIXI.Texture | null = null;
function columnBeamTexture(): PIXI.Texture {
  if (beamTex) return beamTex;
  const w = 64;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const ty = Math.min(1, Math.min(y, h - 1 - y) / (h * 0.12));
    for (let x = 0; x < w; x++) {
      const tx = 1 - Math.abs((x + 0.5) / w - 0.5) * 2;
      const a = Math.pow(Math.max(0, tx), 1.6) * ty;
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 200);
    }
  }
  g.putImageData(img, 0, 0);
  beamTex = PIXI.Texture.from(c);
  return beamTex;
}

/**
 * The thin cell grid on the board's well (behind the coins): gold hairlines between the 5x4
 * cells with a small four-point star at every inner joint, so each coin's cell reads as its own slot.
 */
function buildCellGrid(): PIXI.Container {
  const grid = new PIXI.Container();
  // Reel dividers: a dark groove with a gold line in it, top to bottom, so the 5 reels read as separate.
  const reels = new PIXI.Graphics();
  for (let i = 1; i < REELS; i++) {
    const x = -GRID_W / 2 + CELL_W * i;
    reels.moveTo(x, -GRID_H / 2).lineTo(x, GRID_H / 2);
  }
  reels.stroke({ color: 0x1a0418, width: 5, alpha: 0.75 });
  reels.stroke({ color: 0xffd06a, width: 2, alpha: 0.9 });
  grid.addChild(reels);
  const lines = new PIXI.Graphics();
  for (let j = 1; j < ROWS; j++) {
    const y = -GRID_H / 2 + CELL_H * j;
    lines.moveTo(-GRID_W / 2 + 4, y).lineTo(GRID_W / 2 - 4, y);
  }
  lines.stroke({ color: 0xffc95a, width: 1.5, alpha: 0.45 });
  const stars = new PIXI.Graphics();
  for (let i = 1; i < REELS; i++) {
    for (let j = 1; j < ROWS; j++) {
      const x = -GRID_W / 2 + CELL_W * i;
      const y = -GRID_H / 2 + CELL_H * j;
      const r = 6;
      const k = 1.6;
      stars.poly([x, y - r, x + k, y - k, x + r, y, x + k, y + k, x, y + r, x - k, y + k, x - r, y, x - k, y - k]);
    }
  }
  stars.fill({ color: 0xffe08a, alpha: 0.85 });
  grid.addChild(lines, stars);
  return grid;
}

export interface CoinLabel extends Coordinate {
  text: string;
}

/** The multiplier plates stand this much lower than in the PSD (export px), clear of the bottom-row coins. */
const MULT_DROP = 30;

/** Seconds between two plates of the multiplier wave. */
const MULT_WAVE_S = 0.09;
/** The Collect level strip sits this much (panel units) below the Multy plates' place, centred on the tray. */
const COLLECT_LEVEL_DROP = 10;

/** What sits above each column: nothing (Collect), a collector (Column) or a multiplier (Multy). */
type HeadMode = "none" | "collector" | "multiplier";

/** Fill of a multiplier this respin applies (the others keep the artist's colour). */
const MULT_LIT = 0xfff7c2;
/** A head's text may take this share of its plate / bank width. */
const HEAD_TEXT_FIT = 0.72;
/** The full bank is drawn smaller and lower than the PSD's, clear of the bottom-row coin (export px). */
const FULL_SCALE = 0.85;
const FULL_DROP = 24;

class ColumnHead extends PIXI.Container {
  private readonly plate: PIXI.Sprite;
  private readonly empty = new PIXI.Container();
  private readonly full = new PIXI.Container();
  private readonly text: PIXI.Text;
  private readonly textY: number;
  private readonly amount: PIXI.Text;
  private readonly bankW: number;
  private collector = false;

  constructor() {
    super();
    const art = stageGroup();
    const m = STAGE.multipliers;
    const c = STAGE.collectors;
    this.plate = stageSprite({ id: "plate", frame: m.plate, x: 0, y: 0, scale: 1 });
    this.text = stageText(m.text);
    this.textY = this.text.y;
    for (const l of c.empty) this.empty.addChild(stageSprite(l));
    for (const l of c.full) this.full.addChild(stageSprite(l));
    this.full.y = c.fullY - c.emptyY + FULL_DROP;
    this.amount = stageText(c.amount);
    this.amount.y += c.fullY - c.emptyY + FULL_DROP / 2;
    this.bankW = (this.full.getChildByLabel("bank")?.width ?? 200) * FULL_SCALE;
    for (const id of ["shine", "shine_back", "sparkles"]) {
      const s = this.full.getChildByLabel(id);
      if (s) pulse(s, { alpha: 0.5 }, id === "sparkles" ? 0.5 : 1.3);
    }
    art.addChild(this.plate, this.text, this.empty, this.full, this.amount);
    this.addChild(art);
  }

  /** Collector (Column bonus): the piggy bank on the tray; multiplier: the plate. */
  setCollector(on: boolean): void {
    this.collector = on;
    this.plate.visible = this.text.visible = !on;
    this.amount.visible = on;
    this.y = (on ? STAGE.collectors.emptyY : STAGE.multipliers.y + MULT_DROP) * STAGE_UNIT;
    this.showBank(false);
  }

  private showBank(full: boolean): void {
    gsap.killTweensOf(this.full.scale);
    gsap.killTweensOf(this.full);
    gsap.killTweensOf(this.amount.scale);
    this.full.scale.set(FULL_SCALE);
    this.full.angle = 0;
    this.full.x = 0;
    this.empty.visible = this.collector && !full;
    this.full.visible = this.collector && full;
  }

  private setAmount(text: string): void {
    this.amount.text = text;
    fitText(this.amount, this.bankW);
  }

  /** Column collected: the bank swaps to "full of coins", grows with a shake, then its value pops in. */
  private grow(text: string): void {
    const bank = this.full;
    this.showBank(true);
    this.amount.alpha = 0;
    bank.scale.set(0.75 * FULL_SCALE);
    gsap.timeline()
      .to(bank.scale, { x: 1.3 * FULL_SCALE, y: 1.3 * FULL_SCALE, duration: 0.28, ease: "back.out(2.5)" })
      .to(bank, { angle: 8, duration: 0.05, yoyo: true, repeat: 7, ease: "sine.inOut" }, 0.05)
      .to(bank, { x: 8, duration: 0.04, yoyo: true, repeat: 7, ease: "none" }, 0.05)
      .to(bank.scale, { x: FULL_SCALE, y: FULL_SCALE, duration: 0.35, ease: "elastic.out(1, 0.45)" }, 0.45)
      .set(bank, { angle: 0, x: 0 })
      .add(() => {
        this.setAmount(text);
        const k = this.amount.scale.x;
        this.amount.alpha = 1;
        gsap.fromTo(this.amount.scale, { x: k * 0.2, y: k * 0.2 }, { x: k, y: k, duration: 0.35, ease: "back.out(3)" });
      }, 0.55);
  }

  set(text: string, lit: boolean, pop = false): void {
    if (this.collector) {
      // An empty bank until its column is collected; then (pop) it grows full of coins and shows the amount.
      if (lit && pop) {
        this.grow(text);
        return;
      }
      this.showBank(lit);
      this.amount.alpha = 1;
      this.setAmount(lit ? text : "");
      return;
    }
    this.text.text = text;
    this.text.style.fill = lit ? MULT_LIT : STAGE.multipliers.text.fill;
    fitText(this.text, this.plate.width * HEAD_TEXT_FIT);
    if (pop) {
      gsap.killTweensOf(this.scale);
      gsap.fromTo(this.scale, { x: 1.35, y: 1.35 }, { x: 1, y: 1, duration: 0.35, ease: "back.out(2)" });
      // The number flips in from above.
      gsap.killTweensOf(this.text);
      gsap.fromTo(this.text, { y: this.textY - 26, alpha: 0 }, { y: this.textY, alpha: 1, duration: 0.25, ease: "back.out(2.5)" });
    }
  }
}

/** The artist's top of one bonus panel (arch, title, stone, glows), gently alive while its bonus runs. */
class BonusTop {
  readonly group: PIXI.Container;
  private readonly tweens: gsap.core.Tween[] = [];

  constructor(type: BonusType) {
    const g = (this.group = stageGroup(STAGE.bonus[type]));
    const part = (id: string): PIXI.Container | null => g.getChildByLabel(id);
    const add = (id: string, props: gsap.TweenVars, seconds: number): void => {
      const target = part(id);
      if (target) this.tweens.push(pulse(target, props, seconds).pause());
    };
    const stone = part("stone");
    if (stone) this.tweens.push(pulse(stone, { y: stone.y - 6 }, 1.5).pause());
    add("stone_glow", { alpha: 0.55 }, 1.5);
    add("sparkles", { alpha: 0.25 }, 0.6);
    add("top_shine", { alpha: 0.4 }, 1.1);
    add("title_glow", { alpha: 0.6 }, 1.9);
    g.visible = false;
  }

  show(on: boolean): void {
    this.group.visible = on;
    for (const t of this.tweens) t.paused(!on);
  }
}

export default class BonusBoardView extends PIXI.Container {
  private readonly cellLayer = new PIXI.Container();
  private readonly rollLayer = new PIXI.Container();
  private readonly flyLayer = new PIXI.Container();
  /** Column bonus: a soft light behind each reel column, flaring when that column is collected. */
  private readonly columnGlow = new PIXI.Container();
  private readonly columnGlows: PIXI.Sprite[] = [];
  private readonly pool = new SymbolPool();
  private readonly cells: (SymbolView | null)[][] = Array.from({ length: REELS }, () => new Array<SymbolView | null>(ROWS).fill(null));
  private readonly rollers: CellRoller[][] = [];
  private readonly heads: ColumnHead[] = [];
  private readonly tops: Record<BonusType, BonusTop>;
  private readonly multShadow: PIXI.Container;
  private readonly collectLevel = new CollectLevelView(GRID_W - 40);
  private readonly spinsLabel: PIXI.Text;
  /** Respins badge: right of the frame in landscape, right of the title arch in portrait. */
  private readonly spinsGroup = new PIXI.Container();
  private headMode: HeadMode = "none";
  private type: BonusType = 1;
  /** gsap ticker time when the current roll started. */
  private rollStartedAt = 0;
  private slammed = false;
  private slamWaiters: (() => void)[] = [];
  private multWave: gsap.core.Tween[] = [];
  private spinSfx: SoundHandle | null = null;

  constructor(
    private readonly fx: FxLayer,
    private readonly renderer: PIXI.Renderer,
  ) {
    super();
    this.pool.prewarm(8, [COIN_SYMBOL]);

    this.tops = { 1: new BonusTop(1), 2: new BonusTop(2), 3: new BonusTop(3) };
    const back = stageGroup();
    back.addChild(stageWindowBg());
    const front = stageGroup(STAGE.bonusFront);
    const shine = front.getChildByLabel("shine");
    if (shine) pulse(shine, { alpha: 0.45 }, 1.6);
    this.multShadow = stageGroup([STAGE.multipliers.shadow]);
    this.multShadow.y = MULT_DROP * STAGE_UNIT;

    // One mini reel per cell; only the empty cells turn during a respin.
    for (let reel = 0; reel < REELS; reel++) {
      this.rollers.push([]);
      for (let row = 0; row < ROWS; row++) {
        const roller = new CellRoller(CELL_H, CELL_W, FACE_SCALE, renderer);
        roller.position.set(this.cellX(reel), this.cellY(row));
        this.rollLayer.addChild(roller);
        this.rollers[reel].push(roller);
      }
    }

    const beam = columnBeamTexture();
    for (let reel = 0; reel < REELS; reel++) {
      const g = new PIXI.Sprite(beam);
      g.anchor.set(0.5);
      g.width = CELL_W * 0.98;
      g.height = GRID_H;
      g.position.set(this.cellX(reel), 0);
      g.blendMode = "add";
      g.tint = 0xff5ab4;
      g.alpha = 0.3;
      gsap.to(g, { alpha: 0.55, duration: 1.1 + reel * 0.07, yoyo: true, repeat: -1, ease: "sine.inOut", delay: reel * 0.18 });
      this.columnGlows.push(g);
      this.columnGlow.addChild(g);
    }
    this.columnGlow.visible = false;
    for (let reel = 0; reel < REELS; reel++) {
      const head = new ColumnHead();
      head.x = this.cellX(reel);
      this.heads.push(head);
    }

    const r = STAGE.respins;
    const badge = stageGroup([{ ...r.badge, x: 0, y: 0 }, { ...r.label, x: r.label.x - r.badge.x, y: r.label.y - r.badge.y }]);
    this.spinsLabel = stageText({ ...r.digit, x: r.digit.x - r.badge.x, y: r.digit.y - r.badge.y }, "3");
    badge.addChild(this.spinsLabel);
    this.spinsGroup.addChild(badge);

    for (const t of BONUS_TYPES) this.addChild(this.tops[t].group);
    this.addChild(back, this.rollLayer, this.columnGlow, this.cellLayer, buildCellGrid(), front, this.multShadow, ...this.heads);
    this.collectLevel.y = (STAGE.multipliers.y + MULT_DROP) * STAGE_UNIT + COLLECT_LEVEL_DROP;
    this.collectLevel.visible = false;
    this.addChild(this.collectLevel, this.spinsGroup, this.flyLayer);
    this.visible = false;
  }

  layout(l: Layout): void {
    const r = STAGE.respins.badge;
    if (l.portrait) {
      const p = PORTRAIT_BADGE;
      this.spinsGroup.scale.set(p.scale);
      this.spinsGroup.position.set((STAGE.window.w / 2 + p.dx) * STAGE_UNIT, (-STAGE.window.h / 2 + p.dy) * STAGE_UNIT);
    } else {
      this.spinsGroup.scale.set(1);
      this.spinsGroup.position.set(r.x * STAGE_UNIT, r.y * STAGE_UNIT);
    }
  }

  // ── geometry ──────────────────────────────────────────────────────────────
  private cellX(reel: number): number {
    return (reel - (REELS - 1) / 2) * CELL_W;
  }

  private cellY(row: number): number {
    return (row - (ROWS - 1) / 2) * CELL_H;
  }

  private cellGlobal(c: Coordinate): PIXI.Point {
    return this.toGlobal({ x: this.cellX(c.reel), y: this.cellY(c.row) });
  }

  // ── lifecycle ─────────────────────────────────────────────────────────────

  /** Empty board for a new bonus. */
  open(type: BonusType): void {
    this.type = type;
    CellRoller.chipSymbol = `S${type}`;
    this.killRoll();
    this.clearCells();
    this.headMode = type === 1 ? "collector" : type === 3 ? "multiplier" : "none";
    for (const h of this.heads) {
      h.visible = this.headMode !== "none";
      h.setCollector(this.headMode === "collector");
      h.set(this.headMode === "collector" ? "—" : "x1", false);
    }
    for (const t of BONUS_TYPES) this.tops[t].show(t === type);
    this.multShadow.visible = this.headMode === "multiplier";
    this.collectLevel.visible = type === 2;
    // Column bonus: the columns themselves glow (they are what pays).
    this.columnGlow.visible = this.headMode === "collector";
    this.visible = true;
  }

  close(): void {
    this.killRoll();
    for (const call of this.multWave) call.kill();
    this.multWave = [];
    this.clearCells();
    for (const t of BONUS_TYPES) this.tops[t].show(false);
    this.visible = false;
  }

  private clearCells(): void {
    for (let reel = 0; reel < REELS; reel++) {
      for (let row = 0; row < ROWS; row++) this.removeCoin({ reel, row });
    }
  }

  /** Respins the counter shows (what `setSpinsLeft` last put there). */
  private spinsShown = 0;
  /**
   * While a respin is stopping: the value the counter jumps back to when a coin lands (the respins reset);
   * null = no reset. Set by the flow before `stopRoll`.
   */
  respinReset: number | null = null;

  get spinsLeft(): number {
    return this.spinsShown;
  }

  /** A respin starts: the counter goes down by one straight away. */
  decrementSpins(): void {
    this.setSpinsLeft(Math.max(0, this.spinsShown - 1), true);
  }

  setSpinsLeft(n: number, pulse = false): void {
    pulse &&= n !== this.spinsShown;
    const reset = n > this.spinsShown;
    this.spinsShown = n;
    this.spinsLabel.text = String(n);
    if (pulse) {
      // Only the reset sounds; the count going down is silent.
      if (reset) playSingle(SFX.spinCounter);
      gsap.killTweensOf(this.spinsLabel.scale);
      gsap.fromTo(this.spinsLabel.scale, { x: 1.5, y: 1.5 }, { x: 1, y: 1, duration: 0.3, ease: "back.out(2)" });
    }
  }

  /** The values a spinning cell's passing gold coins show (texts with weights). */
  setRollFaces(faces: { text: string; weight: number }[]): void {
    CellRoller.setCoinFaces(faces, this.renderer);
  }

  /** Collect bonus: the coin level on the tray (see CollectLevelView). */
  setCollectLevel(level: number, removed: string[], from: string, animate: boolean): void {
    this.collectLevel.set(level, removed, from, animate);
  }

  /** The running total is NOT shown in any bonus (the label stays hidden); kept for the flow's call. */
  setTotal(text: string): void {
    void text;
  }

  // ── cells ─────────────────────────────────────────────────────────────────
  private putCoin(c: Coordinate, type: string, text: string): SymbolView {
    this.removeCoin(c);
    const coin = this.pool.acquire(type);
    coin.position.set(this.cellX(c.reel), this.cellY(c.row));
    coin.scale.set(COIN_SCALE);
    coin.setValue(text);
    this.cellLayer.addChild(coin);
    this.cells[c.reel][c.row] = coin;
    this.rollers[c.reel][c.row].reset();
    return coin;
  }

  /** Empty the cell; an empty cell always shows a blank. */
  private removeCoin(c: Coordinate): void {
    const coin = this.cells[c.reel]?.[c.row];
    if (coin) this.pool.release(coin);
    this.cells[c.reel][c.row] = null;
    this.rollers[c.reel][c.row].showBlank();
  }

  private coinsOn(filter: (c: Coordinate) => boolean): { c: Coordinate; view: SymbolView }[] {
    const out: { c: Coordinate; view: SymbolView }[] = [];
    for (let reel = 0; reel < REELS; reel++) {
      for (let row = 0; row < ROWS; row++) {
        const view = this.cells[reel][row];
        if (view && filter({ reel, row })) out.push({ c: { reel, row }, view });
      }
    }
    return out;
  }

  /**
   * Make the board match the server's cells: a null entry empties the cell, a
   * text fills it (keeping a special coin that is already there).
   */
  reconcile(texts: (string | null)[][], collectors?: (string | null)[]): void {
    for (let reel = 0; reel < REELS; reel++) {
      for (let row = 0; row < ROWS; row++) {
        const text = texts[reel]?.[row] ?? null;
        const view = this.cells[reel][row];
        if (text === null) this.removeCoin({ reel, row });
        else if (view) view.setValue(text);
        else this.putCoin({ reel, row }, COIN_SYMBOL, text);
      }
    }
    if (collectors && this.headMode === "collector") {
      collectors.forEach((text, reel) => this.heads[reel]?.set(text ?? "—", text !== null));
    }
  }

  // ── respin roll ───────────────────────────────────────────────────────────

  /** Every empty cell starts turning (coins and dark blanks pass through it). */
  startRoll(): void {
    this.killRoll();
    this.slammed = false;
    this.rollStartedAt = gsap.ticker.time;
    this.spinSfx = audio.play(SFX.reelSpin);
    for (let reel = 0; reel < REELS; reel++) {
      for (let row = 0; row < ROWS; row++) {
        if (!this.cells[reel][row]) this.rollers[reel][row].spin(reel * 0.04);
      }
    }
  }

  /** Slam stop: every cell still turning stops together, now. */
  slam(): void {
    this.slammed = true;
    const waiters = this.slamWaiters;
    this.slamWaiters = [];
    for (const w of waiters) w();
  }

  /** Resolves after `seconds`, or at once when a slam stop comes (or has come) in this respin. */
  private untilSlamOr(seconds: number): Promise<void> {
    if (this.slammed) return Promise.resolve();
    return new Promise((resolve) => {
      const done = (): void => {
        this.slamWaiters = this.slamWaiters.filter((w) => w !== done);
        resolve();
      };
      this.slamWaiters.push(done);
      gsap.delayedCall(seconds, done);
    });
  }

  /** Resolves when the roll has been turning for `seconds`, or at once on a slam. */
  private untilRollTime(seconds: number): Promise<void> {
    const left = this.rollStartedAt + seconds - gsap.ticker.time;
    if (this.slammed || left <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const done = (): void => {
        this.slamWaiters = this.slamWaiters.filter((w) => w !== done);
        resolve();
      };
      this.slamWaiters.push(done);
      gsap.delayedCall(left, done);
    });
  }

  /**
   * Stop the turning cells one after another, row by row (top row left → right, then the next row):
   * a cell in `coins` stops on its coin, every other one on a blank. The
   * stops are spread so the last cell lands LAST_STOP_S after the roll began.
   * `slam()` (or `quick`) stops whatever is still turning together.
   * With `anticipate` (Column bonus), a cell that is the last one still turning
   * in a column whose other three cells hold coins slows down smoothly and
   * takes ANTICIPATION_S to stop; the cells after it carry on at the usual interval.
   * Resolves when every cell has settled and every coin is on the board.
   */
  async stopRoll(coins: CoinLabel[], quick: boolean, anticipate = false): Promise<void> {
    if (quick) this.slammed = true;
    const coinAt = new Map(coins.map((c) => [`${c.reel},${c.row}`, c]));
    const turning: Coordinate[] = [];
    for (let row = 0; row < ROWS; row++) {
      for (let reel = 0; reel < REELS; reel++) {
        if (this.rollers[reel][row].isSpinning) turning.push({ reel, row });
      }
    }

    // A coin for a cell that is not turning (the client joined a bonus mid-way) simply lands.
    const direct = coins.filter((c) => !this.rollers[c.reel][c.row].isSpinning);
    const settled: Promise<void>[] = [this.landCoins(direct, this.slammed)];

    const interval = turning.length > 1 ? (LAST_STOP_S - FIRST_STOP_S) / (turning.length - 1) : 0;
    const settle = (c: Coordinate, done: Promise<void>): Promise<void> =>
      done.then(async () => {
        const coin = coinAt.get(`${c.reel},${c.row}`);
        if (!coin) return; // a blank stays in the cell
        const view = this.putCoin(coin, COIN_SYMBOL, coin.text);
        view.landThenMatch();
        // Column bonus: the coin that fills its column is the one that gets it collected.
        const fills = this.type === 1 && this.cells[coin.reel].every(Boolean);
        playSingle(fills ? SFX.columnCoinLand : this.landSfx(COIN_SYMBOL));
        // Once the coin has landed, the respins are back to full.
        await this.pause(view.landDuration);
        if (this.respinReset !== null && this.spinsShown !== this.respinReset) this.setSpinsLeft(this.respinReset, true);
      });

    // Whether cell `i` of `turning` is the last empty cell of its column: every other
    // cell there holds a coin, or is an earlier cell of this roll that stops on one.
    const completesColumn = (i: number): boolean => {
      const c = turning[i];
      for (let row = 0; row < ROWS; row++) {
        if (row === c.row || this.cells[c.reel][row]) continue;
        const j = turning.findIndex((t) => t.reel === c.reel && t.row === row);
        if (j < 0 || j > i || !coinAt.has(`${c.reel},${row}`)) return false;
      }
      return true;
    };

    let offset = 0; // time the slow stops added to the schedule
    for (let i = 0; i < turning.length; i++) {
      const tease = anticipate && completesColumn(i);
      // The last cell alone waits for LAST_STOP_S; a slam only waits for the minimum.
      const scheduled = turning.length > 1 ? FIRST_STOP_S + i * interval : tease ? FIRST_STOP_S : LAST_STOP_S;
      await this.untilRollTime(scheduled + offset);
      if (tease && !this.slammed) {
        const c = turning[i];
        const isCoin = coinAt.get(`${c.reel},${c.row}`)?.text ?? null;
        const roller = this.rollers[c.reel][c.row];
        const sfx = audio.play(SFX.anticipation);
        const done = roller.stopSlow(isCoin, ANTICIPATION_S);
        const onSlam = (): void => roller.stopNow(isCoin);
        this.slamWaiters.push(onSlam);
        settled.push(settle(c, done));
        await done;
        sfx.stop();
        this.slamWaiters = this.slamWaiters.filter((w) => w !== onSlam);
        offset = gsap.ticker.time - this.rollStartedAt - scheduled;
        continue;
      }
      if (this.slammed) {
        await this.untilSlamMin();
        for (const c of turning.slice(i)) {
          this.rollers[c.reel][c.row].stopNow(coinAt.get(`${c.reel},${c.row}`)?.text ?? null);
          settled.push(settle(c, Promise.resolve()));
        }
        break;
      }
      const c = turning[i];
      settled.push(settle(c, this.rollers[c.reel][c.row].stop(coinAt.get(`${c.reel},${c.row}`)?.text ?? null)));
    }
    await Promise.all(settled);
    this.fadeSpinSfx();
  }

  private fadeSpinSfx(): void {
    this.spinSfx?.fadeTo(0, 0.2);
    this.spinSfx = null;
  }

  private untilSlamMin(): Promise<void> {
    const left = this.rollStartedAt + SLAM_MIN_S - gsap.ticker.time;
    return left > 0 ? this.pause(left) : Promise.resolve();
  }

  /** Immediate teardown of the roll (board closed, state exited, request failed). */
  killRoll(): void {
    this.slam();
    this.fadeSpinSfx();
    for (let reel = 0; reel < REELS; reel++) {
      for (let row = 0; row < ROWS; row++) {
        if (this.cells[reel][row]) this.rollers[reel][row].reset();
        else this.rollers[reel][row].showBlank();
      }
    }
  }

  // ── presentation hooks ────────────────────────────────────────────────────

  /** New coins drop into their cells. */
  async landCoins(coins: CoinLabel[], quick: boolean, type: string = COIN_SYMBOL): Promise<void> {
    if (!coins.length) return;
    await Promise.all(
      coins.map((c, i) => {
        const view = this.putCoin(c, type, c.text);
        const y = view.y;
        view.alpha = 0;
        return new Promise<void>((resolve) => {
          gsap.fromTo(
            view,
            { y: y - 70, alpha: 0 },
            {
              y,
              alpha: 1,
              duration: quick ? 0.1 : 0.2,
              delay: quick ? 0 : i * 0.06,
              ease: "power2.in",
              onComplete: () => {
                view.land();
                playSingle(this.landSfx(type));
                resolve();
              },
            },
          );
        });
      }),
    );
  }

  /** A plain coin lands with the bonus's coin sound; the specials with their own. */
  private landSfx(type: string): string {
    if (type === MULT_COIN) return SFX.multiplierLand;
    if (type === COLLECT_BLUE) return BONUS_LAND[2];
    if (type === COLLECT_GREEN) return BONUS_LAND[3];
    return SFX.bonusCoinLand;
  }

  /** Change the text on coins already on the board (a multiplier hit them). */
  retext(coins: CoinLabel[]): void {
    for (const c of coins) {
      const view = this.cells[c.reel]?.[c.row];
      if (!view) continue;
      view.setValue(c.text);
      view.pulseValue();
    }
  }

  /** Multy: this respin's multiplier under each column; the plates change one by one in a wave, left to right. */
  setColumnMultipliers(labels: string[], lit: boolean[]): void {
    if (this.headMode !== "multiplier") return;
    for (const call of this.multWave) call.kill();
    this.multWave = labels.map((text, reel) => gsap.delayedCall(reel * MULT_WAVE_S, () => this.heads[reel]?.set(text, lit[reel] ?? false, true)));
    if (lit.some(Boolean)) audio.play(SFX.multyUpdate);
  }

  /**
   * Multy: a golden comet runs from each coin's column multiplier down to the
   * coin, which then shows its multiplied value (`coins[i].text`).
   */
  async applyColumnMultipliers(coins: CoinLabel[], quick: boolean): Promise<void> {
    if (!coins.length) return;
    audio.play(SFX.multyShoot);
    await Promise.all(
      coins.map((c) => this.fx.comet(this.heads[c.reel].getGlobalPosition(), this.cellGlobal(c), GOLD, quick, MULTIPLIER_COMET_SIZE)),
    );
    audio.play(SFX.multyUpdate);
    this.retext(coins);
  }

  /** Column: the multiplier symbol lands, boosts every coin on its column (`boosted`), then leaves. */
  async playMultiplierSymbol(at: CoinLabel, boosted: CoinLabel[], quick: boolean): Promise<void> {
    await this.landCoins([at], quick, MULT_COIN);
    playSingle(BONUS_LAND[1]);
    const symbol = this.cells[at.reel][at.row];
    await symbol?.playMatch(quick);
    // A golden comet carries the multiplier from the symbol to every coin on its column.
    const from = this.cellGlobal(at);
    audio.play(SFX.multiplierTrigger);
    await Promise.all(boosted.map((c) => this.fx.comet(from, this.cellGlobal(c), GOLD, quick, MULTIPLIER_COMET_SIZE)));
    audio.play(SFX.multyUpdate);
    this.retext(boosted);
    await this.pause(quick ? 0.1 : 0.35);
    this.removeCoin(at);
  }

  /** Column: the four coins of a full column fly into its collector, which shows `text`. */
  async collectColumn(reel: number, text: string, quick: boolean): Promise<void> {
    const head = this.heads[reel];
    const coins = this.coinsOn((c) => c.reel === reel);
    audio.play(SFX.columnCoinCollect);
    await Promise.all(coins.map(({ c, view }, i) => this.flyOut(c, view, { x: head.x, y: head.y }, quick, i)));
    head.set(text, true, true);
    audio.play(BONUS_UPGRADE[1]);
    const glow = this.columnGlows[reel];
    if (glow) gsap.fromTo(glow.scale, { x: glow.scale.x * 1.25 }, { x: glow.scale.x, duration: 0.6, ease: "power2.out" });
  }

  /**
   * Collect bonus: the Collect coin lands at `at`, every other coin flies into
   * it and frees its cell; the Collect coin stays showing `at.text`.
   */
  async collectAll(at: CoinLabel, type: string, quick: boolean): Promise<void> {
    await this.landCoins([{ ...at, text: "" }], quick, type);
    const target = { x: this.cellX(at.reel), y: this.cellY(at.row) };
    const others = this.coinsOn((c) => c.reel !== at.reel || c.row !== at.row);
    audio.play(SFX.coinCollect);
    await Promise.all(others.map(({ c, view }, i) => this.flyOut(c, view, target, quick, i)));
    const coin = this.cells[at.reel][at.row];
    audio.play(SFX.multyUpdate);
    coin?.setValue(at.text);
    coin?.pulseValue();
    await coin?.playMatch(quick);
  }

  /** Multy: the Collect symbol lands at `at`, a comet arrives from every coin, and it shows the sum. The coins stay. */
  async addCollectSymbol(at: CoinLabel, type: string, tint: number, quick: boolean): Promise<void> {
    await this.landCoins([{ ...at, text: "" }], quick, type);
    const to = this.cellGlobal(at);
    const others = this.coinsOn((c) => c.reel !== at.reel || c.row !== at.row);
    audio.play(SFX.coinCollect);
    // One by one (COLLECT_INTERVAL_S apart, the collect symbol bumping at each arrival); a slam stop sends
    // every coin still waiting at once, at quick speed.
    const bank = this.cells[at.reel][at.row];
    const flights: Promise<void>[] = [];
    for (const { c } of others) {
      const fast = quick || this.slammed;
      flights.push(
        this.fx.comet(this.cellGlobal(c), to, tint, fast).then(() => {
          bank?.land();
          playSingle(SFX.countUpTick);
        }),
      );
      if (!fast) await this.untilSlamOr(COLLECT_INTERVAL_S);
    }
    await Promise.all(flights);
    const coin = this.cells[at.reel][at.row];
    audio.play(SFX.multyUpdate);
    coin?.setValue(at.text);
    coin?.pulseValue();
    await coin?.playMatch(quick);
  }

  /** A coin leaves its cell and shrinks into `target` (board space). */
  private flyOut(c: Coordinate, view: SymbolView, target: PIXI.PointData, quick: boolean, index: number): Promise<void> {
    this.cells[c.reel][c.row] = null;
    this.rollers[c.reel][c.row].showBlank();
    this.flyLayer.addChild(view);
    return new Promise((resolve) => {
      gsap.to(view, {
        x: target.x,
        y: target.y,
        duration: quick ? 0.15 : 0.4,
        delay: quick ? 0 : index * 0.05,
        ease: "power2.in",
        onComplete: () => {
          this.pool.release(view);
          resolve();
        },
      });
      gsap.to(view.scale, { x: 0.4, y: 0.4, duration: quick ? 0.15 : 0.4, delay: quick ? 0 : index * 0.05, ease: "power2.in" });
    });
  }

  private pause(seconds: number): Promise<void> {
    return new Promise((resolve) => {
      gsap.delayedCall(seconds, resolve);
    });
  }
}
