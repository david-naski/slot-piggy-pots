/** BonusIntroView — "You won N Free Spins" behind the arena curtains; resolves when its reveal/hide finishes. */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS } from "../assets/assets";

export default class BonusIntroView extends PIXI.Container {
  private curtains: Spine;
  private content = new PIXI.Container();
  private title: PIXI.Text;
  private fade: gsap.core.Tween | null = null;

  constructor() {
    super();
    this.curtains = createSpine("curtains");
    this.curtains.scale.set(0.2);
    this.curtains.state.addListener({
      complete: (entry) => {
        if (entry.animation) this.emit(`anim:${entry.animation.name}`);
      },
    });
    this.addChild(this.curtains);
    this.addChild(this.content);

    this.title = new PIXI.Text({
      text: "",
      style: {
        fontSize: 50,
        align: "center",
        fontFamily: FONTS.text,
        fill: 0xfad035,
        stroke: { color: 0x4a1850, width: 4, join: "round" },
      },
    });
    this.title.anchor.set(0.5);
    this.title.position.set(0, -130);
    this.content.addChild(this.title);

    const tap = new PIXI.Text({
      text: "Tap Anywhere to Continue",
      style: {
        fontSize: 35,
        align: "center",
        fontFamily: FONTS.text,
        fill: 0xffffff,
        stroke: { color: 0x000000, width: 4, join: "round" },
      },
    });
    tap.anchor.set(0.5);
    tap.position.set(0, 100);
    this.content.addChild(tap);

    this.visible = false;
  }

  show(freeSpins: number): Promise<void> {
    return new Promise((resolve) => {
      this.title.text = `Congratulations\nYou won ${freeSpins} Free Spins!`;
      this.visible = true;
      this.curtains.state.setAnimation(0, "show", false);
      this.curtains.state.addAnimation(0, "idle", true, 0);
      this.content.alpha = 0;
      this.content.visible = true;
      this.fade?.kill();
      this.fade = gsap.to(this.content, { delay: 1, duration: 1, alpha: 1, onComplete: resolve });
    });
  }

  hide(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.visible) {
        resolve();
        return;
      }
      this.fade?.kill();
      this.content.visible = false;
      this.curtains.state.setAnimation(0, "hide", false);
      this.once("anim:hide", () => {
        this.visible = false;
        resolve();
      });
    });
  }

  /** Immediate teardown (state exited early). */
  hideNow(): void {
    this.fade?.kill();
    this.removeAllListeners("anim:hide");
    this.content.visible = false;
    this.visible = false;
  }
}
