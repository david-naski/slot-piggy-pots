/**
 * MultiplierView — one rung of the free-spins ladder: a brazier with the
 * stage multiplier (w / x2 / x3 / x5 / x20 skins — every engine stage has
 * one; any other value would fall back to the plain skin plus a text label)
 * and `steps` collection holes under it.
 */
import * as PIXI from "pixi.js";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS } from "../assets/assets";

const STEP_SPACING = 35;

export default class MultiplierView extends PIXI.Container {
  readonly multiplier: number;
  readonly steps: number;
  private brazier: Spine;
  private holes: Spine[] = [];
  private multLabel: PIXI.Text;

  constructor(multiplier: number, steps: number) {
    super();
    this.multiplier = multiplier;
    this.steps = steps;

    this.brazier = createSpine("wild");
    this.brazier.scale.set(0.1);
    const skinName = multiplier <= 1 ? "w" : `x${multiplier}`;
    const hasSkin = !!this.brazier.skeleton.data.findSkin(skinName);
    this.brazier.skeleton.setSkinByName(hasSkin ? skinName : "w");
    this.brazier.skeleton.setSlotsToSetupPose();
    this.brazier.state.setAnimation(0, "m_idle_off", true);
    this.addChild(this.brazier);

    this.multLabel = new PIXI.Text({
      text: `x${multiplier}`,
      style: {
        fontSize: 34,
        fontFamily: FONTS.text,
        fill: 0xffdd00,
        fontWeight: "bold",
        stroke: { color: 0x000000, width: 4 },
      },
    });
    this.multLabel.anchor.set(0.5);
    this.multLabel.position.set(0, -8);
    this.multLabel.visible = !hasSkin && multiplier > 1;
    this.addChild(this.multLabel);

    for (let i = 0; i < steps; i++) {
      const hole = createSpine("multHole");
      hole.scale.set(0.25);
      hole.x = STEP_SPACING * i - ((steps - 1) * STEP_SPACING) / 2;
      hole.y = 40;
      hole.state.setAnimation(0, "idle_off", true);
      this.holes.push(hole);
      this.addChild(hole);
    }
  }

  /** Light the first `filled` holes. */
  setFilled(filled: number): void {
    this.holes.forEach((hole, i) => {
      const want = i < filled ? "idle_on" : "idle_off";
      if (hole.state.getCurrent(0)?.animation?.name !== want) hole.state.setAnimation(0, want, true);
    });
  }

  get isLit(): boolean {
    const name = this.brazier.state.getCurrent(0)?.animation?.name;
    return name === "m_idle_on" || name === "m_turn_on";
  }

  turnOn(): void {
    if (this.isLit) return;
    this.brazier.state.setAnimation(0, "m_turn_on", false);
    this.brazier.state.addAnimation(0, "m_idle_on", true, 0).timeScale = Math.random() * 0.5 + 0.75;
  }

  turnOff(): void {
    this.setFilled(0);
    if (!this.isLit) return;
    this.brazier.state.setAnimation(0, "m_turn_off", false);
    this.brazier.state.addAnimation(0, "m_idle_off", true, 0);
  }

  setStepsVisible(visible: boolean): void {
    for (const h of this.holes) h.visible = visible;
  }

  /** Where scatter projectiles fly to (global space). */
  get fireGlobalPosition(): PIXI.Point {
    return this.brazier.getGlobalPosition();
  }
}
