/**
 * ReelView — one reel column. Holds `rows` visible symbols plus one hidden
 * feeder above the mask. Spinning steps the whole column down one symbol per
 * tween, recycling the symbol that leaves at the bottom. `stop(data)` lands
 * the server's symbols: they are stacked above the feeder and the column
 * slides them into place in one decelerating move.
 *
 * Pure presentation: it never decides anything, PanelView sequences it.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine } from "../assets/assets";
import { SYMBOL_H, SymbolView, randomFillerType, type SymbolPool } from "./SymbolView";

const START_S = 0.3;
const STEP_S = 0.05;
const STEP_ANTICIPATION_S = 0.2;
const STOP_S = 0.45;
const STOP_ANTICIPATION_S = 1.5;
const STOP_QUICK_S = 0.2;

export interface ReelStopOptions {
  quick: boolean;
  anticipation: boolean;
  /** Rows covered by a roaming wild — landed hidden so the wild overlay reads as the cell. */
  hideRows: number[];
}

export class ReelView extends PIXI.Container {
  readonly index: number;
  private readonly rows: number;
  private readonly pool: SymbolPool;
  private readonly content = new PIXI.Container();
  /** symbols[0] is the feeder above the mask; symbols[1..rows] are the visible rows top→bottom. */
  private symbols: SymbolView[] = [];
  private antic: Spine;
  private anticipating = false;
  private spinning = false;
  private stepTween: gsap.core.Tween | null = null;
  private landTween: gsap.core.Tween | null = null;
  private pending: (ReelStopOptions & { data: string[]; resolve: () => void }) | null = null;

  constructor(index: number, rows: number, initial: string[], pool: SymbolPool) {
    super();
    this.index = index;
    this.rows = rows;
    this.pool = pool;
    this.addChild(this.content);
    this.setSymbols(initial);

    this.antic = createSpine("antic");
    this.antic.scale.set(0.34, 0.33);
    this.antic.position.set(0, this.antic.height / 2 - 25);
    this.antic.visible = false;
    this.antic.state.addListener({
      complete: (entry) => {
        if (entry.animation?.name === "hide") this.antic.visible = false;
      },
    });
    this.addChild(this.antic);
  }

  /** Centre y of visible row `row` (0..rows-1); the feeder is row -1. */
  private yFor(row: number): number {
    return row * SYMBOL_H + SYMBOL_H / 2;
  }

  /** Instantly show `data` (boot / outro rebuild). */
  setSymbols(data: string[]): void {
    this.stepTween?.kill();
    this.landTween?.kill();
    this.spinning = false;
    this.pending = null;
    for (const s of this.symbols) this.pool.release(s);
    this.content.y = 0;
    const feeder = this.pool.acquire(randomFillerType());
    feeder.y = this.yFor(-1);
    this.content.addChild(feeder);
    this.symbols = [feeder];
    for (let r = 0; r < this.rows; r++) {
      const s = this.pool.acquire(data[r] ?? randomFillerType());
      s.y = this.yFor(r);
      this.content.addChild(s);
      this.symbols.push(s);
    }
  }

  symbolAt(row: number): SymbolView {
    return this.symbols[row + 1];
  }

  get isSpinning(): boolean {
    return this.spinning;
  }

  /** Start turning after `startDelay` seconds. `spinning` is true immediately, so a stop requested during the delay is honoured. */
  spin(startDelay = 0): void {
    if (this.spinning) return;
    this.spinning = true;
    this.pending = null;
    this.showAllRows();
    this.step(START_S, "back.in(1)", startDelay);
  }

  private step(duration: number, ease: string, delay = 0): void {
    this.stepTween = gsap.to(this.content, { y: SYMBOL_H, duration, ease, delay, onComplete: () => this.onStep() });
  }

  private onStep(): void {
    this.content.y = 0;
    for (const s of this.symbols) s.y += SYMBOL_H;
    const bottom = this.symbols.pop();
    if (bottom) this.pool.release(bottom);
    const feeder = this.pool.acquire(randomFillerType());
    feeder.y = this.yFor(-1);
    this.content.addChild(feeder);
    this.symbols.unshift(feeder);

    if (this.pending) {
      this.land();
      return;
    }
    this.step(this.anticipating ? STEP_ANTICIPATION_S : STEP_S, "none");
  }

  /** Land `data` (top→bottom). Resolves when the column has settled. */
  stop(data: string[], opts: ReelStopOptions): Promise<void> {
    return new Promise((resolve) => {
      if (!this.spinning) {
        this.setSymbols(data);
        for (const r of opts.hideRows) this.symbolAt(r).visible = false;
        resolve();
        return;
      }
      this.pending = { ...opts, data, resolve };
    });
  }

  /** Shorten whatever is in flight: the pending landing becomes quick, a running landing speeds up. */
  quickStop(): void {
    if (this.pending) this.pending.quick = true;
    this.landTween?.timeScale(3);
  }

  private land(): void {
    const p = this.pending!;
    this.pending = null;
    this.spinning = false;

    const finals: SymbolView[] = [];
    for (let r = 0; r < this.rows; r++) {
      const s = this.pool.acquire(p.data[r] ?? randomFillerType());
      s.y = this.yFor(r - this.rows - 1); // stacked above the feeder
      this.content.addChild(s);
      finals.push(s);
    }
    const old = this.symbols;
    const travel = (this.rows + 1) * SYMBOL_H;
    const duration = p.quick ? STOP_QUICK_S : p.anticipation ? STOP_ANTICIPATION_S : STOP_S;

    this.landTween = gsap.to(this.content, {
      y: travel,
      duration,
      ease: "power1.out",
      onComplete: () => {
        this.landTween = null;
        this.content.y = 0;
        for (const s of old) this.pool.release(s);
        finals.forEach((s, r) => {
          s.y = this.yFor(r);
          s.visible = !p.hideRows.includes(r);
          s.land();
        });
        const feeder = this.pool.acquire(randomFillerType());
        feeder.y = this.yFor(-1);
        this.content.addChild(feeder);
        this.symbols = [feeder, ...finals];
        this.stopAnticipation();
        p.resolve();
      },
    });
  }

  startAnticipation(): void {
    if (this.anticipating) return;
    this.anticipating = true;
    this.antic.visible = true;
    this.antic.state.setAnimation(0, "show", false);
    this.antic.state.addAnimation(0, "idle", true, 0);
  }

  private stopAnticipation(): void {
    if (!this.anticipating) return;
    this.anticipating = false;
    this.antic.state.setAnimation(0, "hide", false);
  }

  hideRow(row: number): void {
    const s = this.symbolAt(row);
    if (s) s.visible = false;
  }

  showAllRows(): void {
    for (const s of this.symbols) s.visible = true;
  }
}
