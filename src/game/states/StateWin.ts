/**
 * StateWin — the payline wins light up together, then the round's total win
 * (lines + coin collect, as the server paid it) gets its celebration, tiered
 * by win / bet. Skipped when the round paid nothing. → CollectScatters.
 */
import { S } from "../StateMachine";
import RoundState from "./RoundState";

export default class StateWin extends RoundState {
  protected async run(): Promise<void> {
    const ctx = this.ctx;
    const data = ctx.response;
    const round = ctx.round;
    if (!data || !round) {
      ctx.fsm.go(S.RoundEnd);
      return;
    }

    if (round.lineWins.length) {
      await ctx.panel.showWins(round.lineWins);
      if (this.exited) return;
    }

    if (data.roundWin > 0) {
      ctx.setWin(data.roundWin);
      await ctx.winPresenter.show(data.roundWin, data.roundWin / ctx.bet);
      if (this.exited) return;
    }

    ctx.fsm.go(S.CollectScatters);
  }

  protected override cleanup(): void {
    const ctx = this.ctx;
    ctx.panel.clearSpotlight();
    // The win presentation is over: the coins collected into the piggy bank show their values again.
    for (const label of ctx.lastLabels) ctx.panel.symbolAt(label)?.setValue(label.text);
  }
}
