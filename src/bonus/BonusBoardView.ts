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
const FRONT_OFFSET = { x: 8, y: 51 };
const HEAD_Y = -GRID_H / 2 - 92;
/** The gold coin still drawn at the size the coin symbol has in a cell. */
const FACE_SCALE = (118 / 367) * SYMBOL_SCALE;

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
/** A slam stop still lets the cells turn for this long, so the stop is seen. */
const SLAM_MIN_S = 0.25;

export interface CoinLabel extends Coordinate {
  text: string;
}

/** What sits above each column: nothing (Collect), a collector (Column) or a multiplier (Multy). */
type HeadMode = "none" | "collector" | "multiplier";

class ColumnHead extends PIXI.Container {
  private readonly plate: PIXI.Sprite;
  private readonly text: PIXI.Text;

  constructor() {
    super();
    this.plate = new PIXI.Sprite(tex("main", "boardSign"));
    this.plate.anchor.set(0.5);
    this.plate.scale.set(0.64);
    this.text = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontSize: 26, fill: 0xffffff, stroke: { color: 0x1c1208, width: 5, join: "round" } },
    });
    this.text.anchor.set(0.5);
    this.addChild(this.plate, this.text);
  }

  set(text: string, lit: boolean, pulse = false): void {
    this.text.text = text;
    this.text.style.fill = lit ? 0xffd84a : 0xc9d3dd;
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

    for (let reel = 0; reel < REELS; reel++) {
      const head = new ColumnHead();
      head.position.set(this.cellX(reel), HEAD_Y);
      this.heads.push(head);
    }

    // Bonus title + one line of state (tier / hint) on the hanging board above the grid.
    const board = new PIXI.Sprite(tex("main", "vaultBoard"));
    board.anchor.set(0.5);
    board.scale.set(0.9);
    board.position.set(0, HEAD_Y - 150);
    this.title = new PIXI.Sprite(tex("main", "bonusRaven"));
    this.title.anchor.set(0.5);
    this.title.scale.set(0.42);
    this.title.position.set(0, board.y - 5);
    this.info = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontSize: 24, fill: 0xffe9a8, align: "center", stroke: { color: 0x2a1405, width: 4, join: "round" } },
    });
    this.info.anchor.set(0.5);
    this.info.position.set(0, board.y + 48);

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

    this.addChild(back, this.rollLayer, this.cellLayer, front, board, this.title, this.info, ...this.heads);
    this.addChild(this.spinsGroup, this.totalGroup, this.flyLayer);
    this.visible = false;
  }

  layout(l: Layout): void {
    if (l.portrait) {
      // No room beside the grid: flank the title board instead.
      this.spinsGroup.position.set(-358, HEAD_Y - 165);
      this.totalGroup.position.set(358, HEAD_Y - 150);
      this.spinsGroup.scale.set(0.75);
      this.totalGroup.scale.set(0.72);
    } else {
      this.spinsGroup.scale.set(1);
      this.totalGroup.scale.set(1);
      this.spinsGroup.position.set(-GRID_W / 2 - 150, -150);
      this.totalGroup.position.set(GRID_W / 2 + 150, -160);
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
    this.killRoll();
    this.clearCells();
    this.headMode = type === 1 ? "collector" : type === 3 ? "multiplier" : "none";
    for (const h of this.heads) {
      h.visible = this.headMode !== "none";
      h.set(this.headMode === "collector" ? "—" : "x1", false);
    }
    this.title.texture = tex("main", titleFrame);
    this.info.text = "";
    this.totalLabel.text = "";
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

  setSpinsLeft(n: number, pulse = false): void {
    this.spinsLabel.text = String(n);
    if (pulse) {
      gsap.killTweensOf(this.spinsLabel.scale);
      gsap.fromTo(this.spinsLabel.scale, { x: 1.5, y: 1.5 }, { x: 1, y: 1, duration: 0.3, ease: "back.out(2)" });
    }
  }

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
    await Promise.all(others.map(({ c }) => this.fx.trail(this.cellGlobal(c), to, color, quick)));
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
