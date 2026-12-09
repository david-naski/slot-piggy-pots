/**
 * BonusBetButton — the Bonus Bet switch, drawn in the language of the spin and
 * buy buttons: a glossy orange disc with a cream glyph and a grey rim, set on
 * a capsule that carries the title and the description.
 *
 *   OFF  dark capsule (the readouts' pill), dark disc, dim check
 *   ON   orange capsule (the bet button's pill), orange disc, cream check, a soft pulse
 *
 * The description ("3x BONUS CHANCE") is part of the button, so it can never
 * float loose over the scene. "toggle" event with the new value.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS, tex } from "@naskistudios/slot-kit";

const W = 300;
const H = 92;
const DISC_R = 50;

/** Vertical gradient (top → mid → bottom), local to the shape it fills. */
export function vGradient(top: number, mid: number, bottom: number): PIXI.FillGradient {
  return new PIXI.FillGradient({
    type: "linear",
    start: { x: 0, y: 0 },
    end: { x: 0, y: 1 },
    textureSpace: "local",
    colorStops: [
      { offset: 0, color: top },
      { offset: 0.55, color: mid },
      { offset: 1, color: bottom },
    ],
  });
}

/** The spin button's orange, and the dark of the round settings buttons. */
export const ORANGE = (): PIXI.FillGradient => vGradient(0xffa33a, 0xf2701f, 0xd8461a);
export const DARK = (): PIXI.FillGradient => vGradient(0x3a3a3a, 0x262626, 0x161616);

/** A glossy disc like the spin / buy buttons: grey rim, body, a white highlight across the top. */
export function drawDisc(g: PIXI.Graphics, r: number, fill: PIXI.FillGradient, glossAlpha: number): PIXI.Graphics {
  g.clear()
    .circle(0, 4, r + 3)
    .fill({ color: 0x000000, alpha: 0.35 })
    .circle(0, 0, r + 3)
    .fill(0x9a9a9a)
    .circle(0, 0, r)
    .fill(fill)
    .ellipse(0, -r * 0.42, r * 0.72, r * 0.42)
    .fill({ color: 0xffffff, alpha: glossAlpha });
  return g;
}

export default class BonusBetButton extends PIXI.Container {
  private readonly glow = new PIXI.Graphics();
  private readonly pillOff: PIXI.NineSliceSprite;
  private readonly pillOn: PIXI.NineSliceSprite;
  private readonly disc = new PIXI.Graphics();
  private readonly check = new PIXI.Graphics();
  private readonly title: PIXI.Text;
  private readonly note: PIXI.Text;
  private readonly price: PIXI.Text;
  private readonly status: PIXI.Text;
  private isOn = false;
  private enabled = true;
  private chance: number | null = null;
  private pulse: gsap.core.Tween | null = null;

  constructor() {
    super();
    const pill = (frame: string): PIXI.NineSliceSprite => {
      const t = tex("ui", frame);
      const cap = Math.floor(t.height / 2) - 1;
      const s = new PIXI.NineSliceSprite({ texture: t, leftWidth: cap, rightWidth: cap, topHeight: cap, bottomHeight: cap });
      s.width = W;
      s.height = H;
      s.position.set(-W / 2, -H / 2);
      return s;
    };
    this.pillOff = pill("amountBackground.webp");
    this.pillOn = pill("betButton.webp");

    this.glow
      .roundRect(-W / 2 - 10, -H / 2 - 10, W + 20, H + 20, (H + 20) / 2)
      .fill({ color: 0xffb13a, alpha: 0.45 });
    const blur = new PIXI.BlurFilter({ strength: 14, quality: 3 });
    blur.padding = 60;
    this.glow.filters = [blur];
    this.glow.alpha = 0;

    const style = (size: number, fill: number, family = FONTS.text): Partial<PIXI.TextStyleOptions> => ({
      fontFamily: family,
      fontSize: size,
      fill,
      stroke: { color: 0x2a1405, width: 4, join: "round" },
      letterSpacing: 1,
    });
    this.title = new PIXI.Text({ text: "BONUS BET", style: style(30, 0xfff3e6) });
    this.note = new PIXI.Text({ text: "", style: style(19, 0xffd84a) });
    this.price = new PIXI.Text({ text: "", style: style(19, 0xfff3e6) });
    this.status = new PIXI.Text({ text: "OFF", style: { ...style(15, 0xc9b7a6, FONTS.ui), fontWeight: "bold", letterSpacing: 2 } });
    for (const t of [this.title, this.note, this.price, this.status]) t.anchor.set(0, 0.5);

    const disc = new PIXI.Container();
    disc.addChild(this.disc, this.check, this.status);
    disc.x = -W / 2 + 6;
    this.status.anchor.set(0.5);
    this.status.y = DISC_R * 0.5;

    this.addChild(this.glow, this.pillOff, this.pillOn, this.title, this.note, this.price, disc);
    this.eventMode = "static";
    this.cursor = "pointer";
    this.hitArea = new PIXI.Rectangle(-W / 2 - DISC_R, -H / 2 - 8, W + DISC_R + 8, H + 16);
    this.on("pointertap", () => {
      if (this.enabled) this.setValue(!this.isOn, true);
    });
    this.on("pointerover", () => {
      if (this.enabled) gsap.to(this.scale, { x: this.baseScale * 1.04, y: this.baseScale * 1.04, duration: 0.12 });
    });
    this.on("pointerout", () => gsap.to(this.scale, { x: this.baseScale, y: this.baseScale, duration: 0.12 }));
    this.redraw();
  }

  private baseScale = 1;
  /** Scale set by the layout (hover grows from it). */
  setBaseScale(s: number): void {
    this.baseScale = s;
    this.scale.set(s);
  }

  private redraw(): void {
    const on = this.isOn;
    this.pillOn.visible = on;
    this.pillOff.visible = !on;
    drawDisc(this.disc, DISC_R, on ? ORANGE() : DARK(), on ? 0.28 : 0.1);
    // the check mark: cream when on, a dim outline when off
    this.check
      .clear()
      .moveTo(-17, -8)
      .lineTo(-5, 4)
      .lineTo(18, -20)
      .stroke({ width: 9, color: on ? 0xfff3e6 : 0x6b6b6b, cap: "round", join: "round" });
    this.status.text = on ? "ON" : "OFF";
    this.status.style.fill = on ? 0xfff3e6 : 0x9a9a9a;

    const x0 = -W / 2 + DISC_R + 22;
    this.title.position.set(x0, -15);
    this.note.text = this.chance ? `${this.chance}x BONUS CHANCE` : "MORE BONUSES";
    this.note.style.fill = on ? 0xfff3e6 : 0xffd84a;
    this.note.position.set(x0, 19);
    // the price sits on the title row, right-aligned in the capsule
    this.price.anchor.set(1, 0.5);
    this.price.position.set(W / 2 - 22, -15);
    this.price.style.fill = on ? 0xfff3e6 : 0xffd84a;
    // keep the title clear of the price
    const room = this.price.x - this.price.width - 10 - x0;
    this.title.scale.set(Math.min(1, room / Math.max(1, this.title.width / this.title.scale.x)));
    const noteRoom = W / 2 - 22 - x0;
    this.note.scale.set(Math.min(1, noteRoom / Math.max(1, this.note.width / this.note.scale.x)));

    this.pulse?.kill();
    this.pulse = null;
    if (on && this.enabled) {
      this.glow.alpha = 0.55;
      this.pulse = gsap.to(this.glow, { alpha: 1, duration: 0.9, yoyo: true, repeat: -1, ease: "sine.inOut" });
    } else this.glow.alpha = 0;
  }

  setValue(value: boolean, emit = false): void {
    const changed = value !== this.isOn;
    this.isOn = value;
    this.redraw();
    if (changed && emit) gsap.fromTo(this.disc.parent!.scale, { x: 0.82, y: 0.82 }, { x: 1, y: 1, duration: 0.35, ease: "back.out(3)" });
    if (emit) this.emit("toggle", value);
  }

  /** The spin price with Bonus Bet on, already formatted. */
  setPrice(text: string): void {
    this.price.text = text;
    this.redraw();
  }

  /** How many times likelier a bonus is (from /init); null shows a generic note. */
  setChance(times: number | null): void {
    this.chance = times;
    this.redraw();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.alpha = enabled ? 1 : 0.45;
    this.cursor = enabled ? "pointer" : "default";
    this.redraw();
  }

  get value(): boolean {
    return this.isOn;
  }
}
