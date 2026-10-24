/**
 * IntroView — loading screen: logo, three feature cards, a progress bar and
 * then "Tap Anywhere to Continue". Resolves `whenContinued()` on the tap
 * (that tap is the user gesture that unlocks audio).
 */
import * as PIXI from "pixi.js";
import { FONTS, tex, texture } from "../assets/assets";
import { STAGES } from "../features/stages";
import type { Layout } from "../util/Layout";

export default class IntroView extends PIXI.Container {
  private background: PIXI.Sprite;
  private logo: PIXI.Sprite;
  private loading = new PIXI.Container();
  private barMask: PIXI.Graphics;
  private tap: PIXI.Text;
  private card1 = new PIXI.Container();
  private card2 = new PIXI.Container();
  private card3 = new PIXI.Container();
  private continued: (() => void) | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code === "Space" || e.code === "Enter") this.finish();
  };

  constructor(maxWin: number) {
    super();
    this.background = new PIXI.Sprite(texture("introBg"));
    this.background.anchor.set(0.5);
    this.logo = new PIXI.Sprite(tex("loading", "gameLogo.png"));
    this.logo.anchor.set(0.5);

    const barBg = new PIXI.Sprite(tex("loading", "introFillBg.png"));
    barBg.anchor.set(0.5);
    const bar = new PIXI.Sprite(tex("loading", "introFillBar.png"));
    bar.anchor.set(0.5);
    this.barMask = new PIXI.Graphics().rect(0, 0, bar.width, bar.height).fill(0xffffff);
    this.barMask.position.set(-bar.width / 2, -bar.height / 2);
    this.barMask.scale.x = 0.0001;
    bar.mask = this.barMask;
    this.loading.addChild(barBg, bar, this.barMask);

    const cardText = (text: string, size = 40): PIXI.Text => {
      const t = new PIXI.Text({
        text,
        style: {
          fontSize: size,
          align: "center",
          wordWrap: true,
          wordWrapWidth: 600,
          fontFamily: FONTS.text,
          fill: 0xfad035,
          stroke: { color: 0x4a1850, width: 4, join: "round" },
        },
      });
      t.anchor.set(0.5);
      return t;
    };

    const art1 = new PIXI.Sprite(tex("loading", "content1.png"));
    art1.anchor.set(0.5);
    art1.y = 20;
    const text1 = cardText("Free Spins Bonus with Roaming Multiplier Wilds!");
    text1.y = 230;
    this.card1.addChild(art1, text1);

    const art2 = new PIXI.Sprite(tex("loading", "content2.png"));
    art2.anchor.set(0.5);
    const text2 = cardText(`Collect Bonus Symbols in Free Spins to climb the multiplier ladder up to x${STAGES[STAGES.length - 1].multiplier}`);
    text2.y = 230;
    this.card2.addChild(art2, text2);

    const text3 = cardText(`Win Up To ${maxWin}x Your Bet!`, 70);
    text3.style.wordWrap = false;
    this.card3.addChild(text3);

    this.tap = new PIXI.Text({
      text: "Tap Anywhere to Continue",
      style: { fontSize: 40, align: "center", fontFamily: FONTS.text, fill: 0xffffff, stroke: { color: 0x000000, width: 4, join: "round" } },
    });
    this.tap.anchor.set(0.5);
    this.tap.visible = false;

    this.addChild(this.background, this.logo, this.tap, this.loading, this.card1, this.card2, this.card3);
  }

  setProgress(p: number): void {
    this.barMask.scale.x = Math.max(0.0001, Math.min(1, p));
  }

  /** Loading done: swap the bar for the prompt and arm the tap/key. */
  showContinue(): void {
    this.loading.visible = false;
    this.tap.visible = true;
    this.eventMode = "static";
    this.on("pointertap", () => this.finish());
    window.addEventListener("keydown", this.onKey);
  }

  whenContinued(): Promise<void> {
    return new Promise((resolve) => {
      this.continued = resolve;
    });
  }

  private finish(): void {
    if (!this.continued) return;
    window.removeEventListener("keydown", this.onKey);
    this.eventMode = "none";
    const resolve = this.continued;
    this.continued = null;
    resolve();
  }

  layout(l: Layout): void {
    if (l.portrait) {
      this.background.scale.set(1.8);
      this.logo.scale.set(0.8);
      this.logo.position.set(0, -650);
      this.loading.position.set(0, 800);
      this.tap.position.set(0, 800);
      this.tap.scale.set(1.5);
      this.card1.position.set(0, 0);
      this.card1.scale.set(0.9);
      this.card2.position.set(0, 400);
      this.card2.scale.set(0.9);
      this.card3.position.set(0, -300);
      this.card3.scale.set(0.9);
    } else {
      this.background.scale.set(1);
      this.logo.scale.set(0.5);
      this.logo.position.set(0, -350);
      this.loading.position.set(0, 450);
      this.tap.position.set(0, 450);
      this.tap.scale.set(1);
      this.card1.position.set(-400, 50);
      this.card1.scale.set(1);
      this.card2.position.set(400, 50);
      this.card2.scale.set(1);
      this.card3.position.set(0, -120);
      this.card3.scale.set(1);
    }
  }
}
