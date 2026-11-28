/**
 * PotsView — the three pots (chests) in a row above the first row of the
 * reels, one per bonus: blue wolf (Collect) · red raven (Column, in the middle)
 * · green bull (Multy).
 *
 * A pot counts the scatters that fly into it and grows a level at 5, 10, 20
 * and 30 of them (`POT_LEVEL_THRESHOLDS`); the count starts over once its
 * bonus has been played. That growth is DECORATION ONLY: the engine decides
 * the trigger with a per-scatter chance and keeps no pot state, so the level
 * here is never read by the flow.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, type SpineKey } from "../assets/assets";
import { BONUS_TYPES, POT_ORDER, potLevelFor, type BonusType } from "../features/game";
import type { Layout } from "../util/Layout";

/** Gap between the bottom of the pots and the top of the first reel row, in stage units. */
const GAP_ABOVE_REELS = 40;
/** A pot at scale 1: how far the bottom of the chest sits below the view's origin, and its width. */
const POT_BOTTOM = 98;
const POT_W = 370;

const RIG: Record<BonusType, SpineKey> = { 1: "potRed", 2: "potBlue", 3: "potGreen" };

class PotView extends PIXI.Container {
  private readonly spine: Spine;
  private level = 1;
  /** Scatters swallowed since the pot was last emptied. */
  private scatters = 0;

  constructor(type: BonusType) {
    super();
    this.spine = createSpine(RIG[type]);
    // The rig's art sits ~100 units above its origin; centre it on the view.
    this.spine.y = 100;
    this.addChild(this.spine);
    this.empty();
  }

  /** Back to an empty level-1 pot. */
  empty(): void {
    this.scatters = 0;
    this.level = 1;
    this.spine.state.setAnimation(0, "idle1", true);
  }

  /** The pot's fill, to put it back later (a replay fills the pots with a past round's scatters). */
  get fill(): number {
    return this.scatters;
  }

  setFill(scatters: number): void {
    this.scatters = scatters;
    this.level = potLevelFor(scatters);
    this.spine.state.setAnimation(0, `idle${this.level}`, true);
  }

  /** A scatter arrived: flash, and grow a level when the count reaches the next threshold. */
  collect(): void {
    this.scatters++;
    const s = this.spine.state;
    s.setAnimation(0, `collect${this.level}`, false);
    if (potLevelFor(this.scatters) > this.level) {
      s.addAnimation(0, `transform${this.level}_${this.level + 1}`, false, 0);
      this.level++;
    }
    s.addAnimation(0, `idle${this.level}`, true, 0);
  }

  /** The bonus triggered: the pot bursts. Resolves when the burst has played. */
  celebrate(quick: boolean): Promise<void> {
    const s = this.spine.state;
    s.setAnimation(0, `match${this.level}`, false);
    s.addAnimation(0, `idle${this.level}`, true, 0);
    return new Promise((resolve) => {
      gsap.delayedCall(quick ? 0.35 : 0.85, resolve);
    });
  }
}

export default class PotsView extends PIXI.Container {
  private readonly pots: Record<BonusType, PotView>;

  constructor() {
    super();
    this.pots = { 1: new PotView(1), 2: new PotView(2), 3: new PotView(3) };
    for (const t of BONUS_TYPES) this.addChild(this.pots[t]);
  }

  /** Where a scatter's trail should land, in global space. */
  targetGlobal(type: BonusType): PIXI.Point {
    return this.pots[type].getGlobalPosition();
  }

  collect(type: BonusType): void {
    this.pots[type].collect();
  }

  celebrate(type: BonusType, quick: boolean): Promise<void> {
    return this.pots[type].celebrate(quick);
  }

  /** Fill of every pot, for restore(). */
  snapshot(): Record<BonusType, number> {
    return { 1: this.pots[1].fill, 2: this.pots[2].fill, 3: this.pots[3].fill };
  }

  restore(fills: Record<BonusType, number>): void {
    for (const t of BONUS_TYPES) this.pots[t].setFill(fills[t]);
  }

  /** Back to an empty pot (after its bonus has been played). */
  reset(type: BonusType): void {
    this.pots[type].empty();
  }

  /** `reelsTopY`: stage y of the top edge of the first reel row. The pots sit in one row just above it. */
  layout(l: Layout, reelsTopY: number): void {
    // Portrait: three pots share the width, so that caps their size.
    const scale = l.portrait ? Math.min(1.125, ((l.halfWidth * 2) / 3 - 8) / POT_W) : 0.86;
    const y = reelsTopY - GAP_ABOVE_REELS - POT_BOTTOM * scale;
    const step = POT_W * scale + (l.portrait ? 8 : 24);
    POT_ORDER.forEach((t, i) => {
      this.pots[t].position.set((i - 1) * step, y);
      this.pots[t].scale.set(scale);
    });
  }
}
