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
import { randomFillerType } from "../features/game";
import { SYMBOL_H, type SymbolPool, type SymbolView } from "./SymbolView";

const START_S = 0.3;
const STEP_S = 0.05;
const STOP_S = 0.45;
const STOP_QUICK_S = 0.2;

export class ReelView extends PIXI.Container {
  readonly index: number;
  private readonly rows: number;
  private readonly pool: SymbolPool;
  private readonly content = new PIXI.Container();
  /** symbols[0] is the feeder above the mask; symbols[1..rows] are the visible rows top→bottom. */
  private symbols: SymbolView[] = [];
  private spinning = false;
  private stepTween: gsap.core.Tween | null = null;
  private landTween: gsap.core.Tween | null = null;
  private pending: { data: string[]; labels: string[]; quick: boolean; resolve: () => void } | null = null;

  constructor(index: number, rows: number, initial: string[], pool: SymbolPool) {
    super();
    this.index = index;
    this.rows = rows;
    this.pool = pool;
    this.addChild(this.content);
    this.setSymbols(initial);
  }

  /** Centre y of visible row `row` (0..rows-1); the feeder is row -1. */
  private yFor(row: number): number {
    return row * SYMBOL_H + SYMBOL_H / 2;
  }

  /** Instantly show `data` (boot / failed-spin recovery); `labels[row]` is the value text of a coin there. */
  setSymbols(data: string[], labels: string[] = []): void {
    this.stepTween?.kill();
    this.landTween?.kill();
    this.landTween = null;
    this.spinning = false;
    this.pending?.resolve();
    this.pending = null;
    for (const s of this.symbols) this.pool.release(s);
    this.content.y = 0;
    this.symbols = [this.addFeeder(false)];
    for (let r = 0; r < this.rows; r++) {
      const s = this.pool.acquire(data[r] ?? randomFillerType());
      s.y = this.yFor(r);
      s.setValue(labels[r] ?? "");
      this.content.addChild(s);
      this.symbols.push(s);
    }
  }

  /** The feeder is hidden at rest: its art overhangs the cell and would show above the top row. */
  private addFeeder(visible: boolean): SymbolView {
    const feeder = this.pool.acquire(randomFillerType());
    feeder.y = this.yFor(-1);
    feeder.visible = visible;
    this.content.addChild(feeder);
    return feeder;
  }

  symbolAt(row: number): SymbolView | undefined {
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
    this.step(START_S, "back.in(1)", startDelay);
  }

  private step(duration: number, ease: string, delay = 0): void {
    this.stepTween = gsap.to(this.content, {
      y: SYMBOL_H,
      duration,
      ease,
      delay,
      onStart: () => {
        this.symbols[0].visible = true;
      },
      onComplete: () => this.onStep(),
    });
  }

  private onStep(): void {
    this.content.y = 0;
    for (const s of this.symbols) s.y += SYMBOL_H;
    const bottom = this.symbols.pop();
    if (bottom) this.pool.release(bottom);
    this.symbols.unshift(this.addFeeder(true));

    if (this.pending) {
      this.land();
      return;
    }
    this.step(STEP_S, "none");
  }

  /**
   * Land `data` (top→bottom); `labels[row]` is the value text of a coin there,
   * so a coin already shows its value as it slides in. Resolves when the column has settled.
   */
  stop(data: string[], quick: boolean, labels: string[] = []): Promise<void> {
    return new Promise((resolve) => {
      if (!this.spinning) {
        this.setSymbols(data, labels);
        resolve();
        return;
      }
      this.pending = { data, labels, quick, resolve };
    });
  }

  /** Shorten whatever is in flight: the pending landing becomes quick, a running landing speeds up. */
  quickStop(): void {
    if (this.pending) this.pending.quick = true;
    this.stepTween?.timeScale(3);
    this.landTween?.timeScale(3);
  }

  private land(): void {
    const p = this.pending!;
    this.pending = null;
    this.spinning = false;

    const finals: SymbolView[] = [];
    for (let r = 0; r < this.rows; r++) {
      const s = this.pool.acquire(p.data[r] ?? randomFillerType());
      s.setValue(p.labels[r] ?? "");
      s.y = this.yFor(r - this.rows - 1); // stacked above the feeder
      this.content.addChild(s);
      finals.push(s);
    }
    const old = this.symbols;
    const travel = (this.rows + 1) * SYMBOL_H;

    this.landTween = gsap.to(this.content, {
      y: travel,
      duration: p.quick ? STOP_QUICK_S : STOP_S,
      ease: "power2.out",
      onComplete: () => {
        this.landTween = null;
        this.content.y = 0;
        for (const s of old) this.pool.release(s);
        finals.forEach((s, r) => {
          s.y = this.yFor(r);
          s.land();
        });
        this.symbols = [this.addFeeder(false), ...finals];
        p.resolve();
      },
    });
  }
}
