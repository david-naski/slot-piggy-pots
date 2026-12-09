/**
 * CellRoller — one cell of the hold & spin board while it spins: a masked
 * mini reel of coin faces. A real coin is the gold coin still; a BLANK is the
 * same coin tinted almost black, so the strip reads as "coin or nothing".
 *
 * `spin()` turns it; `stop(coin)` brings the result in on the next step and
 * settles; `stopNow(coin)` is the slam stop. A blank that stops STAYS in the
 * cell (`showBlank()` is that resting look, also used for a freed cell); the
 * board swaps a landed gold face for the real coin symbol with its value.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { COIN_SYMBOL } from "../features/game";
import { SymbolView } from "../panel/SymbolView";

/** Seconds for one face to travel one cell. */
const STEP_S = 0.2;
const START_S = 0.32;
const SETTLE_S = 0.38;
/** The last, slowest slide of a slow stop. */
const SLOW_SETTLE_MAX_S = 0.75;
/** ...and never more than this share of the whole slow stop, so a short one still slows in steps. */
const SLOW_SETTLE_SHARE = 0.45;
/** Each step of a slow stop is this much longer than the one before. */
const SLOW_GROWTH = 1.22;
const BLANK_TINT = 0x1d1611;
/** How often a passing face is a gold coin (the rest are blanks). */
const GOLD_CHANCE = 0.28;
/** How often a passing face is the bonus's special casino chip instead (a tease; never a result). */
const CHIP_CHANCE = 0.05;

/** The passing faces' looks: a blank, the gold coin, or the current bonus's chip. */
type Face = "blank" | "gold" | "chip";

export default class CellRoller extends PIXI.Container {
  private readonly strip = new PIXI.Container();
  /** Top → bottom: incoming (above the window), centre, leaving (below). */
  private faces: PIXI.Sprite[] = [];
  private tween: gsap.core.Tween | null = null;
  private spinning = false;
  /** `slow`: step durations still to play before the result slides in (a slow stop). */
  private pending: { coin: boolean; resolve: () => void; slow?: number[]; settle?: number } | null = null;

  constructor(
    private readonly cellH: number,
    cellW: number,
    faceScale: number,
    private readonly renderer: PIXI.Renderer,
  ) {
    super();
    const mask = new PIXI.Graphics().rect(-cellW / 2, -cellH / 2, cellW, cellH).fill(0xffffff);
    this.addChild(mask, this.strip);
    this.strip.mask = mask;
    for (let i = 0; i < 3; i++) {
      const face = new PIXI.Sprite(SymbolView.still(renderer, COIN_SYMBOL));
      face.anchor.set(0.5);
      face.scale.set(faceScale);
      face.y = (i - 1) * cellH;
      this.strip.addChild(face);
      this.faces.push(face);
    }
    this.visible = false;
  }

  get isSpinning(): boolean {
    return this.spinning;
  }

  /** The symbol shown as the 5 % tease (set per bonus by the board). */
  static chipSymbol = "S1";

  private paint(face: PIXI.Sprite, look: Face | boolean): void {
    const kind: Face = look === true ? "gold" : look === false ? "blank" : look;
    face.texture = SymbolView.still(this.renderer, kind === "chip" ? CellRoller.chipSymbol : COIN_SYMBOL);
    face.tint = kind === "blank" ? BLANK_TINT : 0xffffff;
  }

  /** A random passing face. */
  private static randomFace(): Face {
    const r = Math.random();
    return r < CHIP_CHANCE ? "chip" : r < CHIP_CHANCE + GOLD_CHANCE ? "gold" : "blank";
  }

  /** Start turning (after `delay` seconds), from a blank in the window. */
  spin(delay = 0): void {
    this.reset();
    this.visible = true;
    this.spinning = true;
    this.paint(this.faces[1], false);
    this.paint(this.faces[0], CellRoller.randomFace());
    this.step(START_S, "power2.in", delay);
  }

  private step(duration: number, ease: string, delay = 0): void {
    this.tween = gsap.to(this.strip, { y: this.cellH, duration, ease, delay, onComplete: () => this.onStep() });
  }

  private onStep(): void {
    // The face that left the window becomes the next incoming one.
    const leaving = this.faces.pop()!;
    this.faces.unshift(leaving);
    this.faces.forEach((face, i) => {
      face.y = (i - 1) * this.cellH;
    });
    this.strip.y = 0;

    const p = this.pending;
    if (p?.slow?.length) {
      // Slow stop: keep turning, each step longer than the last.
      this.paint(this.faces[0], CellRoller.randomFace());
      this.step(p.slow.shift()!, "none");
      return;
    }
    if (p) {
      // The result is the incoming face: slide it into the window and settle.
      this.pending = null;
      this.paint(this.faces[0], p.coin);
      this.tween = gsap.to(this.strip, {
        y: this.cellH,
        duration: p.settle ?? SETTLE_S,
        ease: "back.out(1.4)",
        onComplete: () => this.finish(p.coin, p.resolve),
      });
      return;
    }
    this.paint(this.faces[0], CellRoller.randomFace());
    this.step(STEP_S, "none");
  }

  /** Stop on a coin or a blank; resolves once the face has settled in the window. */
  stop(coin: boolean): Promise<void> {
    return new Promise((resolve) => {
      if (!this.spinning) {
        resolve();
        return;
      }
      this.pending = { coin, resolve };
    });
  }

  /**
   * Stop on a coin or a blank after smoothly slowing down for about `seconds`
   * (the tease on a cell that could complete its column). Resolves once settled.
   */
  stopSlow(coin: boolean, seconds: number): Promise<void> {
    return new Promise((resolve) => {
      if (!this.spinning) {
        resolve();
        return;
      }
      const settle = Math.min(SLOW_SETTLE_MAX_S, seconds * SLOW_SETTLE_SHARE);
      const budget = Math.max(STEP_S, seconds - settle - STEP_S / 2);
      const slow: number[] = [];
      let total = 0;
      for (let d = STEP_S * SLOW_GROWTH; total + d <= budget; d *= SLOW_GROWTH) {
        slow.push(d);
        total += d;
      }
      const fit = slow.length ? budget / total : 1;
      this.pending = { coin, resolve, settle, slow: slow.map((d) => d * fit) };
    });
  }

  /** Slam stop: the result is in the window at once. */
  stopNow(coin: boolean): void {
    if (!this.spinning) return;
    const resolve = this.pending?.resolve;
    this.pending = null;
    this.tween?.kill();
    this.finish(coin, resolve ?? (() => undefined), true);
  }

  private finish(coin: boolean, resolve: () => void, instant = false): void {
    this.tween = null;
    this.spinning = false;
    if (instant) {
      this.strip.y = 0;
      this.paint(this.faces[1], coin);
    } else {
      // The settled face sits at index 0, one cell down: make it the centre face.
      const leaving = this.faces.pop()!;
      this.faces.unshift(leaving);
      this.faces.forEach((face, i) => {
        face.y = (i - 1) * this.cellH;
      });
      this.strip.y = 0;
    }
    resolve();
  }

  /** The resting look of an empty cell: a blank sitting in the window. */
  showBlank(): void {
    this.reset();
    this.paint(this.faces[1], false);
    this.visible = true;
  }

  /** Stop and hide (the cell holds a real coin, or the board closed). */
  reset(): void {
    this.tween?.kill();
    this.tween = null;
    this.pending?.resolve();
    this.pending = null;
    this.spinning = false;
    this.strip.y = 0;
    this.visible = false;
  }
}
