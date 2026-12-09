/**
 * CollectLevelView — the Collect bonus's coin level on the tray under the board:
 * one Collect coin per Collect so far (side by side), the low coins that no longer
 * land (crossed out) and the lowest coin that still does, whose value updates on a
 * level up. Texts come from the flow (views never format money).
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS } from "../resources/assets";
import { COIN_SYMBOL } from "../features/game";
import { COLLECT_BLUE, SymbolView } from "../panel/SymbolView";

const COIN_SCALE = 0.64;
const COIN_STEP = 58;
/** Collected Collect coins overlap a little. */
const COLLECTED_STEP = 44;
const GAP = 26;
const TEXT_STYLE: Partial<PIXI.TextStyleOptions> = {
  fontFamily: FONTS.text,
  fontSize: 26,
  fill: 0xffe27a,
  letterSpacing: 1,
  stroke: { color: 0x2a1405, width: 6, join: "round" },
};

export default class CollectLevelView extends PIXI.Container {
  private readonly row = new PIXI.Container();
  /** Collected coins and crossed-out coins, rebuilt on every change. */
  private readonly parts = new PIXI.Container();
  private readonly fromText = new PIXI.Text({ text: "COINS FROM", style: TEXT_STYLE });
  private readonly min = coinView(COIN_SYMBOL, "");
  private level = 0;
  private removedShown = 0;
  private tweens: gsap.core.Tween[] = [];

  constructor(private readonly maxW: number) {
    super();
    this.fromText.anchor.set(0, 0.5);
    this.row.addChild(this.parts, this.fromText, this.min);
    this.addChild(this.row);
  }

  /** `level`: 1 + the Collects so far; `removed`: coin texts that no longer land, lowest first; `from`: the lowest coin that still does. */
  set(level: number, removed: string[], from: string, animate: boolean): void {
    const levelUp = animate && level > this.level && this.level > 0;
    const newlyRemoved = levelUp ? removed.length - this.removedShown : 0;
    const collectedBefore = Math.max(0, this.level - 1);
    this.level = level;
    this.removedShown = removed.length;
    for (const t of this.tweens) t.kill();
    this.tweens = [];
    for (const c of this.parts.removeChildren()) c.destroy({ children: true });

    let x = 0;
    for (let i = 0; i < level - 1; i++) {
      const coin = coinView(COLLECT_BLUE, "");
      coin.x = x + COIN_STEP / 2;
      this.parts.addChild(coin);
      x += COLLECTED_STEP;
      if (levelUp && i >= collectedBefore) {
        this.tweens.push(gsap.fromTo(coin.scale, { x: 0, y: 0 }, { x: COIN_SCALE, y: COIN_SCALE, duration: 0.45, ease: "back.out(2.5)" }));
      }
    }
    if (level > 1) x += COIN_STEP - COLLECTED_STEP + GAP;

    removed.forEach((text, i) => {
      const fresh = i >= removed.length - newlyRemoved;
      const c = this.crossedCoin(text, fresh ? 0.3 + (i - (removed.length - newlyRemoved)) * 0.12 : -1);
      c.x = x + COIN_STEP / 2;
      this.parts.addChild(c);
      x += COIN_STEP;
    });
    if (removed.length) x += GAP - (COIN_STEP - 46);

    this.fromText.x = x;
    x += this.fromText.width + 10;
    this.min.x = x + COIN_STEP / 2;
    x += COIN_STEP;
    this.min.setValue(from);
    if (levelUp) {
      this.tweens.push(gsap.fromTo(this.min.scale, { x: COIN_SCALE * 1.6, y: COIN_SCALE * 1.6 }, { x: COIN_SCALE, y: COIN_SCALE, duration: 0.5, ease: "back.out(2.5)", delay: 0.3 }));
    } else {
      this.min.scale.set(COIN_SCALE);
    }

    const scale = Math.min(1, this.maxW / x);
    this.row.scale.set(scale);
    this.row.x = (-x * scale) / 2;
  }

  /** A low coin that no longer lands: dimmed under a red cross; `crossDelay` >= 0 draws the cross in (a level up). */
  private crossedCoin(text: string, crossDelay: number): PIXI.Container {
    const c = new PIXI.Container();
    const view = coinView(COIN_SYMBOL, text);
    view.alpha = 0.55;
    const cross = new PIXI.Graphics();
    for (const [color, width] of [[0x4a0008, 11], [0xff2b3a, 6]] as const) {
      cross.moveTo(-16, -22).lineTo(16, 10).moveTo(16, -22).lineTo(-16, 10).stroke({ color, width, cap: "round" });
    }
    cross.y = 6;
    c.addChild(view, cross);
    if (crossDelay >= 0) {
      this.tweens.push(
        gsap.fromTo(cross.scale, { x: 2.5, y: 2.5 }, { x: 1, y: 1, duration: 0.35, ease: "back.out(2)", delay: crossDelay }),
        gsap.fromTo(cross, { alpha: 0 }, { alpha: 1, duration: 0.2, delay: crossDelay }),
        gsap.fromTo(view, { alpha: 1 }, { alpha: 0.55, duration: 0.3, delay: crossDelay }),
      );
    }
    return c;
  }
}

function coinView(type: string, text: string): SymbolView {
  const view = new SymbolView(type);
  if (text) view.setValue(text);
  view.scale.set(COIN_SCALE);
  return view;
}

