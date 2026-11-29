/**
 * PotsView — the three pig hosts on their podiums, standing on top of the reel
 * frame, one per bonus: blue Elvis pig (Collect) · pink showgirl pig (Column,
 * in the middle) · green boss pig (Multy). Each pot is a pig that grows up in
 * 3 levels (Spine rigs chest_blue / chest_red / chest_green: level 1 the pig in
 * its first stage outfit, level 3 the superstar / diva / kingpin; the character is
 * a weighted mesh whose head sways), with its bonus's casino chips piling up on
 * the counter.
 *
 * A pot counts the scatters that fly into it and grows a level at 10 and 25
 * of them (`POT_LEVEL_THRESHOLDS`); the count starts over once its
 * bonus has been played. That growth is DECORATION ONLY: the engine decides
 * the trigger with a per-scatter chance and keeps no pot state, so the level
 * here is never read by the flow.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { Physics, type Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, type SpineKey } from "../assets/assets";
import { BONUS_TYPES, POT_LEVEL_THRESHOLDS, POT_ORDER, potLevelFor, type BonusType } from "../features/game";
import type { Layout } from "../util/Layout";

/** The podiums stand behind the reel frame, their bottom this far above the top of the first reel row (the frame covers it), in stage units. */
const GAP_ABOVE_REELS = 0;
/** A pig rig at scale 1 (rig units; origin = bottom centre of the podium): the tallest level's height, and the width. */
const POT_H = 1180;
/** Landscape sizes the pigs by their usual height (level 3's tallest headdress may touch the screen top). */
const LANDSCAPE_POT_H = 960;
/** How far the podium bottoms sit below the top of the reel window (hidden behind the frame), stage units. */
const LANDSCAPE_SINK = 48;
const PORTRAIT_SINK = 60;
const POT_W = 600;

/** Levels of a pig (the rigs have idle1..3, transform1_2, transform2_3, match1..3). */
const POT_MAX_LEVEL = POT_LEVEL_THRESHOLDS.length + 1;
/** Length of one `transformN_N+1` animation in the rigs, seconds. */
const TRANSFORM_S = 1;

const RIG: Record<BonusType, SpineKey> = { 1: "potRed", 2: "potBlue", 3: "potGreen" };

class PotView extends PIXI.Container {
  private readonly spine: Spine;
  private level = 1;
  /** Scatters swallowed since the pot was last emptied. */
  private scatters = 0;

  constructor(type: BonusType) {
    super();
    this.spine = createSpine(RIG[type]);
    this.addChild(this.spine);
    this.empty();
  }

  /** Global position of the gold pile on the counter (where scatters fly to). */
  pileGlobal(): PIXI.Point {
    const bone = this.spine.skeleton.findBone("pile");
    if (!bone) return this.getGlobalPosition();
    this.spine.skeleton.updateWorldTransform(Physics.update);
    return this.spine.toGlobal({ x: bone.worldX, y: bone.worldY - 90 });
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

  /**
   * The bonus triggered: the pig steps straight up to its LAST level (one level-up after another,
   * whatever its fill) and celebrates there. Resolves when the burst has played. It stays at the
   * top level through the bonus; `empty()` brings it back to level 1 afterwards.
   */
  celebrate(quick: boolean): Promise<void> {
    const s = this.spine.state;
    const steps = POT_MAX_LEVEL - this.level;
    s.setAnimation(0, steps > 0 ? `transform${this.level}_${this.level + 1}` : `match${this.level}`, false);
    for (let l = this.level + 1; l < POT_MAX_LEVEL; l++) s.addAnimation(0, `transform${l}_${l + 1}`, false, 0);
    if (steps > 0) s.addAnimation(0, `match${POT_MAX_LEVEL}`, false, 0);
    s.addAnimation(0, `idle${POT_MAX_LEVEL}`, true, 0);
    this.level = POT_MAX_LEVEL;
    // Quick: the same sequence at double speed (back to normal once it has played).
    s.timeScale = quick ? 2 : 1;
    const seconds = (steps * TRANSFORM_S + (quick ? 0.7 : 0.85)) / s.timeScale;
    return new Promise((resolve) => {
      gsap.delayedCall(seconds, () => {
        s.timeScale = 1;
        resolve();
      });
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
    return this.pots[type].pileGlobal();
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

  /** `reelsTopY`: stage y of the top edge of the first reel row. The pigs stand in one row on the frame above it. */
  layout(l: Layout, reelsTopY: number): void {
    // Portrait: the podiums sink further behind the frame (the pigs stand lower).
    const bottom = reelsTopY - GAP_ABOVE_REELS + (l.portrait ? PORTRAIT_SINK : LANDSCAPE_SINK);
    // As tall as the room above the frame allows (the tallest look's empty headroom may leave the screen),
    // capped by the width three pigs need.
    const room = bottom - -l.halfHeight - 8;
    const widthCap = ((l.halfWidth * 2) / 3 - (l.portrait ? 6 : 40)) / POT_W;
    const fit = l.portrait ? (room + 30) / POT_H : (room + 40) / LANDSCAPE_POT_H;
    const scale = Math.max(0.12, Math.min(fit, widthCap, l.portrait ? 0.56 : 0.48));
    const step = POT_W * scale + (l.portrait ? 4 : 30);
    POT_ORDER.forEach((t, i) => {
      this.pots[t].position.set((i - 1) * step, bottom);
      this.pots[t].scale.set(scale);
    });
  }
}
