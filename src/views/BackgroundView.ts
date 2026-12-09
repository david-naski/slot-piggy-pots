/** BackgroundView — the two full-screen backdrops (base game / bonus), cover-fitted, with a cross-fade. */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { texture } from "../resources/assets";
import type { Layout } from "../util/Layout";

const SHADE_ALPHA = 0.3;

export default class BackgroundView extends PIXI.Container {
  private readonly main: PIXI.Sprite;
  private readonly bonus: PIXI.Sprite;
  /** A light black veil over the backdrop so the reel frame stands out. */
  private readonly shade = new PIXI.Graphics().rect(-1, -1, 2, 2).fill(0x000000);
  private fade: gsap.core.Tween | null = null;

  constructor() {
    super();
    this.main = new PIXI.Sprite(texture("bgMain"));
    this.bonus = new PIXI.Sprite(texture("bgBonus"));
    for (const s of [this.main, this.bonus]) s.anchor.set(0.5);
    this.bonus.alpha = 0;
    this.shade.alpha = 0;
    this.addChild(this.main, this.bonus, this.shade);
    gsap.to(this.shade, { alpha: SHADE_ALPHA, duration: 0.6 });
  }

  /** Cross-fade to the bonus backdrop (or back). */
  setBonus(on: boolean): void {
    this.fade?.kill();
    this.fade = gsap.to(this.bonus, { alpha: on ? 1 : 0, duration: 0.6 });
  }

  layout(l: Layout): void {
    this.shade.scale.set(l.halfWidth, l.halfHeight);
    for (const s of [this.main, this.bonus]) {
      s.scale.set(Math.max((l.halfWidth * 2) / s.texture.width, (l.halfHeight * 2) / s.texture.height));
    }
  }
}
