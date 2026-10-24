/**
 * SceneView — the world behind the UI: the two backgrounds (base / free
 * spins), the panel, and the whole-scene zoom pulse used for the
 * "Random Wilds!" moment.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { texture } from "../assets/assets";
import type { Layout } from "../util/Layout";
import type PanelView from "../panel/PanelView";

export default class SceneView extends PIXI.Container {
  /** Backgrounds + panel; scaled as one by the zoom pulse. */
  readonly content = new PIXI.Container();
  private mainBg: PIXI.Sprite;
  private bonusBg: PIXI.Sprite;
  private zoom: gsap.core.Timeline | null = null;
  private fade: gsap.core.Tween | null = null;

  constructor(panel: PanelView) {
    super();
    this.addChild(this.content);
    this.mainBg = new PIXI.Sprite(texture("mainBg"));
    this.mainBg.anchor.set(0.5);
    this.bonusBg = new PIXI.Sprite(texture("fsBg"));
    this.bonusBg.anchor.set(0.5);
    this.bonusBg.visible = false;
    this.content.addChild(this.mainBg, this.bonusBg, panel);
  }

  /** Cross-fade between the base and free-spins backgrounds (idempotent per direction). */
  switchBackground(toBonus: boolean): void {
    const from = toBonus ? this.mainBg : this.bonusBg;
    const to = toBonus ? this.bonusBg : this.mainBg;
    if (to.visible && to.alpha === 1 && !from.visible) return;
    this.fade?.kill();
    to.visible = true;
    to.alpha = 0;
    this.content.setChildIndex(to, 1);
    this.content.setChildIndex(from, 0);
    this.fade = gsap.to(to, {
      alpha: 1,
      duration: 0.5,
      onComplete: () => {
        from.visible = false;
      },
    });
  }

  /** Slow push-in and release (3 s) under the random-wild reveal. */
  zoomPulse(): void {
    this.killZoom();
    this.zoom = gsap
      .timeline()
      .to(this.content.scale, { x: 1.1, y: 1.1, duration: 2, ease: "power2.out" })
      .to(this.content.scale, { x: 1, y: 1, duration: 1, ease: "power2.out" });
  }

  killZoom(): void {
    if (!this.zoom) return;
    this.zoom.kill();
    this.zoom = null;
    this.content.scale.set(1);
  }

  layout(l: Layout): void {
    if (l.portrait) {
      this.mainBg.scale.set(2.7);
      this.mainBg.y = -800;
    } else {
      this.mainBg.scale.set(1.1);
      this.mainBg.y = -80;
    }
    this.bonusBg.scale.set(this.mainBg.scale.x);
    this.bonusBg.y = this.mainBg.y;
  }
}
