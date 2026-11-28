/**
 * PaylineView — one payline, drawn.
 *
 * The game has 40 lines, so they are drawn from the engine's own payline
 * table: `setPaylines()` is fed from /init, and `show(index)` traces that
 * line across the reels (in reel-layer space: origin = top centre of the window).
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { Pool } from "../util/Pool";
import { REELS } from "../features/game";
import { SYMBOL_H, SYMBOL_W } from "./SymbolView";

/** Engine payline table: one row index per reel. Injected at boot from /init. */
let PAYLINES: number[][] = [];
export function setPaylines(lines: number[][]): void {
  PAYLINES = lines ?? [];
}

export class PaylineView extends PIXI.Container {
  private readonly line = new PIXI.Graphics();

  constructor() {
    super();
    this.addChild(this.line);
    this.visible = false;
  }

  /** `index` is the engine's 0-based payline index. */
  show(index: number): void {
    const rows = PAYLINES[index];
    if (!rows?.length) return;
    const x = (reel: number): number => reel * SYMBOL_W - (REELS * SYMBOL_W) / 2 + SYMBOL_W / 2;
    const y = (row: number): number => row * SYMBOL_H + SYMBOL_H / 2;

    this.line.clear();
    rows.forEach((row, reel) => {
      if (reel === 0) this.line.moveTo(x(reel), y(row));
      else this.line.lineTo(x(reel), y(row));
    });
    this.line.stroke({ color: 0x5a2500, width: 8, alpha: 0.9, join: "round", cap: "round" });
    rows.forEach((row, reel) => {
      if (reel === 0) this.line.moveTo(x(reel), y(row));
      else this.line.lineTo(x(reel), y(row));
    });
    this.line.stroke({ color: 0xffd34d, width: 4, alpha: 1, join: "round", cap: "round" });

    this.visible = true;
    this.alpha = 0;
    gsap.killTweensOf(this);
    gsap.timeline()
      .to(this, { alpha: 1, duration: 0.14 })
      .to(this, { alpha: 0, duration: 0.3, delay: 0.5 })
      .then(() => { this.visible = false; });
  }

  hide(): void {
    gsap.killTweensOf(this);
    this.visible = false;
    this.line.clear();
  }
}

export function createPaylinePool(size: number): Pool<PaylineView> {
  return new Pool<PaylineView>(() => new PaylineView(), (v) => v.hide(), size);
}
