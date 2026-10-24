/** UIButton — a rounded text button for the list popups (bet / autoplay / cheats). */
import * as PIXI from "pixi.js";
import { FONTS } from "../assets/assets";

export default class UIButton<T = unknown> extends PIXI.Container {
  static readonly WIDTH = 140;
  static readonly HEIGHT = 70;

  readonly value: T;
  private frame: PIXI.Graphics;

  constructor(text: string, value: T, width = UIButton.WIDTH, height = UIButton.HEIGHT) {
    super();
    this.value = value;
    const bg = new PIXI.Graphics()
      .roundRect(-width / 2, -height / 2, width, height, height / 2)
      .fill(0x000000)
      .stroke({ width: 3, color: 0x333333 });
    this.frame = new PIXI.Graphics().roundRect(-width / 2, -height / 2, width, height, height / 2).stroke({ width: 3, color: 0xffffff });
    this.frame.visible = false;
    const label = new PIXI.Text({
      text,
      style: { fill: 0xffffff, fontSize: 30, fontWeight: "bold", fontFamily: FONTS.ui, align: "center" },
    });
    label.anchor.set(0.5);
    this.addChild(bg, this.frame, label);
    this.eventMode = "static";
    this.cursor = "pointer";
    this.on("pointertap", () => this.emit("select", this.value));
  }

  set selected(on: boolean) {
    this.frame.visible = on;
  }
}
