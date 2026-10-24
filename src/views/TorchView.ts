/** TorchView — the brazier beside the reels that lights up while roaming wilds are on the board. */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, tex } from "../assets/assets";

export default class TorchView extends PIXI.Container {
  private flame: Spine;

  constructor() {
    super();
    this.flame = createSpine("wild");
    this.flame.scale.set(0.1, 0.15);
    this.flame.alpha = 0;
    this.flame.visible = false;
    this.flame.state.setAnimation(0, "loading", true).timeScale = Math.random() * 0.5 + 0.75;
    this.addChild(this.flame);

    const torch = new PIXI.Sprite(tex("game", "torch.png"));
    torch.anchor.set(0.5);
    torch.position.set(-5, -100);
    this.addChild(torch);
  }

  light(): void {
    this.flame.visible = true;
    gsap.killTweensOf(this.flame);
    gsap.to(this.flame, { alpha: 1, duration: 0.5 });
  }

  extinguish(): void {
    gsap.killTweensOf(this.flame);
    gsap.to(this.flame, {
      alpha: 0,
      duration: 0.5,
      onComplete: () => {
        this.flame.visible = false;
      },
    });
  }
}
