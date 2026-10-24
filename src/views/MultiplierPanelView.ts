/**
 * MultiplierPanelView — the five-stage multiplier ladder under the reels.
 *
 * Bonus: `collectTo(n)` lights holes up to the server's `scattersCollected`
 * and lights a brazier when its stage threshold is reached. Base game:
 * `announceMain(m)` presents the "Random Wilds!" moment and lights the
 * matching brazier; `turnOn(m)` just lights it (free spins).
 *
 * Stage thresholds/multipliers come from features/stages (engine mirror).
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS } from "../assets/assets";
import { STAGES, STAGE_STEPS } from "../features/stages";
import { audio } from "../audio/AudioManager";
import { SFX } from "../audio/sounds";
import MultiplierView from "./MultiplierView";
import ScatterProjectile from "./ScatterProjectile";
import { wait } from "../util/timing";

const STAGE_SPACING = 150;
const STAGE_Y = 430;

export default class MultiplierPanelView extends PIXI.Container {
  private stages: MultiplierView[] = [];
  private dark: PIXI.Graphics;
  private announce: PIXI.Text;
  private projectile: ScatterProjectile;
  private collected = 0;

  constructor() {
    super();
    this.dark = new PIXI.Graphics().rect(-2000, -2000, 4000, 4000).fill(0x000000);
    this.dark.alpha = 0.7;
    this.dark.visible = false;
    this.addChild(this.dark);

    this.projectile = new ScatterProjectile();
    this.projectile.visible = false;
    this.projectile.scale.set(2);
    this.addChild(this.projectile);

    this.announce = new PIXI.Text({
      text: "Random Wilds!",
      style: {
        fontSize: 50,
        align: "center",
        fontFamily: FONTS.text,
        fill: 0xfad035,
        stroke: { color: 0x4a1850, width: 4, join: "round" },
      },
    });
    this.announce.anchor.set(0.5);
    this.announce.position.set(0, 130);
    this.announce.visible = false;
    this.addChild(this.announce);

    STAGES.forEach((stage, i) => {
      const view = new MultiplierView(stage.multiplier, STAGE_STEPS[i]);
      view.x = (i - (STAGES.length - 1) / 2) * STAGE_SPACING;
      view.y = STAGE_Y;
      this.addChild(view);
      this.stages.push(view);
    });
  }

  get scattersCollected(): number {
    return this.collected;
  }

  get isFull(): boolean {
    return this.collected >= STAGES[STAGES.length - 1].threshold;
  }

  private stageFor(multiplier: number): MultiplierView | undefined {
    return this.stages.find((s) => s.multiplier === multiplier);
  }

  /** The rung currently being filled (where the next projectile flies), in global space. */
  get fireGlobalPosition(): PIXI.Point {
    const i = STAGES.findIndex((s) => this.collected < s.threshold);
    return this.stages[i < 0 ? this.stages.length - 1 : i].fireGlobalPosition;
  }

  /**
   * Bring the ladder up to `total` collected scatters (server truth). Returns
   * the multipliers of every stage that lit on the way (callers cue sounds).
   */
  collectTo(total: number): number[] {
    const cap = STAGES[STAGES.length - 1].threshold;
    const target = Math.max(0, Math.min(cap, Math.floor(total)));
    const unlocked: number[] = [];
    for (let k = this.collected + 1; k <= target; k++) {
      const i = STAGES.findIndex((s) => k <= s.threshold);
      const stage = this.stages[i];
      const prev = i > 0 ? STAGES[i - 1].threshold : 0;
      stage.setFilled(k - prev);
      if (k === STAGES[i].threshold) {
        stage.turnOn();
        unlocked.push(stage.multiplier);
      }
    }
    this.collected = target;
    return unlocked;
  }

  /** One scatter flew in: advance by one with its sound. */
  collectOne(): void {
    audio.play(SFX.collectBonus);
    const unlocked = this.collectTo(this.collected + 1);
    if (unlocked.length) audio.play(SFX.upgradeTheMultiplier);
  }

  /** Light the brazier for `multiplier` (free spins keep it lit; nothing to announce). */
  turnOn(multiplier: number): void {
    this.stageFor(multiplier)?.turnOn();
  }

  /** Base-game "Random Wilds!" moment: dim, title, a fireball into the stage, brazier on. */
  async announceMain(multiplier: number, quick: boolean): Promise<void> {
    const stage = this.stageFor(multiplier);
    if (!stage) {
      // Multiplier without a rung (never expected from the engine) — still light nothing, just continue.
      console.warn(`MultiplierPanelView: no stage for x${multiplier}`);
      return;
    }
    this.projectile.position.set(0, 0);
    this.projectile.reset();
    this.projectile.scale.set(2);
    this.dark.visible = true;
    this.announce.visible = true;
    this.alpha = 0;
    gsap.to(this, { alpha: 1, duration: 0.2 });
    await wait(quick ? 0.4 : 1.7);
    await this.projectile.fly(stage.x, stage.y);
    stage.turnOn();
    this.projectile.visible = false;
    this.dark.visible = false;
    this.announce.visible = false;
  }

  /** Reset the ladder for a new bonus (any base-game brazier goes out) and show the collection holes. */
  beginBonus(): void {
    this.turnOff();
    for (const s of this.stages) s.setStepsVisible(true);
  }

  endBonus(): void {
    for (const s of this.stages) s.setStepsVisible(false);
  }

  turnOff(): void {
    this.collected = 0;
    for (const s of this.stages) s.turnOff();
  }
}
