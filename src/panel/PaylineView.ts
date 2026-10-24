/** PaylineView — the animated line art for one payline (Spine "Payline1".."Payline20"), pooled. */
import * as PIXI from "pixi.js";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine } from "../assets/assets";
import { Pool } from "../util/Pool";

export class PaylineView extends PIXI.Container {
  private spine: Spine;

  constructor() {
    super();
    this.spine = createSpine("paylines");
    // The line animation draws itself in then fades; once it completes the view hides.
    this.spine.state.addListener({
      complete: () => {
        this.visible = false;
      },
    });
    this.addChild(this.spine);
    this.visible = false;
  }

  /** `index` is the engine's 0-based payline index. */
  show(index: number): void {
    const name = `Payline${index + 1}`;
    if (!this.spine.skeleton.data.findAnimation(name)) {
      console.warn(`PaylineView: no animation ${name}`);
      return;
    }
    this.visible = true;
    this.spine.state.setAnimation(0, name, false);
  }

  hide(): void {
    this.visible = false;
    this.spine.state.setEmptyAnimation(0, 0);
  }
}

export function createPaylinePool(prewarm = 10): Pool<PaylineView> {
  return new Pool<PaylineView>(
    () => new PaylineView(),
    (p) => p.hide(),
    prewarm,
  );
}
