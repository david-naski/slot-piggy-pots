/** RetriggerView — "+N more free spins" toast shown when a ladder stage unlocks during the bonus. */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS, tex } from "../assets/assets";
import { audio } from "../audio/AudioManager";
import { SFX } from "../audio/sounds";
import { wait } from "../util/timing";

export default class RetriggerView extends PIXI.Container {
  private badge: Spine;
  private count: PIXI.BitmapText;
  private description: PIXI.Text;
  private content = new PIXI.Container();

  constructor() {
    super();
    const dark = new PIXI.Graphics().rect(-2000, -2000, 4000, 4000).fill(0x000000);
    dark.alpha = 0.7;
    this.addChild(dark);
    this.addChild(this.content);

    this.badge = createSpine("counter");
    this.badge.state.setAnimation(0, "idle", true);
    this.badge.scale.set(0.3);

    const life = new PIXI.Sprite(tex("game", "life.png"));
    life.anchor.set(0.5);
    life.scale.set(2);
    life.position.set(0, -100);

    this.count = new PIXI.BitmapText({ text: "5", style: { fontFamily: FONTS.win, fontSize: 40 } });
    this.count.anchor.set(0.5);

    this.description = new PIXI.Text({
      text: "",
      style: {
        fontSize: 50,
        align: "center",
        fontFamily: FONTS.text,
        fill: 0xfad035,
        stroke: { color: 0x4a1850, width: 4, join: "round" },
      },
    });
    this.description.anchor.set(0.5);
    this.description.position.set(0, 250);

    this.content.addChild(this.badge, life, this.count, this.description);
    this.visible = false;
  }

  async show(extraSpins: number, quick = false): Promise<void> {
    this.count.text = String(extraSpins);
    this.description.text = `You've received ${extraSpins} more free spins`;
    this.visible = true;
    this.content.alpha = 0;
    gsap.to(this.content, { alpha: 1, ease: "back.out", duration: 0.5 });
    this.badge.state.setAnimation(0, "glow", false);
    this.badge.state.addAnimation(0, "idle", true, 0);
    audio.play(SFX.win5MoreSpins);
    await wait(quick ? 0.8 : 2);
    await new Promise<void>((resolve) => {
      gsap.to(this.content, {
        alpha: 0,
        duration: 0.5,
        ease: "circ.in",
        onComplete: () => {
          this.visible = false;
          resolve();
        },
      });
    });
  }

  hideNow(): void {
    gsap.killTweensOf(this.content);
    this.visible = false;
  }
}
