/**
 * StateSpin — one spin, base game or free spin:
 *
 *   enter: optimistic display debit (paid spins only) → reels start → request
 *   present: roaming wilds → reels land (anticipation) → line wins → win
 *            celebration → scatter trigger / scatter collection (+retrigger)
 *   branch:  reconcile balance + state from the response, then route on the
 *            SERVER state (MAIN → Idle, MAIN_TO_BONUS → BonusIntro,
 *            BONUS → FreeSpins, BONUS_TO_MAIN → BonusOutro, unknown → Idle).
 *
 * Quick stop (stop button / screen tap / turbo) fast-forwards the panel; a
 * failed request rolls the debit back, lands the reels on the last panel,
 * cancels autoplay and returns to Idle after a pause.
 */
import gsap from "gsap";
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";
import { GameState, type SpinResponse } from "../../server/types";

/** Pause before returning to Idle after a failed request — a held/queued press must not hammer a dead server. */
const FAILED_SPIN_RETRY_DELAY_S = 1.5;

export default class StateSpin implements State {
  private exited = false;
  private free = false;
  private optimisticDebit = 0;
  private retryTimer: gsap.core.Tween | null = null;

  /** Stop button: ends an autoplay session AND fast-forwards this spin (reels, waits, win celebration). */
  private onStopButton = (): void => {
    if (this.ctx.autoplay.active) this.ctx.cancelAutoplay();
    this.quickStop();
  };

  /** Screen tap: fast-forwards this spin only; a running autoplay session keeps going. */
  private onScreenTap = (): void => {
    this.quickStop();
  };

  constructor(private ctx: GameContext) {}

  enter(): void {
    const ctx = this.ctx;
    this.exited = false;
    this.free = ctx.nextSpinIsFree;

    // Paid spins debit the display balance now; the server's balance overwrites it at settle.
    this.optimisticDebit = this.free ? 0 : ctx.bet;
    if (!this.free) {
      ctx.displayBalance -= this.optimisticDebit;
      ctx.setWin(0);
    } else {
      ctx.panel.bonusCounter.decrement();
      ctx.freespinsLeft = Math.max(0, ctx.freespinsLeft - 1);
    }
    ctx.updateUI();
    ctx.ui.setFreeSpins(this.free);
    ctx.ui.setMode("spinning");
    ctx.ui.on("stop", this.onStopButton);
    ctx.ui.on("screenTap", this.onScreenTap);

    // Reels start immediately for responsiveness; the request races the animation.
    ctx.panel.beginSpin({ keepWilds: this.free });
    if (ctx.turbo) this.quickStop();
    void this.requestAndPresent();
  }

  private quickStop(): void {
    this.ctx.panel.quickStop();
    this.ctx.scene.killZoom();
  }

  private async requestAndPresent(): Promise<void> {
    const ctx = this.ctx;
    const rig = ctx.rig;
    ctx.rig = null;

    let data: SpinResponse;
    try {
      data = await ctx.connector.spin(ctx.bet, rig);
    } catch (err) {
      console.error("/spin failed:", err);
      if (this.exited) return;
      // The engine never charged this spin: roll back the display debit, land
      // the reels where they were, stop autoplay, and recover after a pause.
      ctx.displayBalance += this.optimisticDebit;
      ctx.updateUI();
      ctx.cancelAutoplay();
      ctx.showError(`Spin failed — ${(err as Error).message ?? "network error"}`);
      const lastPanel = ctx.response?.panel ?? ctx.initData?.panel ?? [];
      ctx.panel.quickStop();
      await ctx.panel.stopReels(lastPanel, lastPanel, { anticipationAllowed: false });
      if (this.exited) return;
      this.retryTimer = gsap.delayedCall(FAILED_SPIN_RETRY_DELAY_S, () => {
        this.retryTimer = null;
        ctx.fsm.go(this.free ? S.FreeSpins : S.Idle);
      });
      return;
    }
    if (this.exited) return;

    ctx.hideError();
    ctx.response = data;
    await this.present(data);
    if (this.exited) return;
    this.branch(data);
  }

  /** Replay what the engine already decided. Every await is followed by an `exited` check. */
  private async present(data: SpinResponse): Promise<void> {
    const ctx = this.ctx;
    const panel = ctx.panel;
    const wilds = data.randomWilds ?? [];

    if (wilds.length) {
      if (!this.free) ctx.scene.zoomPulse();
      await panel.presentWilds(wilds, this.free ? "bonus" : "main");
      if (this.exited) return;
    }

    await panel.stopReels(data.panel, data.panelNew, { anticipationAllowed: !this.free });
    if (this.exited) return;

    if (data.wins.length) {
      await panel.showWins(data.wins);
      if (this.exited) return;
    }

    if (data.roundWin > 0) {
      await panel.winPresenter.show(data.roundWin, data.odd);
      if (this.exited) return;
    }

    const scatters = data.scatters;
    if (this.free) {
      if (scatters?.coordinates.length) {
        await panel.collectScatters(scatters, data.scattersCollected ?? panel.multiplierPanel.scattersCollected);
        if (this.exited) return;
      }
      // Free spins left comes from the server; more than expected means a stage unlocked (+5).
      const left = data.freespins ?? ctx.freespinsLeft;
      if (left > ctx.freespinsLeft) {
        await panel.retrigger.show(left - ctx.freespinsLeft, panel.isQuick);
        if (this.exited) return;
      }
      ctx.freespinsLeft = left;
      panel.bonusCounter.set(left);
    } else if (scatters?.coordinates.length && data.state === GameState.MAIN_TO_BONUS) {
      await panel.showScatterHit(scatters);
      if (this.exited) return;
    }

    // Settled base-game win: keep cycling the paylines until the next spin.
    if (data.state === GameState.MAIN && data.wins.length) panel.startWinLoop(data.wins);
  }

  /** Presentation finished — settle from the response and route on the SERVER state. */
  private branch(data: SpinResponse): void {
    const ctx = this.ctx;
    ctx.reconcile(data);
    switch (data.state) {
      case GameState.MAIN_TO_BONUS:
        ctx.setWin(data.roundWin);
        ctx.freespinsLeft = data.freespins ?? 0;
        ctx.fsm.go(S.BonusIntro);
        break;
      case GameState.BONUS:
        ctx.setWin(data.totalWin);
        ctx.fsm.go(S.FreeSpins);
        break;
      case GameState.BONUS_TO_MAIN:
        ctx.setWin(data.totalWin);
        ctx.fsm.go(S.BonusOutro);
        break;
      case GameState.MAIN:
      default: // unknown server state — never strand the flow, settle to Idle
        ctx.setWin(data.roundWin);
        ctx.fsm.go(S.Idle);
        break;
    }
  }

  exit(): void {
    this.exited = true;
    this.retryTimer?.kill();
    this.retryTimer = null;
    this.ctx.ui.off("stop", this.onStopButton);
    this.ctx.ui.off("screenTap", this.onScreenTap);
  }
}
