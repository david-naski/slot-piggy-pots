/** BonusWinView — the bonus total-win screen (Gannicus art + amount). */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS, tex } from "../assets/assets";
import { fmtPlain } from "../util/format";

export default class BonusWinView extends PIXI.Container {
  private gladiator: PIXI.Sprite;
  private title: PIXI.Text;
  private amount: PIXI.BitmapText;
  private tl: gsap.core.Timeline | null = null;

  constructor() {
    super();
    this.gladiator = new PIXI.Sprite(tex("game", "totalWinGannicus.png"));
    this.gladiator.anchor.set(0.5);
    this.gladiator.position.set(0, 60);

    this.title = new PIXI.Text({
      text: "Congratulations\nYou won:",
      style: {
        fontSize: 50,
        align: "center",
        fontFamily: FONTS.text,
        fill: 0xfad035,
        stroke: { color: 0x4a1850, width: 4, join: "round" },
      },
    });
    this.title.anchor.set(0.5);
    this.title.position.set(0, -150);

    this.amount = new PIXI.BitmapText({ text: "0.00", style: { fontFamily: FONTS.win, fontSize: 25 } });
    this.amount.anchor.set(0.5);
    this.amount.position.set(0, 130);

    this.addChild(this.gladiator, this.title, this.amount);
    this.visible = false;
  }

  show(total: number): Promise<void> {
    return new Promise((resolve) => {
      this.amount.text = fmtPlain(total);
      this.visible = true;
      this.gladiator.alpha = 0;
      this.title.alpha = 0;
      this.amount.alpha = 0;
      this.tl?.kill();
      this.tl = gsap
        .timeline()
        .to(this.gladiator, { delay: 2, duration: 2, alpha: 1 })
        .to(this.title, { duration: 0.5, alpha: 1 })
        .to(this.amount, { duration: 0.5, alpha: 1, onComplete: resolve });
    });
  }

  hide(): Promise<void> {
    return new Promise((resolve) => {
      this.tl?.kill();
      this.tl = gsap
        .timeline()
        .to([this.title, this.amount, this.gladiator], { duration: 1, alpha: 0 })
        .call(() => {
          this.visible = false;
          resolve();
        });
    });
  }

  hideNow(): void {
    this.tl?.kill();
    this.visible = false;
  }
}
