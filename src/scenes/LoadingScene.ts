/**
 * LoadingScene — backdrop + the wooden loading bar while the game bundle and
 * the audio load. Draws only what the small "loading" bundle carries.
 */
import * as PIXI from "pixi.js";
import { FONTS, tex, texture } from "../resources/assets";
import type { Layout } from "../util/Layout";
import type { Scene } from "./Scene";

const BAR_W = 398;
const BAR_H = 30;

export default class LoadingScene implements Scene {
  readonly view = new PIXI.Container();
  private readonly background: PIXI.Sprite;
  private readonly box = new PIXI.Container();
  private readonly barMask: PIXI.Graphics;
  private readonly percent: PIXI.Text;

  constructor() {
    this.background = new PIXI.Sprite(texture("bgMain"));
    this.background.anchor.set(0.5);
    const dim = new PIXI.Graphics().rect(-3000, -3000, 6000, 6000).fill({ color: 0x000000, alpha: 0.45 });

    const bar = new PIXI.Sprite(texture("loadingBar"));
    bar.anchor.set(0.5);
    bar.width = BAR_W;
    bar.height = BAR_H;
    this.barMask = new PIXI.Graphics().rect(0, -BAR_H / 2, BAR_W, BAR_H).fill(0xffffff);
    this.barMask.x = -BAR_W / 2;
    this.barMask.scale.x = 0.0001;
    bar.mask = this.barMask;
    const well = new PIXI.Graphics().roundRect(-BAR_W / 2 - 4, -BAR_H / 2 - 4, BAR_W + 8, BAR_H + 8, 6).fill({ color: 0x000000, alpha: 0.6 });
    const frame = new PIXI.Sprite(tex("loading", "loadingFrame"));
    frame.anchor.set(0.5);

    this.percent = new PIXI.Text({
      text: "Loading… 0%",
      style: { fontFamily: FONTS.text, fontSize: 34, fill: 0xffffff, stroke: { color: 0x000000, width: 5, join: "round" } },
    });
    this.percent.anchor.set(0.5);
    this.percent.y = 60;

    this.box.addChild(well, bar, this.barMask, frame, this.percent);
    this.view.addChild(this.background, dim, this.box);
  }

  setProgress(p: number): void {
    const clamped = Math.max(0.0001, Math.min(1, p));
    this.barMask.scale.x = clamped;
    this.percent.text = `Loading… ${Math.round(clamped * 100)}%`;
  }

  layout(l: Layout): void {
    const t = this.background.texture;
    this.background.scale.set(Math.max((l.halfWidth * 2) / t.width, (l.halfHeight * 2) / t.height));
    this.box.scale.set(l.portrait ? 2 : 1.5);
    this.box.y = l.portrait ? 300 : 200;
  }

  dispose(): void {}
}
