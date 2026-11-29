/**
 * The two bonus popups, both screen-centred overlays owned by the game scene:
 *
 *   BonusIntroView  "BONUS GAME" on the parchment board, with what this bonus does.
 *   TotalWinView    the total_win rig with the bonus win counting up.
 *
 * `show()` resolves once the popup is fully in (the state then waits for a
 * tap); `hide()` resolves once it is gone; `hideNow()` is the idempotent
 * teardown a state calls from `exit()`.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS, tex } from "../assets/assets";
import { fmtPlain } from "../util/format";
import type { Layout } from "../util/Layout";

const TAP_STYLE = {
  fontSize: 34,
  align: "center" as const,
  fontFamily: FONTS.text,
  fill: 0xffffff,
  stroke: { color: 0x000000, width: 5, join: "round" as const },
};

function darkLayer(): PIXI.Graphics {
  const g = new PIXI.Graphics().rect(-3000, -3000, 6000, 6000).fill(0x000000);
  g.alpha = 0.7;
  return g;
}

export class BonusIntroView extends PIXI.Container {
  private readonly box = new PIXI.Container();
  private readonly title: PIXI.Sprite;
  private readonly heading: PIXI.Text;
  private readonly body: PIXI.Text;
  private tween: gsap.core.Tween | null = null;

  constructor() {
    super();
    const paper = new PIXI.Sprite(tex("main", "sellupBg"));
    paper.anchor.set(0.5);
    paper.scale.set(1.75);
    this.title = new PIXI.Sprite(tex("main", "bonusRaven"));
    this.title.anchor.set(0.5);
    this.title.position.set(0, -360);
    this.heading = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontSize: 64, fill: 0xffd84a, align: "center", stroke: { color: 0x3a0a30, width: 7, join: "round" } },
    });
    this.heading.anchor.set(0.5);
    this.heading.position.set(0, -170);
    this.body = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontSize: 31, fill: 0xffffff, align: "center", wordWrap: true, wordWrapWidth: 700, lineHeight: 40, stroke: { color: 0x2a0624, width: 4, join: "round" } },
    });
    this.body.anchor.set(0.5);
    this.body.position.set(0, 10);
    const tap = new PIXI.Text({ text: "Tap Anywhere to Continue", style: TAP_STYLE });
    tap.anchor.set(0.5);
    tap.position.set(0, 430);
    this.box.addChild(paper, this.title, this.heading, this.body, tap);
    this.addChild(darkLayer(), this.box);
    this.visible = false;
  }

  layout(l: Layout): void {
    this.box.scale.set(l.portrait ? 0.92 : 0.8);
  }

  show(titleFrame: string, name: string, body: string): Promise<void> {
    this.hideNow();
    this.title.texture = tex("main", titleFrame);
    this.heading.text = name;
    this.body.text = body;
    this.visible = true;
    this.alpha = 0;
    return new Promise((resolve) => {
      this.tween = gsap.to(this, { alpha: 1, duration: 0.35, onComplete: resolve });
    });
  }

  hide(): Promise<void> {
    if (!this.visible) return Promise.resolve();
    this.tween?.kill();
    return new Promise((resolve) => {
      this.tween = gsap.to(this, {
        alpha: 0,
        duration: 0.3,
        onComplete: () => {
          this.visible = false;
          resolve();
        },
      });
    });
  }

  hideNow(): void {
    this.tween?.kill();
    this.tween = null;
    this.visible = false;
  }
}

/** The TOTAL WIN banner rig is ~930 rig units across. */
const RIG_SCALE = 0.7;
const COUNT_S = 2.5;
/** Where the amount sits under the banner, in rig units. */
const AMOUNT_Y = 470;

export class TotalWinView extends PIXI.Container {
  private readonly dark = darkLayer();
  private spine: Spine | null = null;
  private amount: PIXI.BitmapText | null = null;
  private readonly rigLayer = new PIXI.Container();
  private readonly tap: PIXI.Text;
  private count: gsap.core.Tween | null = null;
  private timer: gsap.core.Tween | null = null;

  constructor() {
    super();
    this.tap = new PIXI.Text({ text: "Tap Anywhere to Continue", style: TAP_STYLE });
    this.tap.anchor.set(0.5);
    this.addChild(this.dark, this.rigLayer, this.tap);
    this.visible = false;
  }

  layout(l: Layout): void {
    this.rigLayer.scale.set(l.portrait ? RIG_SCALE * 1.15 : RIG_SCALE);
    this.rigLayer.y = l.portrait ? -120 : -70;
    this.tap.y = l.portrait ? 560 : 440;
  }

  private build(): { spine: Spine; amount: PIXI.BitmapText } {
    if (!this.spine || !this.amount) {
      this.spine = createSpine("totalWin");
      this.amount = new PIXI.BitmapText({ text: "0.00", style: { fontFamily: FONTS.win, fontSize: 30 } });
      this.amount.anchor.set(0.5);
      this.amount.scale.set(1.42);
      // On the glowing plate under the title (rig units).
      this.amount.position.set(0, AMOUNT_Y);
      this.rigLayer.addChild(this.spine, this.amount);
    }
    return { spine: this.spine, amount: this.amount };
  }

  /** Plays in and counts up to `total`; resolves when the count has finished. */
  show(total: number): Promise<void> {
    this.hideNow();
    const { spine, amount } = this.build();
    this.visible = true;
    this.tap.visible = false;
    spine.state.setAnimation(0, "in", false);
    spine.state.addAnimation(0, "loop", true, 0);
    amount.text = fmtPlain(0);
    return new Promise((resolve) => {
      const obj = { v: 0 };
      this.count = gsap.to(obj, {
        v: total,
        duration: COUNT_S,
        delay: 0.5,
        ease: "power1.out",
        onUpdate: () => {
          amount.text = fmtPlain(obj.v);
        },
        onComplete: () => {
          amount.text = fmtPlain(total);
          this.tap.visible = true;
          resolve();
        },
      });
    });
  }

  /** Jump the count to its end (a tap during the count). */
  skip(): void {
    this.count?.progress(1);
  }

  hide(): Promise<void> {
    if (!this.visible || !this.spine) return Promise.resolve();
    this.tap.visible = false;
    this.spine.state.setAnimation(0, "out", false);
    return new Promise((resolve) => {
      this.timer = gsap.delayedCall(0.5, () => {
        this.visible = false;
        resolve();
      });
    });
  }

  hideNow(): void {
    this.count?.kill();
    this.count = null;
    this.timer?.kill();
    this.timer = null;
    this.visible = false;
  }
}
