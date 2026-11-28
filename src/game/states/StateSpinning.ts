/**
 * StateSpinning — a base round starts: optimistic display debit, reels turn
 * immediately, the /spin request races the animation. → Stopping.
 *
 * The request mode rides the engine's `rig` field: a one-shot from Idle (a
 * Bonus Buy or a dev rig), else "bet" while the Golden Bet toggle is on. The
 * debit matches what the engine will charge for that mode.
 *
 * A failed request rolls the debit back, puts the reels back on the last
 * panel, cancels autoplay and returns to Idle after a pause.
 */
import gsap from "gsap";
import { S } from "../StateMachine";
import RoundState from "./RoundState";
import { baseOf, type SpinResponse } from "../../server/types";
import { isBonusType } from "../../features/game";

/** Pause before returning to Idle after a failed request — a held/queued press must not hammer a dead server. */
const FAILED_SPIN_RETRY_DELAY_S = 1.5;

export default class StateSpinning extends RoundState {
  private retryTimer: gsap.core.Tween | null = null;

  protected async run(): Promise<void> {
    const ctx = this.ctx;
    const mode = ctx.nextMode;
    ctx.mode = null;

    // Everything visible happens synchronously, before the first await.
    const debit = ctx.costOf(mode);
    ctx.displayBalance -= debit;
    ctx.setWin(0);
    ctx.updateUI();
    ctx.hideError();
    ctx.ui.setMode("spinning");
    ctx.jackpots.rest();
    ctx.panel.beginSpin();
    if (ctx.turbo) ctx.panel.quickStop();

    let data: SpinResponse;
    try {
      data = await ctx.connector.spin(ctx.bet, mode);
    } catch (err) {
      console.error("/spin failed:", err);
      if (this.exited) return;
      // The engine never charged this round: roll the display debit back.
      ctx.displayBalance += debit;
      ctx.updateUI();
      ctx.cancelAutoplay();
      ctx.showError(`Spin failed — ${(err as Error).message ?? "network error"}`);
      ctx.panel.quickStop();
      // Back on the last panel, its coins with the values they had.
      await ctx.panel.stopReels(ctx.lastPanel, ctx.lastLabels);
      if (this.exited) return;
      this.retryTimer = gsap.delayedCall(FAILED_SPIN_RETRY_DELAY_S, () => {
        this.retryTimer = null;
        ctx.fsm.go(S.Idle);
      });
      return;
    }
    if (this.exited) return;

    ctx.response = data;

    // The server was still inside a bonus (the client lost track of it): this
    // request was a respin, not a paid spin. Put the reels back and join the bonus.
    if (data.bonus && isBonusType(data.bonus.type)) {
      ctx.round = null;
      ctx.panel.quickStop();
      await ctx.panel.stopReels(ctx.lastPanel, ctx.lastLabels);
      if (this.exited) return;
      ctx.enterBonus(data.bonus.type, data.bonus.spinsLeft);
      ctx.fsm.go(S.BonusSpin, { resume: data });
      return;
    }

    ctx.round = baseOf(data);
    ctx.fsm.go(S.Stopping);
  }

  protected override cleanup(): void {
    this.retryTimer?.kill();
    this.retryTimer = null;
  }
}
