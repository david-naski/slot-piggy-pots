/**
 * BuyPopup — the Bonus Buy screen: the BONUS GAME banner, one picture card per
 * bonus (built from the live art, ui/BonusCard.ts), a price button under each
 * and a confirm step before anything is charged.
 *
 *   setOptions(items)  the choices from StateBoot ({ label, value: "buy:<type>" })
 *   setPrice(text)     what a buy costs at the current bet (formatted)
 *   emits "select"(value) once the player confirms; UIView turns it into "buySelected".
 *
 * The dim layer is interactive, so taps inside never reach UIView's screen catcher;
 * a tap on the dim (outside the cards) or the close button closes it.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS, tex, type Layout } from "@naskistudios/slot-kit";
import { buyBanner } from "../resources/assets";
import { BONUS, POT_ORDER, isBonusType, type BonusType } from "../features/game";
import { DARK, drawDisc } from "./BonusBetButton";
import { CARD_H, CARD_W, buildBonusCard, type BonusCardView } from "./BonusCard";


interface Choice {
  value: string;
  type: BonusType;
  name: string;
  tint: number;
  blurb: string;
}

const textStyle = (size: number, fill: number, stroke = 0x2a1405, width = 5): Partial<PIXI.TextStyleOptions> => ({
  fontFamily: FONTS.text,
  fontSize: size,
  fill,
  align: "center",
  stroke: { color: stroke, width, join: "round" },
  letterSpacing: 1,
});

/** A stretched pill from the control-bar art: the bet button (orange) or the readout frame (dark). */
function pill(frame: "betButton.webp" | "amountBackground.webp", w: number, h: number): PIXI.NineSliceSprite {
  const t = tex("ui", frame);
  const cap = Math.floor(t.height / 2) - 1;
  const s = new PIXI.NineSliceSprite({ texture: t, leftWidth: cap, rightWidth: cap, topHeight: cap, bottomHeight: cap });
  s.width = w;
  s.height = h;
  s.position.set(-w / 2, -h / 2);
  return s;
}

/** A pill button with a label; "press" on tap. */
class PillButton extends PIXI.Container {
  private readonly caption: PIXI.Text;
  constructor(text: string, orange: boolean, w: number, h: number, size = 34) {
    super();
    this.caption = new PIXI.Text({ text, style: textStyle(size, 0xfff3e6) });
    this.caption.anchor.set(0.5);
    this.caption.y = -2;
    this.addChild(pill(orange ? "betButton.webp" : "amountBackground.webp", w, h), this.caption);
    this.eventMode = "static";
    this.cursor = "pointer";
    this.on("pointertap", (e) => {
      e.stopPropagation();
      this.emit("press");
    });
    this.on("pointerover", () => gsap.to(this.scale, { x: 1.06, y: 1.06, duration: 0.12 }));
    this.on("pointerout", () => gsap.to(this.scale, { x: 1, y: 1, duration: 0.12 }));
  }
  setText(text: string): void {
    this.caption.text = text;
  }
}

class BuyCard extends PIXI.Container {
  readonly art = new PIXI.Container();
  private readonly glow = new PIXI.Graphics();
  readonly price: PillButton;
  private readonly face: BonusCardView;
  private bob: gsap.core.Tween | null = null;

  constructor(readonly choice: Choice, index: number) {
    super();
    this.glow
      .roundRect(-CARD_W / 2 - 14, -CARD_H / 2 - 14, CARD_W + 28, CARD_H + 28, 56)
      .fill({ color: choice.tint, alpha: 0.9 });
    const blur = new PIXI.BlurFilter({ strength: 26, quality: 4 });
    blur.padding = 120; // room for the whole falloff: no hard edge round the glow
    this.glow.filters = [blur];
    this.glow.alpha = 0.25;
    this.face = buildBonusCard(choice.type);
    this.art.addChild(this.glow, this.face);

    this.price = new PillButton("", true, 330, 100, 46);
    this.price.y = CARD_H / 2 + 80;
    this.addChild(this.art, this.price);

    this.art.eventMode = "static";
    this.art.cursor = "pointer";
    this.art.on("pointertap", (e) => {
      e.stopPropagation();
      this.emit("press");
    });
    this.price.on("press", () => this.emit("press"));
    const hover = (on: boolean): void => {
      gsap.to(this.art.scale, { x: on ? 1.05 : 1, y: on ? 1.05 : 1, duration: 0.18, ease: "power2.out" });
      gsap.to(this.glow, { alpha: on ? 0.85 : 0.25, duration: 0.18 });
    };
    for (const t of [this.art, this.price]) {
      t.on("pointerover", () => hover(true));
      t.on("pointerout", () => hover(false));
    }
    this.startBob(index);
  }

  private startBob(index: number): void {
    this.bob = gsap.fromTo(this.art, { y: 0 }, { y: -10, duration: 1.6, yoyo: true, repeat: -1, ease: "sine.inOut", delay: index * 0.25 });
    this.bob.pause();
  }

  setRunning(on: boolean): void {
    if (on) this.bob?.play();
    else this.bob?.pause();
    this.face.rig.autoUpdate = on;
  }

  /** Pop in from below, staggered by index. */
  intro(index: number): void {
    gsap.fromTo(this, { alpha: 0 }, { alpha: 1, duration: 0.25, delay: index * 0.07 });
    gsap.fromTo(this.art, { y: 60 }, { y: 0, duration: 0.45, delay: index * 0.07, ease: "back.out(1.6)", onComplete: () => this.startBobAfterIntro(index) });
  }
  private startBobAfterIntro(index: number): void {
    this.bob?.kill();
    this.startBob(index);
    this.setRunning(true);
  }
}

/** The "are you sure?" step: the chosen card beside its name, the price and Cancel / Buy. */
class ConfirmView extends PIXI.Container {
  private readonly panel = new PIXI.Graphics();
  private readonly cardSlot = new PIXI.Container();
  private readonly title: PIXI.Text;
  private readonly blurb: PIXI.Text;
  private readonly question: PIXI.Text;
  readonly cancel = new PillButton("CANCEL", false, 250, 92, 36);
  readonly buy = new PillButton("BUY", true, 250, 92, 40);

  constructor() {
    super();
    const W = 980, H = 520;
    this.panel
      .roundRect(-W / 2 - 6, -H / 2 - 6, W + 12, H + 12, 44)
      .fill(new PIXI.FillGradient({
        type: "linear", start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, textureSpace: "local",
        colorStops: [{ offset: 0, color: 0xfff1a0 }, { offset: 0.5, color: 0xd6962e }, { offset: 1, color: 0x8a5310 }],
      }))
      .roundRect(-W / 2, -H / 2, W, H, 38)
      .fill(new PIXI.FillGradient({
        type: "linear", start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, textureSpace: "local",
        colorStops: [{ offset: 0, color: 0x5a1a72 }, { offset: 1, color: 0x1c0628 }],
      }));
    this.panel.eventMode = "static";
    this.panel.on("pointertap", (e) => e.stopPropagation());
    this.cardSlot.position.set(-W / 2 + 190, 0);
    const right = -W / 2 + 380 + (W - 380 - 40) / 2;
    this.title = new PIXI.Text({ text: "", style: textStyle(64, 0xffffff, 0x2a0a3a, 10) });
    this.title.anchor.set(0.5);
    this.title.position.set(right, -150);
    this.blurb = new PIXI.Text({ text: "", style: { ...textStyle(24, 0xf4e6ff, 0x2a0a3a, 4), wordWrap: true, wordWrapWidth: 520 } });
    this.blurb.anchor.set(0.5);
    this.blurb.position.set(right, -55);
    this.question = new PIXI.Text({ text: "", style: textStyle(40, 0xffd84a, 0x2a0a3a, 7) });
    this.question.anchor.set(0.5);
    this.question.position.set(right, 50);
    this.cancel.position.set(right - 140, 160);
    this.buy.position.set(right + 140, 160);
    this.addChild(this.panel, this.cardSlot, this.title, this.blurb, this.question, this.cancel, this.buy);
  }

  show(choice: Choice, price: string): void {
    this.cardSlot.removeChildren().forEach((c) => c.destroy({ children: true }));
    const face = buildBonusCard(choice.type);
    face.scale.set(440 / CARD_H);
    this.cardSlot.addChild(face);
    this.title.text = `${choice.name.toUpperCase()} BONUS`;
    this.title.style.fill = choice.tint;
    this.blurb.text = choice.blurb;
    this.question.text = `Buy for ${price}?`;
    this.visible = true;
    gsap.fromTo(this.scale, { x: 0.85, y: 0.85 }, { x: 1, y: 1, duration: 0.3, ease: "back.out(2)" });
    gsap.fromTo(this, { alpha: 0 }, { alpha: 1, duration: 0.18 });
  }
}

export default class BuyPopup extends PIXI.Container {
  private readonly dim = new PIXI.Graphics();
  private readonly content = new PIXI.Container();
  private readonly banner: PIXI.Sprite;
  private readonly subtitle: PIXI.Text;
  private readonly close = new PIXI.Container();
  private readonly cardRow = new PIXI.Container();
  private readonly confirmDim = new PIXI.Graphics();
  private readonly confirm = new ConfirmView();
  private cards: BuyCard[] = [];
  private priceText = "";
  private portrait = false;
  private halfWidth = 960;

  constructor() {
    super();
    this.dim.eventMode = "static";
    this.dim.on("pointertap", () => this.hide());
    this.banner = new PIXI.Sprite(buyBanner());
    this.banner.anchor.set(0.5);
    this.subtitle = new PIXI.Text({ text: "PICK YOUR SHOW", style: textStyle(34, 0xfff3e6, 0x2a0a3a, 6) });
    this.subtitle.anchor.set(0.5);
    // close: a dark disc with a cream cross, like the round settings buttons
    const disc = drawDisc(new PIXI.Graphics(), 36, DARK(), 0.12);
    const cross = new PIXI.Graphics().moveTo(-12, -12).lineTo(12, 12).moveTo(12, -12).lineTo(-12, 12).stroke({ width: 7, color: 0xfff3e6, cap: "round" });
    this.close.addChild(disc, cross);
    this.close.eventMode = "static";
    this.close.cursor = "pointer";
    this.close.on("pointertap", (e) => {
      e.stopPropagation();
      this.hide();
    });
    this.confirmDim.eventMode = "static";
    this.confirmDim.on("pointertap", (e) => {
      e.stopPropagation();
      this.closeConfirm();
    });
    this.confirm.cancel.on("press", () => this.closeConfirm());
    this.confirm.buy.on("press", () => {
      const value = this.pending?.value;
      this.closeConfirm();
      if (value) this.emit("select", value);
    });
    this.content.addChild(this.banner, this.subtitle, this.cardRow, this.close);
    this.addChild(this.dim, this.content, this.confirmDim, this.confirm);
    this.confirm.visible = false;
    this.confirmDim.visible = false;
    this.visible = false;
  }

  private pending: Choice | null = null;

  setOptions(items: { label: string; value: string }[]): void {
    for (const c of this.cards) c.destroy({ children: true });
    this.cards = [];
    const choices: Choice[] = [];
    for (const it of items) {
      const type = Number(/^buy:(\d)$/.exec(it.value)?.[1]);
      if (!isBonusType(type)) continue;
      choices.push({ value: it.value, type, name: BONUS[type].name, tint: BONUS[type].tint, blurb: BONUS[type].blurb.replace(/\n/g, " ") });
    }
    // the pots' order, as on stage
    choices.sort((a, b) => POT_ORDER.indexOf(a.type) - POT_ORDER.indexOf(b.type));
    this.cards = choices.map((choice, i) => {
      const card = new BuyCard(choice, i);
      card.on("press", () => this.openConfirm(choice));
      this.cardRow.addChild(card);
      return card;
    });
    this.applyPrice();
    this.arrange();
  }

  setPrice(text: string): void {
    this.priceText = text;
    this.applyPrice();
  }

  private applyPrice(): void {
    for (const c of this.cards) c.price.setText(this.priceText);
  }

  private openConfirm(choice: Choice): void {
    this.pending = choice;
    this.confirmDim.visible = true;
    this.confirm.show(choice, this.priceText);
  }

  private closeConfirm(): void {
    this.pending = null;
    this.confirm.visible = false;
    this.confirmDim.visible = false;
  }

  show(): void {
    if (this.visible) return;
    this.visible = true;
    this.closeConfirm();
    gsap.fromTo(this.dim, { alpha: 0 }, { alpha: 1, duration: 0.2 });
    gsap.fromTo(this.banner.scale, { x: this.bannerScale * 0.6, y: this.bannerScale * 0.6 }, { x: this.bannerScale, y: this.bannerScale, duration: 0.45, ease: "back.out(2.2)" });
    this.cards.forEach((c, i) => c.intro(i));
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.closeConfirm();
    for (const c of this.cards) c.setRunning(false);
  }

  get isOpen(): boolean {
    return this.visible;
  }

  private bannerScale = 1;

  /** Cards in one row (landscape) or two centred rows (portrait). */
  private arrange(): void {
    const n = this.cards.length;
    if (!n) return;
    if (!this.portrait) {
      const k = Math.min(400 / CARD_H, (this.halfWidth * 2 - 160) / (n * CARD_W + (n - 1) * 70));
      const gap = 70;
      const span = n * CARD_W + (n - 1) * gap;
      this.cards.forEach((c, i) => {
        c.scale.set(k);
        c.position.set((-span / 2 + CARD_W / 2 + i * (CARD_W + gap)) * k, 10);
      });
      this.bannerScale = 170 / this.banner.texture.height;
      this.banner.position.set(0, -350);
      this.subtitle.position.set(0, -242);
      this.subtitle.scale.set(1);
      this.close.position.set(Math.min(this.halfWidth - 70, (span * k) / 2 + 40), -360);
      this.close.scale.set(1);
      this.confirm.scale.set(1);
    } else {
      const k = Math.min(520 / CARD_H, (this.halfWidth * 2 - 120) / (2 * CARD_W + 60));
      const cols = 2;
      const gapX = 60, rowH = (CARD_H + 230) * k;
      this.cards.forEach((c, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        const inRow = Math.min(cols, n - row * cols);
        c.scale.set(k);
        c.position.set((col - (inRow - 1) / 2) * (CARD_W + gapX) * k, -320 + row * rowH);
      });
      this.bannerScale = 210 / this.banner.texture.height;
      this.banner.position.set(0, -800);
      this.subtitle.position.set(0, -680);
      this.subtitle.scale.set(1.2);
      this.close.position.set(this.halfWidth - 80, -860);
      this.close.scale.set(1.3);
      this.confirm.scale.set(Math.min(1, (this.halfWidth * 2 - 60) / 1000));
    }
    this.banner.scale.set(this.bannerScale);
  }

  layout(l: Layout): void {
    this.portrait = l.portrait;
    this.halfWidth = l.halfWidth;
    const w = l.halfWidth * 2 + 8, h = l.halfHeight * 2 + 8;
    this.dim
      .clear()
      .rect(-w / 2, -h / 2, w, h)
      .fill(new PIXI.FillGradient({
        type: "radial", center: { x: 0.5, y: 0.45 }, innerRadius: 0, outerCenter: { x: 0.5, y: 0.45 }, outerRadius: 0.75, textureSpace: "local",
        colorStops: [{ offset: 0, color: "rgba(46,8,58,0.62)" }, { offset: 1, color: "rgba(6,0,10,0.86)" }],
      }));
    this.confirmDim.clear().rect(-w / 2, -h / 2, w, h).fill({ color: 0x000000, alpha: 0.55 });
    this.arrange();
  }
}
