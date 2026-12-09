/**
 * WinPresenter — the round-win celebration overlay, tiered by `odd` (win / bet):
 *
 *   < 1x    static amount
 *   < 10x   count-up
 *   < 30x   BIG WIN    (big_win rig)
 *   < 60x   MEGA WIN   (mega_win rig)
 *   else    EPIC WIN   (epic_win rig)
 *
 * `show()` resolves when the celebration is over; `skip()` (stop button or a
 * screen tap) jumps the count to the final amount, which then holds for a
 * beat before hiding so a skipped win is still readable. Music is ducked for
 * the duration. The amount is drawn on each rig's plate (the rigs' `digits`
 * placeholder bones do not agree on where that is, so it is placed per rig).
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS, type SpineKey } from "../resources/assets";
import { audio, type SoundHandle } from "../resources/AudioManager";
import { SFX } from "../resources/sounds";
import { fmtPlain } from "../util/format";
import type { Layout } from "../util/Layout";
import { wait } from "../util/timing";

/** How long the final amount stays on screen once the count has finished (also after a skip). */
const HOLD_S = 1.4;
const HOLD_SMALL_S = 0.7;
const COUNT_S = { counter: 1.6, big: 5, mega: 8, epic: 12 };
/** The banner rigs are ~3500 rig units across. */
const RIG_SCALE = 0.2;
/** Amount text size inside a rig, in rig units. */
const RIG_AMOUNT_SCALE = 5;

export type WinTier = "static" | "counter" | "big" | "mega" | "epic";

export function winTierFor(odd: number): WinTier {
  if (odd < 1) return "static";
  if (odd < 10) return "counter";
  if (odd < 30) return "big";
  if (odd < 60) return "mega";
  return "epic";
}

/** `amountY`: where the amount sits on the rig's plate, in rig units below its origin. */
const RIGS: Record<"big" | "mega" | "epic", { rig: SpineKey; sfx: string; end: string; amountY: number }> = {
  big: { rig: "bigWin", sfx: SFX.winBig, end: SFX.winBigEnd, amountY: 960 },
  mega: { rig: "megaWin", sfx: SFX.winMega, end: SFX.winMegaEnd, amountY: 1200 },
  epic: { rig: "epicWin", sfx: SFX.winEpic, end: SFX.winEpicEnd, amountY: 1020 },
};
/** The count-up tier sounds tier 2 below this odd, tier 3 from it. */
const WIN3_ODD = 5;

export default class WinPresenter extends PIXI.Container {
  private readonly dark: PIXI.Graphics;
  private readonly rigLayer = new PIXI.Container();
  private readonly plainAmount: PIXI.BitmapText;
  private readonly rigs = new Map<string, { spine: Spine; amount: PIXI.BitmapText }>();

  private prize = 0;
  private skipped = false;
  private showing = false;
  private active: PIXI.BitmapText;
  private countTween: gsap.core.Tween | null = null;
  private handles: SoundHandle[] = [];

  constructor() {
    super();
    this.dark = new PIXI.Graphics().rect(-3000, -3000, 6000, 6000).fill(0x000000);
    this.dark.alpha = 0.7;
    this.dark.visible = false;
    this.plainAmount = new PIXI.BitmapText({ text: "0.00", style: { fontFamily: FONTS.win, fontSize: 30 } });
    this.plainAmount.anchor.set(0.5);
    this.plainAmount.visible = false;
    this.active = this.plainAmount;
    this.addChild(this.dark, this.rigLayer, this.plainAmount);
  }

  layout(l: Layout): void {
    this.rigLayer.scale.set(l.portrait ? RIG_SCALE * 1.1 : RIG_SCALE);
    this.rigLayer.y = l.portrait ? -120 : -60;
    this.plainAmount.y = l.portrait ? -330 : -60;
  }

  get isShowing(): boolean {
    return this.showing;
  }

  /** Rigs are built on first use: a big win is rare, three idle rigs are not free. */
  private rigFor(tier: "big" | "mega" | "epic"): { spine: Spine; amount: PIXI.BitmapText } {
    let entry = this.rigs.get(tier);
    if (!entry) {
      const spine = createSpine(RIGS[tier].rig);
      const amount = new PIXI.BitmapText({ text: "0.00", style: { fontFamily: FONTS.win, fontSize: 30 } });
      amount.anchor.set(0.5);
      amount.scale.set(RIG_AMOUNT_SCALE);
      amount.y = RIGS[tier].amountY;
      amount.visible = false;
      spine.visible = false;
      this.rigLayer.addChild(spine, amount);
      entry = { spine, amount };
      this.rigs.set(tier, entry);
    }
    return entry;
  }

  /** Present `prize` for a round whose win/bet ratio is `odd`. */
  async show(prize: number, odd: number): Promise<void> {
    const tier = winTierFor(odd);
    this.skipped = false;
    this.showing = true;
    this.prize = prize;
    audio.duckMusic();

    if (tier === "static" || tier === "counter") {
      this.active = this.plainAmount;
      this.plainAmount.visible = true;
      this.plainAmount.style.fontSize = tier === "static" ? 39 : 51;
      const tier3 = odd >= WIN3_ODD;
      if (tier === "static") {
        audio.play(SFX.win1);
        this.plainAmount.text = fmtPlain(prize);
      } else {
        this.handles.push(audio.play(tier3 ? SFX.win3 : SFX.win2));
        await this.countUp(COUNT_S.counter);
      }
      await this.hold(HOLD_SMALL_S);
      if (tier === "counter") {
        // The tier sound outlasts the presentation: it is cut with its end sting.
        this.stopHandles();
        audio.play(tier3 ? SFX.win3End : SFX.win2End);
      }
      this.plainAmount.visible = false;
    } else {
      const { spine, amount } = this.rigFor(tier);
      this.active = amount;
      this.dark.visible = true;
      spine.visible = true;
      amount.visible = true;
      spine.state.setAnimation(0, "in", false);
      spine.state.addAnimation(0, "loop", true, 0);
      this.handles.push(audio.play(RIGS[tier].sfx));
      await this.countUp(COUNT_S[tier]);
      await this.hold(HOLD_S);
      this.stopHandles();
      audio.play(RIGS[tier].end);
      spine.state.setAnimation(0, "out", false);
      amount.visible = false;
      await wait(0.45);
      spine.visible = false;
      this.dark.visible = false;
    }

    this.stopHandles();
    audio.unduckMusic();
    this.showing = false;
  }

  /** The final amount always holds for a beat — skipped or not. */
  private hold(seconds: number): Promise<void> {
    return wait(this.skipped ? seconds * 0.6 : seconds);
  }

  private countUp(seconds: number): Promise<void> {
    const loop = audio.play(SFX.countUp);
    this.handles.push(loop);
    return new Promise((resolve) => {
      const obj = { v: 0 };
      const label = this.active;
      label.text = fmtPlain(0);
      this.countTween = gsap.to(obj, {
        v: this.prize,
        duration: seconds,
        ease: "none",
        onUpdate: () => {
          label.text = fmtPlain(obj.v);
        },
        onComplete: () => {
          this.countTween = null;
          label.text = fmtPlain(this.prize);
          loop.stop();
          audio.play(SFX.countUpEnd);
          resolve();
        },
      });
      if (this.skipped) this.countTween.progress(1);
    });
  }

  private stopHandles(): void {
    for (const h of this.handles) h.stop();
    this.handles = [];
  }

  /** Stop button / screen tap: the count jumps to the final amount; `show()` then holds and hides. */
  skip(): void {
    if (!this.showing || this.skipped) return;
    this.skipped = true;
    this.countTween?.progress(1);
  }
}
