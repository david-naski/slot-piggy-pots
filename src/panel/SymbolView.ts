/**
 * SymbolView — one cell: a Spine rig per symbol id, plus the value label a
 * coin carries. Symbols are pooled PER TYPE (`SymbolPool`) so a rig is never
 * rebuilt when a reel cycles symbols.
 *
 * Engine symbol ids → art:
 *   H1 jarl  H2 berserker  H3 shieldmaiden  H4 hammer  H5 axe
 *   L1 heart  L2 diamond  L3 spade  L4 club   W wild shield
 *   QH coin (carries a value)   C chest (collects the coins)
 *   S1 raven / S2 wolf / S3 bull scatter coins (one per bonus)
 * Bonus-board only (never on the wire as panel ids) — each bonus' special
 * symbol is its animal on the board background (`bonus_*` skins):
 *   MULT raven (Column multiplier) · COLLECT_BLUE wolf (Collect coin) ·
 *   COLLECT_GREEN bull (Multy collect symbol).
 *
 * Placement is calibrated, not hand-tuned: every rig is measured once
 * (`spineFit`) and fitted onto the box its static atlas frame occupies in a
 * cell, so the Spine symbol sits exactly where the artist drew the still.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS, sheet, type SpineKey } from "../assets/assets";
import { COIN_SYMBOL, COLLECT_SYMBOL, WILD_SYMBOL, coinLabelColor } from "../features/game";
import { fitTo, measureSpine, type Box } from "../util/spineFit";

/** One reel cell, in panel-art pixels (the reel window of `panelFront`). */
export const SYMBOL_W = 118;
export const SYMBOL_H = 110;

/** Symbols are drawn this much larger than their calibrated size, about the cell centre. */
export const SYMBOL_SCALE = 1.05;

/** The static symbol frames are drawn on a 367x348 canvas that maps onto one cell. */
const FRAME_CANVAS_W = 367;
const FRAME_TO_CELL = SYMBOL_W / FRAME_CANVAS_W;

/** Colour of an ordinary coin amount (jackpot names have their own). */
const VALUE_FILL = 0xfff6c9;

export const COLLECT_BLUE = "COLLECT_BLUE";
export const COLLECT_GREEN = "COLLECT_GREEN";
export const MULT_COIN = "MULT";

interface SymbolArt {
  rig: SpineKey;
  skin?: string;
  /** Static atlas frame used as the placement target. */
  frame: string;
  /** Win animation when it is not "match". */
  match?: string;
  /** Shows a value label. */
  coin?: boolean;
  /** Place the rig by these slots only (see `measureSpine`). */
  measure?: RegExp;
  /** Fit onto a cell-centred box of this size instead of onto `frame`. */
  box?: { width: number; height: number };
  /** Landing animation when it is not "impact". */
  land?: string;
}

/**
 * The bonus specials are an animal on a board plaque that fills the cell. Their
 * skins carry glows thousands of units away, so they are placed by the plaque alone.
 */
const PLAQUE_BOX = { width: 104, height: 106 };

/**
 * Every skin of the coins rig is the same disc, so they all take the gold
 * coin still as their target (the scatter stills are trimmed tighter and
 * would shrink them).
 */
const COIN_FRAME = "symbols-qh";

const ART: Record<string, SymbolArt> = {
  H1: { rig: "h1", frame: "symbols-H1" },
  H2: { rig: "h2", frame: "symbols-H2" },
  H3: { rig: "h3", frame: "symbols-H3" },
  H4: { rig: "hammer", frame: "symbols-H4" },
  H5: { rig: "axe", frame: "symbols-H5" },
  L1: { rig: "lows", skin: "L1", frame: "symbols-L1" },
  L2: { rig: "lows", skin: "L2", frame: "symbols-L2" },
  L3: { rig: "lows", skin: "L3", frame: "symbols-L3" },
  L4: { rig: "lows", skin: "L4", frame: "symbols-L4" },
  [WILD_SYMBOL]: { rig: "wild", frame: "symbols-wild" },
  [COLLECT_SYMBOL]: { rig: "chest", frame: "symbols-chest", match: "match1" },
  [COIN_SYMBOL]: { rig: "coins", skin: "gold", frame: COIN_FRAME, coin: true },
  // Base-game scatters: the red / blue / green coin skins (raven / wolf / bull).
  S1: { rig: "coins", skin: "red", frame: COIN_FRAME },
  S2: { rig: "coins", skin: "blue", frame: COIN_FRAME },
  S3: { rig: "coins", skin: "green", frame: COIN_FRAME },
  // Bonus-board specials: the animal on the board background.
  [COLLECT_BLUE]: { rig: "coins", skin: "bonus_wolf", frame: COIN_FRAME, coin: true, measure: /^base_22$/, box: PLAQUE_BOX, land: "transitionWolf" },
  [COLLECT_GREEN]: { rig: "coins", skin: "bonus_bull", frame: COIN_FRAME, coin: true, measure: /^bull_22$/, box: PLAQUE_BOX, land: "transitionBull" },
  [MULT_COIN]: { rig: "coins", skin: "bonus_raven", frame: COIN_FRAME, coin: true, measure: /^base_32$/, box: PLAQUE_BOX },
};
/** Unknown ids never crash: render a low symbol and log once. */
const FALLBACK = "L4";
const warned = new Set<string>();

/** Per-type placement, measured once. */
const fits = new Map<string, { scale: number; x: number; y: number }>();

/** Where the static frame sits in a cell (cell-centred coordinates). */
function targetBox(frame: string): Box {
  const data = sheet("main").data.frames[frame];
  const src = data.sourceSize ?? { w: data.frame.w, h: data.frame.h };
  const sss = data.spriteSourceSize ?? { x: 0, y: 0, w: data.frame.w, h: data.frame.h };
  // Frames drawn on a larger canvas than the standard one (coin, chest, wild) are centred on the cell too.
  return {
    x: (sss.x - src.w / 2) * FRAME_TO_CELL,
    y: (sss.y - src.h / 2) * FRAME_TO_CELL,
    width: data.frame.w * FRAME_TO_CELL,
    height: data.frame.h * FRAME_TO_CELL,
  };
}

export interface SymbolHome {
  parent: PIXI.Container;
  x: number;
  y: number;
}

export class SymbolView extends PIXI.Container {
  readonly type: string;
  readonly isCoin: boolean;
  private readonly spine: Spine;
  private readonly matchAnimation: string;
  private readonly landAnimation: string;
  private valueLabel: PIXI.Text | null = null;
  /** Where the symbol lives when it is not lifted above the dim layer for a win highlight. */
  home: SymbolHome | null = null;

  constructor(type: string) {
    super();
    this.type = type;
    let art = ART[type];
    if (!art) {
      if (!warned.has(type)) {
        warned.add(type);
        console.error(`SymbolView: unknown symbol id "${type}"`);
      }
      art = ART[FALLBACK];
    }
    this.isCoin = !!art.coin;
    this.matchAnimation = art.match ?? "match";
    this.landAnimation = art.land ?? "impact";

    this.spine = createSpine(art.rig);
    if (art.skin) {
      this.spine.skeleton.setSkinByName(art.skin);
      this.spine.skeleton.setSlotsToSetupPose();
    }
    this.spine.state.addListener({
      complete: (entry) => {
        if (entry.animation) this.emit(`anim:${entry.animation.name}`);
      },
    });
    this.addChild(this.spine);
    this.idle(false);
    this.place(type, art);

    if (art.coin) {
      this.valueLabel = new PIXI.Text({
        text: "",
        style: {
          fontFamily: FONTS.text,
          fontSize: 34,
          fill: VALUE_FILL,
          align: "center",
          stroke: { color: 0x5a2500, width: 6, join: "round" },
        },
      });
      this.valueLabel.anchor.set(0.5);
      this.valueLabel.visible = false;
      this.addChild(this.valueLabel);
    }
  }

  private place(type: string, art: SymbolArt): void {
    let fit = fits.get(type);
    if (!fit) {
      this.spine.state.apply(this.spine.skeleton);
      const measured = measureSpine(this.spine, art.measure);
      const target = art.box ? { x: -art.box.width / 2, y: -art.box.height / 2, ...art.box } : targetBox(art.frame);
      fit = measured ? fitTo(measured, target) : { scale: 0.05, x: 0, y: 0 };
      fits.set(type, fit);
    }
    this.spine.scale.set(fit.scale * SYMBOL_SCALE);
    this.spine.position.set(fit.x * SYMBOL_SCALE, fit.y * SYMBOL_SCALE);
  }

  // ── coin value ────────────────────────────────────────────────────────────

  /** Text on the coin face ("" hides it). Ignored by symbols that carry no value. */
  setValue(text: string): void {
    const label = this.valueLabel;
    if (!label) return;
    label.text = text;
    label.style.fill = coinLabelColor(text) ?? VALUE_FILL;
    label.visible = text.length > 0;
    // Long amounts shrink to stay on the coin.
    label.scale.set(Math.min(1, (SYMBOL_W * 0.62) / Math.max(1, label.width / label.scale.x)));
  }

  /** A short pop on the label when its value changes. */
  pulseValue(): void {
    const label = this.valueLabel;
    if (!label) return;
    const s = label.scale.x;
    gsap.killTweensOf(label.scale);
    gsap.fromTo(label.scale, { x: s * 1.6, y: s * 1.6 }, { x: s, y: s, duration: 0.3, ease: "back.out(2)" });
  }

  // ── animation ─────────────────────────────────────────────────────────────

  /** Loop the idle; `randomPhase` keeps a row of identical symbols out of lockstep. */
  idle(randomPhase = true): void {
    const anim = this.spine.skeleton.data.findAnimation("idle");
    if (!anim) return;
    this.spine.state.setAnimation(0, "idle", true);
    if (randomPhase) this.spine.state.update(Math.random() * anim.duration);
  }

  /** The impact as a reel (or a bonus coin) lands. */
  land(): void {
    if (!this.spine.skeleton.data.findAnimation(this.landAnimation)) return;
    this.spine.state.setAnimation(0, this.landAnimation, false);
    this.spine.state.addAnimation(0, "idle", true, 0);
  }

  /** Play the win highlight once; resolves when it completes (capped, shorter when quick). */
  playMatch(quick = false): Promise<void> {
    return new Promise((resolve) => {
      const name = this.matchAnimation;
      let done = false;
      const finish = (): void => {
        if (done) return;
        done = true;
        this.off(`anim:${name}`, finish);
        resolve();
      };
      this.once(`anim:${name}`, finish);
      this.spine.state.setAnimation(0, name, false);
      this.spine.state.addAnimation(0, "idle", true, 0);
      gsap.delayedCall(quick ? 0.3 : 1.4, finish);
    });
  }

  /** Pool reset: a pristine symbol of this type. */
  resetForPool(): void {
    gsap.killTweensOf(this);
    gsap.killTweensOf(this.scale);
    this.visible = true;
    this.alpha = 1;
    this.scale.set(1);
    this.position.set(0, 0);
    this.angle = 0;
    this.home = null;
    if (this.valueLabel) {
      gsap.killTweensOf(this.valueLabel.scale);
      this.setValue("");
    }
    this.idle();
  }
}

/** Per-type pool so acquiring a symbol never rebuilds a Spine rig. */
export class SymbolPool {
  private pools = new Map<string, SymbolView[]>();

  acquire(type: string): SymbolView {
    const view = this.pools.get(type)?.pop() ?? new SymbolView(type);
    view.resetForPool();
    return view;
  }

  release(view: SymbolView): void {
    gsap.killTweensOf(view);
    gsap.killTweensOf(view.scale);
    view.parent?.removeChild(view);
    let list = this.pools.get(view.type);
    if (!list) {
      list = [];
      this.pools.set(view.type, list);
    }
    list.push(view);
  }

  /** Build symbols up front so the first spins never stutter on rig creation. */
  prewarm(perType: number, types: readonly string[]): void {
    for (const type of types) {
      for (let i = 0; i < perType; i++) this.release(new SymbolView(type));
    }
  }
}
