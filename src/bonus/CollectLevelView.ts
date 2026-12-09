/**
 * CollectLevelView — the Collect bonus's coin level on the tray under the board:
 * LEVEL n with its pips, the low coins that no longer land (crossed out) and
 * the lowest coin that still does. Texts come from the flow (views never format money).
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS } from "../resources/assets";
import { COIN_SYMBOL } from "../features/game";
import { SymbolView } from "../panel/SymbolView";

const LEVELS = 5;
const COIN_SCALE = 0.64;
const COIN_STEP = 58;
const GAP = 26;
const PIP_R = 6;
const PIP_STEP = 18;
const GOLD = 0xffd84a;
const TEXT_STYLE: Partial<PIXI.TextStyleOptions> = {
  fontFamily: FONTS.text,
  fontSize: 26,
  fill: 0xffe27a,
  letterSpacing: 1,
  stroke: { color: 0x2a1405, width: 6, join: "round" },
};

export default class CollectLevelView extends PIXI.Container {
  private readonly row = new PIXI.Container();
  private level = 0;
  private removedShown = 0;
  private tweens: gsap.core.Tween[] = [];

  constructor(private readonly maxW: number) {
    super();
    this.addChild(this.row);
  }

  /** `removed`: coin texts that no longer land, lowest first; `from`: the lowest coin that still does. */
  set(level: number, removed: string[], from: string, animate: boolean): void {
    const levelUp = animate && level > this.level && this.level > 0;
    const newlyRemoved = levelUp ? removed.length - this.removedShown : 0;
    this.level = level;
    this.removedShown = removed.length;
    for (const t of this.tweens) t.kill();
    this.tweens = [];
    for (const c of this.row.removeChildren()) c.destroy({ children: true });

    let x = 0;
    const label = new PIXI.Text({ text: `LEVEL ${level}`, style: TEXT_STYLE });
    label.anchor.set(0, 0.5);
    label.position.set(x, -10);
    const pips = new PIXI.Container();
    for (let i = 0; i < LEVELS; i++) {
      const pip = new PIXI.Graphics()
        .circle(0, 0, PIP_R)
        .fill(i < level ? GOLD : 0x3a2412)
        .stroke({ color: 0x2a1405, width: 3 });
      pip.x = PIP_R + i * PIP_STEP;
      pips.addChild(pip);
      if (levelUp && i === level - 1) this.tweens.push(gsap.fromTo(pip.scale, { x: 2.4, y: 2.4 }, { x: 1, y: 1, duration: 0.45, ease: "back.out(3)" }));
    }
    pips.position.set(x + (label.width - (LEVELS - 1) * PIP_STEP - 2 * PIP_R) / 2, 20);
    this.row.addChild(label, pips);
    x += label.width + GAP;

    removed.forEach((text, i) => {
      const fresh = i >= removed.length - newlyRemoved;
      const c = this.crossedCoin(text, fresh ? 0.25 + (i - (removed.length - newlyRemoved)) * 0.12 : -1);
      c.x = x + COIN_STEP / 2;
      this.row.addChild(c);
      x += COIN_STEP;
    });
    if (removed.length) x += GAP - (COIN_STEP - 46);

    const fromText = new PIXI.Text({ text: "COINS FROM", style: TEXT_STYLE });
    fromText.anchor.set(0, 0.5);
    fromText.x = x;
    this.row.addChild(fromText);
    x += fromText.width + 10;
    const min = coinView(from);
    min.x = x + COIN_STEP / 2;
    this.row.addChild(min);
    x += COIN_STEP;
    if (levelUp) this.tweens.push(gsap.fromTo(min.scale, { x: COIN_SCALE * 1.6, y: COIN_SCALE * 1.6 }, { x: COIN_SCALE, y: COIN_SCALE, duration: 0.5, ease: "back.out(2.5)", delay: 0.2 }));

    const scale = Math.min(1, this.maxW / x);
    this.row.scale.set(scale);
    this.row.x = (-x * scale) / 2;
  }

  /** A low coin that no longer lands: dimmed under a red cross; `crossDelay` >= 0 draws the cross in (a level up). */
  private crossedCoin(text: string, crossDelay: number): PIXI.Container {
    const c = new PIXI.Container();
    const view = coinView(text);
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

function coinView(text: string): SymbolView {
  const view = new SymbolView(COIN_SYMBOL);
  view.setValue(text);
  view.scale.set(COIN_SCALE);
  return view;
}

