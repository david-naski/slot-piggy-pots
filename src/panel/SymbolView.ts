/**
 * SymbolView — one cell: the artist's Spine rig for a symbol id, plus the value
 * a coin carries. Symbols are pooled PER TYPE (`SymbolPool`).
 *
 * Bonus-board only ids (never on the wire): MULT (Column multiplier),
 * COLLECT_BLUE (Collect coin), COLLECT_GREEN (Multy collect symbol).
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS, type SpineKey } from "../resources/assets";
import { STAGE } from "../resources/stageArt";
import { COIN_SYMBOL, COLLECT_SYMBOL, JACKPOTS, REELS, ROWS, WILD_SYMBOL, coinLabelColor } from "../features/game";

/** One reel cell, in panel-art pixels; the height follows the artist's reel window. */
export const SYMBOL_W = 118;
export const SYMBOL_H = (SYMBOL_W * REELS * STAGE.window.h) / STAGE.window.w / ROWS;

/** Symbols relative to their rig size, about the cell centre: 1.01 leaves 2-3 px between two high tiles; 3 % smaller on top. */
export const SYMBOL_SCALE = 1.01 * 0.97;

/** Rig units → cell pixels. The rigs share one scale and origin: a high tile is 1024 units wide. */
const RIG_SCALE = 0.1;
/** Coins and scatters are drawn larger than the artist's relative size so a value stays readable. */
const COIN_BOOST = 1.4;
/** The coin's value plate, in rig units below the coin centre. */
const PLATE_Y = 228;
const PLATE_W = 420;
/** A chip's value sits under its gem, in rig units below the centre. */
const CHIP_VALUE_Y = 120;

/** Colour of an ordinary coin amount (jackpot names have their own). */
const VALUE_FILL = 0xfff6c9;
/** Values are drawn at 1 / VALUE_RES their font size, so they stay sharp on a scaled-up coin. */
const VALUE_RES = 2;

export const COLLECT_BLUE = "COLLECT_BLUE";
export const COLLECT_GREEN = "COLLECT_GREEN";
export const MULT_COIN = "MULT";

interface SymbolArt {
  rig: SpineKey;
  scale?: number;
  /** Where the value sits: on the coin rig's plate, or under the gem of a chip. */
  value?: "plate" | "centre";
}

const ART: Record<string, SymbolArt> = {
  H1: { rig: "h1" },
  H2: { rig: "h2" },
  H3: { rig: "h3" },
  H4: { rig: "champagne" },
  H5: { rig: "dice" },
  L1: { rig: "hearts" },
  L2: { rig: "diamonds" },
  L3: { rig: "spades" },
  L4: { rig: "clubs" },
  [WILD_SYMBOL]: { rig: "wild" },
  [COLLECT_SYMBOL]: { rig: "piggyBank" },
  [COIN_SYMBOL]: { rig: "coin", scale: COIN_BOOST, value: "plate" },
  S1: { rig: "scatterRed", scale: COIN_BOOST },
  S2: { rig: "scatterBlue", scale: COIN_BOOST },
  S3: { rig: "scatterGreen", scale: COIN_BOOST },
  [COLLECT_BLUE]: { rig: "scatterBlue", scale: COIN_BOOST, value: "centre" },
  [COLLECT_GREEN]: { rig: "scatterGreen", scale: COIN_BOOST, value: "centre" },
  [MULT_COIN]: { rig: "scatterRed", scale: COIN_BOOST, value: "centre" },
};
/** Unknown ids never crash: render a low symbol and log once. */
const FALLBACK = "L4";
const warned = new Set<string>();

const stills = new Map<string, PIXI.Texture>();
/** The box a still covers, centred on the cell: room for what pokes out of it. */
export const STILL_FRAME = new PIXI.Rectangle(-75, -75, 150, 150);

export interface SymbolHome {
  parent: PIXI.Container;
  x: number;
  y: number;
}

export class SymbolView extends PIXI.Container {
  readonly type: string;
  readonly isCoin: boolean;
  private readonly spine: Spine;
  /** The coin rig switches skin with its value (plain / value plate / jackpot label). */
  private readonly onPlate: boolean;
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
    this.isCoin = !!art.value;
    this.onPlate = art.value === "plate";

    this.spine = createSpine(art.rig);
    const scale = RIG_SCALE * (art.scale ?? 1) * SYMBOL_SCALE;
    this.spine.scale.set(scale);
    this.spine.state.addListener({
      complete: (entry) => {
        if (entry.animation) this.emit(`anim:${entry.animation.name}`);
      },
    });
    this.addChild(this.spine);
    this.rest();
    if (art.value) {
      this.valueLabel = new PIXI.Text({
        text: "",
        style: {
          fontFamily: FONTS.text,
          fontSize: (this.onPlate ? 24 : 34) * VALUE_RES,
          fill: VALUE_FILL,
          align: "center",
          stroke: { color: 0x5a2500, width: (this.onPlate ? 4 : 6) * VALUE_RES, join: "round" },
        },
      });
      this.valueLabel.anchor.set(0.5);
      this.valueLabel.scale.set(1 / VALUE_RES);
      this.valueLabel.y = (this.onPlate ? PLATE_Y : CHIP_VALUE_Y) * scale;
      this.valueLabel.visible = false;
      this.addChild(this.valueLabel);
    }
  }

  // ── coin value ────────────────────────────────────────────────────────────

  /** Text on the coin face ("" hides it). Ignored by symbols that carry no value. */
  setValue(text: string): void {
    const label = this.valueLabel;
    if (!label) return;
    const jackpot = this.onPlate ? JACKPOTS.find((j) => j.name === text) : undefined;
    if (this.onPlate) this.setSkin(jackpot ? jackpot.key : text ? "normal" : "default");
    label.text = text;
    label.style.fill = coinLabelColor(text) ?? VALUE_FILL;
    // A jackpot coin shows the name as art.
    label.visible = text.length > 0 && !jackpot;
    const room = this.onPlate ? PLATE_W * this.spine.scale.x : SYMBOL_W * 0.62;
    label.scale.set(Math.min(1 / VALUE_RES, room / Math.max(1, label.width / label.scale.x)));
  }

  /** Swap the rig's skin; ignored when the rig has no such skin. */
  setSkin(name: string): void {
    if (!this.spine.skeleton.data.findSkin(name) || this.spine.skeleton.skin?.name === name) return;
    this.spine.skeleton.setSkinByName(name);
    this.spine.skeleton.setSlotsToSetupPose();
    this.spine.state.apply(this.spine.skeleton);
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

  /** At rest a symbol is still: only the land and match animations play. */
  rest(): void {
    this.spine.state.clearTracks();
    this.spine.skeleton.setToSetupPose();
  }

  /** The impact as a reel (or a bonus coin) lands. */
  land(): void {
    this.spine.state.setAnimation(0, "land", false);
    this.spine.state.addEmptyAnimation(0, 0.15, 0);
  }

  /** Length of the land animation, seconds. */
  get landDuration(): number {
    return this.spine.skeleton.data.findAnimation("land")?.duration ?? 0;
  }

  /** A bonus coin stops: the impact, then its highlight once. */
  landThenMatch(): void {
    this.spine.state.setAnimation(0, "land", false);
    this.spine.state.addAnimation(0, "match", false, 0);
    this.spine.state.addEmptyAnimation(0, 0.15, 0);
  }

  /** Play the win highlight once; resolves when it completes (capped, shorter when quick). */
  playMatch(quick = false): Promise<void> {
    return new Promise((resolve) => {
      const name = "match";
      let done = false;
      const finish = (): void => {
        if (done) return;
        done = true;
        this.off(`anim:${name}`, finish);
        resolve();
      };
      this.once(`anim:${name}`, finish);
      this.spine.state.setAnimation(0, name, false);
      this.spine.state.addEmptyAnimation(0, 0.15, 0);
      gsap.delayedCall(quick ? 0.3 : 1.4, finish);
    });
  }

  /** The resting look as a texture (cached), for the places that need a plain sprite of a symbol. */
  static still(renderer: PIXI.Renderer, type: string, value = ""): PIXI.Texture {
    const key = value ? `${type}:${value}` : type;
    let texture = stills.get(key);
    if (!texture) {
      const view = new SymbolView(type);
      // a coin with a value (e.g. a jackpot name) shows that face
      if (value) view.setValue(value);
      view.spine.update(0);
      texture = renderer.generateTexture({ target: view, frame: STILL_FRAME, resolution: 2 });
      view.destroy({ children: true });
      stills.set(key, texture);
    }
    return texture;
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
    this.rest();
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
