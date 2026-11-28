/**
 * StateIdle — waiting for the player. The ONLY state that accepts a spin, a
 * bet change, an autoplay selection, the Golden Bet toggle, a Bonus Buy or a
 * cheat; the subscription lifetime IS the input guard. Autoplay continues
 * from here: each entry consumes one spin and re-enters Spinning after a
 * short beat.
 */
import gsap from "gsap";
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";

/** Beat between autoplay spins so the settled result is readable. */
const AUTOPLAY_BEAT_S = 0.35;

export default class StateIdle implements State {
  private timer: gsap.core.Tween | null = null;

  private onSpin = (): void => {
    if (!this.start(null)) return;
    const ap = this.ctx.autoplay;
    if (ap.armed !== 0 && !ap.active) {
      ap.active = true;
      ap.remaining = ap.armed;
    }
  };

  private onStop = (): void => {
    // Stop pressed during the autoplay beat: end the session, stay idle.
    this.ctx.cancelAutoplay();
    this.timer?.kill();
    this.timer = null;
    this.ctx.ui.setMode("idle");
  };

  private onBetChanged = (bet: number): void => {
    if (!this.ctx.bets.includes(bet)) return;
    this.ctx.bet = bet;
    this.ctx.updateUI();
  };

  private onGoldenBet = (on: boolean): void => {
    this.ctx.goldenBet = on;
    this.ctx.updateUI();
  };

  private onAutoplayArmed = (count: number): void => {
    this.ctx.autoplay = { armed: count, remaining: count, active: false };
    this.ctx.ui.setAutoplayCount(count === 0 ? null : count);
  };

  /** A Bonus Buy or a dev rig: a one-shot mode for the next spin. */
  private onOneShot = (mode: string): void => {
    this.start(mode);
  };

  constructor(private ctx: GameContext) {}

  /** Go spin (with a one-shot `mode`, or the standing one) if the balance covers it. */
  private start(mode: string | null): boolean {
    const ctx = this.ctx;
    const effective = mode ?? ctx.nextMode;
    if (!ctx.canAfford(effective)) {
      ctx.cancelAutoplay();
      this.timer?.kill();
      this.timer = null;
      ctx.ui.setMode("idle");
      ctx.showError("Not enough balance for this bet.", 2.5);
      return false;
    }
    ctx.mode = mode;
    ctx.fsm.go(S.Spinning);
    return true;
  }

  enter(): void {
    const ctx = this.ctx;
    // A replayed round has played out: put the live balance, bet and pots back.
    if (ctx.replaying && !ctx.connector.replaying) ctx.endReplay();
    ctx.updateUI();
    ctx.ui.setBonusMode(false);

    // Subscribe BEFORE unlocking: nothing may find the handlers unarmed.
    ctx.ui.on("spin", this.onSpin);
    ctx.ui.on("stop", this.onStop);
    ctx.ui.on("betChanged", this.onBetChanged);
    ctx.ui.on("goldenBetChanged", this.onGoldenBet);
    ctx.ui.on("autoplayArmed", this.onAutoplayArmed);
    ctx.ui.on("cheatSelected", this.onOneShot);
    ctx.ui.on("buySelected", this.onOneShot);

    const ap = ctx.autoplay;
    if (ap.active) {
      if (ap.remaining > 0) ap.remaining--;
      if (ap.remaining === 0) {
        ctx.cancelAutoplay();
      } else {
        ctx.ui.setAutoplayCount(ap.remaining);
        ctx.ui.setMode("spinning"); // stop icon: the player can end the session during the beat
        this.timer = gsap.delayedCall(AUTOPLAY_BEAT_S, () => {
          this.timer = null;
          this.start(null);
        });
        return;
      }
    }
    ctx.ui.setMode("idle"); // last call: it only changes looks, but keep the ordering habit
  }

  exit(): void {
    this.timer?.kill();
    this.timer = null;
    const ui = this.ctx.ui;
    ui.off("spin", this.onSpin);
    ui.off("stop", this.onStop);
    ui.off("betChanged", this.onBetChanged);
    ui.off("goldenBetChanged", this.onGoldenBet);
    ui.off("autoplayArmed", this.onAutoplayArmed);
    ui.off("cheatSelected", this.onOneShot);
    ui.off("buySelected", this.onOneShot);
  }
}
