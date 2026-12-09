/**
 * WinPresenter — the round-win celebration overlay, tiered by `odd` (win / bet):
 *
 *   < 1x    static amount
 *   < 10x   count-up
 *   < 30x   BIG WIN    (big_win rig)
 *   < 60x   MEGA WIN   (mega_win rig)
 *   else    EPIC WIN   (epic_win rig)
 *
 * A banner tier climbs the ladder: the count starts on BIG and switches to MEGA
 * and EPIC as it passes their thresholds, under the final tier's one track. `show()` resolves when the celebration is over; `skip()` (stop button or a
 * screen tap) jumps the count to the final amount, which then holds for a
 * beat before hiding so a skipped win is still readable. Music is ducked for
 * the duration. The amount stays at one place (AMOUNT_Y) through the ladder; each
 * rig is placed so its `counter_glow` sits under it.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { Physics, type Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS, type SpineKey } from "../resources/assets";
import { audio, type SoundHandle } from "../resources/AudioManager";
import { SFX, soundSeconds } from "../resources/sounds";
import { fmtPlain } from "../util/format";
import type { Layout } from "../util/Layout";
import { wait } from "../util/timing";

/** Timings follow the sounds: the count runs for the tier track, the final amount holds through its End sting. */
const MIN_HOLD_S = 0.7;
/** Each banner's share of the count (an epic win runs all three). */
const SEGMENT_SHARE = { big: 5, mega: 3, epic: 4 };
/** A banner's count ends this long before its track, so the amount stays up while the track finishes. */
const TRACK_TAIL_S = 3;
/** After a quick stop the final banner stays this long, `out` included. */
const SKIP_SHOW_S = 2;
/** The banners' `out` animation. */
const OUT_S = 0.67;
const LADDER = ["big", "mega", "epic"] as const;
type BannerTier = (typeof LADDER)[number];
/** The odd at which each banner hands over to the next. */
const TIER_TOP: Record<BannerTier, number> = { big: 30, mega: 60, epic: Infinity };
/** The banner rigs are ~3500 rig units across. */
const RIG_SCALE = 0.2;
/** Where the amount stands for every banner, in rig units below the layer origin; each rig is moved so its counter glow is under it. */
const AMOUNT_Y = 1300;
/** winFont's digits are far taller than its lineHeight (46): their centre (yoffset + height / 2 ≈ 78.5) is this many line heights down. */
const DIGIT_ANCHOR_Y = 78.5 / 46;
/** Amount text size inside a rig, in rig units. */
const RIG_AMOUNT_SCALE = 5;

export type WinTier = "static" | "counter" | "big" | "mega" | "epic";

export function winTierFor(odd: number): WinTier {
  if (odd < 1) return "static";
  if (odd < 10) return "counter";
  return LADDER.find((t) => odd < TIER_TOP[t])!;
}

const RIGS: Record<BannerTier, { rig: SpineKey; sfx: string; end: string }> = {
  big: { rig: "bigWin", sfx: SFX.winBig, end: SFX.winBigEnd },
  mega: { rig: "megaWin", sfx: SFX.winMega, end: SFX.winMegaEnd },
  epic: { rig: "epicWin", sfx: SFX.winEpic, end: SFX.winEpicEnd },
};
/** The count-up tier sounds tier 2 below this odd, tier 3 from it. */
const WIN3_ODD = 5;

export default class WinPresenter extends PIXI.Container {
  private readonly dark: PIXI.Graphics;
  private readonly rigLayer = new PIXI.Container();
  private readonly plainAmount: PIXI.BitmapText;
  private readonly rigs = new Map<string, { spine: Spine; amount: PIXI.BitmapText }>();

  private skipped = false;
  private showing = false;
  private active: PIXI.BitmapText;
  private countTween: gsap.core.Tween | null = null;
  private handles: SoundHandle[] = [];
  private countLoop: SoundHandle | null = null;
  private onSkip: (() => void) | null = null;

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
  private rigFor(tier: BannerTier): { spine: Spine; amount: PIXI.BitmapText } {
    let entry = this.rigs.get(tier);
    if (!entry) {
      const spine = createSpine(RIGS[tier].rig);
      const amount = new PIXI.BitmapText({ text: "0.00", style: { fontFamily: FONTS.win, fontSize: 30 } });
      amount.anchor.set(0.5, DIGIT_ANCHOR_Y);
      amount.scale.set(RIG_AMOUNT_SCALE);
      spine.skeleton.setToSetupPose();
      spine.skeleton.updateWorldTransform(Physics.update);
      const glow = spine.skeleton.findBone("counter_glow");
      spine.position.set(-(glow?.worldX ?? 0), AMOUNT_Y - (glow?.worldY ?? AMOUNT_Y));
      amount.y = AMOUNT_Y;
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
    audio.duckMusic();

    if (tier === "static" || tier === "counter") {
      this.active = this.plainAmount;
      this.plainAmount.visible = true;
      this.plainAmount.style.fontSize = tier === "static" ? 39 : 51;
      if (tier === "static") {
        audio.play(SFX.win1);
        this.plainAmount.text = fmtPlain(prize);
        await wait(Math.max(MIN_HOLD_S, soundSeconds(SFX.win1, 1)));
      } else {
        const [track, end] = odd >= WIN3_ODD ? [SFX.win3, SFX.win3End] : [SFX.win2, SFX.win2End];
        this.handles.push(audio.play(track));
        await this.countUp(soundSeconds(track, 1.6), 0, prize, true);
        // The End sting only replaces a track a quick stop cut short.
        if (this.skipped) {
          this.stopHandles();
          audio.play(end);
          await wait(Math.max(MIN_HOLD_S, soundSeconds(end, 1)));
        } else {
          await wait(MIN_HOLD_S);
        }
      }
      this.plainAmount.visible = false;
    } else {
      this.dark.visible = true;
      const ladder = LADDER.slice(0, LADDER.indexOf(tier) + 1);
      const { sfx, end } = RIGS[tier];
      const trackS = soundSeconds(sfx, 12);
      const countS = Math.max(1, trackS - TRACK_TAIL_S);
      const shares = ladder.reduce((sum, t) => sum + SEGMENT_SHARE[t], 0);
      const bet = prize / odd;
      let from = 0;
      let shown: { spine: Spine; amount: PIXI.BitmapText } | null = null;
      // As slot-gannicus: the final tier's track plays from the start; only the banners level up.
      this.handles.push(audio.play(sfx));
      for (let i = 0; i < ladder.length; i++) {
        const t = ladder[i];
        const last = i === ladder.length - 1;
        // A skip goes straight to the top banner.
        if (this.skipped && !last) continue;
        if (shown) {
          shown.spine.visible = false;
          shown.amount.visible = false;
        }
        shown = this.rigFor(t);
        this.active = shown.amount;
        shown.spine.visible = true;
        shown.amount.visible = true;
        shown.spine.state.setAnimation(0, "in", false);
        shown.spine.state.addAnimation(0, "loop", true, 0);
        const to = last ? prize : TIER_TOP[t] * bet;
        await this.countUp((countS * SEGMENT_SHARE[t]) / shares, from, to, last);
        from = to;
      }
      // The amount holds while the track finishes and the banner leaves with it.
      if (!this.skipped) await this.holdUnlessSkipped(trackS - countS - OUT_S);
      if (this.skipped) {
        // Quick stop: the track gives way to its End sting, the final banner shows and leaves within SKIP_SHOW_S.
        this.stopHandles();
        audio.play(end);
        await wait(SKIP_SHOW_S - OUT_S);
      }
      shown!.spine.state.setAnimation(0, "out", false);
      shown!.amount.visible = false;
      await wait(OUT_S);
      shown!.spine.visible = false;
      this.dark.visible = false;
    }

    // The tier track and the End sting ring out after the win hides; only the count-up loop stops here.
    this.countLoop?.stop();
    this.countLoop = null;
    this.handles = [];
    audio.unduckMusic();
    this.showing = false;
  }

  /** Wait `seconds`, or less when a quick stop comes first. */
  private holdUnlessSkipped(seconds: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const timer = gsap.delayedCall(Math.max(0, seconds), done);
      function done(): void {
        timer?.kill();
        resolve();
      }
      this.onSkip = done;
    }).then(() => {
      this.onSkip = null;
    });
  }

  /** Count `from` → `to`; the count-up loop runs until the `final` segment ends. */
  private countUp(seconds: number, from: number, to: number, final: boolean): Promise<void> {
    if (!this.countLoop) {
      this.countLoop = audio.play(SFX.countUp);
      this.handles.push(this.countLoop);
    }
    return new Promise((resolve) => {
      const obj = { v: from };
      const label = this.active;
      label.text = fmtPlain(from);
      this.countTween = gsap.to(obj, {
        v: to,
        duration: seconds,
        ease: "none",
        onUpdate: () => {
          label.text = fmtPlain(obj.v);
        },
        onComplete: () => {
          this.countTween = null;
          label.text = fmtPlain(to);
          if (final) {
            this.countLoop?.stop();
            this.countLoop = null;
            if (!this.skipped) audio.play(SFX.countUpEnd);
          }
          resolve();
        },
      });
      if (this.skipped) this.countTween.progress(1);
    });
  }

  private stopHandles(): void {
    for (const h of this.handles) h.stop();
    this.handles = [];
    this.countLoop = null;
  }

  /** Stop button / screen tap: the count jumps to the final amount; `show()` then holds and hides. */
  skip(): void {
    if (!this.showing || this.skipped) return;
    this.skipped = true;
    this.countTween?.progress(1);
    this.onSkip?.();
  }
}
