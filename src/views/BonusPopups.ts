/**
 * The two bonus popups, both screen-centred overlays owned by the game scene:
 *
 *   BonusIntroView  the bonus title on the marquee sign: a small picture of the bonus's
 *                   mechanic on top, what it does in the text area under it.
 *   TotalWinView    the total_win rig with the bonus win counting up.
 *
 * `show()` resolves once the popup is fully in (the state then waits for a
 * tap); `hide()` resolves once it is gone; `hideNow()` is the idempotent
 * teardown a state calls from `exit()`.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS, tex } from "../resources/assets";
import { audio, type SoundHandle } from "../resources/AudioManager";
import { SFX } from "../resources/sounds";
import { STAGE } from "../resources/stageArt";
import { COIN_SYMBOL, type BonusType } from "../features/game";
import { SymbolView, COLLECT_BLUE, COLLECT_GREEN, MULT_COIN } from "../panel/SymbolView";
import { fmtPlain } from "../util/format";
import type { Layout } from "../util/Layout";
import MarqueeLights from "./MarqueeLights";
import { SIGN, SIGN_BULBS } from "./signData";
import { stageGroup, stageSprite, stageText } from "./stageSprite";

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

const SIGN_SCALE = 0.82;
/** The bonus panel's title art (with its stone above it) on the sign's top edge. */
const TITLE_SCALE = 1.2;
/** Inside the sign (box units): the picture on top, the text area under it. */
const DEMO_Y = -100;
const DEMO_SCALE = 1.38;
const TEXT_AREA = { y: 116, w: 780, h: 180 };
const TEXT_SIZES = [40, 37, 34, 31, 28, 25, 22];
const DROP_FROM = -1100;

function coin(type: string, text: string, x: number, y = 0): SymbolView {
  const view = new SymbolView(type);
  view.setValue(text);
  view.position.set(x, y);
  return view;
}

function arrow(x: number, y = 0): PIXI.Graphics {
  const g = new PIXI.Graphics()
    .poly([-30, -11, 4, -11, 4, -27, 34, 0, 4, 27, 4, 11, -30, 11])
    .fill(0xffd84a)
    .stroke({ color: 0x5a2500, width: 5, join: "round" });
  g.position.set(x, y);
  return g;
}

/** A coin value that no longer lands: the coin dimmed under a red cross. */
function crossed(text: string, x: number): PIXI.Container {
  const c = new PIXI.Container();
  const view = coin(COIN_SYMBOL, text, 0);
  view.alpha = 0.6;
  const cross = new PIXI.Graphics();
  for (const [color, width] of [[0x4a0008, 20], [0xff2b3a, 11]] as const) {
    cross.moveTo(-30, -42).lineTo(30, 18).moveTo(30, -42).lineTo(-30, 18).stroke({ color, width, cap: "round" });
  }
  c.addChild(view, cross);
  c.x = x;
  return c;
}

function plate(text: string, x: number, y: number): PIXI.Container {
  const g = stageGroup();
  g.addChild(stageSprite({ id: "plate", frame: STAGE.multipliers.plate, x: 0, y: 0, scale: 1 }), stageText(STAGE.multipliers.text, text));
  g.position.set(x, y);
  return g;
}

function bank(text: string, x: number, y: number): PIXI.Container {
  const g = stageGroup(STAGE.collectors.full);
  g.addChild(stageText(STAGE.collectors.amount, text));
  g.position.set(x, y);
  return g;
}

/** The pieces of a bonus's picture, in the order they pop in. Values are example bet multiples. */
function demo(type: BonusType): PIXI.Container[] {
  if (type === 1) {
    // a full column, one of its coins a multiplier, banked by the column's piggy bank
    return [coin(COIN_SYMBOL, "1x", -245), coin(COIN_SYMBOL, "2x", -155), coin(COIN_SYMBOL, "1x", -65), coin(MULT_COIN, "x2", 28), arrow(112), bank("8x", 215, 8)];
  }
  if (type === 2) {
    // the Collect coin takes the board; the lowest value then stops landing
    return [coin(COIN_SYMBOL, "0.5x", -250), coin(COIN_SYMBOL, "1x", -160), coin(COIN_SYMBOL, "2x", -70), arrow(12), coin(COLLECT_BLUE, "3.5x", 100), crossed("0.5x", 240)];
  }
  // a multiplier under each column, and the Collect symbol summing the board
  return [
    plate("x2", -232, 58), coin(COIN_SYMBOL, "2x", -232, -30),
    plate("x5", -110, 58), coin(COIN_SYMBOL, "5x", -110, -30),
    plate("x3", 12, 58), coin(COIN_SYMBOL, "3x", 12, -30),
    arrow(112, -8), coin(COLLECT_GREEN, "10x", 212, -8),
  ];
}

export class BonusIntroView extends PIXI.Container {
  private readonly dark = darkLayer();
  private readonly box = new PIXI.Container();
  private readonly title = new PIXI.Container();
  private readonly demo = new PIXI.Container();
  private readonly body: PIXI.Text;
  private readonly tap: PIXI.Text;
  private readonly lights: MarqueeLights;
  private tween: gsap.core.Timeline | null = null;

  constructor() {
    super();
    const sign = new PIXI.Container();
    const frame = new PIXI.Sprite(tex("signs", "introSign"));
    frame.anchor.set(0.5);
    this.lights = new MarqueeLights(tex("signs", "introSignLights"), SIGN_BULBS, SIGN.bulbR);
    sign.addChild(frame, this.lights);
    sign.scale.set(SIGN_SCALE);
    this.title.scale.set(TITLE_SCALE);
    this.title.position.set(0, (-SIGN.h / 2) * SIGN_SCALE - 10);
    this.demo.position.set(0, DEMO_Y);
    this.demo.scale.set(DEMO_SCALE);
    this.body = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontSize: TEXT_SIZES[0], fill: 0xffffff, align: "center", wordWrap: true, wordWrapWidth: TEXT_AREA.w, stroke: { color: 0x2a0624, width: 4, join: "round" } },
    });
    this.body.anchor.set(0.5);
    this.body.position.set(0, TEXT_AREA.y);
    this.tap = new PIXI.Text({ text: "Tap Anywhere to Continue", style: TAP_STYLE });
    this.tap.anchor.set(0.5);
    this.tap.position.set(0, 400);
    this.box.addChild(sign, this.title, this.demo, this.body, this.tap);
    this.addChild(this.dark, this.box);
    this.visible = false;
  }

  layout(l: Layout): void {
    this.box.scale.set(l.portrait ? 0.92 : 0.8);
  }

  /** The largest size at which the text fits its area; below the smallest it is scaled down. */
  private fitBody(text: string): void {
    const { body } = this;
    body.text = text;
    body.scale.set(1);
    for (const size of TEXT_SIZES) {
      body.style.fontSize = size;
      body.style.lineHeight = Math.round(size * 1.18);
      if (body.height <= TEXT_AREA.h) return;
    }
    body.scale.set(TEXT_AREA.h / body.height);
  }

  /** The sign drops in from above and bounces; the picture's pieces then pop in one by one. */
  show(type: BonusType, body: string): Promise<void> {
    this.hideNow();
    this.title.removeChildren().forEach((c) => c.destroy());
    const art = STAGE.bonus[type];
    const title = art.find((l) => l.id === "title");
    const stone = art.find((l) => l.id === "stone");
    if (title && stone) this.title.addChild(stageSprite({ ...stone, x: stone.x - title.x, y: stone.y - title.y }), stageSprite({ ...title, x: 0, y: 0 }));
    const pieces = demo(type);
    this.demo.addChild(...pieces);
    this.fitBody(body);
    this.lights.play();
    this.visible = true;
    this.alpha = 1;
    return new Promise((resolve) => {
      const tl = gsap.timeline();
      tl.fromTo(this.dark, { alpha: 0 }, { alpha: 0.7, duration: 0.3 }, 0)
        .fromTo(this.box, { y: DROP_FROM }, { y: 0, duration: 0.95, ease: "bounce.out" }, 0)
        .fromTo(this.tap, { alpha: 0 }, { alpha: 1, duration: 0.3 }, 0.95)
        .add(resolve, 0.95);
      pieces.forEach((piece, i) => {
        const { x, y } = piece.scale;
        tl.fromTo(piece.scale, { x: 0, y: 0 }, { x, y, duration: 0.3, ease: "back.out(2.2)" }, 0.55 + i * 0.09);
      });
      this.tween = tl;
    });
  }

  hide(): Promise<void> {
    if (!this.visible) return Promise.resolve();
    this.tween?.progress(1).kill();
    return new Promise((resolve) => {
      this.tween = gsap
        .timeline({
          onComplete: () => {
            this.hideNow();
            resolve();
          },
        })
        .to(this.box, { y: DROP_FROM, duration: 0.35, ease: "back.in(1.2)" }, 0)
        .to(this.dark, { alpha: 0, duration: 0.3 }, 0.05);
    });
  }

  hideNow(): void {
    this.tween?.kill();
    this.tween = null;
    this.lights.stop();
    this.demo.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.visible = false;
  }
}

/** The TOTAL WIN banner rig is ~930 rig units across. */
const RIG_SCALE = 0.2;
const COUNT_S = 2.5;
/** Where the amount sits under the banner, in rig units. */
const AMOUNT_Y = 520;

export class TotalWinView extends PIXI.Container {
  private readonly dark = darkLayer();
  private spine: Spine | null = null;
  private amount: PIXI.BitmapText | null = null;
  private readonly rigLayer = new PIXI.Container();
  private readonly tap: PIXI.Text;
  private count: gsap.core.Tween | null = null;
  private countSfx: SoundHandle | null = null;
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
      this.amount.scale.set(4.14);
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
        onStart: () => {
          this.countSfx = audio.play(SFX.countUp);
        },
        onUpdate: () => {
          amount.text = fmtPlain(obj.v);
        },
        onComplete: () => {
          this.stopCountSfx();
          audio.play(SFX.countUpEnd);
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

  private stopCountSfx(): void {
    this.countSfx?.stop();
    this.countSfx = null;
  }

  hideNow(): void {
    this.stopCountSfx();
    this.count?.kill();
    this.count = null;
    this.timer?.kill();
    this.timer = null;
    this.visible = false;
  }
}
