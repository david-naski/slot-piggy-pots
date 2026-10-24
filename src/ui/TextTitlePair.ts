/** TextTitlePair — "BALANCE  [ $1,234.00 ]" readout: a title beside (landscape) or above (portrait) a framed value. */
import * as PIXI from "pixi.js";
import { FONTS, tex } from "../assets/assets";

export default class TextTitlePair extends PIXI.Container {
  private title: PIXI.Text;
  private value: PIXI.Text;
  private frame: PIXI.Sprite;
  private portrait = false;

  constructor(
    title: string,
    text: string,
    fontSize: number,
    private spacing = 50,
  ) {
    super();
    this.frame = new PIXI.Sprite(tex("ui", "amountBackground.webp"));
    this.frame.anchor.set(0.5);
    this.addChild(this.frame);

    const style = {
      fill: 0xffffff,
      fontWeight: "bold" as const,
      fontSize,
      fontFamily: FONTS.ui,
      stroke: { color: 0x000000, width: 2 },
    };
    this.title = new PIXI.Text({ text: title, style });
    this.value = new PIXI.Text({ text, style });
    this.addChild(this.title, this.value);
    this.reposition();
  }

  private reposition(): void {
    if (this.portrait) {
      this.title.position.set(-this.title.width / 2, -this.frame.height - this.title.height / 2);
    } else {
      this.title.position.set(-this.frame.width / 2 - this.title.width - this.spacing, -this.title.height / 2);
    }
    this.value.position.set(-this.value.width / 2, -this.value.height / 2);
  }

  setPortrait(portrait: boolean): void {
    this.portrait = portrait;
    this.reposition();
  }

  setText(text: string): void {
    this.value.text = text;
    this.reposition();
  }

  setFontSize(size: number): void {
    this.title.style.fontSize = size;
    this.value.style.fontSize = size;
    this.reposition();
  }
}
