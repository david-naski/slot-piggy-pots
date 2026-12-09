/**
 * TrayTips — the game's tips on the frame tray under the reel window, one at a
 * time with their symbols on the left, switching every TIP_S seconds (as
 * slot-odyssey's info board). `hold(true)` hides them while the tray shows a payline caption.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS } from "../resources/assets";
import { COLLECT_SYMBOL, SCATTER_SYMBOLS } from "../features/game";
import { STILL_FRAME, SymbolView } from "./SymbolView";

const TIP_S = 5;
const RISE = 10;
const ICON_PX = 60;
const ICON_STEP = 58;
const ICON_GAP = 14;
/** `zoom`: the symbol stills have wide (and per-symbol) margins; this brings the symbol itself to about ICON_PX. */
const TIPS: { text: string; icons: readonly string[]; zoom: number }[] = [
  { text: "THE PIGGY BANK COLLECTS EVERY COIN IN VIEW", icons: [COLLECT_SYMBOL], zoom: 2.3 },
  { text: "GEMS CAN TRIGGER BONUS GAMES", icons: SCATTER_SYMBOLS, zoom: 1.75 },
];

export default class TrayTips extends PIXI.Container {
  private readonly line = new PIXI.Container();
  private readonly icons = new PIXI.Container();
  private readonly tip: PIXI.Text;
  private index = 0;
  private timer: gsap.core.Tween | null = null;
  private held = false;

  constructor(
    private readonly maxW: number,
    private readonly renderer: PIXI.Renderer,
  ) {
    super();
    this.tip = new PIXI.Text({
      text: "",
      style: {
        fontFamily: FONTS.text,
        fontSize: 30,
        fill: 0xffe27a,
        letterSpacing: 1,
        stroke: { color: 0x2a1405, width: 6, join: "round" },
        dropShadow: { color: 0x000000, alpha: 0.5, blur: 4, distance: 2, angle: Math.PI / 2 },
      },
    });
    this.tip.anchor.set(0, 0.5);
    this.line.addChild(this.icons, this.tip);
    this.addChild(this.line);
    this.set(0);
    this.schedule();
  }

  hold(on: boolean): void {
    if (on === this.held) return;
    this.held = on;
    gsap.killTweensOf(this.line);
    gsap.to(this.line, { alpha: on ? 0 : 1, y: 0, duration: 0.25 });
  }

  /** Icons then text, centred together and shrunk to `maxW`. */
  private set(i: number): void {
    this.index = i;
    const { text, icons, zoom } = TIPS[i];
    this.icons.removeChildren().forEach((c) => c.destroy());
    icons.forEach((id, k) => {
      const icon = new PIXI.Sprite(SymbolView.still(this.renderer, id));
      icon.anchor.set(0.5);
      icon.scale.set((ICON_PX * zoom) / STILL_FRAME.width);
      icon.x = ICON_PX / 2 + k * ICON_STEP;
      this.icons.addChild(icon);
    });
    const iconsW = ICON_PX + (icons.length - 1) * ICON_STEP;
    this.tip.text = text;
    this.tip.x = iconsW + ICON_GAP;
    const width = this.tip.x + this.tip.width;
    const scale = Math.min(1, this.maxW / width);
    this.line.scale.set(scale);
    this.line.x = (-width * scale) / 2;
  }

  private next(): void {
    const i = (this.index + 1) % TIPS.length;
    if (this.held) {
      this.set(i);
      return;
    }
    gsap.killTweensOf(this.line);
    gsap.to(this.line, {
      alpha: 0,
      y: -RISE,
      duration: 0.3,
      ease: "power1.in",
      onComplete: () => {
        this.set(i);
        if (!this.held) gsap.fromTo(this.line, { alpha: 0, y: RISE }, { alpha: 1, y: 0, duration: 0.4, ease: "power2.out" });
      },
    });
  }

  private schedule(): void {
    this.timer = gsap.delayedCall(TIP_S, () => {
      this.next();
      this.schedule();
    });
  }

  override destroy(options?: PIXI.DestroyOptions | boolean): void {
    this.timer?.kill();
    gsap.killTweensOf(this.line);
    super.destroy(options);
  }
}
