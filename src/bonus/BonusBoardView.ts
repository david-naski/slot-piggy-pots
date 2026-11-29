/**
 * BonusBoardView — the 5x4 hold & spin board shared by the three bonuses,
 * with every awaitable presentation hook StateBonusSpin sequences.
 *
 * It shows what it is told and decides nothing. Amount texts arrive already
 * formatted; after each respin the state calls `reconcile()` with the server's
 * cells so the board can never drift from the truth.
 *
 * Coordinates: origin = centre of the grid, in panel-art pixels
 * (one cell = 121x112, the lattice of the `panelBonus1` frame).
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS, tex, texture } from "../assets/assets";
import { audio } from "../audio/AudioManager";
import { SFX } from "../audio/sounds";
import { COIN_SYMBOL, REELS, ROWS, type BonusType } from "../features/game";
import { MULT_COIN, SYMBOL_SCALE, SymbolPool, type SymbolView } from "../panel/SymbolView";
import type { Coordinate } from "../server/types";
import type { Layout } from "../util/Layout";
import type FxLayer from "../views/FxLayer";
import type { TrailColor } from "../views/FxLayer";
import CellRoller from "./CellRoller";

const CELL_W = 121;
const CELL_H = 112;
const GRID_W = CELL_W * REELS;
const GRID_H = CELL_H * ROWS;
/** Where the grid centre sits inside the `panelBonus1` frame (art pixels from its centre). */
const FRONT_OFFSET = { x: 0, y: 49 };
/** The column heads (collectors / multipliers) sit on the frame's base BELOW the grid. */
const HEAD_Y = GRID_H / 2 + 46;
/** The bonus title (COLUMN / COLLECT / MULTY) sits on the frame's top edge; the state line under the heads. */
const TITLE_Y = -GRID_H / 2 - 74;
const INFO_Y = GRID_H / 2 + 98;
/** The gold coin still drawn at the size the coin symbol has in a cell. */
/** Coins on the bonus board are drawn this much larger than on the reels. */
const COIN_SCALE = 1.14;
const FACE_SCALE = (118 / 367) * SYMBOL_SCALE * COIN_SCALE;

/**
 * Respin pacing, in seconds from the moment the cells start turning: the
 * first cell stops at FIRST, the last at LAST, the others evenly in between —
 * so a respin takes the same ~4 s whether 20 cells are turning or 2.
 */
const FIRST_STOP_S = 0.9;
const LAST_STOP_S = 3.6;
/** Column bonus: how long the last empty cell of a column takes to slow down and stop. */
const ANTICIPATION_S = 1;
/** Size of the trail from a column multiplier to its coin. */
const MULTIPLIER_TRAIL_SCALE = 0.3;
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

/** What sits above each column: nothing (Collect), a collector (Column) or a multiplier (Multy). */
type HeadMode = "none" | "collector" | "multiplier";

/** Golden piggy bank under each reel of the Column bonus, in board units (its art is drawn on a 367x348 cell canvas). */
const PIG_SCALE = 0.42;
/** The pig before its column is collected, relative to PIG_SCALE. */
const PIG_SMALL = 0.6;

class ColumnHead extends PIXI.Container {
  private readonly plate: PIXI.Sprite;
  private readonly pig: PIXI.Sprite;
  private readonly text: PIXI.Text;
  private collector = false;

  constructor() {
    super();
    this.plate = new PIXI.Sprite(tex("main", "boardSign"));
    this.plate.anchor.set(0.5);
    this.plate.scale.set(0.64);
    this.pig = new PIXI.Sprite(tex("main", "pigbank-empty"));
    this.pig.anchor.set(0.5);
    this.pig.scale.set(PIG_SCALE);
    this.pig.visible = false;
    this.text = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontSize: 26, fill: 0xffffff, stroke: { color: 0x1c1208, width: 5, join: "round" } },
    });
    this.text.anchor.set(0.5);
    this.addChild(this.plate, this.pig, this.text);
  }

  /** Collector (Column bonus): the golden piggy bank instead of the plate; multiplier: the plate. */
  setCollector(on: boolean): void {
    this.collector = on;
    this.plate.visible = !on;
    this.pig.visible = on;
    this.text.y = on ? 34 : 0;
    gsap.killTweensOf(this.pig.scale);
    gsap.killTweensOf(this.pig);
    this.pig.scale.set(on ? PIG_SCALE * PIG_SMALL : PIG_SCALE);
    this.pig.angle = 0;
  }

  /** Column collected: the pig swaps to "full of coins", grows with a shake, then its value pops in. */
  private grow(text: string): void {
    const pig = this.pig;
    gsap.killTweensOf(pig.scale);
    gsap.killTweensOf(pig);
    this.text.alpha = 0;
    pig.texture = tex("main", "pigbank-full");
    const s = PIG_SCALE;
    gsap.timeline()
      .to(pig.scale, { x: s * 1.35, y: s * 1.35, duration: 0.28, ease: "back.out(2.5)" })
      .to(pig, { angle: 8, duration: 0.05, yoyo: true, repeat: 7, ease: "sine.inOut" }, 0.05)
      .to(pig, { x: 4, duration: 0.04, yoyo: true, repeat: 7, ease: "none" }, 0.05)
      .to(pig.scale, { x: s, y: s, duration: 0.35, ease: "elastic.out(1, 0.45)" }, 0.45)
      .set(pig, { angle: 0, x: 0 })
      .add(() => {
        this.text.text = text;
        this.text.scale.set(Math.min(1, 100 / Math.max(1, this.text.width / this.text.scale.x)));
        const k = this.text.scale.x;
        this.text.alpha = 1;
        gsap.fromTo(this.text.scale, { x: k * 0.2, y: k * 0.2 }, { x: k, y: k, duration: 0.35, ease: "back.out(3)" });
      }, 0.55);
  }

  set(text: string, lit: boolean, pulse = false): void {
    if (this.collector) {
      // A small empty pig until its column is collected; then (pulse) it grows full of coins and shows the amount.
      if (lit && pulse) {
        this.text.style.fill = 0xffffff;
        this.grow(text);
        return;
      }
      this.pig.texture = tex("main", lit ? "pigbank-full" : "pigbank-empty");
      this.pig.scale.set(PIG_SCALE * (lit ? 1 : PIG_SMALL));
      text = lit ? text : "";
      pulse = false;
    }
    this.text.text = text;
    this.text.style.fill = this.collector ? 0xffffff : lit ? 0xffd84a : 0xc9d3dd;
    this.text.scale.set(Math.min(1, 100 / Math.max(1, this.text.width / this.text.scale.x)));
    if (pulse) {
      gsap.killTweensOf(this.scale);
      gsap.fromTo(this.scale, { x: 1.35, y: 1.35 }, { x: 1, y: 1, duration: 0.35, ease: "back.out(2)" });
    }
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
  private readonly title: PIXI.Sprite;
  private readonly info: PIXI.Text;
  private readonly spinsLabel: PIXI.Text;
  private readonly totalLabel: PIXI.Text;
  /** Respins badge and running total: beside the grid in landscape, under it in portrait. */
  private readonly spinsGroup = new PIXI.Container();
  private readonly totalGroup = new PIXI.Container();
  private headMode: HeadMode = "none";
  /** gsap ticker time when the current roll started. */
  private rollStartedAt = 0;
  private slammed = false;
  private slamWaiters: (() => void)[] = [];

  constructor(private readonly fx: FxLayer) {
    super();
    this.pool.prewarm(8, [COIN_SYMBOL]);

    const back = new PIXI.Sprite(texture("panelBack"));
    back.anchor.set(0.5);
    back.width = GRID_W + 20;
    back.height = GRID_H + 20;

    const front = new PIXI.Sprite(tex("main", "panelBonus1"));
    front.anchor.set(0.5);
    front.position.set(FRONT_OFFSET.x, FRONT_OFFSET.y);

    // One mini reel per cell; only the empty cells turn during a respin.
    for (let reel = 0; reel < REELS; reel++) {
      this.rollers.push([]);
      for (let row = 0; row < ROWS; row++) {
        const roller = new CellRoller(CELL_H, CELL_W, FACE_SCALE);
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
      head.position.set(this.cellX(reel), HEAD_Y);
      this.heads.push(head);
    }

    // Only the bonus title above the grid; the state line (tier / hint) goes under the heads.
    this.title = new PIXI.Sprite(tex("main", "bonusRaven"));
    this.title.anchor.set(0.5);
    this.title.scale.set(0.62);
    this.title.position.set(0, TITLE_Y);
    this.info = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontSize: 24, fill: 0xffe9a8, align: "center", stroke: { color: 0x2a1405, width: 4, join: "round" } },
    });
    this.info.anchor.set(0.5);
    this.info.position.set(0, INFO_Y);

    // Respins left (coin badge, left) and the running total (right).
    const badge = new PIXI.Sprite(tex("main", "fsCounter"));
    badge.anchor.set(0.5);
    badge.scale.set(0.62);
    badge.position.set(0, 0);
    const badgeStyle = { fontFamily: FONTS.text, fill: 0xffffff, align: "center" as const, stroke: { color: 0x5a2500, width: 6, join: "round" as const } };
    this.spinsLabel = new PIXI.Text({ text: "3", style: { ...badgeStyle, fontSize: 62 } });
    this.spinsLabel.anchor.set(0.5);
    this.spinsLabel.position.set(0, 0);
    const spinsTitle = new PIXI.Text({ text: "RESPINS", style: { ...badgeStyle, fontSize: 26 } });
    spinsTitle.anchor.set(0.5);
    spinsTitle.position.set(0, 82);
    this.spinsGroup.addChild(badge, this.spinsLabel, spinsTitle);

    const totalTitle = new PIXI.Text({ text: "TOTAL", style: { ...badgeStyle, fontSize: 26 } });
    totalTitle.anchor.set(0.5);
    totalTitle.position.set(0, -22);
    this.totalLabel = new PIXI.Text({ text: "", style: { ...badgeStyle, fontSize: 40, fill: 0xffd84a } });
    this.totalLabel.anchor.set(0.5);
    this.totalLabel.position.set(0, 24);
    this.totalGroup.addChild(totalTitle, this.totalLabel);

    this.addChild(back, this.rollLayer, this.columnGlow, this.cellLayer, buildCellGrid(), front, this.title, this.info, ...this.heads);
    this.totalGroup.visible = false;
    this.addChild(this.spinsGroup, this.totalGroup, this.flyLayer);
    this.visible = false;
  }

  layout(l: Layout): void {
    if (l.portrait) {
      // No room beside the grid: flank the title instead.
      this.spinsGroup.position.set(-358, TITLE_Y - 40);
      this.totalGroup.position.set(358, TITLE_Y - 20);
      this.spinsGroup.scale.set(0.75);
      this.totalGroup.scale.set(0.72);
    } else {
      this.spinsGroup.scale.set(1);
      this.totalGroup.scale.set(1);
      this.spinsGroup.position.set(-GRID_W / 2 - 112, -150);
      this.totalGroup.position.set(GRID_W / 2 + 112, -160);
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
  open(type: BonusType, titleFrame: string): void {
    CellRoller.chipFrame = `chip-${type}`;
    this.killRoll();
    this.clearCells();
    this.headMode = type === 1 ? "collector" : type === 3 ? "multiplier" : "none";
    for (const h of this.heads) {
      h.visible = this.headMode !== "none";
      h.setCollector(this.headMode === "collector");
      h.set(this.headMode === "collector" ? "—" : "x1", false);
    }
    this.title.texture = tex("main", titleFrame);
    this.info.text = "";
    this.totalLabel.text = "";
    // Column bonus: the columns themselves glow (they are what pays).
    this.columnGlow.visible = this.headMode === "collector";
    // The piggy banks fill the frame base in the Column bonus: no state line there.
    this.info.visible = this.headMode !== "collector";
    this.visible = true;
  }

  close(): void {
    this.killRoll();
    this.clearCells();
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
    this.spinsShown = n;
    this.spinsLabel.text = String(n);
    if (pulse) {
      gsap.killTweensOf(this.spinsLabel.scale);
      gsap.fromTo(this.spinsLabel.scale, { x: 1.5, y: 1.5 }, { x: 1, y: 1, duration: 0.3, ease: "back.out(2)" });
    }
  }

  /** The running total is NOT shown in any bonus (the label stays hidden); kept for the flow's call. */
  setTotal(text: string): void {
    this.totalLabel.text = text;
  }

  setInfo(text: string): void {
    this.info.text = text;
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
   * Stop the turning cells one after another (left → right, top → bottom):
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
    for (let reel = 0; reel < REELS; reel++) {
      for (let row = 0; row < ROWS; row++) {
        if (this.rollers[reel][row].isSpinning) turning.push({ reel, row });
      }
    }

    // A coin for a cell that is not turning (the client joined a bonus mid-way) simply lands.
    const direct = coins.filter((c) => !this.rollers[c.reel][c.row].isSpinning);
    const settled: Promise<void>[] = [this.landCoins(direct, this.slammed)];

    const interval = turning.length > 1 ? (LAST_STOP_S - FIRST_STOP_S) / (turning.length - 1) : 0;
    const settle = (c: Coordinate, done: Promise<void>): Promise<void> =>
      done.then(() => {
        const coin = coinAt.get(`${c.reel},${c.row}`);
        if (!coin) return; // a blank stays in the cell
        this.putCoin(coin, COIN_SYMBOL, coin.text).land();
        audio.play(SFX.reelStop);
        // A coin stopped: the respins are back to full.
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
        const isCoin = coinAt.has(`${c.reel},${c.row}`);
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
          this.rollers[c.reel][c.row].stopNow(coinAt.has(`${c.reel},${c.row}`));
          settled.push(settle(c, Promise.resolve()));
        }
        break;
      }
      const c = turning[i];
      settled.push(settle(c, this.rollers[c.reel][c.row].stop(coinAt.has(`${c.reel},${c.row}`))));
    }
    await Promise.all(settled);
  }

  private untilSlamMin(): Promise<void> {
    const left = this.rollStartedAt + SLAM_MIN_S - gsap.ticker.time;
    return left > 0 ? this.pause(left) : Promise.resolve();
  }

  /** Immediate teardown of the roll (board closed, state exited, request failed). */
  killRoll(): void {
    this.slam();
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
    audio.play(SFX.reelStop);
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
                resolve();
              },
            },
          );
        });
      }),
    );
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

  /** Multy: this respin's multiplier above each column. */
  setColumnMultipliers(labels: string[], lit: boolean[]): void {
    if (this.headMode !== "multiplier") return;
    labels.forEach((text, reel) => this.heads[reel]?.set(text, lit[reel] ?? false, lit[reel] ?? false));
    if (lit.some(Boolean)) audio.play(SFX.upgradeTheMultiplier);
  }

  /**
   * Multy: a golden trail runs from each coin's column multiplier down to the
   * coin, which then shows its multiplied value (`coins[i].text`).
   */
  async applyColumnMultipliers(coins: CoinLabel[], quick: boolean): Promise<void> {
    if (!coins.length) return;
    audio.play(SFX.upgradeTheMultiplier);
    await Promise.all(
      coins.map((c) => this.fx.trail(this.heads[c.reel].getGlobalPosition(), this.cellGlobal(c), "gold", quick, MULTIPLIER_TRAIL_SCALE)),
    );
    this.retext(coins);
  }

  /** Column: the multiplier symbol lands, boosts every coin on its column (`boosted`), then leaves. */
  async playMultiplierSymbol(at: CoinLabel, boosted: CoinLabel[], quick: boolean): Promise<void> {
    await this.landCoins([at], quick, MULT_COIN);
    audio.play(SFX.upgradeTheMultiplier);
    const symbol = this.cells[at.reel][at.row];
    await symbol?.playMatch(quick);
    // A golden trail carries the multiplier from the symbol to every coin on its column.
    const from = this.cellGlobal(at);
    await Promise.all(boosted.map((c) => this.fx.trail(from, this.cellGlobal(c), "gold", quick, MULTIPLIER_TRAIL_SCALE)));
    this.retext(boosted);
    await this.pause(quick ? 0.1 : 0.35);
    this.removeCoin(at);
  }

  /** Column: the four coins of a full column fly into its collector, which shows `text`. */
  async collectColumn(reel: number, text: string, quick: boolean): Promise<void> {
    const head = this.heads[reel];
    const coins = this.coinsOn((c) => c.reel === reel);
    audio.play(SFX.collectBonus);
    await Promise.all(coins.map(({ c, view }, i) => this.flyOut(c, view, { x: head.x, y: head.y }, quick, i)));
    head.set(text, true, true);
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
    audio.play(SFX.collectBonus);
    await Promise.all(others.map(({ c, view }, i) => this.flyOut(c, view, target, quick, i)));
    const coin = this.cells[at.reel][at.row];
    coin?.setValue(at.text);
    coin?.pulseValue();
    await coin?.playMatch(quick);
  }

  /** Multy: the Collect symbol lands at `at`, a trail arrives from every coin, and it shows the sum. The coins stay. */
  async addCollectSymbol(at: CoinLabel, type: string, color: TrailColor, quick: boolean): Promise<void> {
    await this.landCoins([{ ...at, text: "" }], quick, type);
    const to = this.cellGlobal(at);
    const others = this.coinsOn((c) => c.reel !== at.reel || c.row !== at.row);
    audio.play(SFX.collectBonus);
    // One by one (COLLECT_INTERVAL_S apart, the collect symbol bumping at each arrival); a slam stop sends
    // every coin still waiting at once, at quick speed.
    const bank = this.cells[at.reel][at.row];
    const flights: Promise<void>[] = [];
    for (const { c } of others) {
      const fast = quick || this.slammed;
      flights.push(this.fx.trail(this.cellGlobal(c), to, color, fast).then(() => bank?.land()));
      if (!fast) await this.untilSlamOr(COLLECT_INTERVAL_S);
    }
    await Promise.all(flights);
    const coin = this.cells[at.reel][at.row];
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
