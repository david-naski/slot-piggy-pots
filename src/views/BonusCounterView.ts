/** BonusCounterView — the "free spins left" badge (spear + laurel) beside the reels. */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS, tex } from "../assets/assets";
import { audio } from "../audio/AudioManager";
import { SFX } from "../audio/sounds";
import type { Layout } from "../util/Layout";

export default class BonusCounterView extends PIXI.Container {
  private badge: Spine;
  private spear: PIXI.Sprite;
  private text: PIXI.BitmapText;
  private count = 0;

  constructor() {
    super();
    this.badge = createSpine("counter");
    this.badge.state.setAnimation(0, "idle", true);
    this.badge.scale.set(0.15);

    this.spear = new PIXI.Sprite(tex("game", "spear.png"));
    this.spear.anchor.set(0.5);
    this.spear.position.set(15, 50);

    const life = new PIXI.Sprite(tex("game", "life.png"));
    life.anchor.set(0.5);
    life.position.set(0, -50);

    this.text = new PIXI.BitmapText({ text: "5", style: { fontFamily: FONTS.win, fontSize: 20 } });
    this.text.anchor.set(0.5);

    this.addChild(this.spear, this.badge, life, this.text);
    this.visible = false;
  }

  get value(): number {
    return this.count;
  }

  set(value: number): void {
    this.count = Math.max(0, value);
    this.text.text = String(this.count);
    gsap.killTweensOf(this.text.scale);
    this.text.scale.set(1);
    gsap.to(this.text.scale, { x: 1.1, y: 1.1, duration: 0.1, yoyo: true, repeat: 1 });
  }

  /** One free spin starts: tick down with its cue. */
  decrement(): void {
    this.set(this.count - 1);
    audio.play(SFX.freeSpinCounterDecrease);
  }

  layout(l: Layout): void {
    this.scale.set(0.8);
    if (l.portrait) {
      this.spear.visible = false;
      this.position.set(-250, -300);
    } else {
      this.spear.visible = true;
      this.position.set(-550, 80);
    }
  }
}
