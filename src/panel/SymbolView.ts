/**
 * SymbolView — one reel cell: a Spine rig per symbol id, plus the roaming-wild
 * multiplier skin / label. Symbols are pooled PER TYPE (`SymbolPool`) so a
 * rig is never rebuilt when a reel cycles symbols.
 *
 * Engine symbol ids → art:
 *   "1" Gannicus (h5)  "2" Gladiator (h4)  "3" flail (h3)  "4" lion (h2)  "5" sword & shield (h1)
 *   "6" A  "7" K  "8" Q  "9" J  (lows rig skins)   "10" wild   "11" bonus (scatter)
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS, type SpineKey } from "../assets/assets";
import { WILD_SYMBOL } from "../features/stages";

export const SYMBOL_W = 210;
export const SYMBOL_H = 245;

interface SymbolArt {
  rig: SpineKey;
  skin?: string;
  scale: number;
  y: number;
}

const ART: Record<string, SymbolArt> = {
  "1": { rig: "h5", scale: 0.19, y: 0 },
  "2": { rig: "h4", scale: 0.19, y: 0 },
  "3": { rig: "h3", scale: 0.19, y: 0 },
  "4": { rig: "h2", scale: 0.19, y: 0 },
  "5": { rig: "h1", scale: 0.19, y: 0 },
  "6": { rig: "lows", skin: "a", scale: 0.18, y: 0 },
  "7": { rig: "lows", skin: "k", scale: 0.18, y: 0 },
  "8": { rig: "lows", skin: "q", scale: 0.18, y: 0 },
  "9": { rig: "lows", skin: "j", scale: 0.18, y: 0 },
  [WILD_SYMBOL]: { rig: "wild", skin: "wild", scale: 0.18, y: 50 },
  "11": { rig: "bonus", scale: 0.18, y: 0 },
};
/** Unknown ids never crash: render a low symbol and log once. */
const FALLBACK_ART: SymbolArt = { rig: "lows", skin: "q", scale: 0.18, y: 0 };
const warned = new Set<string>();

/** Symbol ids reels cycle through while spinning (no wild/scatter teasing). */
export const SPIN_FILLER_TYPES = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
export function randomFillerType(): string {
  return SPIN_FILLER_TYPES[Math.floor(Math.random() * SPIN_FILLER_TYPES.length)];
}

export interface SymbolHome {
  parent: PIXI.Container;
  x: number;
  y: number;
}

export class SymbolView extends PIXI.Container {
  readonly type: string;
  readonly isWild: boolean;
  private spine: Spine;
  private multLabel: PIXI.Text;
  private multiplier = 1;
  /** Where the symbol lives when it is not lifted above the dark layer for a win highlight. */
  home: SymbolHome | null = null;

  constructor(type: string) {
    super();
    this.type = type;
    this.isWild = type === WILD_SYMBOL;
    let art = ART[type];
    if (!art) {
      if (!warned.has(type)) {
        warned.add(type);
        console.error(`SymbolView: unknown symbol id "${type}"`);
      }
      art = FALLBACK_ART;
    }
    this.spine = createSpine(art.rig);
    if (art.skin) this.spine.skeleton.setSkinByName(art.skin);
    this.spine.scale.set(art.scale);
    this.spine.y = art.y;
    this.spine.state.addListener({
      complete: (entry) => {
        if (entry.animation) this.emit(`anim:${entry.animation.name}`);
      },
    });
    this.addChild(this.spine);

    this.multLabel = new PIXI.Text({
      text: "",
      style: {
        fontSize: 70,
        fontFamily: FONTS.text,
        fill: 0xffdd00,
        fontWeight: "bold",
        stroke: { color: 0x000000, width: 5 },
      },
    });
    this.multLabel.anchor.set(0.5);
    this.multLabel.visible = false;
    this.addChild(this.multLabel);

    this.idle();
  }

  private get idleAnimation(): string {
    return this.isWild ? "m_idle_on" : "idle";
  }

  getMultiplier(): number {
    return this.multiplier;
  }

  /**
   * Roaming-wild multiplier. Uses the rig's skin when the art has one
   * (w, x2, x3, x5, x20) and falls back to the plain wild skin + a text label
   * otherwise (the engine's stage-5 ladder pays x10, which has no skin).
   */
  setMultiplier(multiplier: number): void {
    if (!this.isWild) return;
    this.multiplier = multiplier;
    const skinName = multiplier <= 1 ? "w" : `x${multiplier}`;
    const hasSkin = !!this.spine.skeleton.data.findSkin(skinName);
    this.spine.skeleton.setSkinByName(hasSkin ? skinName : "w");
    this.spine.skeleton.setSlotsToSetupPose();
    this.multLabel.visible = !hasSkin && multiplier > 1;
    this.multLabel.text = `x${multiplier}`;
    this.idle();
  }

  /** Loop the idle at a random phase so a row of identical symbols does not move in lockstep. */
  idle(): void {
    const name = this.idleAnimation;
    const anim = this.spine.skeleton.data.findAnimation(name);
    if (!anim) return;
    const entry = this.spine.state.setAnimation(0, name, true);
    entry.timeScale = 0.5;
    this.spine.state.update(Math.random() * anim.duration);
  }

  land(): void {
    this.spine.state.setAnimation(0, "land", false);
    this.spine.state.addAnimation(0, this.idleAnimation, true, 0);
  }

  /** Play the win highlight once; resolves when it completes (capped, shorter when quick). */
  playMatch(quick = false): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      const finish = (): void => {
        if (done) return;
        done = true;
        this.off("anim:match", finish);
        resolve();
      };
      this.once("anim:match", finish);
      this.spine.state.setAnimation(0, "match", false);
      this.spine.state.addAnimation(0, this.idleAnimation, true, 0);
      gsap.delayedCall(quick ? 0.35 : 1.6, finish);
    });
  }

  /** Pool reset: a pristine symbol of this type. */
  resetForPool(): void {
    gsap.killTweensOf(this);
    this.visible = true;
    this.alpha = 1;
    this.scale.set(1);
    this.position.set(0, 0);
    this.angle = 0;
    this.home = null;
    if (this.isWild) {
      this.multiplier = 1;
      this.multLabel.visible = false;
      this.spine.skeleton.setSkinByName("wild");
      this.spine.skeleton.setSlotsToSetupPose();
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
    view.parent?.removeChild(view);
    let list = this.pools.get(view.type);
    if (!list) {
      list = [];
      this.pools.set(view.type, list);
    }
    list.push(view);
  }

  /** Build symbols up front so the first spins never stutter on rig creation. */
  prewarm(perType: number, types: string[] = [...SPIN_FILLER_TYPES, WILD_SYMBOL, "11"]): void {
    for (const type of types) {
      for (let i = 0; i < perType; i++) this.release(new SymbolView(type));
    }
  }
}
