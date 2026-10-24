/**
 * WinPresenter — the round-win celebration overlay, tiered by `odd` (win / bet):
 *
 *   < 1x   static amount (1 s)
 *   < 10x  count-up (3 s)
 *   < 20x  BIG WIN   (6 s count, coins)
 *   < 40x  SUPER WIN (10 s, BIG → SUPER titles)
 *   else   MEGA WIN  (18 s, BIG → SUPER → MEGA titles)
 *
 * `show()` resolves when the celebration is over; `skip()` (stop button or a
 * screen tap) jumps the count to the final amount and the title chain to its
 * final tier; the final amount then holds for a beat (HOLD_S) before hiding,
 * so a skipped win is still readable. Music is ducked for the duration.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS } from "../assets/assets";
import { audio, type SoundHandle } from "../audio/AudioManager";
import { SFX } from "../audio/sounds";
import { fmtPlain } from "../util/format";
import type { Layout } from "../util/Layout";
import { wait } from "../util/timing";
import CoinParticles from "./CoinParticles";

const FONT_SMALL = 30;
const FONT_BIG = 40;
/** The presenter's origin is the screen centre (PanelView places it there): the
 *  title sits just above it and the amount below, so the pair reads centred. */
const TITLE_Y = -40;
const LABEL_Y_TITLED = 190;
const COINS_Y = 150;
/** How long the final amount stays on screen once the count has finished (also after a skip). */
const HOLD_S = 1.5;
/** The same beat for the untitled tiers (static / counter). */
const HOLD_SMALL_S = 1;
const COUNT_S = [3, 6, 10, 18];

export const enum WinTier {
  Static = 0,
  Counter = 1,
  Big = 2,
  Super = 3,
  Mega = 4,
}

export function winTierFor(odd: number): WinTier {
  if (odd < 1) return WinTier.Static;
  if (odd < 10) return WinTier.Counter;
  if (odd < 20) return WinTier.Big;
  if (odd < 40) return WinTier.Super;
  return WinTier.Mega;
}

export default class WinPresenter extends PIXI.Container {
  private dark: PIXI.Graphics;
  private coins: CoinParticles;
  private titles: Spine;
  private amountTextBox = new PIXI.Container();
  private amountText: PIXI.BitmapText;

  private tier: WinTier = WinTier.Static;
  private prize = 0;
  private skipped = false;
  private showing = false;
  private countTween: gsap.core.Tween | null = null;
  private handles: SoundHandle[] = [];
  private battle: SoundHandle | null = null;

  constructor() {
    super();
    this.dark = new PIXI.Graphics().rect(-2000, -2000, 4000, 4000).fill(0x000000);
    this.dark.alpha = 0.7;
    this.coins = new CoinParticles(100);
    this.titles = createSpine("wins");
    this.titles.position.set(0, TITLE_Y);
    this.titles.scale.set(0.5);
    this.titles.state.addListener({
      start: (entry) => this.onTitleStart(entry.animation?.name ?? ""),
      complete: (entry) => this.onTitleComplete(entry.animation?.name ?? ""),
    });
    this.amountText = new PIXI.BitmapText({ text: "0.00", style: { fontFamily: FONTS.win, fontSize: FONT_SMALL } });
    this.amountText.anchor.set(0.5);
    this.amountTextBox.addChild(this.amountText);

    this.addChild(this.dark, this.coins, this.titles, this.amountTextBox);
    this.setVisible(false);
  }

  layout(l: Layout): void {
    this.titles.scale.set(l.portrait ? 0.5 : 0.4);
  }

  get isShowing(): boolean {
    return this.showing;
  }

  private setVisible(on: boolean): void {
    this.dark.visible = on;
    this.amountTextBox.visible = on;
    if (!on) this.titles.visible = false;
  }

  // ── title-chain sound cues (match the art's Show/Hide beats) ─────────────
  private onTitleStart(name: string): void {
    if (!this.skipped || !name.includes("Hide")) return;
    if (this.tier === WinTier.Big) audio.play(SFX.winBigEnd);
    else if (this.tier === WinTier.Super) audio.play(SFX.winSuperEnd);
    else if (this.tier === WinTier.Mega) audio.play(SFX.winMegaEnd);
  }

  private onTitleComplete(name: string): void {
    if (!name.includes("Show")) return;
    if (name.startsWith("big")) audio.play(SFX.swordHit);
    else if (name.startsWith("super")) this.battle = audio.play(SFX.swordBattle);
    else if (name.startsWith("mega")) this.battle = audio.play(SFX.lionBattle);
  }

  /** Present `prize` for a round whose win/bet ratio is `odd`. */
  async show(prize: number, odd: number): Promise<void> {
    this.skipped = false;
    this.showing = true;
    this.prize = prize;
    this.tier = winTierFor(odd);
    audio.duckMusic();
    this.setVisible(true);
    this.amountText.y = 0;
    this.amountText.style.fontSize = FONT_SMALL;

    switch (this.tier) {
      case WinTier.Static: {
        this.handles.push(audio.play(SFX.winSmall));
        this.amountText.text = fmtPlain(prize);
        await wait(HOLD_SMALL_S);
        break;
      }
      case WinTier.Counter: {
        this.handles.push(audio.play(SFX.winNormal));
        this.amountText.style.fontSize = FONT_BIG;
        await this.countUp(COUNT_S[0]);
        await wait(HOLD_SMALL_S);
        this.stopHandles();
        audio.play(SFX.winNormalEnd);
        break;
      }
      case WinTier.Big:
      case WinTier.Super:
      case WinTier.Mega: {
        this.handles.push(audio.play(this.tier === WinTier.Big ? SFX.winBig : this.tier === WinTier.Super ? SFX.winSuper : SFX.winMega));
        this.handles.push(audio.play(SFX.coinLoop));
        if (this.tier !== WinTier.Big) this.handles.push(audio.play(SFX.crowdChantingLoop));
        this.coins.start(0, COINS_Y, 100);
        this.amountText.y = LABEL_Y_TITLED;
        this.amountText.style.fontSize = FONT_BIG;
        this.titles.visible = true;
        this.playTitleChain();
        await this.countUp(COUNT_S[this.tier - 1]);
        // The final amount always holds for a beat — skipped or not — before the title leaves.
        await wait(HOLD_S);
        this.titles.state.setAnimation(0, `${this.tierName(this.tier)}WinHide`, false);
        this.coins.stop();
        await wait(0.5);
        break;
      }
    }

    this.stopHandles();
    this.battle?.stop();
    this.battle = null;
    audio.unduckMusic();
    this.setVisible(false);
    this.showing = false;
  }

  private tierName(tier: WinTier): "big" | "super" | "mega" {
    return tier === WinTier.Big ? "big" : tier === WinTier.Super ? "super" : "mega";
  }

  /** Queue BIG (→ SUPER (→ MEGA)) show/loop/hide beats ending in the final tier's loop. */
  private playTitleChain(): void {
    const s = this.titles.state;
    const names: ("big" | "super" | "mega")[] = ["big", "super", "mega"].slice(0, this.tier - 1) as ("big" | "super" | "mega")[];
    s.setAnimation(0, "bigWinShow", false);
    names.forEach((n, i) => {
      const last = i === names.length - 1;
      if (i > 0) s.addAnimation(0, `${n}WinShow`, false, 0);
      s.addAnimation(0, `${n}WinLoop`, last, 0);
      if (!last) s.addAnimation(0, `${n}WinHide`, false, 0);
    });
  }

  private countUp(seconds: number): Promise<void> {
    return new Promise((resolve) => {
      const obj = { v: 0 };
      this.amountText.text = fmtPlain(0);
      this.countTween = gsap.to(obj, {
        v: this.prize,
        duration: seconds,
        ease: "none",
        onUpdate: () => {
          this.amountText.text = fmtPlain(obj.v);
        },
        onComplete: () => {
          this.countTween = null;
          this.amountText.text = fmtPlain(this.prize);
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

  /**
   * Stop button / screen tap: the count jumps to the final amount and the
   * titles jump to the final tier; `show()` then runs its hold and hides.
   * No-op when nothing is showing or already skipped.
   */
  skip(): void {
    if (!this.showing || this.skipped) return;
    this.skipped = true;
    this.countTween?.progress(1);
    const current = this.titles.state.getCurrent(0)?.animation?.name ?? "";
    const final = this.tierName(this.tier);
    if (this.tier >= WinTier.Super && !current.startsWith(final)) {
      this.titles.state.setAnimation(0, `${final}WinShow`, false);
      this.titles.state.addAnimation(0, `${final}WinLoop`, true, 0);
    }
  }
}
