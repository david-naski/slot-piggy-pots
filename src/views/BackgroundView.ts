/** BackgroundView — the two full-screen backdrops (base game / bonus), cover-fitted, with a cross-fade. */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { texture } from "../assets/assets";
import type { Layout } from "../util/Layout";

export default class BackgroundView extends PIXI.Container {
  private readonly main: PIXI.Sprite;
  private readonly bonus: PIXI.Sprite;
  private fade: gsap.core.Tween | null = null;

  constructor() {
    super();
    this.main = new PIXI.Sprite(texture("bgMain"));
    this.bonus = new PIXI.Sprite(texture("bgBonus"));
    for (const s of [this.main, this.bonus]) s.anchor.set(0.5);
    this.bonus.alpha = 0;
    this.addChild(this.main, this.bonus);
  }

  /** Cross-fade to the bonus backdrop (or back). */
  setBonus(on: boolean): void {
    this.fade?.kill();
    this.fade = gsap.to(this.bonus, { alpha: on ? 1 : 0, duration: 0.6 });
  }

  layout(l: Layout): void {
    for (const s of [this.main, this.bonus]) {
      s.scale.set(Math.max((l.halfWidth * 2) / s.texture.width, (l.halfHeight * 2) / s.texture.height));
    }
  }
}
