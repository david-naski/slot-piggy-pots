/**
 * StateIdle — waiting for the player. The ONLY state that accepts a spin, a
 * bet change, an autoplay selection or a cheat; the subscription lifetime IS
 * the input guard. Autoplay continues from here: each entry consumes one
 * spin and re-enters Spin after a short beat.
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
    const ap = this.ctx.autoplay;
    if (ap.armed !== 0 && !ap.active) {
      ap.active = true;
      ap.remaining = ap.armed;
    }
    this.ctx.fsm.go(S.Spin);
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

  private onAutoplayArmed = (count: number): void => {
    this.ctx.autoplay = { armed: count, remaining: count, active: false };
    this.ctx.ui.setAutoplayCount(count === 0 ? null : count);
  };

  private onCheat = (key: string): void => {
    this.ctx.rig = key;
    this.ctx.fsm.go(S.Spin);
  };

  constructor(private ctx: GameContext) {}

  enter(): void {
    const ctx = this.ctx;
    ctx.updateUI();
    ctx.ui.setFreeSpins(false);

    // Subscribe BEFORE unlocking: nothing may find the handlers unarmed.
    ctx.ui.on("spin", this.onSpin);
    ctx.ui.on("stop", this.onStop);
    ctx.ui.on("betChanged", this.onBetChanged);
    ctx.ui.on("autoplayArmed", this.onAutoplayArmed);
    ctx.ui.on("cheatSelected", this.onCheat);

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
          ctx.fsm.go(S.Spin);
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
    ui.off("autoplayArmed", this.onAutoplayArmed);
    ui.off("cheatSelected", this.onCheat);
  }
}
