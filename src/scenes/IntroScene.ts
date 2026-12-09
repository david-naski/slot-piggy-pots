/**
 * IntroScene — the splash after loading: the animated logo, one card per
 * bonus, the max win and "Tap Anywhere to Continue". `whenContinued()`
 * resolves on the tap / key — the user gesture that unlocks audio.
 */
import * as PIXI from "pixi.js";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS, introCoin, texture } from "../resources/assets";
import { BONUS, POT_ORDER } from "../features/game";
import type { Layout } from "../util/Layout";
import type { Scene } from "./Scene";

/** Width of a card coin, stage px. */
const COIN_W = 190;

export default class IntroScene implements Scene {
  readonly view = new PIXI.Container();
  private readonly background: PIXI.Sprite;
  private readonly logo: Spine;
  private readonly cards: PIXI.Container[] = [];
  private readonly maxWin: PIXI.Text;
  private readonly tap: PIXI.Text;
  private continued: (() => void) | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code === "Space" || e.code === "Enter") this.finish();
  };

  constructor(maxWin: number) {
    this.background = new PIXI.Sprite(texture("bgMain"));
    this.background.anchor.set(0.5);
    const dim = new PIXI.Graphics().rect(-3000, -3000, 6000, 6000).fill({ color: 0x000000, alpha: 0.35 });

    this.logo = createSpine("logo");
    this.logo.state.setAnimation(0, "idle_logo1", true);

    const text = (value: string, size: number, fill: number, width = 380): PIXI.Text => {
      const t = new PIXI.Text({
        text: value,
        style: {
          fontSize: size,
          align: "center",
          wordWrap: true,
          wordWrapWidth: width,
          fontFamily: FONTS.text,
          fill,
          stroke: { color: 0x2a1405, width: 5, join: "round" },
        },
      });
      t.anchor.set(0.5, 0);
      return t;
    };

    // Same left-to-right order as the pots in the game: the red Column bonus in the middle.
    for (const type of POT_ORDER) {
      const meta = BONUS[type];
      const card = new PIXI.Container();
      const coin = new PIXI.Sprite(introCoin(type));
      coin.anchor.set(0.5);
      coin.scale.set(COIN_W / coin.texture.width);
      const name = text(`${meta.name} Bonus`, 44, meta.tint);
      name.y = 90;
      const blurb = text(meta.blurb.replace(/\n/g, " "), 26, 0xffffff);
      blurb.y = 148;
      card.addChild(coin, name, blurb);
      this.cards.push(card);
    }

    this.maxWin = text(`Win up to ${maxWin}x your bet!`, 62, 0xfad035, 1200);
    this.maxWin.anchor.set(0.5);
    this.tap = text("Tap Anywhere to Continue", 40, 0xffffff, 1200);
    this.tap.anchor.set(0.5);

    this.view.addChild(this.background, dim, this.logo, ...this.cards, this.maxWin, this.tap);
    this.view.eventMode = "static";
    this.view.hitArea = new PIXI.Rectangle(-4096, -4096, 8192, 8192);
    this.view.on("pointertap", () => this.finish());
    window.addEventListener("keydown", this.onKey);
  }

  whenContinued(): Promise<void> {
    return new Promise((resolve) => {
      this.continued = resolve;
    });
  }

  private finish(): void {
    const resolve = this.continued;
    this.continued = null;
    resolve?.();
  }

  layout(l: Layout): void {
    const t = this.background.texture;
    this.background.scale.set(Math.max((l.halfWidth * 2) / t.width, (l.halfHeight * 2) / t.height));
    if (l.portrait) {
      this.logo.scale.set(0.86);
      this.logo.position.set(0, -620);
      // Two cards side by side, the third centred below.
      const k = Math.min(1.3, (l.halfWidth - 30) / 380);
      this.cards.forEach((card, i) => {
        card.scale.set(k);
        card.position.set(i < 2 ? (i - 0.5) * l.halfWidth : 0, i < 2 ? -280 : 230);
      });
      this.maxWin.scale.set(0.8);
      this.maxWin.position.set(0, 700);
      this.tap.scale.set(1.2);
      this.tap.position.set(0, 840);
    } else {
      this.logo.scale.set(0.52);
      this.logo.position.set(0, -330);
      this.cards.forEach((card, i) => {
        card.scale.set(1);
        card.position.set((i - 1) * 470, -70);
      });
      this.maxWin.scale.set(1);
      this.maxWin.position.set(0, 330);
      this.tap.scale.set(1);
      this.tap.position.set(0, 450);
    }
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKey);
    this.continued = null;
  }
}
